import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const routes = ['', '/matches', '/matches/demo', '/predictions', '/leaderboard', '/fan-zone'];

  return routes.map((route) => ({
    url: `${baseUrl}${route}`,
    changeFrequency: route === '' || route.includes('matches') ? 'always' : 'hourly',
    priority: route === '' ? 1 : route === '/matches/demo' ? 0.9 : 0.7,
  }));
}
