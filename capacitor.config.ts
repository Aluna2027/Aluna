import type { CapacitorConfig } from '@capacitor/cli';

const production = process.env.ALUNA_MOBILE_TARGET === 'production';
const host = production
  ? 'aluna-global-network-demo.vercel.app'
  : 'aluna-global-network-demo-git-mobile-phase4-frank-7164.vercel.app';

const config: CapacitorConfig = {
  appId: 'network.aluna.app',
  appName: 'Aluna',
  webDir: 'mobile/www',
  backgroundColor: '#080b14',
  loggingBehavior: 'none',
  server: { url: 'https://' + host, cleartext: false, errorPath: 'index.html' },
  android: { allowMixedContent: false, webContentsDebuggingEnabled: false },
  ios: { contentInset: 'always', webContentsDebuggingEnabled: false },
};
export default config;
