'use client';

import { useEffect, useRef, useState } from 'react';
import type { CustomerSession } from './auth-client';

export function ProfileMenu({ session, language, onSignOut, signingOut }: {
  session: CustomerSession; language: 'en' | 'bn'; onSignOut?: () => void; signingOut: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const bn = language === 'bn';
  const { fullName, phoneHint } = session;
  const t = (en: string, bangla: string) => bn ? bangla : en;
  const triggerName = fullName || t('Profile', 'প্রোফাইল');

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  return <div className="profile-menu" ref={root} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={event => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }
  }}>
    <button type="button" className="profile-trigger" ref={trigger}
      aria-label={triggerName} aria-expanded={open} aria-controls="profile-panel" onClick={() => setOpen(value => !value)}>
      <span className="profile-avatar" aria-hidden="true">{fullName ? [...fullName][0].toLocaleUpperCase(language) : phoneHint?.slice(-2) || '·'}</span>
      <span className="profile-label">{triggerName}</span>
      <span className="profile-chevron" aria-hidden="true" />
    </button>
    <div id="profile-panel" className="profile-panel" hidden={!open}>
      <a href="/profile">{t('Profile', 'প্রোফাইল')}</a>
      <a href="/my-bookings">{t('My Bookings', 'আমার বুকিং')}</a>
      {onSignOut && <button type="button" className="profile-signout" disabled={signingOut} onClick={onSignOut}>
        {signingOut ? t('Logging out…', 'লগ আউট হচ্ছে…') : t('Logout', 'লগ আউট')}
      </button>}
    </div>
  </div>;
}
