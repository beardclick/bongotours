import { NextResponse } from 'next/server';
import { ensureDatabase } from '../../../../../db/runtime';

export async function GET(request:Request){
  const orderId=new URL(request.url).searchParams.get('orderId')||'';
  if(!/^[A-Z0-9]{8,15}$/.test(orderId))return NextResponse.json({error:'Orden inválida.'},{status:400});
  const db=await ensureDatabase();
  const pending=await db.prepare("SELECT status FROM pending_payments WHERE provider='yappy' AND reference=?").bind(orderId).first<{status:string}>();
  if(!pending)return NextResponse.json({error:'No encontramos el pago.'},{status:404});
  if(pending.status!=='completed')return NextResponse.json({status:pending.status});
  const orders=await db.prepare("SELECT reference,tour_slug,tour_date,quantity,price_mode,total,status,payment_method FROM bookings WHERE payment_method='yappy' AND payment_reference=? ORDER BY id").bind(orderId).all();
  return NextResponse.json({status:'completed',orders:orders.results});
}
