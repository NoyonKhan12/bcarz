import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'jose';
import { createHash } from 'node:crypto';

export type OAuthProvider = 'google' | 'apple';
const providerSettings = {
  google: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    keys: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
  },
  apple: {
    authorize: 'https://appleid.apple.com/auth/authorize',
    token: 'https://appleid.apple.com/auth/token',
    issuer: 'https://appleid.apple.com',
    keys: createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys')),
  },
};

export function authOrigin() {
  try {
    const configured = process.env.PUBLIC_ORIGIN;
    const url = new URL(configured ?? '');
    if (url.protocol === 'https:' && url.origin === configured && process.env.DEMO_CHECKOUT !== 'true') return url.origin;
  } catch { /* Invalid configuration leaves external sign-in disabled. */ }
}

function configFor(provider: OAuthProvider) {
  const origin = authOrigin();
  const clientId = provider === 'google' ? process.env.GOOGLE_CLIENT_ID : process.env.APPLE_CLIENT_ID;
  const googleSecret = process.env.GOOGLE_CLIENT_SECRET;
  const team = process.env.APPLE_TEAM_ID;
  const keyId = process.env.APPLE_KEY_ID;
  const key = process.env.APPLE_PRIVATE_KEY;
  const redirectUri = origin + '/api/v1/auth/oauth/' + provider + '/callback';
  if (!origin || !clientId) return;
  if (provider === 'google' && googleSecret) return { clientId, redirectUri, secret: async () => googleSecret };
  if (provider === 'apple' && team && keyId && key) return { clientId, redirectUri, secret: async () =>
    new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: keyId }).setIssuer(team)
      .setSubject(clientId).setAudience('https://appleid.apple.com').setIssuedAt().setExpirationTime('5m')
      .sign(await importPKCS8(key.replaceAll('\\n', '\n'), 'ES256')) };
}

export function oauthUrl(provider: OAuthProvider, state: string, nonce: string, verifier: string) {
  const config = configFor(provider);
  if (!config) return;
  const url = new URL(providerSettings[provider].authorize);
  url.search = new URLSearchParams({
    client_id: config.clientId, redirect_uri: config.redirectUri, response_type: 'code', state, nonce,
    ...(provider === 'google' ? {
      scope: 'openid',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    } : { response_mode: 'form_post' }),
  }).toString();
  return url.href;
}

export async function exchangeOAuthCode(provider: OAuthProvider, code: string, nonce: string, verifier: string) {
  const config = configFor(provider);
  if (!config) throw new Error('OAUTH_UNAVAILABLE');
  const settings = providerSettings[provider];
  const response = await fetch(settings.token, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
    body: new URLSearchParams({
      client_id: config.clientId, client_secret: await config.secret(), redirect_uri: config.redirectUri,
      grant_type: 'authorization_code', code, ...(provider === 'google' ? { code_verifier: verifier } : {}),
    }),
  });
  if (!response.ok) throw new Error('OAUTH_FAILED');
  const tokens = await response.json();
  if (typeof tokens?.id_token !== 'string') throw new Error('OAUTH_FAILED');
  const { payload } = await jwtVerify(tokens.id_token, settings.keys, {
    issuer: settings.issuer, audience: config.clientId, algorithms: ['RS256'],
    requiredClaims: ['iss', 'sub', 'aud', 'iat', 'exp', 'nonce'], maxTokenAge: '10m',
  });
  if (payload.nonce !== nonce || typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 255 ||
      (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== config.clientId)) {
    throw new Error('OAUTH_FAILED');
  }
  return payload.sub;
}
