'use client';

import { useEffect, useState } from 'react';

export interface ClientUser {
  id: string;
  email: string;
  name?: string | null;
  role: string;
}

export function useSession() {
  const [data, setData] = useState<{ user?: ClientUser } | null>(null);
  const [isPending, setIsPending] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session')
      .then((res) => {
        if (!res.ok) throw new Error('Not logged in');
        return res.json();
      })
      .then((json) => {
        if (active) {
          setData(json);
          setIsPending(false);
        }
      })
      .catch(() => {
        if (active) {
          setData(null);
          setIsPending(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return { data, isPending };
}

export async function signOut(options?: { fetchOptions?: { onSuccess?: () => void } }) {
  try {
    await fetch('/api/auth/sign-out', { method: 'POST' });
  } catch (err) {
    console.error('Sign out error:', err);
  }
  if (options?.fetchOptions?.onSuccess) {
    options.fetchOptions.onSuccess();
  } else {
    window.location.href = '/auth/sign-in';
  }
}

export const authClient = {
  useSession,
  signOut,
  signIn: {
    social: async (_opts: { provider: string; callbackURL?: string }) => {
      alert('Google Social Sign-In can be enabled via Cloudflare Access or OAuth provider settings.');
    },
  },
};
