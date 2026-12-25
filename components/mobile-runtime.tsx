'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { connectMobileApp } from '@/lib/mobile-app-events';

export function MobileRuntime() {
  const [offline, setOffline] = useState(false);
  const router = useRouter();
  useEffect(() => {
    if (!('Capacitor' in window)) return;
    const connection = new AbortController();
    const update = () => setOffline(!navigator.onLine);
    const resume = () => {
      update();
      if (navigator.onLine && !location.pathname.startsWith('/auth/')) router.refresh();
    };
    update();
    window.addEventListener('offline', update);
    window.addEventListener('online', resume);
    void import('@capacitor/app').then(({ App }) => {
      connectMobileApp(App, {
        origin: location.origin,
        launchHandled: () => {
          try { return sessionStorage.getItem('aluna-launched') === '1'; }
          catch { return false; }
        },
        markLaunchHandled: () => {
          try { sessionStorage.setItem('aluna-launched', '1'); }
          catch { /* Deep links still work when storage is unavailable. */ }
        },
        navigate: path => location.replace(path),
        resume,
        back: canGoBack => {
          const menu = document.querySelector('dialog[data-mobile-navigation][open]');
          if (menu) menu.dispatchEvent(new Event('cancel', { cancelable: true }));
          else if (canGoBack) history.back();
        },
      }, connection.signal);
    }).catch(() => { /* Keep normal browser navigation available. */ });
    return () => {
      connection.abort();
      window.removeEventListener('offline', update);
      window.removeEventListener('online', resume);
    };
  }, [router]);
  return offline ? <div role="status" className="fixed inset-x-0 top-0 z-[100] bg-navy p-3 text-center text-gold">Offline. Reconnect and check pending changes before retrying.</div> : null;
}
