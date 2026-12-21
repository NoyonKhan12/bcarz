import { createHmac, randomBytes, randomInt } from 'node:crypto';
import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Header, Headers, HttpException,
  NotFoundException, Param, Post, Query, Res, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { Database } from '../database.js';
import { authOrigin, exchangeOAuthCode, oauthUrl } from './customer-oidc.js';
import type { OAuthProvider } from './customer-oidc.js';
import { identityGrantCookie, readAuthCookie, setCustomerSession, setIdentityGrant, tokenHash } from './customer-session.js';
import type { CookieResponse } from './customer-session.js';

type Input = Record<string, unknown>;
type RedirectResponse = CookieResponse & { redirect(status: number, url: string): void };
type Flow = { nonce: string; verifier: string; intent: string | null };
const oauthCookie = '__Host-bcarz_oauth_flow';
const emailCookie = '__Host-bcarz_email_challenge';
const randomToken = () => randomBytes(32).toString('hex');
const intents = new Set(['booking', 'account', 'profile', 'contact', 'business']);

function intent(value: unknown) {
  return typeof value === 'string' && intents.has(value) ? value : null;
}

function emailAddress(value: unknown) {
  if (typeof value !== 'string' || value.length > 254) throw new BadRequestException('INVALID_EMAIL');
  const normalized = value.trim().toLowerCase();
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(normalized)) throw new BadRequestException('INVALID_EMAIL');
  return normalized;
}

function emailConfig() {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.AUTH_EMAIL_FROM;
  const secret = process.env.AUTH_EMAIL_OTP_SECRET;
  if (!key || !from || !secret || !/^[a-f0-9]{64}$/i.test(secret)) throw new ServiceUnavailableException('EMAIL_AUTH_UNAVAILABLE');
  return { key, from, proof: (email: string, code: string) => createHmac('sha256', Buffer.from(secret, 'hex')).update(email + '\n' + code).digest('hex') };
}

function originRequired(requestOrigin: string | undefined) {
  const origin = authOrigin();
  if (!origin) throw new ServiceUnavailableException('ALTERNATE_AUTH_UNAVAILABLE');
  if (requestOrigin !== origin) throw new ForbiddenException('INVALID_ORIGIN');
}

@Controller('auth')
export class CustomerSignInController {
  constructor(private readonly database: Database) {}

