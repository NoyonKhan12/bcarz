import type { Metadata } from 'next';
import { InformationPage } from '../information-page';

export const metadata: Metadata = { title: 'bCarz Offers', robots: { index: false, follow: true } };

export default function Page() {
  return <InformationPage section="campaign" />;
}
