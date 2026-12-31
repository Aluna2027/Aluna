const resource = /^\/(?:people|organizations|communities|posts|missions|fundraising(?:\/campaigns)?|c|f)\/[a-zA-Z0-9_-]{1,128}$/;
const auth = new Set(['/auth/callback', '/auth/confirm']);

export function mobilePath(raw: string, origin: string) {
  if (raw.length > 4096 || /[\\#\s]/.test(raw) || !raw.startsWith(origin + '/')) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.origin !== origin || raw.split('?')[0] !== origin + url.pathname) return null;
    if (resource.test(url.pathname)) return url.pathname;
    if (!auth.has(url.pathname)) return null;
    const params = url.searchParams;
    for (const [key, value] of params) {
      if (params.getAll(key).length !== 1) return null;
      if (key === 'next') {
        if (!/^\/(feed|following|settings\?intent=delete|onboarding|donations)$/.test(value) && !resource.test(value)) return null;
      } else if (!['code','token_hash','type','flow'].includes(key) || !/^[\w.-]{1,1024}$/.test(value)) return null;
    }
    if (params.has('code') === params.has('token_hash')) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}
