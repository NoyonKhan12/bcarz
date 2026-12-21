import type { ReactNode } from 'react';
import '../admin/admin.css';

export const metadata = { robots: { index: false, follow: false } };

export default function DriverLayout({ children }: { children: ReactNode }) {
  return children;
}
