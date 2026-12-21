'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError, bookingDraftKey } from './auth-client';
import type { CustomerSession } from './auth-client';
import { SiteHeader } from './site-header';

type Section = 'about-us' | 'contact-us' | 'campaign' | 'join-business';

const content = {
  'about-us': {
    en: { title: 'About bCarz', description: 'Book a car with a driver for airport pickups, city errands, and trips beyond Dhaka.' },
    bn: { title: 'bCarz সম্পর্কে', description: 'বিমানবন্দর, শহরের ভেতরে এবং ঢাকার বাইরে যাত্রার জন্য চালকসহ গাড়ি বুক করুন।' },
  },
  'contact-us': {
    en: { title: 'Contact Us', description: 'Need help with a trip? Send a message and include your booking ID if you have one.' },
    bn: { title: 'যোগাযোগ', description: 'ভ্রমণ নিয়ে সাহায্য চান? আমাদের বার্তা দিন। বুকিং আইডি থাকলে সেটিও লিখুন।' },
  },
  campaign: {
    en: { title: 'Campaign', description: 'Find current bCarz offers and explore popular ways to book a ride.' },
    bn: { title: 'ক্যাম্পেইন', description: 'bCarz-এর বর্তমান অফার দেখুন এবং জনপ্রিয় যাত্রার ধরন বেছে নিন।' },
  },
  'join-business': {
    en: { title: 'Join Business', description: 'Tell us about the rides your business needs, from client pickups to transport for your team.' },
    bn: { title: 'ব্যবসার জন্য যোগ দিন', description: 'ক্লায়েন্টকে নিয়ে আসা থেকে শুরু করে আপনার দলের যাতায়াতের ব্যবস্থা পর্যন্ত, আপনার ব্যবসার গাড়ির চাহিদা আমাদের জানান।' },
  },
} as const;

