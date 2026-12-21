import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import './admin.css';

export const metadata: Metadata = { title: 'Operations console | bCarz', robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const theme = (await cookies()).get('bcarz_admin_theme')?.value;
  return <div className="admin-root" data-theme={theme === 'light' || theme === 'dark' ? theme : undefined}>
    {children}
  </div>;
}
