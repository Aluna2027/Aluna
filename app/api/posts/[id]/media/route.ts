import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { streamPrivateMedia } from '@/lib/private-media';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const client = await createClient();
  const [{ data: { user } }, { data: { session } }] = await Promise.all([
    client.auth.getUser(), client.auth.getSession(),
  ]);
  if (!user || !session?.access_token) return new NextResponse('Unauthorized', { status: 401 });

  // The post lookup uses the normal RLS policy, so this route cannot disclose a
  // post attachment to a caller who cannot read its parent post.
  const { data: post } = await client.from('posts').select('media_path').eq('id', id).maybeSingle();
  if (!post?.media_path) return new NextResponse('Not found', { status: 404 });
  return streamPrivateMedia(request, 'post-media', post.media_path, id);
}
