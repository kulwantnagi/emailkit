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
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/favicon.png', sizes: '96x96', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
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
        <meta name="theme-color" content="#F7F7F2" />
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
        <link rel="icon" type="image/png" sizes="96x96" href="/favicon.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
      </head>
      <body className="min-h-screen bg-[#F7F7F2] text-[#111111] flex antialiased overflow-x-hidden">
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
