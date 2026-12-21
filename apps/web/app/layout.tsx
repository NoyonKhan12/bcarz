import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import { SiteFooter } from './site-footer';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3300'),
  title: {
    default: 'Car Rental with Driver in Dhaka | bCarz',
    template: '%s | bCarz',
  },
  description: 'Book a car rental with a driver in Dhaka. Enjoy comfortable city rides, airport transfers, and intercity trips with clear fares and secure online booking from bCarz.',
  applicationName: 'bCarz',
  keywords: [
    'car rental with driver in Dhaka', 'chauffeur service Dhaka', 'Dhaka car hire',
    'airport transfer Dhaka', 'private car rental Bangladesh', 'interdistrict car rental',
    'চালকসহ গাড়ি ভাড়া', 'ঢাকায় গাড়ি ভাড়া',
  ],
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: 'bCarz',
    title: 'Car Rental with Driver in Dhaka | bCarz',
    description: 'Comfortable city rides, Dhaka airport transfers, and intercity car rental with clear fares and secure booking.',
    images: [{ url: '/chauffeur-hero.jpg', alt: 'Chauffeur-driven car service in Dhaka by bCarz' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Car Rental with Driver in Dhaka | bCarz',
    description: 'Comfortable city rides, airport transfers, and intercity trips with clear fares.',
    images: ['/chauffeur-hero.jpg'],
  },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 } },
  manifest: '/site.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
    shortcut: '/favicon.ico',
  },
};

export const viewport: Viewport = { themeColor: '#245BEE' };

export default function Layout({ children }: { children: ReactNode }) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3300';
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'AutoRental',
    name: 'bCarz',
    url: siteUrl,
    image: `${siteUrl}/chauffeur-hero.jpg`,
    description: 'Chauffeur-driven car rental in Dhaka for city rides, airport transfers, and intercity trips.',
    address: { '@type': 'PostalAddress', addressLocality: 'Dhaka', addressCountry: 'BD' },
    areaServed: [{ '@type': 'City', name: 'Dhaka' }, { '@type': 'Country', name: 'Bangladesh' }],
    availableLanguage: ['English', 'Bengali'],
  };
  return <html lang="en"><body>{children}<SiteFooter year={new Date().getUTCFullYear()} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />
  </body></html>;
}
