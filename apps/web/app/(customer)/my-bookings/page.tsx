import type { Metadata } from 'next';
import { AccountScreen } from '../../account-screen';
import { accountData } from '../../account-server';

export const metadata: Metadata = { title: 'My bookings | bCarz' };

export default async function MyBookings() {
  const session = await accountData('account');
  return <AccountScreen section="bookings" session={session} />;
}
