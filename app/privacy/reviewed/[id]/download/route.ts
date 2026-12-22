import { NextRequest } from 'next/server';
import { downloadReviewedRecords } from '@/lib/privacy-reviewed-download';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return downloadReviewedRecords(request,(await params).id,false);
}
