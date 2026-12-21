import { createHash } from 'node:crypto';

export type CookieResponse = { cookie(name: string, value: string, options: object): void };
export const identityGrantCookie = '__Host-bcarz_identity_grant';
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export function readAuthCookie(cookies: string | undefined, name: string) {
  const prefix = name + '=';
  const token = cookies?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix))?.slice(prefix.length);
  return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined;
}

export function setCustomerSession(response: CookieResponse, token: string, secure: boolean) {
  response.cookie('bcarz_session', token, { httpOnly: true, sameSite: 'strict', secure, path: '/', maxAge: 86_400_000 });
}

export function setIdentityGrant(response: CookieResponse, token: string) {
  response.cookie(identityGrantCookie, token, { httpOnly: true, sameSite: 'strict', secure: true,
    path: '/', maxAge: token ? 600_000 : 0 });
}
