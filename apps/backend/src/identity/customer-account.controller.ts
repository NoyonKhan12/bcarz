import { createHmac, randomBytes, randomInt } from 'node:crypto';
import {
  BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException,
  Get, Header, Headers, HttpException, NotFoundException, Param, Patch, Post, Res, UnauthorizedException,
} from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { Database } from '../database.js';
import { normalizePhone } from '../domain.js';
import { checkRateLimit } from '../rate-limit.js';
import { tripLocation } from '../trip-locations.js';
import { verifyPhone } from './phone-verification.js';
import { Payments } from '../payments.js';
import { identityGrantCookie, readAuthCookie, setCustomerSession, setIdentityGrant, tokenHash } from './customer-session.js';
import type { CookieResponse } from './customer-session.js';
import { authOrigin } from './customer-oidc.js';
import { requireSameOrigin } from './same-origin.js';
import { CustomerIdentity } from './customer-identity.js';

type Input = Record<string, unknown>;

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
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
  @ApiResponse({
    status: 200,
    schema: {
      type: 'object',
      properties: {
        verified: { type: 'boolean', enum: [true] },
        demo: { type: 'boolean' },
        onlinePayments: { type: 'boolean' },
        phoneHint: { type: 'string' },
        profileRequired: { type: 'boolean' },
        fullName: { type: 'string', nullable: true },
        language: { type: 'string', enum: ['en', 'bn'] },
      },
      required: ['verified', 'demo', 'onlinePayments', 'phoneHint', 'profileRequired', 'fullName', 'language'],
    },
  })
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

  @Post('customer-inquiries')
  @Header('Cache-Control', 'no-store')
  async inquiry(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    requireSameOrigin(origin);
    const customerId = await this.identity.customer(cookie);
    if (!(await checkRateLimit(this.database.pool, 'inquiry', customerId, 10, 300))) throw new HttpException('INQUIRY_RATE_LIMIT', 429);
    const kind = input?.kind;
    const subject = typeof input?.subject === 'string' ? input.subject.trim() : '';
    const organization = typeof input?.organization === 'string' ? input.organization.trim() : '';
    const message = typeof input?.message === 'string' ? input.message.trim() : '';
    const key = input?.requestKey;
    if ((kind !== 'support' && kind !== 'business') || typeof key !== 'string' || !uuid.test(key) ||
        subject.length < 2 || subject.length > 120 || message.length < 10 || message.length > 2000 ||
        (kind === 'business' && (organization.length < 2 || organization.length > 120))) {
      throw new BadRequestException('INVALID_INQUIRY');
    }
    const parameters = [customerId, key, kind, subject, kind === 'business' ? organization : null, message];
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [customerId]);
      const existing = await client.query<{ id: string; matches: boolean }>(`
        SELECT id, kind = $3 AND subject = $4 AND organization IS NOT DISTINCT FROM $5::text AND message = $6 AS matches
        FROM customer_inquiries WHERE customer_id = $1 AND request_key = $2
      `, parameters);
      if (existing.rows[0]) {
        if (!existing.rows[0].matches) throw new ConflictException('INQUIRY_REQUEST_CONFLICT');
        await client.query('COMMIT');
        return { id: existing.rows[0].id };
      }
      const recent = await client.query(`
        SELECT 1 FROM customer_inquiries WHERE customer_id = $1 AND created_at >= now() - interval '1 hour'
        OFFSET 4 LIMIT 1
      `, [customerId]);
      if (recent.rowCount) throw new HttpException('INQUIRY_RATE_LIMIT', 429);
      const { rows } = await client.query<{ id: string }>(`
        INSERT INTO customer_inquiries (customer_id, request_key, kind, subject, organization, message)
        VALUES ($1, $2, $3, $4, $5, $6) RETURNING id
      `, parameters);
      await client.query('COMMIT');
      return { id: rows[0].id };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  @Get('saved-addresses')
  @Header('Cache-Control', 'no-store')
  async savedAddresses(@Headers('cookie') cookie: string | undefined) {
    const customerId = await this.identity.customer(cookie);
    const { rows } = await this.database.pool.query(
      'SELECT id, label, address, pin FROM saved_addresses WHERE customer_id = $1 ORDER BY created_at, id', [customerId],
    );
    return rows;
  }

  @Post('saved-addresses')
  @Header('Cache-Control', 'no-store')
  async saveAddress(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    requireSameOrigin(origin);
    const customerId = await this.identity.customer(cookie);
    const label = typeof input?.label === 'string' ? input.label.trim() : '';
    const location = tripLocation(input, 'bangladesh');
    if (label.length < 2 || label.length > 60 || /\p{Cc}/u.test(label) ||
        !location || location.address.length > 120) throw new BadRequestException('INVALID_SAVED_ADDRESS');

    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM customers WHERE id = $1 FOR UPDATE', [customerId]);
      const existing = await client.query(
        'SELECT id, label, address, pin FROM saved_addresses WHERE customer_id = $1 AND label = $2',
        [customerId, label],
      );
      if (existing.rows[0]) throw new ConflictException('SAVED_ADDRESS_LABEL_EXISTS');
      const limit = await client.query('SELECT 1 FROM saved_addresses WHERE customer_id = $1 OFFSET 19 LIMIT 1', [customerId]);
      if (limit.rowCount) throw new ConflictException('SAVED_ADDRESS_LIMIT');
      const { rows } = await client.query(`
        INSERT INTO saved_addresses (customer_id, label, address, pin) VALUES ($1, $2, $3, $4::jsonb)
        RETURNING id, label, address, pin
      `, [customerId, label, location.address, location.pin ? JSON.stringify(location.pin) : null]);
      await client.query('COMMIT');
      return rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  @Delete('saved-addresses/:id')
  @Header('Cache-Control', 'no-store')
  async deleteAddress(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string) {
    requireSameOrigin(origin);
    const customerId = await this.identity.customer(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const { rowCount } = await this.database.pool.query('DELETE FROM saved_addresses WHERE id = $1 AND customer_id = $2', [id, customerId]);
    if (!rowCount) throw new NotFoundException();
    return { deleted: true };
  }
}
