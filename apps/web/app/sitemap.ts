import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3300';
  return [
    { url: siteUrl, changeFrequency: 'weekly', priority: 1 },
    { url: `${siteUrl}/about-us`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${siteUrl}/contact-us`, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${siteUrl}/join-business`, changeFrequency: 'monthly', priority: 0.6 },
  ];
}
