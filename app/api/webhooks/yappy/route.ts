import { NextResponse } from 'next/server';
import { ensureDatabase } from '../../../../db/runtime';
import { verifyYappyHash,yappyConfig } from '../../../lib/yappy';
import { finalizePagueloOrder } from '../../../lib/paguelo-finalize';

export async function GET(request:Request){
  const url=new URL(request.url),orderId=url.searchParams.get('orderId')||'',status=url.searchParams.get('status')||'',hash=url.searchParams.get('hash')||url.searchParams.get('Hash')||'',domain=url.searchParams.get('domain')||'';
  const config=yappyConfig();
  if(domain!==config.domain||!await verifyYappyHash(orderId,status,domain,hash))return NextResponse.json({success:false},{status:403});
  const db=await ensureDatabase();
  const pending=await db.prepare("SELECT reference FROM pending_payments WHERE provider='yappy' AND reference=?").bind(orderId).first();
  if(!pending)return NextResponse.json({success:false,error:'order_not_found'},{status:404});
  if(status==='E'){
    const result=await finalizePagueloOrder(orderId,orderId,true,'yappy');
    return NextResponse.json({success:result.ok});
  }
  const state=status==='R'?'rejected':status==='C'?'cancelled':status==='X'?'expired':'pending';
  await db.prepare("UPDATE pending_payments SET status=? WHERE provider='yappy' AND reference=?").bind(state,orderId).run();
  return NextResponse.json({success:true});
}
