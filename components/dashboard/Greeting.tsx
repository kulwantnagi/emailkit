'use client';

import { useEffect, useState } from 'react';

/* Uses the reader's clock, not the server's (which runs in UTC). */
export function Greeting() {
  const [text, setText] = useState('Welcome back');
  useEffect(() => {
    const h = new Date().getHours();
    setText(h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
  }, []);
  return <>{text}</>;
}
