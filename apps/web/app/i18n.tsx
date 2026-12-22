'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

export type Language = 'en' | 'bn';

type LanguageContextValue = {
  language: Language;
  setLanguage: (language: Language) => void;
  /** Returns the Bangla string when the current language is 'bn', otherwise the English one. */
  t: (en: string, bn: string) => string;
};

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);
const storageKey = 'bcarz-language';

/**
 * Single source of truth for the customer-facing site's display language, replacing the
 * duplicated "read localStorage, sync document.lang, define a local t(en, bn) helper" bootstrap
 * that used to live independently in every top-level page (and, for the footer, a
 * MutationObserver watching document.documentElement.lang for lack of anywhere shared to read
 * it from). Always starts at 'en' (localStorage isn't readable during server rendering, and
 * reading a cookie instead would force every page in the app to dynamic rendering); the client-side
 * effect below corrects it to a returning visitor's saved choice, same first-paint behavior as before.
 */
export function LanguageProvider({ initialLanguage, children }: { initialLanguage: Language; children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(initialLanguage);

  useEffect(() => {
    const stored = localStorage.getItem(storageKey);
    if ((stored === 'en' || stored === 'bn') && stored !== language) setLanguageState(stored);
    // Intentionally runs once on mount, not on every `language` change (matches this codebase's
    // existing convention of leaving a deliberately-partial dependency array as a warning, e.g.
    // checkout.tsx's idempotencyKey/bookingKey memos).
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  function setLanguage(next: Language) {
    setLanguageState(next);
    localStorage.setItem(storageKey, next);
  }

  const t = (en: string, bn: string) => language === 'bn' ? bn : en;

  return <LanguageContext.Provider value={{ language, setLanguage, t }}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const value = useContext(LanguageContext);
  if (!value) throw new Error('useLanguage must be used within a LanguageProvider');
  return value;
}
