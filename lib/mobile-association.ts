export function isMobileAssociationHost(request: Request) {
  const approvedHost = process.env.ALUNA_MOBILE_ASSOCIATION_HOST?.trim().toLowerCase();
  if (!approvedHost) return false;
  const url = new URL(request.url);
  // Next can use a local HTTP URL in development. Deployed associations require HTTPS.
  return url.host === approvedHost && (url.protocol === 'https:' || process.env.NODE_ENV === 'development');
}

export function mobileAuthPreviewOrigin(env: NodeJS.ProcessEnv = process.env) {
  const host = env.ALUNA_MOBILE_ASSOCIATION_HOST;
  if (env.VERCEL_ENV !== 'preview' || env.VERCEL_GIT_COMMIT_REF !== 'mobile/phase4' || !host) return null;
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(host)) {
    throw new Error('ALUNA_MOBILE_ASSOCIATION_HOST must be an approved HTTPS hostname.');
  }
  return 'https://' + host;
}
