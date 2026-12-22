export function samePrivacyDownloadOrigin(request: Request) {
  const origin = request.headers.get('origin');
  try {
    const url = new URL(origin ?? '');
    const protocolAllowed = url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname));
    return protocolAllowed && url.origin === origin && url.host === request.headers.get('host');
  } catch {
    return false;
  }
}
