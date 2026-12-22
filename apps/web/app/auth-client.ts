import type { operations } from './api-types.js';

// Derived from the checked-in OpenAPI contract (contracts/openapi.json) instead of hand-written,
// so it can't silently drift from what GET /v1/auth/session actually returns. See contracts/README.md
// for why most other endpoints' bodies aren't typed from the contract yet.
export type CustomerSession = operations['CustomerAccountController_session']['responses'][200]['content']['application/json'];

export const bookingDraftKey = 'bcarz-booking-draft';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, options?: { body?: object; method?: 'PATCH' | 'DELETE'; signal?: AbortSignal }): Promise<T> {
  const body = options?.body;
  const response = await fetch('/api/v1/' + path, {
    method: options?.method ?? (body ? 'POST' : 'GET'),
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: options?.signal ?? AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const details = await response.json().catch(() => null);
    throw new ApiError(response.status, typeof details?.message === 'string' ? details.message : 'REQUEST_FAILED');
  }
  return response.json();
}
