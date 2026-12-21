'use client';

import { useState } from 'react';
import { api, ApiError } from './auth-client';

type PaymentMethod = { id: string; label: string; category: 'wallet' | 'card' | 'bank' };
type PaymentSession = { checkoutUrl: string; methods?: PaymentMethod[] };

export function PaymentAction({ bookingId, enabled, amount, language }: {
  bookingId: string; enabled: boolean; amount: string; language: 'en' | 'bn';
}) {
  const [busy, setBusy] = useState(false);
  const [emailRequired, setEmailRequired] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [selected, setSelected] = useState('hosted');
  const t = (en: string, bn: string) => language === 'bn' ? bn : en;

  async function pay(method?: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { checkoutUrl, methods: available } = await api<PaymentSession>('bookings/' + bookingId + '/payment-attempts',
        { body: { ...(emailRequired ? { email } : {}), method } });
      if (!method && available?.length) {
        setMethods(available);
        setBusy(false);
      } else {
        window.location.assign(checkoutUrl);
      }
    } catch (failure) {
      const code = failure instanceof ApiError
        ? failure.status === 401 ? 'SIGN_IN_REQUIRED' : failure.message
        : 'PAYMENT_GATEWAY_UNAVAILABLE';
      if (code === 'PAYMENT_EMAIL_REQUIRED') setEmailRequired(true);
      if (code === 'PAYMENT_METHOD_UNAVAILABLE') setSelected('hosted');
      setError(code);
      setBusy(false);
    }
  }

  const fallback = !enabled || ['PAYMENT_UNAVAILABLE', 'PAYMENT_GATEWAY_UNAVAILABLE', 'PAYMENT_NOT_REQUIRED'].includes(error);
  return <div className="payment-action" aria-busy={busy}>
    {enabled && !['BOOKING_NOT_PAYABLE', 'PAYMENT_UNDER_REVIEW', 'PAYMENT_NOT_REQUIRED', 'SIGN_IN_REQUIRED'].includes(error) &&
      <form onSubmit={event => { event.preventDefault(); void pay(methods.length ? selected : undefined); }}>
        {emailRequired && !methods.length && <label>{t('Email for the payment receipt', 'পেমেন্ট রসিদের ইমেইল')}
          <input type="email" autoComplete="email" maxLength={50} value={email} required
            autoFocus onChange={event => setEmail(event.target.value)} />
        </label>}
        {methods.length > 0 && <fieldset className="payment-methods" disabled={busy}>
          <legend>{t('Payment method', 'পেমেন্ট পদ্ধতি')}</legend>
          <div className="payment-method-options">
            {methods.map(method => <label className="payment-method-option" key={method.id}>
              <input type="radio" name={bookingId + '-payment-method'} value={method.id}
                checked={selected === method.id} onChange={() => setSelected(method.id)} />
              <span><strong>{method.label}</strong><small>{method.category === 'wallet' ? t('Mobile wallet', 'মোবাইল ওয়ালেট')
                : method.category === 'card' ? t('Card', 'কার্ড') : t('Internet banking', 'ইন্টারনেট ব্যাংকিং')}</small></span>
            </label>)}
            <label className="payment-method-option">
              <input type="radio" name={bookingId + '-payment-method'} value="hosted"
                checked={selected === 'hosted'} onChange={() => setSelected('hosted')} />
              <span><strong>{t('All payment methods', 'সব পেমেন্ট পদ্ধতি')}</strong><small>SSLCOMMERZ</small></span>
            </label>
          </div>
        </fieldset>}
        <button type="submit" className="primary" disabled={busy}>
          {busy ? t('Opening checkout…', 'চেকআউট খোলা হচ্ছে…') : methods.length
            ? t('Pay ' + amount, amount + ' পরিশোধ করুন') : t('Choose payment method', 'পেমেন্ট পদ্ধতি বেছে নিন')}
        </button>
        <p>{t('Payment is handled securely by SSLCOMMERZ.', 'নিরাপদ পেমেন্ট পরিচালনা করে SSLCOMMERZ।')}</p>
      </form>}
    {error === 'PAYMENT_STARTING' && <p role="status">{t('Your checkout is being prepared. Try again in a few seconds.', 'চেকআউট প্রস্তুত হচ্ছে। কয়েক সেকেন্ড পরে আবার চেষ্টা করুন।')}</p>}
    {error === 'BOOKING_NOT_PAYABLE' && <p role="status">{t('This reservation can no longer accept payment. Open My Bookings to check its status.', 'এই বুকিংয়ে আর পেমেন্ট নেওয়া যাবে না। অবস্থা জানতে আমার বুকিং দেখুন।')}</p>}
    {error === 'PAYMENT_UNDER_REVIEW' && <p role="status">{t('Your payment is under review. Please do not pay again.', 'আপনার পেমেন্ট পর্যালোচনায় আছে। অনুগ্রহ করে আবার পেমেন্ট করবেন না।')}</p>}
    {error === 'PAYMENT_METHOD_UNAVAILABLE' && <p role="status">{t('This method is unavailable. Try All payment methods.', 'এই পদ্ধতিটি উপলভ্য নয়। সব পেমেন্ট পদ্ধতি থেকে বেছে নিন।')}</p>}
    {error === 'SIGN_IN_REQUIRED' && <a href="/login?for=account" className="back-link">{t('Sign in again to continue.', 'চালিয়ে যেতে আবার সাইন ইন করুন।')}</a>}
    {error && !fallback && !['PAYMENT_STARTING', 'BOOKING_NOT_PAYABLE', 'PAYMENT_UNDER_REVIEW', 'SIGN_IN_REQUIRED', 'PAYMENT_EMAIL_REQUIRED', 'PAYMENT_METHOD_UNAVAILABLE'].includes(error) &&
      <p role="alert">{t('Checkout could not open. Please try again.', 'চেকআউট খোলা যায়নি। আবার চেষ্টা করুন।')}</p>}
    {fallback && <div className="payment-notice" role="status">
      <p>{error === 'PAYMENT_NOT_REQUIRED' ? t('No online advance is required for this trip.', 'এই যাত্রায় অনলাইনে অগ্রিম দিতে হবে না।')
        : t('Online payment is currently unavailable. Your booking stays visible in My Bookings.', 'অনলাইন পেমেন্ট এখন উপলভ্য নয়। আমার বুকিংয়ে আপনার বুকিংটি দেখতে পাবেন।')}</p>
      <a className="back-link" href="/contact-us">{t('Contact booking support', 'বুকিং সহায়তা')}</a>
    </div>}
  </div>;
}
