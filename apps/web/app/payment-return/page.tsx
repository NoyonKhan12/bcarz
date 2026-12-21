import type { Metadata } from 'next';
import { PaymentResult } from './payment-result';

export const metadata: Metadata = { title: 'Payment status | bCarz', robots: { index: false, follow: false } };

export default async function PaymentReturnPage({ searchParams }: { searchParams: Promise<{ payment?: string }> }) {
  const { payment } = await searchParams;
  return <PaymentResult id={typeof payment === 'string' &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(payment) ? payment : undefined} />;
}
