import { NextResponse } from 'next/server';
import { confirmPagueloPayment } from '../../../lib/paguelo-confirmation';
import { pagueloTransactionFields } from '../../../lib/paguelofacil';

// IPs de Paguelo Fácil (Live + Demo). No hay firma HMAC/token, así que esta es la capa de verificación.
const ALLOWED_IPS=new Set(['44.240.22.135','52.88.2.249','54.177.48.203','54.176.141.69']);

export async function POST(request:Request){
  try{
    const ip=String(request.headers.get('CF-Connecting-IP')??'').trim();
    if(!ip||!ALLOWED_IPS.has(ip))return NextResponse.json({ok:false,error:'Origen no autorizado.'},{status:401});
    const contentType=request.headers.get('content-type')||'';
    let body:Record<string,unknown>={};
    if(contentType.includes('application/json')){body=await request.json() as Record<string,unknown>;}
    else{const text=await request.text();const params=new URLSearchParams(text);body={};for(const [k,v] of params.entries())body[k]=v;}
    const fields = pagueloTransactionFields(body);
    const checkoutKey = fields.get('parm_1') || /^Reserva Bongo Outdoors \| ([a-z0-9_-]{1,80})$/i.exec(fields.get('description') || '')?.[1] || '';
    const oper = fields.get('codoper') || fields.get('oper');
    const estado = (fields.get('status') || fields.get('estado') || '').toLowerCase();
    if (!oper || !['1', 'aprobada', 'approved'].includes(estado)) return NextResponse.json({ok:true,ignored:true});
    const result = await confirmPagueloPayment(oper, checkoutKey, true);
    if(!result.ok)return NextResponse.json({ok:false,error:result.error},{status:result.status||400});
    return NextResponse.json({ok:true,orders:result.orders.length});
  }catch(e){return NextResponse.json({ok:false,error:e instanceof Error?e.message:'Error'},{status:503});}
}

export const PUT = POST;
