import 'server-only';
import { adminDb } from '@/lib/org-access';
import { normalizeExportScope, privacyExportScopes } from '@/lib/privacy';

// Every query is bound to the authenticated user or their personal actor.
// Never select whole rows from Auth, payment, security or admin tables.
export async function buildPrivacyExport(user: { id: string; email?: string; created_at?: string },
  kind: 'access' | 'portability', requestedScope: string[]) {
  const db = adminDb();
  const scope = normalizeExportScope(requestedScope);
  const selected = scope.length ? scope : privacyExportScopes.map(([key]) => key);
  async function rows(table: string, columns: string, column: string, value: string) {
    const { data, error } = await db.from(table).select(columns).eq(column, value).limit(1001);
    if (error || !data || data.length > 1000) throw new Error('Export requires supervised review');
    return data;
  }
  const result: Record<string, unknown> = {
    format_version: 1, request_kind: kind, generated_at: new Date().toISOString(),
    scope: selected,
    limitations: ['Shared conversations, restricted organization or community records, and uploaded object bytes require individual legal review. Contact privacy@aluna.org.'],
  };
  const profile = selected.includes('account')
    ? await rows('profiles', 'id,display_name,first_name,last_name,bio,avatar_url,location_text,website,country,skills,interests,created_at,updated_at', 'id', user.id)
    : [];
  if (selected.includes('account')) result.account = { id: user.id, email: user.email, created_at: user.created_at, profile };
  const { data: actor, error: actorError } = await db.from('actors').select('id').eq('profile_id', user.id).maybeSingle();
  if (actorError) throw new Error('Actor lookup failed');
  const actorId = actor?.id as string | undefined;
  if (selected.includes('content') && actorId) {
    result.content = {
      posts: await rows('posts', 'id,body,visibility,created_at,updated_at', 'actor_id', actorId),
      comments: await rows('comments', 'id,post_id,body,created_at', 'actor_id', actorId),
      ...(kind === 'access' ? {
        reactions: await rows('reactions', 'post_id,created_at', 'actor_id', actorId),
        follows: await rows('follows', 'followed_actor_id,created_at', 'follower_actor_id', actorId),
      } : {}),
      sent_messages: await rows('direct_messages', 'id,body,created_at', 'sender_actor_id', actorId),
    };
  }
  if (selected.includes('communities') && actorId) {
    result.communities = {
      mesh_memberships: await rows('mesh_community_members', 'community_id,member_role,joined_at', 'actor_id', actorId),
      mission_participations: await rows('mission_participations', 'mission_id,participation_kind,joined_at', 'actor_id', actorId),
      created_missions: await rows('missions', 'id,title,overview,goal,created_at', 'created_by_actor_id', actorId),
    };
  }
  if (selected.includes('proofs') && actorId) {
    result.proofs = {
      contributions: await rows('contributions', 'id,title,description,contribution_type,contributed_on,created_at', 'actor_id', actorId),
      proofs: await rows('proofs', 'id,evidence_type,evidence_description,result_text,occurred_on,verification_level,created_at', 'actor_id', actorId),
    };
  }
  if (selected.includes('fundraising')) {
    result.fundraising = {
      ...(actorId ? { created_campaigns: await rows('fundraising_campaigns', 'id,title,story,goal_amount,currency_code,created_at', 'actor_id', actorId),
        fundraisers: await rows('fundraisers', 'id,title,story,goal_amount,currency_code,created_at', 'actor_id', actorId) } : {}),
      donation_checkouts: await rows('donation_checkouts', 'id,campaign_id,amount_minor,currency_code,frequency,donation_kind,status,created_at,updated_at', 'donor_user_id', user.id),
    };
  }
  if (selected.includes('legal')) {
    result.legal = {
      acceptances: await rows('aluna_legal_acceptances', 'slug,version,accepted_at', 'user_id', user.id),
      privacy_acknowledgements: await rows('aluna_legal_acknowledgements', 'slug,version,acknowledged_at', 'user_id', user.id),
      privacy_requests: await rows('aluna_privacy_requests', 'id,request_type,details,export_scope,status,verification_status,submitted_at,deadline_at,public_response,completed_at', 'user_id', user.id),
    };
  }
  return result;
}
