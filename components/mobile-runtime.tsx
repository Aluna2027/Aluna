'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { connectMobileApp } from '@/lib/mobile-app-events';
import { connectMobileConnectivity } from '@/lib/mobile-connectivity';

export function MobileRuntime() {
  const [offline, setOffline] = useState(false);
  const router = useRouter();
  useEffect(() => {
    if (!('Capacitor' in window)) return;
    const connection = new AbortController();
    const resume = connectMobileConnectivity(window, () => navigator.onLine, setOffline, () => {
      if (!location.pathname.startsWith('/auth/')) router.refresh();
    }, connection.signal);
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
        navigate: path => {
          connection.abort();
          location.replace(path);
        },
        resume,
        back: canGoBack => {
          const menu = document.querySelector('dialog[data-mobile-navigation][open]');
          if (menu) menu.dispatchEvent(new Event('cancel', { cancelable: true }));
          else if (canGoBack) history.back();
        },
      }, connection.signal);
    }).catch(() => { /* Keep normal browser navigation available. */ });
    return () => connection.abort();
  }, [router]);
  return offline ? <div role="status" className="fixed inset-x-0 top-0 z-[100] bg-navy p-3 text-center text-gold">Offline. Reconnect and check pending changes before retrying.</div> : null;
}