  @Post('email/challenges')
  @Header('Cache-Control', 'no-store')
  async emailChallenge(@Headers('origin') origin: string | undefined, @Body() input: Input,
    @Res({ passthrough: true }) response: CookieResponse) {
    originRequired(origin);
    const { key, from, proof } = emailConfig();
    const email = emailAddress(input?.email);
    const code = String(randomInt(0, 1000000)).padStart(6, '0');
    const token = randomToken();
    const digest = tokenHash(email);
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      const quota = await client.query(`
        INSERT INTO customer_email_quota (singleton) VALUES (true)
        ON CONFLICT (singleton) DO UPDATE SET
          requests = CASE WHEN customer_email_quota.window_at <= now() - interval '1 minute'
            THEN 1 ELSE customer_email_quota.requests + 1 END,
          window_at = CASE WHEN customer_email_quota.window_at <= now() - interval '1 minute'
            THEN now() ELSE customer_email_quota.window_at END
        WHERE customer_email_quota.window_at <= now() - interval '1 minute' OR customer_email_quota.requests < 60
      `);
      if (!quota.rowCount) throw new HttpException('OTP_RATE_LIMIT', 429);
      const challenge = await client.query(`
        INSERT INTO customer_email_challenges (email_hash, browser_hash, code_hash, expires_at)
        VALUES ($1, $2, $3, now() + interval '5 minutes')
        ON CONFLICT (email_hash) DO UPDATE SET browser_hash = $2, code_hash = $3, issued_at = now(),
          expires_at = now() + interval '5 minutes', attempts = 0, delivered = false, used_at = NULL,
          window_count = CASE WHEN customer_email_challenges.window_at <= now() - interval '1 hour'
            THEN 1 ELSE customer_email_challenges.window_count + 1 END,
          window_at = CASE WHEN customer_email_challenges.window_at <= now() - interval '1 hour'
            THEN now() ELSE customer_email_challenges.window_at END
        WHERE customer_email_challenges.issued_at <= now() - interval '1 minute'
          AND (customer_email_challenges.window_at <= now() - interval '1 hour' OR customer_email_challenges.window_count < 6)
      `, [digest, tokenHash(token), proof(email, code)]);
      if (!challenge.rowCount) throw new HttpException('OTP_RESEND_LIMIT', 429);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
    try {
      const sent = await fetch('https://api.resend.com/emails', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [email], subject: 'Your bCarz sign-in code',
          text: `Your bCarz sign-in code is ${code}. It expires in five minutes. If you did not request it, you can ignore this message.` }),
      });
      if (!sent.ok) throw new Error('email rejected');
      await this.database.pool.query(`
        UPDATE customer_email_challenges SET delivered = true WHERE email_hash = $1 AND browser_hash = $2
      `, [digest, tokenHash(token)]);
    } catch {
      throw new ServiceUnavailableException('EMAIL_DELIVERY_UNAVAILABLE');
    }
    response.cookie(emailCookie, token, { httpOnly: true, sameSite: 'strict', secure: true,
      path: '/', maxAge: 300_000 });
    await this.database.pool.query(`
      DELETE FROM customer_email_challenges WHERE email_hash IN (
        SELECT email_hash FROM customer_email_challenges WHERE window_at <= now() - interval '1 day' LIMIT 50
      )
    `);
    return { sent: true };
  }

  @Post('email/verification')
  @Header('Cache-Control', 'no-store')
  async emailVerify(@Headers('origin') origin: string | undefined, @Headers('cookie') cookies: string | undefined,
    @Body() input: Input, @Res({ passthrough: true }) response: CookieResponse) {
    originRequired(origin);
    const { proof } = emailConfig();
    const email = emailAddress(input?.email);
    const token = readAuthCookie(cookies, emailCookie);
    if (!token || typeof input?.code !== 'string' || !/^\d{6}$/.test(input.code)) throw new UnauthorizedException('INVALID_OTP');
    const { rows } = await this.database.pool.query<{ used: boolean }>(`
      UPDATE customer_email_challenges SET attempts = attempts + 1,
        used_at = CASE WHEN code_hash = $3 THEN now() ELSE NULL END
      WHERE email_hash = $1 AND browser_hash = $2 AND delivered AND expires_at > now()
        AND used_at IS NULL AND attempts < 5
      RETURNING used_at IS NOT NULL AS used
    `, [tokenHash(email), tokenHash(token), proof(email, input.code)]);
    if (!rows[0]?.used) throw new UnauthorizedException('INVALID_OTP');
    return this.completeIdentity('email', email, cookies, response);
  }

  @Post('oauth/:provider/start')
  @Header('Cache-Control', 'no-store')
  async oauthStart(@Headers('origin') origin: string | undefined, @Param('provider') provider: string, @Body() input: Input,
    @Res({ passthrough: true }) response: CookieResponse) {
    originRequired(origin);
    if (provider !== 'google' && provider !== 'apple') throw new NotFoundException();
    const [state, browser, nonce, verifier] = Array.from({ length: 4 }, randomToken);
    const url = oauthUrl(provider, state, nonce, verifier);
    if (!url) throw new ServiceUnavailableException('OAUTH_UNAVAILABLE');
    await this.database.pool.query(`
      WITH expired AS (
        DELETE FROM customer_oauth_flows WHERE state_hash IN (
          SELECT state_hash FROM customer_oauth_flows WHERE expires_at < now() LIMIT 50
        )
      )
      INSERT INTO customer_oauth_flows (state_hash, browser_hash, provider, nonce, verifier, intent, expires_at)
      VALUES ($1, $2, $3, $4, $5, $6, now() + interval '10 minutes')
    `, [tokenHash(state), tokenHash(browser), provider, nonce, verifier, intent(input?.intent)]);
    response.cookie(oauthCookie, browser, { httpOnly: true, secure: true,
      sameSite: provider === 'apple' ? 'none' : 'lax', path: '/', maxAge: 600_000 });
    return { url };
  }

  @Get('oauth/google/callback')
  @Header('Cache-Control', 'no-store')
  googleCallback(@Headers('cookie') cookies: string | undefined, @Query() input: Input, @Res() response: RedirectResponse) {
    return this.callback('google', cookies, input, response);
  }

  @Post('oauth/apple/callback')
  @Header('Cache-Control', 'no-store')
  appleCallback(@Headers('cookie') cookies: string | undefined, @Body() input: Input, @Res() response: RedirectResponse) {
    return this.callback('apple', cookies, input, response);
  }

  @Get('identity/pending')
  @Header('Cache-Control', 'no-store')
  async pendingIdentity(@Headers('cookie') cookies: string | undefined) {
    const token = readAuthCookie(cookies, identityGrantCookie);
    if (!token || !authOrigin()) return { pending: false };
    const result = await this.database.pool.query(`
      SELECT 1 FROM customer_identity_grants WHERE token_hash = $1 AND expires_at > now()
    `, [tokenHash(token)]);
    return { pending: !!result.rowCount };
  }

  private async callback(provider: OAuthProvider, cookies: string | undefined, input: Input, response: RedirectResponse) {
    const origin = authOrigin();
    if (!origin) throw new NotFoundException();
    const redirect = new URL('/login', origin);
    try {
      const browser = readAuthCookie(cookies, oauthCookie);
      if (!browser || typeof input?.state !== 'string' || !/^[a-f0-9]{64}$/.test(input.state)) throw new Error('OAUTH_FAILED');
      const { rows: [flow] } = await this.database.pool.query<Flow>(`
        DELETE FROM customer_oauth_flows WHERE state_hash = $1 AND browser_hash = $2 AND provider = $3 AND expires_at > now()
        RETURNING nonce, verifier, intent
      `, [tokenHash(input.state), tokenHash(browser), provider]);
      if (!flow) throw new Error('OAUTH_FAILED');
      response.cookie(oauthCookie, '', { httpOnly: true, secure: true, sameSite: provider === 'apple' ? 'none' : 'lax',
        path: '/', maxAge: 0 });
      if (flow.intent) redirect.searchParams.set('for', flow.intent);
      if (typeof input.code !== 'string' || input.code.length > 2048 || !input.code) throw new Error('OAUTH_FAILED');
      const subject = await exchangeOAuthCode(provider, input.code, flow.nonce, flow.verifier);
      const result = await this.completeIdentity(provider, subject, cookies, response);
      if ('linkRequired' in result) redirect.searchParams.set('link', '1');
    } catch {
      redirect.searchParams.set('error', 'provider');
    }
    response.redirect(303, redirect.href);
  }

  private async completeIdentity(provider: OAuthProvider | 'email', subject: string, cookies: string | undefined, response: CookieResponse) {
    const token = randomToken();
    const previous = readAuthCookie(cookies, 'bcarz_session');
    const { rows: [customer] } = await this.database.pool.query<{ profile_required: boolean }>(`
      WITH customer AS (
        SELECT customer.id, customer.profile_required
        FROM customer_identities identity JOIN customers customer ON customer.id = identity.customer_id
        WHERE identity.provider = $1 AND identity.subject = $2 AND customer.verified_by = 'sms'
      ), revoked AS (
        DELETE FROM customer_sessions WHERE token_hash = $4 AND EXISTS (SELECT 1 FROM customer)
      ), session AS (
        INSERT INTO customer_sessions (token_hash, customer_id, expires_at, verified_by)
        SELECT $3, id, now() + interval '1 day', 'sms' FROM customer RETURNING customer_id
      )
      SELECT customer.profile_required FROM customer JOIN session ON session.customer_id = customer.id
    `, [provider, subject, tokenHash(token), previous ? tokenHash(previous) : null]);
    if (customer) {
      setCustomerSession(response, token, true);
      setIdentityGrant(response, '');
      return { verified: true, profileRequired: customer.profile_required };
    }
    const previousGrant = readAuthCookie(cookies, identityGrantCookie);
    await this.database.pool.query(`
      WITH expired AS (
        DELETE FROM customer_identity_grants WHERE token_hash = $4 OR token_hash IN (
          SELECT token_hash FROM customer_identity_grants WHERE expires_at < now() LIMIT 50
        )
      )
      INSERT INTO customer_identity_grants (token_hash, provider, subject, expires_at)
      VALUES ($1, $2, $3, now() + interval '10 minutes')
    `, [tokenHash(token), provider, subject, previousGrant ? tokenHash(previousGrant) : null]);
    setIdentityGrant(response, token);
    return { linkRequired: true };
  }
}
