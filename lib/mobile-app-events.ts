import type { AppPlugin } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import { mobilePath } from './mobile-links.ts';

type MobileApp = Pick<AppPlugin, 'addListener' | 'getLaunchUrl'>;

export function connectMobileApp(app: MobileApp, callbacks: {
  origin: string;
  launchHandled: () => boolean;
  markLaunchHandled: () => void;
  navigate: (path: string) => void;
  resume: () => void;
  back: (canGoBack: boolean) => void;
}, signal: AbortSignal) {
  if (signal.aborted) return;
  let navigating = false;

  const open = ({ url }: { url: string }) => {
    if (signal.aborted || navigating) return;
    const path = mobilePath(url, callbacks.origin);
    if (!path) return;
    navigating = true;
    callbacks.markLaunchHandled();
    callbacks.navigate(path);
  };

  const retain = async (subscription: Promise<PluginListenerHandle>) => {
    try {
      const handle = await subscription;
      const remove = () => { void handle.remove().catch(() => {}); };
      if (signal.aborted) remove();
      else signal.addEventListener('abort', remove, { once: true });
    } catch {
      // Other listeners and normal browser navigation can continue.
    }
  };

  void retain(app.addListener('appUrlOpen', open)).then(async () => {
    if (signal.aborted || callbacks.launchHandled()) return;
    const launch = await app.getLaunchUrl();
    if (signal.aborted) return;
    callbacks.markLaunchHandled();
    if (launch) open(launch);
  }).catch(() => {});
  void retain(app.addListener('appStateChange', ({ isActive }) => {
    if (!signal.aborted && !navigating && isActive) callbacks.resume();
  }));
  void retain(app.addListener('backButton', ({ canGoBack }) => {
    if (!signal.aborted) callbacks.back(canGoBack);
  }));
}
