/** Minimal stroke icon set (lucide-style geometry) used across the console. */
export function Icon({ d, className }: { d: string; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" width="16" height="16" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>;
}

export const icons = {
  ticket: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13H4zM4 10h16M8 4V2.5M16 4V2.5',
  wallet: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM16 12h2.5M3 9.5h18',
  clock: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 7.5V12l3 2',
  message: 'M4 5h16v11H9.5L4.5 20zM8 9h8M8 12h5',
  alert: 'M12 4l8.5 15h-17zM12 10v4M12 16.8v.4',
  car: 'M5 17l1.4-5.2A2 2 0 0 1 8.3 10h7.4a2 2 0 0 1 1.9 1.8L19 17M4 17h16v2.6h-2l-.6-1.3H6.6L6 19.6H4z',
  gauge: 'M12 4a9 9 0 0 1 9 9M12 4a9 9 0 0 0-9 9m9-9v3m6.4 11.6l-2.1-2.1M20.9 13H18M5.1 13H3.1m3-6l2.1 2.1M12 13l3.5-3.5',
  users: 'M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11zM3.2 19.5c.5-3.2 2.9-5 5.8-5s5.3 1.8 5.8 5M15.4 5.4a3.2 3.2 0 0 1 0 5.2M17.3 14.7c1.9.7 3 2.2 3.3 4.8',
} as const;
