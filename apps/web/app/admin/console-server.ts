import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export type ConsoleSession = { id: string; email: string; fullName: string; role: 'ADMIN' | 'STAFF' };

async function consoleFetch(path: string): Promise<Response> {
  const token = (await cookies()).get('bcarz_staff_session')?.value;
  const origin = process.env.API_ORIGIN ?? 'http://127.0.0.1:4000';
  return fetch(origin + '/v1/ops/' + path, {
    headers: token ? { Cookie: 'bcarz_staff_session=' + token } : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
}

export async function consoleSession(): Promise<ConsoleSession> {
  const response = await consoleFetch('auth/session');
  if (response.status === 401) redirect('/admin/login');
  if (!response.ok) throw new Error('Console service unavailable');
  return response.json();
}

export async function consoleGet<T>(path: string): Promise<T> {
  const response = await consoleFetch(path);
  if (response.status === 401) redirect('/admin/login');
  if (response.status === 403) redirect('/admin');
  if (!response.ok) throw new Error('Console request failed');
  return response.json() as Promise<T>;
}
