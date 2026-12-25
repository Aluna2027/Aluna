export function isMobileAssociationHost(request: Request) {
  const approvedHost = process.env.ALUNA_MOBILE_ASSOCIATION_HOST?.trim().toLowerCase();
  if (!approvedHost) return false;
  const url = new URL(request.url);
  // Next can use a local HTTP URL in development. Deployed associations require HTTPS.
  return url.host === approvedHost && (url.protocol === 'https:' || process.env.NODE_ENV === 'development');
}
