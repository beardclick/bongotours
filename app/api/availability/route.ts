import { NextResponse } from 'next/server';
import { tourBlockedRanges } from '../../lib/tour-availability';
export async function GET(request:Request) {
  const slug = new URL(request.url).searchParams.get('tour') || '';
  if (!slug || slug.length>160) return NextResponse.json({error:'Tour inválido.'},{status:400});
  try { return NextResponse.json({ranges:await tourBlockedRanges(slug)},{headers:{'Cache-Control':'no-store'}}); }
  catch { return NextResponse.json({error:'No se pudo consultar la disponibilidad.'},{status:503}); }
}
