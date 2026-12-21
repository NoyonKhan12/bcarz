'use client';

import { useEffect, useState } from 'react';
import { api, ApiError } from '../auth-client';
import { BookingId } from '../booking-id';

type Result = { booking_code: string; status: string; payment_review: boolean; paid_paisa: string | null };

export function PaymentResult({ id }: { id?: string }) {
  const [language, setLanguage] = useState<'en' | 'bn'>('en');
  const [result, setResult] = useState<Result>();
  const [state, setState] = useState(id ? 'checking' : 'unknown');
  const [attempt, setAttempt] = useState(0);
  const t = (en: string, bn: string) => language === 'bn' ? bn : en;

  useEffect(() => {
    if (localStorage.getItem('bcarz-language') === 'bn') setLanguage('bn');
  }, []);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = Date.now() + 45000;

    async function check() {
      try {
        const booking = await api<Result>('bookings/' + id, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(7000)]),
        });
        if (controller.signal.aborted) return;
        setResult(booking);
        if (booking.payment_review) setState('review');
        else if (booking.paid_paisa) setState('paid');
        else if (Date.now() < deadline) timer = setTimeout(check, 4000);
        else setState('unverified');
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) setState('sign-in');
        else if (error instanceof ApiError && error.status === 404) setState('unknown');
        else if (Date.now() < deadline) timer = setTimeout(check, 4000);
        else setState('unverified');
      }
    }

    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, attempt]);

  return <main className="shell account-page payment-return-page" lang={language}>
    <section className="account-page-card" aria-labelledby="payment-return-heading">
      <h1 id="payment-return-heading">{t('Payment status', 'পেমেন্টের অবস্থা')}</h1>
      {result && <BookingId id={result.booking_code} language={language} />}
      <p role="status">
        {state === 'checking' ? t('Checking your payment with the provider…', 'পেমেন্ট যাচাই করা হচ্ছে…')
          : state === 'paid' ? t('Your advance payment was verified.', 'আপনার অগ্রিম পেমেন্ট যাচাই হয়েছে।')
          : state === 'review' ? t('Your payment needs review. Please do not pay again. Contact support with your Booking ID.', 'পেমেন্ট পর্যালোচনায় আছে। আবার পরিশোধ করবেন না। বুকিং আইডি দিয়ে সহায়তায় যোগাযোগ করুন।')
          : state === 'sign-in' ? t('Sign in to see the verified status in My Bookings.', 'যাচাইকৃত অবস্থা দেখতে সাইন ইন করে আমার বুকিং দেখুন।')
          : state === 'unverified' ? t('Payment has not been verified yet. If you were charged, check again before trying to pay.', 'পেমেন্ট এখনও যাচাই হয়নি। টাকা কাটা হয়ে থাকলে আবার পরিশোধের আগে অবস্থা দেখুন।')
          : t('Open My Bookings to check the status of your trip.', 'যাত্রার অবস্থা দেখতে আমার বুকিং খুলুন।')}
      </p>
      <div className="payment-return-actions">
        <a className="primary sign-in-link" href="/my-bookings">{t('My Bookings', 'আমার বুকিং')}</a>
        {state === 'unverified' && <button className="language" type="button" onClick={() => {
          setState('checking');
          setAttempt(value => value + 1);
        }}>{t('Check again', 'আবার যাচাই করুন')}</button>}
        {(state === 'review' || state === 'unverified') && <a className="back-link" href="/contact-us">{t('Contact support', 'সহায়তা')}</a>}
      </div>
    </section>
  </main>;
}
