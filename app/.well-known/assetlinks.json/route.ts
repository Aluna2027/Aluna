import { isMobileAssociationHost } from '../../../lib/mobile-association.ts';

export function GET(request: Request) {
  const fingerprint = process.env.ALUNA_ANDROID_CERT_SHA256;
  if (!isMobileAssociationHost(request) || !fingerprint || !/^([A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(fingerprint)) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return Response.json([{relation:['delegate_permission/common.handle_all_urls'],
    target:{namespace:'android_app',package_name:'network.aluna.app',sha256_cert_fingerprints:[fingerprint]}}]);
}
