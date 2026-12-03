import { env } from 'cloudflare:workers';
function runtimeValue(key:string){return String((env as unknown as Record<string,unknown>)[key]??'').trim()}
const baseUrl=()=>runtimeValue('PAGUELO_ENV')==='production'?'https://secure.paguelofacil.com':'https://sandbox.paguelofacil.com';
export const pagueloDescription = (checkoutKey: string) => `Reserva Bongo Outdoors | ${checkoutKey}`;

export function pagueloTransactionFields(data: Record<string, unknown>) {
  return new Map(Object.entries(data).map(([key, value]) => [key.toLowerCase(), String(value ?? '').trim()]));
}

export async function getPagueloTransaction(reference: string) {
  if (!/^[a-z0-9_-]{1,100}$/i.test(reference)) return null;
  const token = runtimeValue('PAGUELO_TOKEN');
  if (!token) throw new Error('La consulta de Páguelo Fácil no está configurada.');
  const host = runtimeValue('PAGUELO_ENV') === 'production'
    ? 'https://admin.paguelofacil.com'
    : 'https://sandbox.paguelofacil.com';
  const url = new URL('/PFManagementServices/api/v1/MerchantTransactions', host);
  url.searchParams.set('filter', `codOper::${reference}`);
  const response = await fetch(url, {
    headers: { Authorization: token, Accept: 'application/json' },
    cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('No se pudo consultar el pago con Páguelo Fácil.');
  const result = await response.json() as { success?: boolean; data?: Record<string, unknown>[]; headerStatus?: { code?: number | string } };
  if (String(result.headerStatus?.code) === '410') {
    throw new Error('Páguelo Fácil rechazó la credencial de consulta del comercio (410).');
  }
  if (result.success === false || !Array.isArray(result.data)) {
    const code = String(result.headerStatus?.code ?? '');
    throw new Error(`Páguelo Fácil no devolvió la información de la transacción${/^\d{3}$/.test(code) ? ` (${code})` : ''}.`);
  }
  return result.data.map(pagueloTransactionFields).find((row) => row.get('codoper') === reference) ?? null;
}
function hexEncode(value:string){return value.split('').map(c=>c.charCodeAt(0).toString(16).padStart(2,'0').toUpperCase()).join('')}
export type PagueloLink={success:boolean;url?:string;code?:string;message?:string};
export async function pagueloCreateLink(p:{amount:number;description:string;returnUrl:string;parm1?:string}):Promise<PagueloLink>{
  const cclw=runtimeValue('PAGUELO_CCLW');
  if(!cclw)return{success:false,message:'Paguelo Fácil no está configurado.'};
  const params=new URLSearchParams();
  params.set('CCLW',cclw);
  params.set('CMTN',Number(p.amount).toFixed(2));
  params.set('CDSC',p.description.slice(0,150));
  params.set('RETURN_URL',hexEncode(p.returnUrl));
  if(p.parm1)params.set('PARM_1',p.parm1.slice(0,150));
  params.set('CARD_TYPE','CARD');
  params.set('EXPIRES_IN','3600');
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),20000);
  try{
    const res=await fetch(`${baseUrl()}/LinkDeamon.cfm`,{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'*/*'},body:params.toString()});
    const data=await res.json() as {success?:boolean;message?:string;data?:{url?:string;code?:string}};
    return{success:Boolean(data?.success),url:data?.data?.url,code:data?.data?.code,message:data?.message};
  }catch(e){return{success:false,message:controller.signal.aborted?'Paguelo Fácil tardó demasiado en responder. Tu carrito se conserva. Intenta nuevamente.':'No pudimos conectar con Paguelo Fácil. Revisa tu conexión e intenta nuevamente.'}}finally{clearTimeout(timeout)}
}
