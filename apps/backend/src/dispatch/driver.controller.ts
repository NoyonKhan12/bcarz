import { createHmac, randomBytes, randomInt } from 'node:crypto';
import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Header, Headers,
  HttpException, NotFoundException, Param, Post, Res, UnauthorizedException,
} from '@nestjs/common';
import { Database } from '../database.js';
import { normalizePhone } from '../domain.js';
import { verifyPhone } from '../identity/phone-verification.js';
import { requireSameOrigin } from '../identity/same-origin.js';
import type { CookieResponse } from '../identity/customer-session.js';
import { DriverIdentity } from './driver-identity.js';
import { acceptAssignment, declineAssignment, driverJobs, recordTripEvent } from './assignment.js';

type Input = Record<string, unknown>;

const otpKey = randomBytes(32);
const otpHash = (phone: string, code: string) => createHmac('sha256', otpKey).update(phone + ':' + code).digest('hex');
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const eventTypes = ['ARRIVED', 'STARTED', 'ENDED', 'INCIDENT'];
const severities = ['LOW', 'MEDIUM', 'HIGH'];

function demoEnabled() {
  const origin = process.env.PUBLIC_ORIGIN;
  return process.env.DEMO_CHECKOUT === 'true' && !!origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

function phoneFrom(input: Input | undefined) {
  if (typeof input?.phone !== 'string' || input.phone.length > 32) throw new BadRequestException('INVALID_PHONE');
  try { return normalizePhone(input.phone); }
  catch { throw new BadRequestException('INVALID_PHONE'); }
}

@Controller('driver')
export class DriverController {
  constructor(private readonly database: Database, private readonly identity: DriverIdentity) {}

  @Post('auth/challenges')
  @Header('Cache-Control', 'no-store')
  async challenge(@Headers('origin') origin: string | undefined, @Body() input: Input) {
    requireSameOrigin(origin);
    const phone = phoneFrom(input);
    const { rows: [driver] } = await this.database.pool.query('SELECT 1 FROM driver_profiles WHERE phone = $1', [phone]);
    if (!driver) throw new NotFoundException('DRIVER_NOT_FOUND');
    const demo = demoEnabled();
    if (!demo && !origin?.startsWith('https:')) throw new ForbiddenException('HTTPS_REQUIRED');
    const code = demo ? '123456' : String(randomInt(100000, 1000000));
    const result = await this.database.pool.query(`
      INSERT INTO driver_phone_challenges (phone, code_hash, expires_at) VALUES ($1, $2, now() + interval '5 minutes')
      ON CONFLICT (phone) DO UPDATE
      SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, issued_at = now(), attempts = 0, used_at = NULL, provider_sid = NULL
      WHERE driver_phone_challenges.issued_at <= now() - interval '1 minute'
      RETURNING phone
    `, [phone, otpHash(phone, code)]);
    if (!result.rowCount) throw new HttpException('OTP_RESEND_LIMIT', 429);
    if (demo) return { demoCode: code };
    const verification = await verifyPhone('Verifications', { To: phone, Channel: 'sms' });
    if (verification.status !== 'pending' || verification.to !== phone) throw new UnauthorizedException('OTP_NOT_SENT');
    await this.database.pool.query(
      'UPDATE driver_phone_challenges SET provider_sid = $3 WHERE phone = $1 AND code_hash = $2',
      [phone, otpHash(phone, code), verification.sid],
    );
    return { sent: true };
  }

  @Post('auth/verification')
  @Header('Cache-Control', 'no-store')
  async verify(@Headers('origin') origin: string | undefined, @Body() input: Input, @Res({ passthrough: true }) response: CookieResponse) {
    requireSameOrigin(origin);
    const phone = phoneFrom(input);
    const demo = demoEnabled();
    if (!demo && !origin?.startsWith('https:')) throw new ForbiddenException('HTTPS_REQUIRED');
    if (typeof input.code !== 'string' || !/^\d{6}$/.test(input.code)) throw new BadRequestException('INVALID_OTP');
    let providerSid: string | null = null;
    if (!demo) {
      const attempt = await this.database.pool.query<{ provider_sid: string }>(`
        UPDATE driver_phone_challenges SET attempts = attempts + 1
        WHERE phone = $1 AND used_at IS NULL AND expires_at > now() AND attempts < 5 AND provider_sid IS NOT NULL
        RETURNING provider_sid
      `, [phone]);
      providerSid = attempt.rows[0]?.provider_sid ?? null;
      if (!providerSid) throw new UnauthorizedException('INVALID_OTP');
      const verification = await verifyPhone('VerificationCheck', { VerificationSid: providerSid, Code: input.code });
      if (verification.status !== 'approved' || verification.sid !== providerSid || verification.to !== phone) {
        throw new UnauthorizedException('INVALID_OTP');
      }
    }
    const { rows: [used] } = await this.database.pool.query<{ used: boolean }>(`
      UPDATE driver_phone_challenges SET attempts = attempts + CASE WHEN $3::text IS NULL THEN 1 ELSE 0 END,
        used_at = CASE WHEN ($3::text IS NULL AND code_hash = $2) OR provider_sid = $3 THEN now() ELSE NULL END
      WHERE phone = $1 AND used_at IS NULL AND expires_at > now()
        AND (($3::text IS NULL AND provider_sid IS NULL AND attempts < 5) OR provider_sid = $3)
      RETURNING used_at IS NOT NULL AS used
    `, [phone, otpHash(phone, input.code), providerSid]);
    if (!used?.used) throw new UnauthorizedException('INVALID_OTP');
    const { rows: [driver] } = await this.database.pool.query<{ resource_id: string }>(
      'SELECT resource_id FROM driver_profiles WHERE phone = $1', [phone],
    );
    if (!driver) throw new UnauthorizedException('DRIVER_NOT_FOUND');
    const token = await this.identity.issueSession(driver.resource_id);
    response.cookie('bcarz_driver_session', token, {
      httpOnly: true, sameSite: 'strict', secure: origin?.startsWith('https:'), path: '/', maxAge: 86_400_000,
    });
    return { verified: true };
  }

  @Get('auth/session')
  @Header('Cache-Control', 'no-store')
  async session(@Headers('cookie') cookie: string | undefined) {
    const driver = await this.identity.authenticatedDriver(cookie);
    return { name: driver.name, phone: driver.phone };
  }

  @Post('auth/logout')
  @Header('Cache-Control', 'no-store')
  async logout(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Res({ passthrough: true }) response: CookieResponse) {
    requireSameOrigin(origin);
    await this.identity.dropSession(this.identity.sessionToken(cookie));
    response.cookie('bcarz_driver_session', '', { httpOnly: true, sameSite: 'strict', secure: origin?.startsWith('https:'), path: '/', maxAge: 0 });
    return { signedOut: true };
  }

  @Get('jobs')
  @Header('Cache-Control', 'no-store')
  async jobs(@Headers('cookie') cookie: string | undefined) {
    const driver = await this.identity.authenticatedDriver(cookie);
    return driverJobs(this.database.pool, driver.resourceId);
  }

  @Post('jobs/:id/events')
  async submitEvent(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Param('id') id: string, @Body() input: Input) {
    requireSameOrigin(origin);
    const driver = await this.identity.authenticatedDriver(cookie);
    if (!uuid.test(id)) throw new NotFoundException();
    const action = input?.action;
    try {
      if (action === 'ACCEPT') {
        await acceptAssignment(this.database.pool, driver.resourceId, id);
        return { accepted: true };
      }
      if (action === 'DECLINE') {
        await declineAssignment(this.database.pool, driver.resourceId, id);
        return { declined: true };
      }
      const clientEventId = input?.clientEventId;
      if (typeof action !== 'string' || !eventTypes.includes(action) ||
          typeof clientEventId !== 'string' || !uuid.test(clientEventId)) {
        throw new BadRequestException('INVALID_EVENT');
      }
      const odometer = input?.odometer;
      const severity = input?.severity;
      const notes = input?.notes;
      if (odometer !== undefined && (typeof odometer !== 'number' || !Number.isInteger(odometer) || odometer < 0)) {
        throw new BadRequestException('INVALID_EVENT');
      }
      if (severity !== undefined && (typeof severity !== 'string' || !severities.includes(severity))) {
        throw new BadRequestException('INVALID_EVENT');
      }
      if (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000)) throw new BadRequestException('INVALID_EVENT');
      await recordTripEvent(this.database.pool, driver.resourceId, id, {
        eventType: action as 'ARRIVED' | 'STARTED' | 'ENDED' | 'INCIDENT', clientEventId,
        odometer: odometer as number | undefined, notes: notes as string | undefined, severity: severity as 'LOW' | 'MEDIUM' | 'HIGH' | undefined,
      });
      return { recorded: true };
    } catch (error) {
      if (error instanceof Error && ['ASSIGNMENT_NOT_FOUND', 'NOT_ASSIGNED'].includes(error.message)) {
        throw new UnauthorizedException(error.message);
      }
      throw error;
    }
  }
}
