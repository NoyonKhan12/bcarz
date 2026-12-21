import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { CustomerSession } from './auth-client';

export type ProfileDetails = { fullName: string | null; email: string | null; phone: string; language: 'en' | 'bn' };

export async function accountData<T = CustomerSession>(
  intent: 'account' | 'profile',
  resource: 'session' | 'profile' = 'session',
): Promise<T> {
  const token = (await cookies()).get('bcarz_session')?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) redirect('/login?for=' + intent);

  const origin = process.env.API_ORIGIN ?? 'http://127.0.0.1:4000';
  const response = await fetch(origin + '/v1/auth/' + resource, {
    headers: { Cookie: 'bcarz_session=' + token },
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 401) redirect('/login?for=' + intent);
  if (response.status === 403) redirect('/complete-profile');
  if (!response.ok) throw new Error('Account service unavailable');
  const account = await response.json();
  if (account.profileRequired) redirect('/complete-profile');
  return account as T;
}
