'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError } from '../auth-client';
import type { CustomerSession } from '../auth-client';
import { SiteHeader } from '../site-header';

export default function CompleteProfile() {
  const [bn, setBn] = useState(false);
  const [session, setSession] = useState<CustomerSession>();
  const [pending, setPending] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const t = (en: string, bangla: string) => bn ? bangla : en;

  useEffect(() => {
    const language = localStorage.getItem('bcarz-language') === 'bn' ? 'bn' : 'en';
    setBn(language === 'bn');
    document.documentElement.lang = language;
    const controller = new AbortController();
    api<CustomerSession>('auth/session', { signal: controller.signal }).then(customer => {
      if (controller.signal.aborted) return;
      if (customer.profileRequired) setSession(customer);
      else window.location.replace('/');
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) window.location.replace('/login');
      else setError('LOAD_FAILED');
    });
    return () => controller.abort();
  }, [retry]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || signingOut || !session) return;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    try {
      await api('auth/profile', { body: { fullName: fields.get('fullName'), email: fields.get('email'), language: bn ? 'bn' : 'en' } });
      window.location.replace('/');
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        window.location.replace('/login');
        return;
      }
      setError(failure instanceof Error ? failure.message : 'REQUEST_FAILED');
      setPending(false);
    }
  }

  async function signOut() {
    if (pending || signingOut) return;
    setSigningOut(true);
    setError('');
    try {
      await api('auth/logout', { body: {} });
      window.location.replace('/login');
    } catch {
      setSigningOut(false);
      setError('REQUEST_FAILED');
    }
  }

  return <>
    <SiteHeader language={bn ? 'bn' : 'en'} session={session} signingOut={signingOut} onSignOut={signOut}
      setLanguage={language => {
        setBn(language === 'bn');
        localStorage.setItem('bcarz-language', language);
        document.documentElement.lang = language;
      }} />
    <main className="login-page">
      <section className="login-card" aria-labelledby="profile-title">
        <h1 id="profile-title">{t('Complete your profile', 'আপনার প্রোফাইল সম্পূর্ণ করুন')}</h1>
        <p>{t('Add your name before you book your first ride.', 'প্রথম গাড়ি বুক করার আগে আপনার নাম যোগ করুন।')}</p>
        {!session && !error && <p role="status">{t('Checking your session…', 'সেশন যাচাই হচ্ছে…')}</p>}
        {session && <>
          <p className="profile-verified-phone">
            <span>{t('Verified mobile number', 'যাচাইকৃত মোবাইল নম্বর')}</span><strong>{session.phoneHint}</strong>
          </p>
          <form onSubmit={submit} aria-busy={pending}>
            <label>{t('Full name', 'পুরো নাম')}
              <input name="fullName" autoComplete="name" minLength={2} maxLength={100} required />
            </label>
            <label>{t('Email (optional)', 'ইমেইল (ঐচ্ছিক)')}
              <input name="email" type="email" autoComplete="email" maxLength={254} />
            </label>
            <button type="submit" className="primary" disabled={pending || signingOut}>
              {pending ? t('Please wait…', 'অপেক্ষা করুন…') : t('Save profile and continue', 'প্রোফাইল সংরক্ষণ করে এগিয়ে যান')}
            </button>
          </form>
        </>}
        {error && <p className="message error" role="alert">
          {error === 'INVALID_PROFILE_NAME' ? t('Enter your full name using at least two characters.', 'অন্তত দুইটি অক্ষর দিয়ে আপনার পুরো নাম লিখুন।')
            : error === 'INVALID_PROFILE_EMAIL' ? t('Enter a valid email or leave it blank.', 'সঠিক ইমেইল লিখুন অথবা খালি রাখুন।')
            : t('Could not continue. Please try again.', 'এগিয়ে যাওয়া যায়নি। আবার চেষ্টা করুন।')}
        </p>}
        {error === 'LOAD_FAILED' && <button type="button" className="language" onClick={() => {
          setError('');
          setRetry(value => value + 1);
        }}>{t('Try again', 'আবার চেষ্টা করুন')}</button>}
      </section>
    </main>
  </>;
}
