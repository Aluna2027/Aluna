import { NextRequest, NextResponse } from 'next/server';
import { uuidPattern } from '@/lib/community-safety';
import { streamPrivateMedia } from '@/lib/private-media';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidPattern.test(id)) return new NextResponse('Not found', { status: 404 });

  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return new NextResponse('Unauthorized', { status: 401 });

  const { data } = await client.from('direct_messages').select('media_path, conversation_id').eq('id', id).maybeSingle();
  if (!data?.media_path) return new NextResponse('Not found', { status: 404 });
  return streamPrivateMedia(request, 'message-media', data.media_path, data.conversation_id);
}
