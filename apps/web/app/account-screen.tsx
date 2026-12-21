'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError, bookingDraftKey } from './auth-client';
import type { CustomerSession } from './auth-client';
import type { ProfileDetails } from './account-server';
import { Bookings } from './bookings';
import { SiteHeader } from './site-header';
import { SavedAddresses } from './saved-addresses';

type AccountScreenProps = { session: CustomerSession } & (
  { section: 'bookings' } | { section: 'profile'; profile: ProfileDetails }
);

export function AccountScreen(props: AccountScreenProps) {
  const { session, section } = props;
  const [language, setLanguage] = useState<'en' | 'bn'>(props.section === 'profile' ? props.profile.language : 'en');
  const [currentProfile, setCurrentProfile] = useState(props.section === 'profile' ? props.profile : undefined);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const t = (en: string, bn: string) => language === 'bn' ? bn : en;

  useEffect(() => {
    if (localStorage.getItem('bcarz-language') === 'bn') setLanguage('bn');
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
      window.location.replace('/');
    } catch {
      setSigningOut(false);
      setLogoutError(true);
    }
  }

  function money(paisa: string) {
    const locale = language === 'bn' ? 'bn-BD' : 'en-BD';
    const value = BigInt(paisa);
    const fraction = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2 }).format(value % 100n);
    return new Intl.NumberFormat(locale, { style: 'currency', currency: 'BDT', minimumFractionDigits: 2 })
      .formatToParts(value / 100n).map(part => part.type === 'fraction' ? fraction : part.value).join('');
  }

  const title = section === 'bookings' ? t('My bookings', 'আমার বুকিং')
    : t('Profile details', 'প্রোফাইলের বিবরণ');

  return <>
    <SiteHeader language={language} session={currentProfile ? { ...session, fullName: currentProfile.fullName } : session} onSignOut={signOut} signingOut={signingOut}
      setLanguage={next => {
        setLanguage(next);
        localStorage.setItem('bcarz-language', next);
      }} />
    <main className={section === 'bookings' ? 'shell account-page account-bookings-page' : 'shell account-page'}>
      <div className="account-page-heading">
        <h1>{title}</h1>
        {section === 'bookings' && <a className="primary sign-in-link" href="/#booking">{t('Book a ride', 'গাড়ি বুক করুন')}</a>}
      </div>
      {logoutError && <p className="message error" role="alert">{t('Could not sign out. Try again.', 'সাইন আউট করা যায়নি। আবার চেষ্টা করুন।')}</p>}
      {section === 'profile' && currentProfile ? <div className="profile-layout">
        <ProfileDetailsPanel profile={currentProfile} language={language} onSaved={setCurrentProfile} />
        <div className="account-page-card address-book-card"><SavedAddresses language={language} /></div>
      </div> : <div className="account-page-card">
        {section === 'bookings' && <Bookings demo={session.demo} onlinePayments={session.onlinePayments} language={language} money={money} />}
      </div>}
    </main>
  </>;
}

function ProfileDetailsPanel({ profile, language, onSaved }: {
  profile: ProfileDetails; language: 'en' | 'bn'; onSaved: (profile: ProfileDetails) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const editButton = useRef<HTMLButtonElement>(null);
  const restoreEditFocus = useRef(false);
  const t = (en: string, bn: string) => language === 'bn' ? bn : en;

  useEffect(() => {
    if (!editing && restoreEditFocus.current) {
      editButton.current?.focus();
      restoreEditFocus.current = false;
    }
  }, [editing]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    try {
      const updated = await api<ProfileDetails>('auth/profile', {
        method: 'PATCH', body: { fullName: fields.get('fullName'), email: fields.get('email'), language },
      });
      onSaved(updated);
      restoreEditFocus.current = true;
      setEditing(false);
      setSaved(true);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        window.location.assign('/login?for=profile');
        return;
      }
      setError(failure instanceof Error ? failure.message : 'REQUEST_FAILED');
    } finally {
      setPending(false);
    }
  }

  const initials = profile.fullName?.trim().split(/\s+/).slice(0, 2)
    .map(part => Array.from(part)[0]).join('').toLocaleUpperCase(language) || 'b';
  return <section className="account-page-card profile-view" aria-labelledby="profile-account-name">
    <header className="profile-card-head">
      <div className="profile-account-avatar" aria-hidden="true">{initials}</div>
      <div className="profile-account-title">
        <h2 id="profile-account-name">{profile.fullName || t('Your account', 'আপনার অ্যাকাউন্ট')}</h2>
      </div>
      {!editing && <button ref={editButton} className="language profile-edit-button" type="button"
        onClick={() => { setEditing(true); setSaved(false); }}>
        {t('Edit profile', 'প্রোফাইল সম্পাদনা করুন')}
      </button>}
    </header>
    <div className="profile-card-body">
    {editing ? <form className="profile-edit" onSubmit={save} aria-busy={pending}>
      <label>{t('Full name', 'পুরো নাম')}
        <input name="fullName" autoComplete="name" defaultValue={profile.fullName ?? ''}
          minLength={2} maxLength={100} required autoFocus />
      </label>
      <label>{t('Email (optional)', 'ইমেইল (ঐচ্ছিক)')}
        <input name="email" type="email" autoComplete="email" defaultValue={profile.email ?? ''} maxLength={254} />
      </label>
      <p className="profile-verified-phone">
        <span>{t('Verified mobile number', 'যাচাইকৃত মোবাইল নম্বর')}</span><strong><bdi>{profile.phone}</bdi></strong>
      </p>
      <div className="profile-actions">
        <button className="primary" type="submit" disabled={pending}>{pending ? t('Saving…', 'সংরক্ষণ হচ্ছে…') : t('Save changes', 'পরিবর্তন সংরক্ষণ করুন')}</button>
        <button className="language" type="button" disabled={pending} onClick={() => {
          restoreEditFocus.current = true;
          setEditing(false);
          setError('');
        }}>{t('Cancel', 'বাতিল করুন')}</button>
      </div>
    </form> :
      <dl className="profile-details">
        <div><dt>{t('Mobile number', 'মোবাইল নম্বর')}</dt>
          <dd><bdi>{profile.phone}</bdi><span className="verified-badge">{t('Verified', 'যাচাইকৃত')}</span></dd>
        </div>
        <div><dt>{t('Email', 'ইমেইল')}</dt><dd>{profile.email || t('Not provided', 'দেওয়া হয়নি')}</dd></div>
      </dl>}
    {saved && <p className="message success" role="status">{t('Profile updated.', 'প্রোফাইল আপডেট হয়েছে।')}</p>}
    {error && <p className="message error" role="alert">
      {error === 'INVALID_PROFILE_NAME' ? t('Enter a valid full name.', 'সঠিক নাম লিখুন।')
        : error === 'INVALID_PROFILE_EMAIL' ? t('Enter a valid email or leave it blank.', 'সঠিক ইমেইল লিখুন অথবা খালি রাখুন।')
        : t('Could not save your profile. Try again.', 'প্রোফাইল সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।')}
    </p>}
    </div>
  </section>;
}
