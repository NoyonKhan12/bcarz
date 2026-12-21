import type { Metadata } from 'next';
import { InformationPage } from '../information-page';

export const metadata: Metadata = {
  title: 'Contact bCarz Booking Support',
  description: 'Get help with a bCarz car rental, airport transfer, or existing booking in Dhaka. Sign in to send a message to our support team.',
  alternates: { canonical: '/contact-us' },
};

export default function Page() {
  return <InformationPage section="contact-us" />;
}
