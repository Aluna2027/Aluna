export function GET() {
  const fingerprint = process.env.ALUNA_ANDROID_CERT_SHA256;
  if (!fingerprint || !/^([A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(fingerprint)) return new Response(null, {status:404});
  return Response.json([{relation:['delegate_permission/common.handle_all_urls'],
    target:{namespace:'android_app',package_name:'network.aluna.app',sha256_cert_fingerprints:[fingerprint]}}]);
}
