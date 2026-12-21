import { createHmac, randomBytes, randomInt } from 'node:crypto';
import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException,
  Get, Header, Headers, HttpException, Patch, Post, Res, UnauthorizedException,
} from '@nestjs/common';
import { Database } from '../database.js';
import { normalizePhone } from '../domain.js';
import { verifyPhone } from './phone-verification.js';
import { Payments } from '../payments.js';
import { identityGrantCookie, readAuthCookie, setCustomerSession, setIdentityGrant, tokenHash } from './customer-session.js';
import type { CookieResponse } from './customer-session.js';
import { authOrigin } from './customer-oidc.js';
import { requireSameOrigin } from './same-origin.js';
import { CustomerIdentity } from './customer-identity.js';

type Input = Record<string, unknown>;

const otpKey = randomBytes(32);
const otpHash = (phone: string, code: string) =>
  createHmac('sha256', otpKey).update(phone + ':' + code).digest('hex');

function phoneFrom(input: Input | undefined) {
  if (typeof input?.phone !== 'string' || input.phone.length > 32) throw new BadRequestException('INVALID_PHONE');
  try { return normalizePhone(input.phone); }
  catch { throw new BadRequestException('INVALID_PHONE'); }
}

@Controller()
export class CustomerAccountController {
  constructor(private readonly database: Database, private readonly payments: Payments, private readonly identity: CustomerIdentity) {}

  @Post('auth/phone/challenges')
  @Header('Cache-Control', 'no-store')
  async challenge(@Headers('origin') origin: string | undefined, @Body() input: Input) {
    requireSameOrigin(origin);
    const phone = phoneFrom(input);
    const demo = this.identity.demoEnabled();
    if (!demo && !origin?.startsWith('https:')) throw new ForbiddenException('HTTPS_REQUIRED');
    const code = demo ? '123456' : String(randomInt(100000, 1000000));
    const result = await this.database.pool.query(`
      INSERT INTO phone_challenges (phone, code_hash, expires_at)
      VALUES ($1, $2, now() + interval '5 minutes')
      ON CONFLICT (phone) DO UPDATE
      SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, issued_at = now(), attempts = 0, used_at = NULL, provider_sid = NULL
      WHERE phone_challenges.issued_at <= now() - interval '1 minute'
      RETURNING phone
    `, [phone, otpHash(phone, code)]);
    if (!result.rowCount) throw new HttpException('OTP_RESEND_LIMIT', 429);
    if (demo) return { demoCode: code };
    const verification = await verifyPhone('Verifications', { To: phone, Channel: 'sms' });
    if (verification.status !== 'pending' || verification.to !== phone) {
      throw new UnauthorizedException('OTP_NOT_SENT');
    }
    await this.database.pool.query(
      'UPDATE phone_challenges SET provider_sid = $3 WHERE phone = $1 AND code_hash = $2',
      [phone, otpHash(phone, code), verification.sid],
    );
    return { sent: true };
  }

