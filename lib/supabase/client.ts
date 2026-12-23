import { boundedFetch } from '../mobile-fetch';
import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Missing public Supabase configuration.');
  const secure = typeof location !== 'undefined' && location.protocol === 'https:';
  const native = typeof window !== 'undefined' && 'Capacitor' in window;
  return createBrowserClient(url, key, {
    cookieOptions: { secure, sameSite: 'lax' },
    ...(native && { global: { fetch: boundedFetch(window.fetch.bind(window)) } }),
  });
}
