const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
type PostStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const keyFor = (userId: string) => 'aluna.pending-post.' + userId;

export function readPendingPost(storage: PostStorage, userId: string) {
  const id = storage.getItem(keyFor(userId));
  return id && uuid.test(id) ? id : null;
}

export function reservePendingPost(storage: PostStorage, userId: string, postId: string) {
  if (!uuid.test(userId) || !uuid.test(postId)) return false;
  const pending = readPendingPost(storage, userId);
  if (pending && pending !== postId) return false;
  storage.setItem(keyFor(userId), postId);
  return true;
}

export function forgetPendingPost(storage: PostStorage, userId: string, postId: string) {
  if (readPendingPost(storage, userId) === postId) storage.removeItem(keyFor(userId));
}

// Only the opaque post ID is persisted. Files, text and session credentials stay out of recovery storage.
const changed = 'aluna:pending-post';
const active = new Map<string, string>();

export function trackMobilePost(userId: string, postId: string) {
  if (!('Capacitor' in window)) return 'untracked';
  try {
    if (!reservePendingPost(window.localStorage, userId, postId)) return 'pending';
    active.set(userId, postId);
    window.dispatchEvent(new Event(changed));
    return 'tracked';
  } catch {
    // Preserve the in-memory retry if persistent storage is unavailable.
    return 'untracked';
  }
}

export function releaseMobilePost(userId: string, postId: string) {
  if (active.get(userId) !== postId) return;
  active.delete(userId);
  window.dispatchEvent(new Event(changed));
}

export function clearMobilePost(userId: string, postId: string) {
  try { forgetPendingPost(window.localStorage, userId, postId); }
  catch { /* A failed cleanup must not turn a successful post into a retry. */ }
  releaseMobilePost(userId, postId);
  window.dispatchEvent(new Event(changed));
}

export function mobilePostToReview(userId: string) {
  if (typeof window === 'undefined' || !('Capacitor' in window)) return null;
  try {
    const id = readPendingPost(window.localStorage, userId);
    return id === active.get(userId) ? null : id;
  } catch {
    return null;
  }
}

export function subscribeToMobilePosts(update: () => void) {
  window.addEventListener(changed, update);
  window.addEventListener('storage', update);
  return () => {
    window.removeEventListener(changed, update);
    window.removeEventListener('storage', update);
  };
}
