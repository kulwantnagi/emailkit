'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { APP_NAME } from '@/lib/config/app';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Captured global application exception:', error);
  }, [error]);

  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{APP_NAME} - System Recovery</title>
      </head>
      <body style={{
        margin: 0,
        padding: 0,
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        background: '#F7F7F2',
        color: '#111111',
      }}>
        <div style={{
          maxWidth: '460px',
          width: '90%',
          padding: '32px',
          background: '#FFFFFF',
          borderRadius: '24px',
          border: '1px solid #E5E5DF',
          textAlign: 'center',
          boxShadow: '0 10px 30px rgba(0,0,0,0.04)',
        }}>
          <h2 style={{ fontSize: '20px', fontWeight: 800, margin: '0 0 8px', color: '#111111' }}>
            System Notice
          </h2>
          <p style={{ fontSize: '13px', color: '#666660', lineHeight: 1.6, margin: '0 0 20px' }}>
            A temporary issue occurred while loading {APP_NAME}. Please try reloading or head back to the sign-in page.
          </p>
          {error?.digest && (
            <p style={{ fontSize: '11px', color: '#999990', margin: '0 0 20px', fontFamily: 'monospace' }}>
              Reference ID: {error.digest}
            </p>
          )}
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                padding: '10px 18px',
                borderRadius: '12px',
                border: 'none',
                background: '#8BE600',
                color: '#0B0B0B',
                fontWeight: 700,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              Reload Page
            </button>
            <a
              href="/auth/sign-in"
              style={{
                padding: '10px 18px',
                borderRadius: '12px',
                border: '1px solid #E5E5DF',
                background: '#F7F7F2',
                color: '#111111',
                textDecoration: 'none',
                fontWeight: 600,
                fontSize: '13px',
              }}
            >
              Sign In
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
