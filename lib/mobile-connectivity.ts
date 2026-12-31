export function connectMobileConnectivity(
  networkEvents: EventTarget,
  online: () => boolean,
  setOffline: (offline: boolean) => void,
  refresh: () => void,
  signal: AbortSignal,
) {
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  const update = () => {
    const connected = online();
    setOffline(!connected);
    if (!connected) clearTimeout(refreshTimer);
    return connected;
  };
  const resume = () => {
    if (signal.aborted || !update()) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      if (!signal.aborted && online()) refresh();
    }, 100);
  };
  if (!signal.aborted) {
    update();
    networkEvents.addEventListener('offline', update, { signal });
    networkEvents.addEventListener('online', resume, { signal });
    signal.addEventListener('abort', () => clearTimeout(refreshTimer), { once: true });
  }
  return resume;
}
