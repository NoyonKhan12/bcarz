import type { Metadata } from 'next';
import { AccountScreen } from '../../account-screen';
import { accountData } from '../../account-server';
import type { ProfileDetails } from '../../account-server';

export const metadata: Metadata = { title: 'Profile details | bCarz' };

export default async function ProfilePage() {
  const session = await accountData('profile');
  const profile = await accountData<ProfileDetails>('profile', 'profile');
  return <AccountScreen section="profile" session={session} profile={profile} />;
}
