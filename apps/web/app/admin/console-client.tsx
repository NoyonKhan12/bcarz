'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { api, ApiError } from '../auth-client';
import type { ConsoleSession } from './console-server';

const navGroups: { label: string; links: { href: string; label: string; icon: ReactNode; adminOnly?: boolean }[] }[] = [
  {
    label: 'Operations', links: [
      { href: '/admin', label: 'Overview', icon: <Icon d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" boxed /> },
      { href: '/admin/bookings', label: 'Bookings', icon: <Icon d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13H4zM4 10h16M8 4V2.5M16 4V2.5" /> },
      { href: '/admin/inquiries', label: 'Inquiries', icon: <Icon d="M4 5h16v14H4zM4 13h5l1.5 2.5h3L15 13h5" /> },
    ],
  },
  {
    label: 'Fleet & pricing', links: [
      { href: '/admin/fleet', label: 'Fleet', icon: <Icon d="M5 17l1.4-5.2A2 2 0 0 1 8.3 10h7.4a2 2 0 0 1 1.9 1.8L19 17M4 17h16v2.6h-2l-.6-1.3H6.6L6 19.6H4zM7.5 20v1.5M16.5 20v1.5" /> },
      { href: '/admin/rates', label: 'Rates', icon: <Icon d="M4 4h7l9 9-7 7-9-9zM8.5 8.5m-1.5 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0" /> },
    ],
  },
  {
    label: 'Finance', links: [
      { href: '/admin/payments', label: 'Payments', icon: <Icon d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10.5h18M6.5 15h4" /> },
      { href: '/admin/customers', label: 'Customers', icon: <Icon d="M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11zM3.2 19.5c.5-3.2 2.9-5 5.8-5s5.3 1.8 5.8 5M15.4 5.4a3.2 3.2 0 0 1 0 5.2M17.3 14.7c1.9.7 3 2.2 3.3 4.8" /> },
    ],
  },
  {
    label: 'System', links: [
      { href: '/admin/outbox', label: 'Outbox', icon: <Icon d="M4 8l8-4.5L20 8v8l-8 4.5L4 16zM4 8l8 4.5L20 8M12 12.5v8" /> },
      { href: '/admin/audit', label: 'Audit log', icon: <Icon d="M12 3l7 2.8v5.4c0 4.4-3 7.6-7 9.3-4-1.7-7-4.9-7-9.3V5.8zM9 12l2.2 2.2L15 10" /> },
      { href: '/admin/staff', label: 'Staff', icon: <Icon d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8.5 13.5m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13.5 11.5h4.5M13.5 15.5h3.5" />, adminOnly: true },
      { href: '/admin/security', label: 'Security', icon: <Icon d="M12 3l7 2.8v5.4c0 4.4-3 7.6-7 9.3-4-1.7-7-4.9-7-9.3V5.8zM9.5 12l1.8 1.8L15 10" /> },
    ],
  },
];

function Icon({ d, boxed }: { d: string; boxed?: boolean }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={boxed ? 2 : 1.7}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>;
}

export function ConsoleChrome({ session, children }: { session: ConsoleSession; children: ReactNode }) {
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try { await api('ops/auth/logout', { body: {} }); } catch { /* the session expires regardless */ }
    window.location.replace('/admin/login');
  }

  return <div className="console">
    <aside className="console-side">
      <a className="console-brand" href="/admin">
        <img src="/icon-192.png" alt="" width={38} height={38} />
        <span><b>bCarz</b><span>Operations console</span></span>
      </a>
      <nav aria-label="Console">
        {navGroups.map(group => {
          const links = group.links.filter(link => !link.adminOnly || session.role === 'ADMIN');
          if (links.length === 0) return null;
          return <div className="nav-group" key={group.label}>
            <span className="nav-group-label">{group.label}</span>
            {links.map(link => <a key={link.href} href={link.href}
              aria-current={pathname === link.href ? 'page' : undefined}>
              {link.icon}{link.label}
            </a>)}
          </div>;
        })}
      </nav>
      <div className="console-identity">
        <span className="console-avatar" aria-hidden="true">
          {[...session.fullName][0]?.toLocaleUpperCase() ?? '·'}
        </span>
        <div>
          <span className="console-name">{session.fullName}</span>
          <span className="console-role">{session.role === 'ADMIN' ? 'Administrator' : 'Staff'}</span>
        </div>
        <button type="button" onClick={signOut} disabled={signingOut} aria-label="Sign out">
          <Icon d="M9.5 4H5v16h4.5M13.5 8l4 4-4 4M7.5 12H17" />
        </button>
      </div>
    </aside>
    <div className="console-col">
      <header className="console-top">
        <form className="console-search" action="/admin/bookings" role="search">
          <Icon d="M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.8 15.8L20.5 20.5" />
          <input type="search" name="q" placeholder="Search bookings by code or phone" aria-label="Search bookings" />
        </form>
        <span className="top-spacer" />
        <div className="top-actions">
          <a href="/" target="_blank" rel="noreferrer">Customer site
            <Icon d="M14 4.5h5.5V10M19.5 4.5L11 13M18 13.5v5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1h5" />
          </a>
          <ThemeToggle />
        </div>
      </header>
      <main className="console-main"><div className="page">{children}</div></main>
    </div>
  </div>;
}

/** Light/dark preference, remembered in a cookie so server render matches before paint. */
export function ThemeToggle() {
  const [resolved, setResolved] = useState<'light' | 'dark'>(() => typeof window === 'undefined' ? 'light'
    : document.querySelector('.admin-root')?.getAttribute('data-theme') as 'light' | 'dark'
    ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

  function toggle() {
    const next = resolved === 'dark' ? 'light' : 'dark';
    document.cookie = `bcarz_admin_theme=${next}; path=/; max-age=31536000; samesite=strict`;
    document.querySelector('.admin-root')?.setAttribute('data-theme', next);
    setResolved(next);
  }

  return <button type="button" onClick={toggle} aria-label={`Switch to ${resolved === 'dark' ? 'light' : 'dark'} theme`}>
    {resolved === 'dark'
      ? <Icon d="M12 4V2.8M12 21.2V20M4 12H2.8M21.2 12H20M6.2 6.2L5.4 5.4M18.6 18.6l-.8-.8M6.2 17.8l-.8.8M18.6 5.4l-.8-.8M12 8.2a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6z" />
      : <Icon d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />}
  </button>;
}

/** Animates a whole number in from zero; honours the OS reduced-motion setting. */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(() => (typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? value : 0));
  const previous = useRef(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(value);
      return;
    }
    const from = previous.current;
    previous.current = value;
    const start = performance.now();
    const duration = 650;
    let frame: number;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setShown(Math.round(from + (value - from) * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <>{shown}</>;
}

export function ActionButton({ path, body, label, busyLabel, confirm, tone = 'secondary' }: {
  path: string; body?: object; label: string; busyLabel?: string; confirm?: string; tone?: 'primary' | 'secondary' | 'danger';
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function run() {
    if (pending) return;
    if (confirm && !window.confirm(confirm)) return;
    setPending(true);
    setError('');
    try {
      await api(path, { body: body ?? {} });
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError && failure.message !== 'REQUEST_FAILED' ? failure.message : 'Action failed');
      timer.current = setTimeout(() => setError(''), 6000);
    } finally {
      setPending(false);
    }
  }

  return <span className="action-wrap">
    <button type="button" className={`action ${tone}`} disabled={pending} onClick={run}>
      {pending ? (busyLabel ?? 'Working…') : label}
    </button>
    {error && <span className="action-error" role="alert">{error}</span>}
  </span>;
}
