import { randomBytes } from 'node:crypto';
import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Database } from '../database.js';
import { logger } from '../logger.js';
import {
  absentHash, hashPassword, sessionTokenHash, staffEmail, staffTokenFrom,
  verifyPassword, type StaffIdentity,
} from './staff-auth.js';

@Injectable()
export class Staff {
  private readonly database: Database;

  constructor(database: Database) {
    this.database = database;
  }

  async onModuleInit() {
    const email = process.env.ADMIN_BOOTSTRAP_EMAIL;
    const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
    if (!email || !password) return;
    try {
      const existing = await this.database.pool.query('SELECT 1 FROM staff_users LIMIT 1');
      if (existing.rowCount) return;
      const hash = await hashPassword(password);
      await this.database.pool.query(
        `INSERT INTO staff_users (email, full_name, password_hash, role)
         VALUES ($1, $2, $3, 'ADMIN') ON CONFLICT (email) DO NOTHING`,
        [staffEmail(email), 'Operations administrator', hash],
      );
      logger.info('bootstrap staff administrator is ready');
    } catch (error) {
      logger.error({ error }, 'bootstrap staff administrator could not be created');
    }
  }

  async authenticate(cookie: string | undefined): Promise<StaffIdentity> {
    const token = staffTokenFrom(cookie);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new UnauthorizedException();
    const { rows } = await this.database.pool.query<StaffIdentity>(`
      SELECT staff.id, staff.email, staff.full_name AS "fullName", staff.role
      FROM staff_sessions session JOIN staff_users staff ON staff.id = session.staff_id
      WHERE session.token_hash = $1 AND session.expires_at > now() AND staff.enabled
    `, [sessionTokenHash(token)]);
    if (!rows[0]) throw new UnauthorizedException();
    return rows[0];
  }

  requireAdmin(staff: StaffIdentity) {
    if (staff.role !== 'ADMIN') throw new ForbiddenException('ADMIN_REQUIRED');
  }

  async issueSession(staffId: string): Promise<string> {
    const token = randomBytes(32).toString('hex');
    await this.database.pool.query(
      `INSERT INTO staff_sessions (token_hash, staff_id, expires_at)
       VALUES ($1, $2, now() + interval '12 hours')`,
      [sessionTokenHash(token), staffId],
    );
    return token;
  }

  async dropSession(token: string | undefined) {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return;
    await this.database.pool.query('DELETE FROM staff_sessions WHERE token_hash = $1', [sessionTokenHash(token)]);
  }

  async verifyCredentials(email: string, password: string): Promise<StaffIdentity | null> {
    const { rows } = await this.database.pool.query<{
      id: string; email: string; full_name: string; role: StaffIdentity['role']; password_hash: string; enabled: boolean;
    }>('SELECT id, email, full_name, role, password_hash, enabled FROM staff_users WHERE email = $1', [email]);
    const user = rows[0];
    // Run the key derivation even without a match so response timing does not reveal accounts.
    const valid = await verifyPassword(password, user?.password_hash ?? absentHash);
    if (!user || !user.enabled || !valid) return null;
    return { id: user.id, email: user.email, fullName: user.full_name, role: user.role };
  }

  /** Returns true while this email is locked out from login attempts. */
  async isLoginLocked(email: string): Promise<boolean> {
    const { rows } = await this.database.pool.query(
      'SELECT 1 FROM staff_login_attempts WHERE email = $1 AND locked_until > now()', [email],
    );
    return !!rows[0];
  }

  /**
   * Records a failed login attempt, locking the account for an exponentially growing window
   * (starting at the 5th consecutive failure, doubling up to a 60-minute cap) once reached.
   */
  async recordLoginFailure(email: string): Promise<void> {
    await this.database.pool.query(`
      INSERT INTO staff_login_attempts (email, failed_count, locked_until, updated_at)
      VALUES ($1, 1, NULL, now())
      ON CONFLICT (email) DO UPDATE SET
        failed_count = staff_login_attempts.failed_count + 1,
        locked_until = CASE WHEN staff_login_attempts.failed_count + 1 >= 5
          THEN now() + (least(power(2, staff_login_attempts.failed_count + 1 - 5), 60) * interval '1 minute')
          ELSE NULL END,
        updated_at = now()
    `, [email]);
  }

  async clearLoginAttempts(email: string): Promise<void> {
    await this.database.pool.query('DELETE FROM staff_login_attempts WHERE email = $1', [email]);
  }
}
