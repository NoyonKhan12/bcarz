import { consoleGet } from '../../console-server';
import { SecurityPanel } from './security-panel';

export const metadata = { title: 'Security | bCarz console' };

type SessionWithMfa = { mfaStatus: 'NONE' | 'PENDING' | 'ACTIVE' };

export default async function SecurityPage() {
  const session = await consoleGet<SessionWithMfa>('auth/session');
  return <>
    <h1>Security</h1>
    <p className="console-note">Add a second factor to your own console account. An authenticator app
      (Google Authenticator, Microsoft Authenticator, 1Password, etc.) generates a new 6-digit code every 30 seconds.</p>
    <SecurityPanel initialStatus={session.mfaStatus} />
  </>;
}
