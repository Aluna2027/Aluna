import { createServerClient, type CookieOptions } from '@supabase/ssr';
type CookieUpdate = { name: string; value: string; options: CookieOptions };
import { NextRequest, NextResponse } from 'next/server';
import { supabaseConfig } from './config';
import { accountDeletionDestination, safeAuthDestination } from '@/lib/auth-next';
import { isOnboardingComplete, readOnboardingProfile } from '@/lib/onboarding';

export async function refreshSession(request: NextRequest) {
  if (request.nextUrl.pathname === '/auth/confirm') {
    const response = NextResponse.next({ request });
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
  if (['/', '/legal', '/legal/privacy-policy', '/legal/terms-of-service', '/legal/community-guidelines', '/legal/privacy-rights', '/delete-account', '/privacy/request', '/privacy/status'].includes(request.nextUrl.pathname) || request.nextUrl.pathname.startsWith('/privacy/verify/') || request.nextUrl.pathname.startsWith('/privacy/status/')) return NextResponse.next({ request });
  let response = NextResponse.next({ request });
  const { url, key } = supabaseConfig();
  const client = createServerClient(url, key, {
    cookieOptions: { secure: process.env.VERCEL === '1' || request.nextUrl.protocol === 'https:', sameSite: 'lax' },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (items: CookieUpdate[]) => {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await client.auth.getUser();
  response.headers.set('Cache-Control', 'private, no-store');
  function redirectWithSession(url: URL) {
    const destination = NextResponse.redirect(url);
    destination.headers.set('Cache-Control', 'private, no-store');
    response.cookies.getAll().forEach((cookie) => destination.cookies.set(cookie));
    return destination;
  }
  if (!user && !['/login','/forgot-password','/reset-password'].includes(request.nextUrl.pathname) && !request.nextUrl.pathname.startsWith('/auth/') && !request.nextUrl.pathname.startsWith('/f/') && !request.nextUrl.pathname.startsWith('/r/') && !request.nextUrl.pathname.startsWith('/c/') && !request.nextUrl.pathname.startsWith('/cr/') && !request.nextUrl.pathname.startsWith('/donate/thank-you') && request.nextUrl.pathname !== '/api/stripe/webhook') {
    const url = request.nextUrl.clone(); url.pathname = '/login';
    if (safeAuthDestination(request.nextUrl.pathname)!=='/feed') url.searchParams.set('next', request.nextUrl.pathname);
    return redirectWithSession(url);
  }
  // Auth.getUser() reads authoritative Auth user state, not merely local JWT claims.
  // Avoid a login/feed redirect loop for suspended accounts.
  if (user?.banned_until && new Date(user.banned_until).getTime() > Date.now()) {
    if (request.nextUrl.pathname === '/login') return response;
    const login = new URL('/login?error=suspended', request.url);
    return redirectWithSession(login);
  }
  if (user && !['/legal/accept', '/settings', '/reset-password', '/forgot-password', '/login'].includes(request.nextUrl.pathname)
      && !request.nextUrl.pathname.startsWith('/auth/')
      && !request.nextUrl.pathname.startsWith('/privacy/export/')
      && !request.nextUrl.pathname.startsWith('/privacy/original/')
      && !request.nextUrl.pathname.startsWith('/privacy/reviewed/')
      && !request.nextUrl.pathname.startsWith('/api/privacy/export/')) {
    const { data: pending, error } = await client.rpc('aluna_has_pending_legal_acceptance');
    if (error) return new NextResponse('Account access could not be verified.', { status: 503 });
    if (pending) {
      const next = request.nextUrl.pathname + request.nextUrl.search;
      return redirectWithSession(new URL('/legal/accept?next=' + encodeURIComponent(safeAuthDestination(next)), request.url));
    }
  }
  // Preserve the recipient-bound invitation while requiring personal onboarding.
  // The generic authenticated layout otherwise redirects to /onboarding and loses the token path.
  if(user && /^\/organizations\/invite\/[0-9a-f]{64}$/i.test(request.nextUrl.pathname)){
    const {data:profile}=await readOnboardingProfile(client,user.id);
    if(!isOnboardingComplete(profile)){
      const destination=new URL('/onboarding',request.url);
      destination.searchParams.set('next',request.nextUrl.pathname);
      return redirectWithSession(destination);
    }
  }
  if (user && request.nextUrl.pathname === '/login') {
    const next=request.nextUrl.searchParams.get('next')??'';
    const safeNext=safeAuthDestination(next);
    const storedNext=safeAuthDestination(String(user.user_metadata?.aluna_invitation_next??''));
    const destination=safeNext!=='/feed'?safeNext:storedNext;
    if (destination === accountDeletionDestination) return redirectWithSession(new URL(destination, request.url));
    const {data:profile}=await readOnboardingProfile(client,user.id);
    if(!isOnboardingComplete(profile))return redirectWithSession(new URL('/onboarding'+(destination==='/feed'?'':'?next='+encodeURIComponent(destination)), request.url));
    return redirectWithSession(new URL(destination, request.url));
  }
  return response;
}
