import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export type DriverSession = { name: string; phone: string };

async function driverFetch(path: string): Promise<Response> {
  const token = (await cookies()).get('bcarz_driver_session')?.value;
  const origin = process.env.API_ORIGIN ?? 'http://127.0.0.1:4000';
  return fetch(origin + '/v1/driver/' + path, {
    headers: token ? { Cookie: 'bcarz_driver_session=' + token } : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
}

export async function driverSession(): Promise<DriverSession> {
  const response = await driverFetch('auth/session');
  if (response.status === 401) redirect('/driver/login');
  if (!response.ok) throw new Error('Driver service unavailable');
  return response.json();
}

export async function driverGet<T>(path: string): Promise<T> {
  const response = await driverFetch(path);
  if (response.status === 401) redirect('/driver/login');
  if (!response.ok) throw new Error('Driver request failed');
  return response.json() as Promise<T>;
}
