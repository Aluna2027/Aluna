import { NextRequest } from 'next/server';
import { downloadPrivacyOriginal } from '@/lib/privacy-original-download';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return downloadPrivacyOriginal(request,(await params).id,false);
}
