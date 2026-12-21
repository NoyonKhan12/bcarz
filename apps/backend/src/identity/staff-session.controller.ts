import {
  BadRequestException, Body, Controller, Get, Headers, HttpCode, Post, Res, UnauthorizedException,
} from '@nestjs/common';
import { Database } from '../database.js';
import { Staff } from './staff.js';
import { recordAudit, staffEmail, staffTokenFrom } from './staff-auth.js';
import type { CookieResponse } from './customer-session.js';
import { requireSameOrigin } from './same-origin.js';
import { confirmMfa, createMfaChallenge, disableMfa, enrollMfa, mfaStatus, verifyMfaChallenge } from './staff-mfa.js';

type Input = Record<string, unknown>;

function sessionCookie(response: CookieResponse, origin: string | undefined, token: string) {
  response.cookie('bcarz_staff_session', token, {
    httpOnly: true, sameSite: 'strict', secure: origin?.startsWith('https:'), path: '/', maxAge: 43_200_000,
  });
}

@Controller('ops/auth')
export class OpsAuthController {
  constructor(private readonly database: Database, private readonly staffAuth: Staff) {}

  @Post('login')
  @HttpCode(200)
  async login(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input, @Res({ passthrough: true }) response: CookieResponse) {
    requireSameOrigin(origin);
    const email = staffEmail(input?.email);
    const password = typeof input?.password === 'string' ? input.password : '';
    const locked = await this.staffAuth.isLoginLocked(email);
    const staff = !locked && password ? await this.staffAuth.verifyCredentials(email, password) : null;
    if (!staff) {
      // Hold the response briefly so password checks cannot be timed or flooded cheaply.
      await new Promise(resolve => setTimeout(resolve, 400));
      if (!locked) await this.staffAuth.recordLoginFailure(email);
      throw new UnauthorizedException('INVALID_CREDENTIALS');
    }
    await this.staffAuth.clearLoginAttempts(email);
    if ((await mfaStatus(this.database.pool, staff.id)) === 'ACTIVE') {
      const challengeToken = await createMfaChallenge(this.database.pool, staff.id);
      return { mfaRequired: true, challengeToken };
    }
    await this.staffAuth.dropSession(staffTokenFrom(cookie));
    const token = await this.staffAuth.issueSession(staff.id);
    await recordAudit(this.database.pool, staff, 'staff.signed_in', 'staff_user', staff.id);
    sessionCookie(response, origin, token);
    return { email: staff.email, fullName: staff.fullName, role: staff.role };
  }

  @Post('mfa/verification')
  @HttpCode(200)
  async mfaVerification(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input, @Res({ passthrough: true }) response: CookieResponse) {
    requireSameOrigin(origin);
    const challengeToken = input?.challengeToken;
    const code = input?.code;
    if (typeof challengeToken !== 'string' || typeof code !== 'string') throw new BadRequestException('INVALID_MFA_INPUT');
    const staffId = await verifyMfaChallenge(this.database.pool, challengeToken, code);
    if (!staffId) throw new UnauthorizedException('INVALID_MFA_CODE');
    const { rows: [staff] } = await this.database.pool.query<{ id: string; email: string; fullName: string; role: 'ADMIN' | 'STAFF' }>(
      'SELECT id, email, full_name AS "fullName", role FROM staff_users WHERE id = $1 AND enabled', [staffId],
    );
    if (!staff) throw new UnauthorizedException();
    await this.staffAuth.dropSession(staffTokenFrom(cookie));
    const token = await this.staffAuth.issueSession(staff.id);
    await recordAudit(this.database.pool, staff, 'staff.signed_in', 'staff_user', staff.id);
    sessionCookie(response, origin, token);
    return { email: staff.email, fullName: staff.fullName, role: staff.role };
  }

  @Get('session')
  async session(@Headers('cookie') cookie: string | undefined) {
    const staff = await this.staffAuth.authenticate(cookie);
    return { ...staff, mfaStatus: await mfaStatus(this.database.pool, staff.id) };
  }

  @Post('logout')
  async logout(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Res({ passthrough: true }) response: CookieResponse) {
    requireSameOrigin(origin);
    await this.staffAuth.dropSession(staffTokenFrom(cookie));
    response.cookie('bcarz_staff_session', '', {
      httpOnly: true, sameSite: 'strict', secure: origin?.startsWith('https:'), path: '/', maxAge: 0,
    });
    return { signedOut: true };
  }

  @Post('mfa/enroll')
  async mfaEnroll(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined) {
    requireSameOrigin(origin);
    const staff = await this.staffAuth.authenticate(cookie);
    return enrollMfa(this.database.pool, staff.id, staff.email);
  }

  @Post('mfa/confirm')
  async mfaConfirm(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined,
    @Body() input: Input) {
    requireSameOrigin(origin);
    const staff = await this.staffAuth.authenticate(cookie);
    const code = input?.code;
    if (typeof code !== 'string') throw new BadRequestException('INVALID_MFA_INPUT');
    const confirmed = await confirmMfa(this.database.pool, staff.id, code);
    if (!confirmed) throw new BadRequestException('INVALID_MFA_CODE');
    await recordAudit(this.database.pool, staff, 'staff.mfa_enabled', 'staff_user', staff.id,
      { before: { mfaEnabled: false }, after: { mfaEnabled: true } });
    return { confirmed: true };
  }

  @Post('mfa/disable')
  async mfaDisable(@Headers('origin') origin: string | undefined, @Headers('cookie') cookie: string | undefined) {
    requireSameOrigin(origin);
    const staff = await this.staffAuth.authenticate(cookie);
    await disableMfa(this.database.pool, staff.id);
    await recordAudit(this.database.pool, staff, 'staff.mfa_disabled', 'staff_user', staff.id,
      { before: { mfaEnabled: true }, after: { mfaEnabled: false } });
    return { disabled: true };
  }
}
