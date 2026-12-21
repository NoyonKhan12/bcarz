'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';

const rides = [
  { href: '/?trip=city#booking', en: 'City packages', bn: 'সিটি প্যাকেজ' },
  { href: '/?trip=airport#booking', en: 'Airport transfers', bn: 'বিমানবন্দর ট্রান্সফার' },
  { href: '/?trip=intercity#booking', en: 'Inter city', bn: 'শহর থেকে শহর' },
  { href: '/?trip=round-trip#booking', en: 'Round trips', bn: 'যাওয়া-আসা' },
];

const company = [
  { href: '/about-us', en: 'About Us', bn: 'আমাদের সম্পর্কে' },
  { href: '/campaign', en: 'Campaign', bn: 'ক্যাম্পেইন' },
  { href: '/join-business', en: 'Join Business', bn: 'ব্যবসার জন্য যোগ দিন' },
];

export function SiteFooter({ year }: { year: number }) {
  const [language, setLanguage] = useState<'en' | 'bn'>('en');

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setLanguage(root.lang === 'bn' ? 'bn' : 'en');
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['lang'] });
    sync();
    return () => observer.disconnect();
  }, []);

  const t = (en: string, bn: string) => language === 'bn' ? bn : en;
  const displayYear = new Intl.NumberFormat(language, { useGrouping: false }).format(year);

  return <footer className="site-footer">
    <div className="shell">
      <div className="footer-grid">
        <div className="footer-brand">
          <a href="/"><Image src="/brand/bcarz-horizontal-dark.svg" alt="bCarz" width={768} height={244} unoptimized /></a>
          <p>{t('Book a car with a driver for everyday rides, airport pickups, and trips beyond Dhaka.',
            'দৈনন্দিন যাতায়াত, বিমানবন্দর থেকে যাত্রা এবং ঢাকার বাইরে ভ্রমণের জন্য চালকসহ গাড়ি বুক করুন।')}</p>
        </div>
        <nav className="footer-links" aria-labelledby="footer-rides">
          <h2 id="footer-rides">{t('Ride options', 'যাত্রার ধরন')}</h2>
          <ul>{rides.map(link => <li key={link.href}><a href={link.href}>{link[language]}</a></li>)}</ul>
        </nav>
        <nav className="footer-links" aria-labelledby="footer-company">
          <h2 id="footer-company">{t('Company', 'প্রতিষ্ঠান')}</h2>
          <ul>{company.map(link => <li key={link.href}><a href={link.href}>{link[language]}</a></li>)}</ul>
        </nav>
        <section className="footer-support" aria-labelledby="footer-support">
          <h2 id="footer-support">{t('Booking support', 'বুকিং সহায়তা')}</h2>
          <p>{t('Have a question about your ride?', 'আপনার যাত্রা নিয়ে কোনো প্রশ্ন আছে?')}</p>
          <a href="/contact-us">{t('Contact Us', 'যোগাযোগ করুন')} <span aria-hidden="true">→</span></a>
        </section>
      </div>
      <div className="footer-bottom">
        <span>© {displayYear} bCarz</span>
        <span>{t('Dhaka, Bangladesh', 'ঢাকা, বাংলাদেশ')}</span>
      </div>
    </div>
  </footer>;
}
