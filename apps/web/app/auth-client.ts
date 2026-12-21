export type CustomerSession = { verified: true; demo: boolean; onlinePayments: boolean; phoneHint: string; profileRequired: boolean; fullName: string | null; language: 'en' | 'bn' };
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
