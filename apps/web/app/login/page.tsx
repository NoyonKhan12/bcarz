'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { SiteHeader } from '../site-header';
import { api } from '../auth-client';
import type { CustomerSession } from '../auth-client';

function signInIntent() {
  return new URLSearchParams(window.location.search).get('for');
}

function destination() {
  const intent = signInIntent();
  if (intent === 'booking') return '/#booking';
  if (intent === 'account') return '/my-bookings';
  if (intent === 'profile') return '/profile';
  if (intent === 'contact') return '/contact-us';
  if (intent === 'business') return '/join-business';
  return '/';
}

export default function Login() {
  const [bn, setBn] = useState(false);
  const [method, setMethod] = useState<'mobile' | 'email'>('mobile');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [linkMobile, setLinkMobile] = useState(false);
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [demo, setDemo] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const codeInput = useRef<HTMLInputElement>(null);
  const contactInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const language = localStorage.getItem('bcarz-language') === 'bn' ? 'bn' : 'en';
    setBn(language === 'bn');
    document.documentElement.lang = language;
    const controller = new AbortController();
    const query = new URLSearchParams(window.location.search);
    if (query.get('error') === 'provider') setError('OAUTH_FAILED');
    if (query.get('link') === '1') {
      api<{ pending: boolean }>('auth/identity/pending', { signal: controller.signal }).then(result => {
        if (!controller.signal.aborted) {
          setLinkMobile(result.pending);
          if (!result.pending) setError('IDENTITY_LINK_EXPIRED');
        }
      }).catch(() => {
        if (!controller.signal.aborted) setError('IDENTITY_LINK_EXPIRED');
      });
    }
    api<CustomerSession>('auth/session', { signal: controller.signal }).then(session => {
      if (!controller.signal.aborted) window.location.replace(session.profileRequired ? '/complete-profile' : destination());
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!sent || !resendAt) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (!remaining) window.clearInterval(timer);
    };
    const timer = window.setInterval(tick, 1000);
    tick();
    return () => window.clearInterval(timer);
  }, [resendAt, sent]);

  useEffect(() => {
    if (sent) codeInput.current?.focus();
  }, [sent]);

  const t = (en: string, bangla: string) => bn ? bangla : en;
  const seconds = secondsLeft.toLocaleString(bn ? 'bn-BD' : 'en-BD');
  const mobile = method === 'mobile';
  const contactLabel = mobile ? t('Mobile number', 'মোবাইল নম্বর') : t('Email address', 'ইমেইল ঠিকানা');

  async function request(verify: boolean) {
    if (pending) return;
    setPending(true);
    setError('');
    const path = mobile ? 'auth/phone/' : 'auth/email/';
    const contact = mobile ? { phone } : { email };
    try {
      if (!verify) {
        const result = await api<{ demoCode?: string }>(path + 'challenges', { body: contact });
        setDemo(result.demoCode ?? '');
        setCode('');
        startResendCooldown();
        setSent(true);
        if (sent) codeInput.current?.focus();
      } else {
        const verification = await api<{ profileRequired?: boolean; linkRequired?: boolean }>(path + 'verification', {
          body: { ...contact, link: mobile && linkMobile, code: code.replace(/[০-৯]/g, digit => String('০১২৩৪৫৬৭৮৯'.indexOf(digit))) },
        });
        if (verification.linkRequired) {
          setLinkMobile(true);
          setMethod('mobile');
          resetStep();
          window.requestAnimationFrame(() => contactInput.current?.focus());
          return;
        }
        window.location.replace(verification.profileRequired ? '/complete-profile' : destination());
      }
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'REQUEST_FAILED';
      setError(message);
      if (!verify && sent && (message === 'OTP_RESEND_LIMIT' || message === 'OTP_RATE_LIMIT')) {
        startResendCooldown();
      }
    } finally {
      setPending(false);
    }
  }

  async function startProvider(provider: 'google' | 'apple') {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const { url } = await api<{ url: string }>('auth/oauth/' + provider + '/start', { body: { intent: signInIntent() } });
      window.location.assign(url);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'OAUTH_FAILED');
      setPending(false);
    }
  }

  function startResendCooldown() {
    setSecondsLeft(60);
    setResendAt(Date.now() + 60_000);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sent && !mobile && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('INVALID_EMAIL');
      contactInput.current?.focus();
      return;
    }
    void request(sent);
  }

  function resetStep() {
    setSent(false);
    setCode('');
    setDemo('');
    setError('');
  }

  return <>
    <SiteHeader active="/login" language={bn ? 'bn' : 'en'} setLanguage={language => {
      setBn(language === 'bn');
      localStorage.setItem('bcarz-language', language);
      document.documentElement.lang = language;
    }} />
    <main className="sign-in-page" lang={bn ? 'bn' : 'en'}>
      <section className="sign-in-panel" aria-labelledby="login-title">
        <div className="sign-in-content">
          <h1 id="login-title">{sent
            ? mobile ? t('Check your phone', 'আপনার ফোন দেখুন') : t('Check your email', 'আপনার ইমেইল দেখুন')
            : linkMobile ? t('Verify your mobile number', 'মোবাইল নম্বর যাচাই করুন') : t('Sign in', 'সাইন ইন করুন')}</h1>
          <p id="sign-in-description">{sent
            ? <>{t('Enter the six-digit code sent to', 'এখানে পাঠানো ছয় সংখ্যার কোড দিন')} <strong><bdi>{mobile ? phone : email}</bdi></strong>.</>
            : linkMobile ? t('Verify your Bangladesh mobile number to link this sign-in method to your bCarz account.', 'এই সাইন-ইন পদ্ধতি bCarz অ্যাকাউন্টে যুক্ত করতে আপনার বাংলাদেশি মোবাইল নম্বর যাচাই করুন।')
            : t('Sign in to book a ride, manage your trips, and enjoy a smoother journey with bCarz.', 'bCarz-এ সাইন ইন করে রাইড বুক করুন, আপনার ট্রিপ পরিচালনা করুন, আর উপভোগ করুন আরও সহজ যাত্রা।')}</p>
          {!linkMobile && <div className="sign-in-tabs" role="tablist" aria-label={t('Sign-in method', 'সাইন ইনের পদ্ধতি')}>
            {(['mobile', 'email'] as const).map(option => <button key={option} type="button" role="tab"
              id={option + '-sign-in-tab'} aria-selected={method === option} aria-controls="sign-in-method"
              tabIndex={method === option ? 0 : -1} disabled={pending} onClick={() => {
                if (option === method) return;
                setMethod(option);
                resetStep();
              }} onKeyDown={event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const next = event.key === 'Home' ? 'mobile' : event.key === 'End' ? 'email' : option === 'mobile' ? 'email' : 'mobile';
                if (next !== option) {
                  setMethod(next);
                  resetStep();
                  document.getElementById(next + '-sign-in-tab')?.focus();
                }
              }}>{option === 'mobile' ? t('Mobile', 'মোবাইল') : t('Email', 'ইমেইল')}</button>)}
          </div>}
          <div id="sign-in-method" role={linkMobile ? undefined : 'tabpanel'}
            aria-labelledby={linkMobile ? undefined : method + '-sign-in-tab'}>
            <ol className="sign-in-steps" aria-label={t('Sign-in steps', 'সাইন ইনের ধাপ')}>
              <li aria-current={!sent ? 'step' : undefined} data-complete={sent}>{contactLabel}</li>
              <li aria-current={sent ? 'step' : undefined}>{t('Verify code', 'কোড যাচাই')}</li>
            </ol>
            <form onSubmit={submit} aria-busy={pending}>
              {sent ? <>
                <label>{t('Verification code', 'যাচাই কোড')}
                  <input className="sign-in-code" key="code" ref={codeInput} name="code" value={code}
                    onChange={event => setCode(event.target.value.replace(/[^0-9০-৯]/g, '').slice(0, 6))}
                    aria-describedby="sign-in-description" autoComplete="one-time-code" inputMode="numeric"
                    aria-invalid={error === 'INVALID_OTP' || undefined} readOnly={pending}
                    pattern="[0-9০-৯]{6}" placeholder="000000" required />
                </label>
                {demo && <p className="message">{t('Demo code', 'ডেমো কোড')} <strong>{demo}</strong></p>}
              </> : <label>{contactLabel}
                <input key={method} ref={contactInput} type={mobile ? 'tel' : 'email'} name={mobile ? 'phone' : 'email'}
                  value={mobile ? phone : email} onChange={event => (mobile
                    ? setPhone(event.target.value.replace(/\D/g, '').slice(0, 11))
                    : setEmail(event.target.value))}
                  aria-describedby="sign-in-description" aria-invalid={['INVALID_PHONE', 'INVALID_EMAIL'].includes(error) || undefined}
                  autoComplete={mobile ? 'tel' : 'email'} placeholder={mobile ? '01712 345678' : 'you@example.com'}
                  maxLength={mobile ? 11 : 254} inputMode={mobile ? 'numeric' : undefined}
                  pattern={mobile ? '01[3-9][0-9]{8}' : '[^@ ]+@[^@ ]+[.][^@ ]+'}
                  readOnly={pending} required />
              </label>}
              <button className="primary" disabled={pending} type="submit">
                {pending ? t('Please wait…', 'অপেক্ষা করুন…') : sent ? t('Verify and sign in', 'যাচাই করে সাইন ইন করুন') : t('Send code', 'কোড পাঠান')}
                {!pending && <span aria-hidden="true">→</span>}
              </button>
              {sent && <div className="sign-in-actions">
                <button className="text-button" disabled={pending} type="button" onClick={() => {
                  resetStep();
                  window.requestAnimationFrame(() => contactInput.current?.focus());
                }}>{mobile ? t('Change number', 'নম্বর বদলান') : t('Change email', 'ইমেইল বদলান')}</button>
                <button className="text-button" disabled={pending || secondsLeft > 0} type="button" onClick={() => request(false)}>
                  {secondsLeft > 0 ? t(`Resend in ${seconds}s`, `${seconds} সেকেন্ড পর আবার পাঠান`) : t('Resend code', 'আবার কোড পাঠান')}
                </button>
              </div>}
            </form>
            {error && <p className="message error" role="alert">{
              error === 'INVALID_OTP' ? t('That code is incorrect or expired.', 'কোডটি ভুল অথবা এর মেয়াদ শেষ।')
              : error === 'OTP_RESEND_LIMIT' || error === 'OTP_RATE_LIMIT' ? t('Wait a minute before requesting a new code.', 'নতুন কোড চাওয়ার আগে এক মিনিট অপেক্ষা করুন।')
              : error === 'INVALID_PHONE' ? t('Enter a valid Bangladesh mobile number.', 'সঠিক বাংলাদেশি মোবাইল নম্বর লিখুন।')
              : error === 'INVALID_EMAIL' ? t('Enter a valid email address.', 'সঠিক ইমেইল ঠিকানা লিখুন।')
              : error === 'EMAIL_DELIVERY_UNAVAILABLE' ? t('The email could not be sent. Try again later or sign in by mobile.', 'ইমেইল পাঠানো যায়নি। পরে চেষ্টা করুন বা মোবাইল দিয়ে সাইন ইন করুন।')
              : ['ALTERNATE_AUTH_UNAVAILABLE', 'EMAIL_AUTH_UNAVAILABLE', 'OAUTH_UNAVAILABLE'].includes(error) ? t('This sign-in method is unavailable. Use your mobile number.', 'এই পদ্ধতি এখন উপলভ্য নয়। মোবাইল নম্বর ব্যবহার করুন।')
              : error === 'OAUTH_FAILED' ? t('Sign-in with the provider did not complete. Try again.', 'এই পদ্ধতিতে সাইন ইন সম্পন্ন হয়নি। আবার চেষ্টা করুন।')
              : error === 'IDENTITY_LINK_EXPIRED' ? t('This sign-in request expired. Start again.', 'সাইন-ইন অনুরোধের মেয়াদ শেষ। আবার শুরু করুন।')
              : error === 'IDENTITY_ALREADY_LINKED' ? t('This sign-in method is already linked to another bCarz account.', 'এই সাইন-ইন পদ্ধতি অন্য একটি bCarz অ্যাকাউন্টে যুক্ত আছে।')
              : error === 'SMS_NOT_CONFIGURED' || error === 'SMS_UNAVAILABLE' || error === 'HTTPS_REQUIRED' ? t('SMS verification is currently unavailable.', 'এখন এসএমএস যাচাই করা যাচ্ছে না।')
              : t('Sign-in could not continue. Please try again.', 'সাইন ইন করা যায়নি। আবার চেষ্টা করুন।')
            }</p>}
          </div>
          {linkMobile ? <button className="text-button" type="button" disabled={pending} onClick={() => {
            setLinkMobile(false);
            resetStep();
            const url = new URL(window.location.href);
            url.searchParams.delete('link');
            window.history.replaceState(null, '', url);
          }}>{t('Use another sign-in method', 'অন্য সাইন-ইন পদ্ধতি ব্যবহার করুন')}</button>
            : !sent && <div className="sign-in-providers" aria-label={t('More sign-in methods', 'আরও সাইন-ইন পদ্ধতি')}>
              <button className="language" type="button" disabled={pending} onClick={() => startProvider('google')}>
                <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
                  <path fill="#4285F4" d="M43.61 20.46H42V20H24v8h11.3A12 12 0 1 1 32 15.06l5.66-5.66A20 20 0 1 0 44 24c0-1.21-.14-2.4-.39-3.54z" />
                  <path fill="#EA4335" d="m6.31 14.69 6.57 4.82A12 12 0 0 1 32 15.06l5.66-5.66A20 20 0 0 0 6.31 14.69z" />
                  <path fill="#FBBC05" d="M6.31 14.69a20 20 0 0 0 .06 18.9l6.55-5.02a12 12 0 0 1-.04-9.06z" />
                  <path fill="#34A853" d="M24 44c5.16 0 9.86-1.97 13.4-5.2l-6.2-5.25A12 12 0 0 1 12.92 28.57l-6.55 5.02A20 20 0 0 0 24 44z" />
                </svg>
                {t('Continue with Google', 'Google দিয়ে এগিয়ে যান')}
              </button>
              <button className="language" type="button" disabled={pending} onClick={() => startProvider('apple')}>
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path fill="currentColor" d="M17.05 12.54a4.7 4.7 0 0 1 2.24-3.95 4.79 4.79 0 0 0-3.79-2.05c-1.59-.17-3.13.95-3.94.95-.83 0-2.08-.93-3.42-.9a5.04 5.04 0 0 0-4.24 2.59c-1.84 3.18-.47 7.85 1.29 10.41.88 1.25 1.91 2.65 3.25 2.6 1.31-.05 1.8-.83 3.38-.83 1.56 0 2.02.83 3.39.8 1.41-.02 2.3-1.26 3.15-2.53a10.45 10.45 0 0 0 1.45-2.96 4.56 4.56 0 0 1-2.76-4.13ZM14.45 4.85a4.63 4.63 0 0 0 1.06-3.32 4.75 4.75 0 0 0-3.06 1.58 4.42 4.42 0 0 0-1.09 3.2 3.93 3.93 0 0 0 3.09-1.46Z" />
                </svg>
                {t('Continue with Apple', 'Apple দিয়ে এগিয়ে যান')}
              </button>
            </div>}
        </div>
      </section>
    </main>
  </>;
}
