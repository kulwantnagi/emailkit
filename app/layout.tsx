import type { Metadata } from 'next';
import '@ui-sdk/core/web.css';
import './globals.css';
import { FeedbackHost } from '@/components/ui/FeedbackHost';
import { Sidebar } from '@/components/Sidebar';
import { NavStateProvider } from '@/components/navigation/NavStateContext';

import { APP_NAME } from '@/lib/config/app';

export const metadata: Metadata = {
  title: `${APP_NAME} - Email Marketing & Automations`,
  description: `Email marketing, broadcasts, visual automations, and audience management for ${APP_NAME}`,
  // The favicon uploaded in Settings; the route falls back to the built-in icon.
  icons: {
    icon: [{ url: '/api/brand/favicon' }],
    shortcut: '/api/brand/favicon',
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <meta name="theme-color" content="#F5F2EE" />
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
      </head>
      <body className="min-h-screen bg-white text-[#1A1A1A] flex antialiased overflow-x-hidden">
        <NavStateProvider>
          <Sidebar />
          <main className="flex-1 flex flex-col min-w-0 overflow-y-auto w-full">
            {children}
          </main>
        </NavStateProvider>
        <FeedbackHost />
      </body>
    </html>
  );
}
