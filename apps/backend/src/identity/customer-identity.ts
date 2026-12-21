import { ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Database } from '../database.js';
import { readAuthCookie, tokenHash } from './customer-session.js';

export type AuthenticatedCustomer = {
  id: string; profile_required: boolean; full_name: string | null; phone_hint: string; phone: string; email: string | null;
  preferred_language: string;
};

/** Shared by every controller that needs to resolve the signed-in customer from their session cookie. */
@Injectable()
export class CustomerIdentity {
  constructor(private readonly database: Database) {}

  demoEnabled(): boolean {
    const origin = process.env.PUBLIC_ORIGIN;
    return process.env.DEMO_CHECKOUT === 'true' && !!origin &&
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  }

  requireDemo(): void {
    if (!this.demoEnabled()) throw new NotFoundException();
  }

  sessionToken(cookie: string | undefined): string | undefined {
    return readAuthCookie(cookie, 'bcarz_session');
  }

  async authenticatedCustomer(cookie: string | undefined): Promise<AuthenticatedCustomer> {
    const token = this.sessionToken(cookie);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new UnauthorizedException();
    const { rows } = await this.database.pool.query<AuthenticatedCustomer>(`
      SELECT customer.id, customer.profile_required, customer.full_name, customer.phone, customer.email,
        customer.preferred_language, '+880 •••• ' || right(customer.phone, 4) AS phone_hint
      FROM customer_sessions session
      JOIN customers customer ON customer.id = session.customer_id
      WHERE session.token_hash = $1 AND session.expires_at > now() AND session.verified_by = $2
    `, [tokenHash(token), this.demoEnabled() ? 'demo' : 'sms']);
    if (!rows[0]) throw new UnauthorizedException();
    return rows[0];
  }

  async customer(cookie: string | undefined): Promise<string> {
    const customer = await this.authenticatedCustomer(cookie);
    if (customer.profile_required) throw new ForbiddenException('PROFILE_REQUIRED');
    return customer.id;
  }
}
