const staging = 'https://djqeobultuhpknunqgyc.supabase.co';
const branchAlias = 'aluna-global-network-demo-git-mobile-phase4-frank-7164.vercel.app';

export function verifyMobilePreviewDatabase(env) {
  if (env.VERCEL_ENV !== 'preview' ||
      (env.VERCEL_GIT_COMMIT_REF !== 'mobile/phase4' && env.VERCEL_BRANCH_URL !== branchAlias)) return;
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  if (url !== staging && url !== staging + '/') {
    throw new Error('The Phase 4 Preview must use the approved Aluna Staging Supabase project.');
  }
}
