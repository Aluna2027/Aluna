'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { paymentAdmin, siteOrigin, stripeServer } from '@/lib/payments';
export async function manageDonation(form:FormData){const id=String(form.get('checkout_id')??'');if(!/^[0-9a-f-]{36}$/i.test(id))redirect('/donations');const client=await createClient();const {data:{user}}=await client.auth.getUser();if(!user)redirect('/login');const admin=paymentAdmin();const {data}=await admin.from('donation_checkouts').select('stripe_customer_id,frequency').eq('id',id).eq('donor_user_id',user.id).maybeSingle();if(!data||data.frequency!=='monthly'||!data.stripe_customer_id)redirect('/donations');let url:string|undefined;try{const portal=await stripeServer().billingPortal.sessions.create({customer:data.stripe_customer_id,return_url:`${siteOrigin()}/donations`});url=portal.url;}catch{redirect('/donations?portal_error=1');}if(!url)redirect('/donations?portal_error=1');redirect(url);}

export async function resumeDonation(form: FormData) {
  const unavailable = '/donations?checkout_error=unavailable';
  const id = form.get('checkout_id');
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) redirect(unavailable);

  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login?next=/donations');
  if (user.banned_until && Date.parse(user.banned_until) > Date.now()) redirect('/login?error=suspended');

  const admin = paymentAdmin();
  const { data: record, error } = await admin.from('donation_checkouts')
    .select('id,campaign_id,stripe_session_id')
    .eq('id', id).eq('donor_user_id', user.id).eq('status', 'checkout').maybeSingle();
  if (error || !record?.stripe_session_id) redirect(unavailable);

  // Recovery only retrieves the linked session. It never creates a new checkout or a charge.
  let session;
  try {
    session = await stripeServer().checkout.sessions.retrieve(record.stripe_session_id);
  } catch {
    redirect(unavailable);
  }
  if (session.id !== record.stripe_session_id || session.client_reference_id !== record.id ||
      session.metadata?.checkout_id !== record.id) redirect(unavailable);
  if (session.payment_status === 'paid') redirect('/donate/thank-you?session_id=' + encodeURIComponent(session.id));
  if (session.status !== 'open' || !session.url?.startsWith('https://')) redirect(unavailable);

  const { data: campaign, error: campaignError } = await admin.from('fundraising_campaigns')
    .select('id').eq('id', record.campaign_id).is('removed_at', null).is('archived_at', null).maybeSingle();
  if (campaignError || !campaign) redirect(unavailable);
  redirect(session.url);
}
