import { NextResponse } from 'next/server';
import { buildFaq } from '@/lib/faq';

export const dynamic = 'force-dynamic';

/** Official AI Week content for the Google Chat assistant. Public: schedule, Bazaar, Help Desk, floor walk, points, awards. */
export function GET() {
  return NextResponse.json(buildFaq(), { headers: { 'Cache-Control': 'public, max-age=300' } });
}
