import type { ReactNode } from 'react';
import { ConsoleChrome } from '../console-client';
import { consoleSession } from '../console-server';

export const metadata = { robots: { index: false, follow: false } };

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const session = await consoleSession();
  return <ConsoleChrome session={session}>{children}</ConsoleChrome>;
}
