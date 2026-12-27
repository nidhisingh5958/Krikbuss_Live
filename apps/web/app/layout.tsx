import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import './globals.css';

const geistSans = Geist({
  subsets: ['latin'],
  variable: '--font-geist-sans',
  display: 'swap',
});

const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'Krikbuzz Live',
    template: '%s · Krikbuzz Live',
  },
  description:
    'Live cricket scoreboards, real-time ball-by-ball replay, over predictions, fan chat, and grounded AI match insights.',
  openGraph: {
    title: 'Krikbuzz Live',
    description:
      'Every ball. Every moment. Every insight. Follow cricket live with replay-safe scoreboards, predictions, and grounded AI commentary.',
    type: 'website',
    siteName: 'Krikbuzz Live',
  },
  twitter: {
    card: 'summary',
    title: 'Krikbuzz Live',
    description:
      'Live cricket scoreboards, predictions, fan chat, and grounded AI match commentary.',
  },
};

interface RootLayoutProps {
  children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="flex min-h-[100dvh] flex-col font-sans">
        <Providers>
          <SiteHeader />
          <main className="flex-1 pb-20 md:pb-0">{children}</main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