export function InformationPage({ section }: { section: Section }) {
  const [language, setLanguage] = useState<'en' | 'bn'>('en');
  const [session, setSession] = useState<CustomerSession | null>();
  const [sessionError, setSessionError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const t = (en: string, bn: string) => language === 'bn' ? bn : en;
  const copy = content[section][language];
  const business = section === 'join-business';
  const contact = section === 'contact-us';

  useEffect(() => {
    if (localStorage.getItem('bcarz-language') === 'bn') setLanguage('bn');
    const controller = new AbortController();
    api<CustomerSession>('auth/session', { signal: controller.signal }).then(value => {
      if (controller.signal.aborted) return;
      if (value.profileRequired) window.location.replace('/complete-profile');
      else setSession(value);
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) setSession(null);
      else setSessionError(true);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  async function signOut() {
    setSigningOut(true);
    setLogoutError(false);
    try {
      await api('auth/logout', { body: {} });
      sessionStorage.removeItem(bookingDraftKey);
      setSession(null);
    } catch {
      setLogoutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  const popular = [
    { trip: 'airport', title: t('Airport transfer', 'বিমানবন্দর ট্রান্সফার'), route: t('Rides to and from Dhaka airport', 'ঢাকা বিমানবন্দর থেকে বা বিমানবন্দরে যাত্রা') },
    { trip: 'city', title: t('City package', 'সিটি প্যাকেজ'), route: t('Travel around Dhaka', 'ঢাকার ভেতরে যাত্রা') },
    { trip: 'round-trip', title: t('Round trip', 'যাওয়া-আসা'), route: t('Book the outward and return legs together', 'যাওয়া ও ফেরার যাত্রা একসঙ্গে বুক করুন') },
  ];

  return <>
    <SiteHeader language={language} session={session} active={'/' + section} onSignOut={signOut} signingOut={signingOut}
      setLanguage={next => { setLanguage(next); localStorage.setItem('bcarz-language', next); }} />
    <main className="shell information-page">
      <section className="information-hero" aria-labelledby="info-title">
        <div>
          <h1 id="info-title">{copy.title}</h1>
          <p>{copy.description}</p>
          {section === 'about-us' && <a className="primary sign-in-link" href="/#booking">{t('Book a ride', 'গাড়ি বুক করুন')}</a>}
        </div>
      </section>
      {logoutError && <p className="message error" role="alert">{t('Could not sign out. Try again.', 'সাইন আউট করা যায়নি। আবার চেষ্টা করুন।')}</p>}
      {section === 'about-us' && <section className="information-section" aria-labelledby="ride-options-title">
        <h2 id="ride-options-title">{t('Choose the trip that fits your plans', 'আপনার পরিকল্পনার জন্য যাত্রা বেছে নিন')}</h2>
        <div className="information-grid">
          {popular.map(option => <a className="information-card information-link" key={option.trip} href={'/?trip=' + option.trip + '#booking'}>
            <h3>{option.title}</h3><p>{option.route}</p><span aria-hidden="true">→</span>
          </a>)}
        </div>
      </section>}
      {section === 'campaign' && <section className="information-section" aria-labelledby="campaign-title">
        <div className="information-card campaign-status">
          <h2 id="campaign-title">{t('Current offers', 'বর্তমান অফার')}</h2>
          <p>{t('There are no active campaigns right now.', 'এই মুহূর্তে কোনো ক্যাম্পেইন চলছে না।')}</p>
        </div>
        <div className="information-grid">
          {popular.map(option => <a className="information-card information-link" key={option.trip} href={'/?trip=' + option.trip + '#booking'}>
            <h3>{option.title}</h3><p>{option.route}</p><span aria-hidden="true">→</span>
          </a>)}
        </div>
      </section>}
      {(contact || business) && <div className="information-section information-split">
        <section className="information-card inquiry-card" aria-labelledby="inquiry-title">
          <h2 id="inquiry-title">{business ? t('Business inquiry', 'ব্যবসায়িক অনুরোধ') : t('Send a message', 'বার্তা পাঠান')}</h2>
          {session ? <InquiryForm language={language} business={business} />
            : sessionError ? <p role="alert">{t('Could not check sign-in. Reload the page and try again.', 'সাইন ইন যাচাই করা যায়নি। পেজটি রিলোড করে আবার চেষ্টা করুন।')}</p>
              : session === null ? <a className="primary sign-in-link" href={'/login?for=' + (business ? 'business' : 'contact')}>
                {t('Sign in to send your request', 'অনুরোধ পাঠাতে সাইন ইন করুন')}
              </a> : <p role="status">{t('Checking sign-in…', 'সাইন ইন যাচাই হচ্ছে…')}</p>}
        </section>
        <aside className="information-card information-help">
          <h2>{business ? t('What to include', 'যা জানাবেন') : t('Manage an existing ride', 'আগের যাত্রা দেখুন')}</h2>
          {business ? <p>{t('Share your usual routes, passenger counts, and whether the rides are one-off or recurring.',
            'আপনার নিয়মিত রুট, যাত্রী সংখ্যা এবং যাত্রাগুলো একবারের নাকি নিয়মিত, তা জানান।')}</p>
            : <p>{t('Look up your booking ID, trip details, and status in your account.', 'আপনার অ্যাকাউন্টে বুকিং আইডি, যাত্রার বিবরণ ও অবস্থা দেখুন।')}</p>}
          {contact && session && <a className="back-link" href="/my-bookings">{t('My bookings', 'আমার বুকিং')}</a>}
        </aside>
      </div>}
    </main>
  </>;
}

function InquiryForm({ language, business }: { language: 'en' | 'bn'; business: boolean }) {
  const [pending, setPending] = useState(false);
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const request = useRef<{ payload: string; key: string } | null>(null);
  const t = (en: string, bn: string) => language === 'bn' ? bn : en;

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const body = { kind: business ? 'business' : 'support', subject: fields.get('subject'),
      organization: business ? fields.get('organization') : undefined, message: fields.get('message') };
    const payload = JSON.stringify(body);
    if (request.current?.payload !== payload) request.current = { payload, key: crypto.randomUUID() };

    setPending(true);
    setError('');
    setReference('');
    try {
      const result = await api<{ id: string }>('customer-inquiries', { body: { ...body, requestKey: request.current.key } });
      setReference(result.id);
      request.current = null;
      form.reset();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        window.location.assign('/login?for=' + (business ? 'business' : 'contact'));
        return;
      }
      setError(failure instanceof Error ? failure.message : 'FAILED');
    } finally {
      setPending(false);
    }
  }

  return <>
    <form className="inquiry-form" onSubmit={send} aria-busy={pending}>
      {business && <label>{t('Organization', 'প্রতিষ্ঠান')}
        <input name="organization" autoComplete="organization" minLength={2} maxLength={120} required />
      </label>}
      <label>{t('Subject', 'বিষয়')}<input name="subject" minLength={2} maxLength={120} required /></label>
      <label>{t('Message', 'বার্তা')}
        <textarea name="message" minLength={10} maxLength={2000} rows={5} required />
      </label>
      <button className="primary" type="submit" disabled={pending}>{pending ? t('Sending…', 'পাঠানো হচ্ছে…') : t('Send request', 'অনুরোধ পাঠান')}</button>
    </form>
    {reference && <p className="message success" role="status">{t('Request received.', 'অনুরোধ গ্রহণ করা হয়েছে।')} <code>{reference}</code></p>}
    {error && <p className="message error" role="alert">
      {error === 'INQUIRY_RATE_LIMIT' ? t('Too many requests. Try again later.', 'অনেকগুলো অনুরোধ পাঠানো হয়েছে। পরে আবার চেষ্টা করুন।')
        : error === 'INVALID_INQUIRY' ? t('Enter a subject and a message of at least 10 characters.', 'একটি বিষয় এবং কমপক্ষে ১০ অক্ষরের বার্তা লিখুন।')
        : t('Could not send your request. Try again.', 'অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।')}
    </p>}
  </>;
}
