'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { mobilePath } from '@/lib/mobile-links';

export function MobileRuntime() {
  const [offline, setOffline] = useState(false);
  const router = useRouter();
  useEffect(() => {
    if (!('Capacitor' in window)) return;
    let active = true;
    const cleanup: (() => void)[] = [];
    const update = () => setOffline(!navigator.onLine);
    update();
    const reconnect = () => {
      update();
      if (!location.pathname.startsWith('/auth/')) router.refresh();
    };
    window.addEventListener('offline', update);
    window.addEventListener('online', reconnect);
    async function connect() {
      const { App } = await import('@capacitor/app');
      if (!active) return;
      let navigating = false;
      const open = ({url}: {url:string}) => {
        const path = mobilePath(url, location.origin);
        if (active && path && !navigating) {
          navigating = true;
          location.replace(path);
        }
      };
      const listeners = await Promise.all([
        App.addListener('appUrlOpen', open),
        App.addListener('appStateChange', ({isActive}) => {
          if (active && isActive && navigator.onLine && !location.pathname.startsWith('/auth/')) router.refresh();
        }),
      ]);
      for (const listener of listeners) {
        if (active) cleanup.push(() => void listener.remove());
        else void listener.remove();
      }
      // Consume the startup URL once per WebView, including across full page redirects.
      if (active && !sessionStorage.getItem('aluna-launched')) {
        sessionStorage.setItem('aluna-launched','1');
        const launch = await App.getLaunchUrl();
        if (launch) open(launch);
      }
    }
    void connect().catch(() => { /* Keep normal browser navigation available. */ });
    return () => {
      active = false;
      cleanup.forEach(remove => remove());
      window.removeEventListener('offline', update);
      window.removeEventListener('online', reconnect);
    };
  }, [router]);
  return offline ? <div role="status" className="fixed inset-x-0 top-0 z-[100] bg-navy p-3 text-center text-gold">Offline. Reconnect and check pending changes before retrying.</div> : null;
}
