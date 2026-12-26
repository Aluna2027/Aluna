import type { CapacitorConfig } from '@capacitor/cli';

const production = process.env.ALUNA_MOBILE_TARGET === 'production';
const previewAlias = 'aluna-global-network-demo-git-mobile-phase4-frank-7164.vercel.app';
const pinnedPreview = process.env.ALUNA_MOBILE_PREVIEW_HOST;
const approvedHost = process.env.ALUNA_MOBILE_ASSOCIATION_HOST;
if (pinnedPreview && (production || !/^aluna-global-network-demo-[a-z0-9]{7,16}-frank-7164\.vercel\.app$/.test(pinnedPreview))) {
  throw new Error('ALUNA_MOBILE_PREVIEW_HOST must be an immutable deployment hostname for the Aluna Preview project.');
}
if (approvedHost && (pinnedPreview || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(approvedHost))) {
  throw new Error('Use a single owner-approved HTTPS hostname for ALUNA_MOBILE_ASSOCIATION_HOST.');
}
const host = approvedHost || (production
  ? 'aluna-global-network-demo.vercel.app'
  : pinnedPreview || previewAlias);

const config: CapacitorConfig = {
  appId: 'network.aluna.app',
  appName: 'Aluna',
  webDir: 'mobile/www',
  backgroundColor: '#000000',
  loggingBehavior: 'none',
  server: { url: 'https://' + host, cleartext: false, errorPath: 'index.html' },
  android: { allowMixedContent: false, webContentsDebuggingEnabled: false },
  ios: { contentInset: 'always', webContentsDebuggingEnabled: false },
};
export default config;
