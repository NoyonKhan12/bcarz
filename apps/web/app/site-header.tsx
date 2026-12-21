'use client';

import { useRef, useState } from 'react';
import type { CustomerSession } from './auth-client';
import { Brand } from './brand';
import { ProfileMenu } from './profile-menu';

const links = [
  { href: '/#booking', en: 'Booking', bn: 'বুকিং' },
  { href: '/campaign', en: 'Campaign', bn: 'ক্যাম্পেইন' },
  { href: '/join-business', en: 'Join Business', bn: 'ব্যবসার জন্য যোগ দিন' },
] as const;

export function SiteHeader({ language, setLanguage, session, onSignOut, signingOut = false, active }: {
  language: 'en' | 'bn'; setLanguage: (language: 'en' | 'bn') => void;
  session?: CustomerSession | null; onSignOut?: () => void; signingOut?: boolean; active?: string;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const bn = language === 'bn';

  return <header className="site-header" onKeyDown={event => {
    if (event.key === 'Escape' && open && !event.defaultPrevented) {
      setOpen(false);
      trigger.current?.focus();
    }
  }}>
    <div className="shell header-inner">
      <Brand />
      <button type="button" className="language nav-trigger" aria-expanded={open} aria-controls="site-nav"
        ref={trigger} aria-label={bn ? 'মেনু' : 'Menu'} onClick={() => setOpen(value => !value)}>
        <span className="nav-trigger-icon" aria-hidden="true" /><span className="nav-trigger-label">{bn ? 'মেনু' : 'Menu'}</span>
      </button>
      <nav id="site-nav" className="site-nav" data-open={open} aria-label={bn ? 'প্রধান নেভিগেশন' : 'Main navigation'}>
        {links.map(link => <a key={link.href} href={link.href}
          aria-current={active === link.href ? 'page' : undefined} onClick={() => setOpen(false)}>{link[language]}</a>)}
      </nav>
      {session ? <ProfileMenu session={session} language={language} onSignOut={onSignOut} signingOut={signingOut} />
        : <a className="language sign-in-link nav-sign-in" href="/login"
          aria-current={active === '/login' ? 'page' : undefined}>{bn ? 'সাইন ইন' : 'Sign In'}</a>}
      <div className="locale-control" role="group" aria-label={bn ? 'ভাষা' : 'Language'}>
        <button type="button" lang="en" aria-label="English" aria-pressed={!bn} onClick={() => setLanguage('en')}>Eng</button>
        <button type="button" lang="bn" aria-label="বাংলা" aria-pressed={bn} onClick={() => setLanguage('bn')}>বাংলা</button>
      </div>
    </div>
  </header>;
}
