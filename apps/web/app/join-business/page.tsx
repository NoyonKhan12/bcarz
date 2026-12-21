import type { Metadata } from 'next';
import { InformationPage } from '../information-page';

export const metadata: Metadata = {
  title: 'Business Car Rental and Staff Transport in Dhaka',
  description: 'Arrange chauffeur-driven business transport with bCarz for client pickups, team travel, airport transfers, and recurring rides in Dhaka.',
  alternates: { canonical: '/join-business' },
};

export default function Page() {
  return <InformationPage section="join-business" />;
}
