import { NextRequest, NextResponse } from 'next/server';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { openPinnedOriginal, originalFileHeaders, originalFileResponse, type AuthorizedFile } from '@/lib/privacy-original-download';
import { privacyIdPattern } from '@/lib/privacy-requests-server';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { db,user } = await requireAlunaSuperAdmin();
  const { id } = await params;
  const source = request.nextUrl.searchParams.get('source') ?? '';
  const record = request.nextUrl.searchParams.get('record') ?? '';
  const version = request.nextUrl.searchParams.get('version') ?? '';
  const deny = () => new NextResponse('Original unavailable.',{ status:404,headers:originalFileHeaders });
  if (!privacyIdPattern.test(id) || !privacyIdPattern.test(record) || !['post','message','contribution'].includes(source) || !/^[a-f0-9]{64}$/.test(version)) return deny();
  const { data,error } = await db.rpc('aluna_preview_privacy_original',{
    p_request:id,p_admin:user.id,p_kind:source,p_record:record,
  }).maybeSingle<AuthorizedFile & { version:string }>();
  if (error || !data || data.version !== version) return deny();
  const original = await openPinnedOriginal(request,data);
  return original ? originalFileResponse(original,data.path) : deny();
}
