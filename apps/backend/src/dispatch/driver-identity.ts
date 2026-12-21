import { randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Database } from '../database.js';
import { readAuthCookie, tokenHash } from '../identity/customer-session.js';

export type AuthenticatedDriver = { resourceId: string; name: string; phone: string };

@Injectable()
export class DriverIdentity {
  constructor(private readonly database: Database) {}

  sessionToken(cookie: string | undefined): string | undefined {
    return readAuthCookie(cookie, 'bcarz_driver_session');
  }

  async authenticatedDriver(cookie: string | undefined): Promise<AuthenticatedDriver> {
    const token = this.sessionToken(cookie);
    if (!token) throw new UnauthorizedException();
    const { rows } = await this.database.pool.query<AuthenticatedDriver>(`
      SELECT driver.resource_id AS "resourceId", driver.name, driver.phone
      FROM driver_sessions session
      JOIN driver_profiles driver ON driver.resource_id = session.resource_id
      JOIN resources resource ON resource.id = driver.resource_id
      WHERE session.token_hash = $1 AND session.expires_at > now() AND resource.enabled
    `, [tokenHash(token)]);
    if (!rows[0]) throw new UnauthorizedException();
    return rows[0];
  }

  async issueSession(resourceId: string): Promise<string> {
    const token = randomBytes(32).toString('hex');
    await this.database.pool.query(
      "INSERT INTO driver_sessions (token_hash, resource_id, expires_at) VALUES ($1, $2, now() + interval '1 day')",
      [tokenHash(token), resourceId],
    );
    return token;
  }

  async dropSession(token: string | undefined): Promise<void> {
    if (!token) return;
    await this.database.pool.query('DELETE FROM driver_sessions WHERE token_hash = $1', [tokenHash(token)]);
  }
}