  @Post('auth/phone/verification')
  @Header('Cache-Control', 'no-store')
  async verify(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined, @Body() input: Input,
    @Res({ passthrough: true }) response: CookieResponse) {
    requireSameOrigin(origin);
    const phone = phoneFrom(input);
    const demo = this.identity.demoEnabled();
    if (!demo && !origin?.startsWith('https:')) throw new ForbiddenException('HTTPS_REQUIRED');
    if (typeof input.code !== 'string' || !/^\d{6}$/.test(input.code)) throw new BadRequestException('INVALID_OTP');
    const linking = input.link === true;
    const grantToken = linking ? readAuthCookie(cookie, identityGrantCookie) : undefined;
    if (linking && (!authOrigin() || !grantToken)) throw new UnauthorizedException('IDENTITY_LINK_EXPIRED');
    let providerSid: string | null = null;
    if (!demo) {
      const attempt = await this.database.pool.query<{ provider_sid: string }>(`
        UPDATE phone_challenges SET attempts = attempts + 1
        WHERE phone = $1 AND used_at IS NULL AND expires_at > now() AND attempts < 5
          AND provider_sid IS NOT NULL RETURNING provider_sid
      `, [phone]);
      providerSid = attempt.rows[0]?.provider_sid ?? null;
      if (!providerSid) throw new UnauthorizedException('INVALID_OTP');
      const verification = await verifyPhone('VerificationCheck', { VerificationSid: providerSid, Code: input.code });
      if (verification.status !== 'approved' || verification.sid !== providerSid || verification.to !== phone) {
        throw new UnauthorizedException('INVALID_OTP');
      }
    }
    const token = randomBytes(32).toString('hex');
    const previousToken = this.identity.sessionToken(cookie);
    const client = await this.database.pool.connect();
    let customer: { id: string; profile_required: boolean } | undefined;
    try {
      await client.query('BEGIN');
      const grant = grantToken ? (await client.query<{ provider: string; subject: string }>(`
        SELECT provider, subject FROM customer_identity_grants WHERE token_hash = $1 AND expires_at > now() FOR UPDATE
      `, [tokenHash(grantToken)])).rows[0] : undefined;
      if (linking && !grant) throw new UnauthorizedException('IDENTITY_LINK_EXPIRED');
      const result = await client.query<{ id: string; profile_required: boolean }>(`
        WITH checked AS (
          UPDATE phone_challenges SET attempts = attempts + CASE WHEN $4::text IS NULL THEN 1 ELSE 0 END,
            used_at = CASE WHEN ($4::text IS NULL AND code_hash = $2) OR provider_sid = $4 THEN now() ELSE NULL END
          WHERE phone = $1 AND used_at IS NULL AND expires_at > now()
            AND (($4::text IS NULL AND provider_sid IS NULL AND attempts < 5) OR provider_sid = $4)
          RETURNING phone, used_at
        ), customer AS (
          INSERT INTO customers (phone, verified_by) SELECT phone, $5 FROM checked WHERE used_at IS NOT NULL
          ON CONFLICT (phone, verified_by) DO UPDATE SET phone = excluded.phone RETURNING id, profile_required
        ), revoked AS (
          DELETE FROM customer_sessions WHERE token_hash = $6 AND EXISTS (SELECT 1 FROM customer)
        ), created_session AS (
          INSERT INTO customer_sessions (token_hash, customer_id, expires_at, verified_by)
          SELECT $3, id, now() + interval '1 day', $5 FROM customer RETURNING customer_id
        )
        SELECT customer.id, customer.profile_required FROM customer JOIN created_session ON created_session.customer_id = customer.id
      `, [phone, otpHash(phone, input.code), tokenHash(token), providerSid, demo ? 'demo' : 'sms', previousToken ? tokenHash(previousToken) : null]);
      customer = result.rows[0];
      if (customer && grant && grantToken) {
        await client.query(`
          INSERT INTO customer_identities (provider, subject, customer_id) VALUES ($1, $2, $3)
          ON CONFLICT (provider, subject) DO NOTHING
        `, [grant.provider, grant.subject, customer.id]);
        const { rows: [identity] } = await client.query<{ customer_id: string }>(`
          SELECT customer_id FROM customer_identities WHERE provider = $1 AND subject = $2
        `, [grant.provider, grant.subject]);
        if (identity?.customer_id !== customer.id) throw new ConflictException('IDENTITY_ALREADY_LINKED');
        await client.query('DELETE FROM customer_identity_grants WHERE token_hash = $1', [tokenHash(grantToken)]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
    if (!customer) throw new UnauthorizedException('INVALID_OTP');
    setCustomerSession(response, token, origin?.startsWith('https:') ?? false);
    if (linking) setIdentityGrant(response, '');
    return { verified: true, profileRequired: customer.profile_required };
  }

  @Get('auth/session')
  @Header('Cache-Control', 'no-store')
  async session(@Headers('cookie') cookie: string | undefined) {
    const customer = await this.identity.authenticatedCustomer(cookie);
    return {
      verified: true,
      demo: this.identity.demoEnabled(),
      onlinePayments: this.payments.enabled,
      phoneHint: customer.phone_hint,
      profileRequired: customer.profile_required,
      fullName: customer.full_name,
      language: customer.preferred_language,
    };
  }

  @Get('auth/profile')
  @Header('Cache-Control', 'no-store')
  async profile(@Headers('cookie') cookie: string | undefined) {
    const customer = await this.identity.authenticatedCustomer(cookie);
    if (customer.profile_required) throw new ForbiddenException('PROFILE_REQUIRED');
    return { fullName: customer.full_name, email: customer.email, phone: customer.phone, language: customer.preferred_language };
  }

  @Post('auth/profile')
  @Header('Cache-Control', 'no-store')
  async completeProfile(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    requireSameOrigin(origin);
    const customer = await this.identity.authenticatedCustomer(cookie);
    if (!customer.profile_required) return { profileRequired: false };

    const { fullName, email, language } = this.profileFields(input);
    await this.database.pool.query(
      'UPDATE customers SET full_name = $2, email = $3, preferred_language = $4, profile_required = false WHERE id = $1 AND profile_required',
      [customer.id, fullName, email || null, language],
    );
    return { profileRequired: false };
  }

  @Patch('auth/profile')
  @Header('Cache-Control', 'no-store')
  async editProfile(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    requireSameOrigin(origin);
    const customerId = await this.identity.customer(cookie);
    const { fullName, email, language } = this.profileFields(input);
    const { rows } = await this.database.pool.query<{ fullName: string; email: string | null; phone: string; language: string }>(`
      UPDATE customers SET full_name = $2, email = $3, preferred_language = $4 WHERE id = $1
      RETURNING full_name AS "fullName", email, phone, preferred_language AS "language"
    `, [customerId, fullName, email, language]);
    return rows[0];
  }

  private profileFields(input: Input) {
    const fullName = typeof input?.fullName === 'string' ? input.fullName.trim() : '';
    const email = typeof input?.email === 'string' ? input.email.trim() : '';
    const language = input?.language === 'bn' ? 'bn' : 'en';
    if (fullName.length < 2 || fullName.length > 100 || !/\p{L}/u.test(fullName) || /\p{Cc}/u.test(fullName)) {
      throw new BadRequestException('INVALID_PROFILE_NAME');
    }
    if ((input?.email !== undefined && typeof input.email !== 'string') ||
        (email && (email.length > 254 || !/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(email)))) {
      throw new BadRequestException('INVALID_PROFILE_EMAIL');
    }
    return { fullName, email: email || null, language };
  }

  @Post('auth/logout')
  @Header('Cache-Control', 'no-store')
  async logout(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Res({ passthrough: true }) response: CookieResponse) {
    requireSameOrigin(origin);
    const token = this.identity.sessionToken(cookie);
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      await this.database.pool.query('DELETE FROM customer_sessions WHERE token_hash = $1', [tokenHash(token)]);
    }
    response.cookie('bcarz_session', '', { httpOnly: true, sameSite: 'strict', secure: origin?.startsWith('https:'), path: '/', maxAge: 0 });
    return { signedOut: true };
  }
}
