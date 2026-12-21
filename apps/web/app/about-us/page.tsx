import type { Metadata } from 'next';
import { InformationPage } from '../information-page';

export const metadata: Metadata = {
  title: 'About bCarz Chauffeur-Driven Car Rental in Dhaka',
  description: 'Learn about bCarz and book a driver-led car for Dhaka city travel, airport transfers, and journeys to destinations beyond the city.',
  alternates: { canonical: '/about-us' },
};

export default function Page() {
  return <InformationPage section="about-us" />;
}
