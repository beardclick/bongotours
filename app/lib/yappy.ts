import { env } from 'cloudflare:workers';

const runtime=(key:string)=>String((env as unknown as Record<string,unknown>)[key]??process.env[key]??'').trim();
export function yappyConfig(){
  const mode=runtime('YAPPY_MODE')==='production'?'production':'sandbox';
  const base=mode==='sandbox'?'https://api-comecom-uat.yappycloud.com':'https://apipagosbg.bgeneral.cloud';
  return {mode,base,merchantId:runtime('YAPPY_MERCHANT_ID'),secretKey:runtime('YAPPY_SECRET_KEY'),domain:runtime('YAPPY_DOMAIN')||'https://bongoutdoors.com',aliasYappy:runtime('YAPPY_ALIAS')};
}
export function yappyConfigured(){const c=yappyConfig();return Boolean(c.merchantId&&c.secretKey&&c.domain);}

export async function yappyRequest(body:Record<string,unknown>,token?:string){
  const config=yappyConfig();
  const response=await fetch(`${config.base}${token?'/payments/payment-wc':'/payments/validate/merchant'}`,{
    method:'POST',headers:{'content-type':'application/json',...(token?{Authorization:token}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(15000),
  });
  const data=await response.json().catch(()=>null) as {status?:{code?:unknown;description?:unknown};body?:Record<string,unknown>}|null;
  if(!response.ok||!data?.body)throw new Error(String(data?.status?.description||'Yappy no pudo procesar la solicitud.'));
  return data;
}

export async function verifyYappyHash(orderId:string,status:string,domain:string,hash:string){
  const {secretKey}=yappyConfig();
  if(!secretKey||!orderId||!status||!domain||!hash)return false;
  try{
    const decoded=atob(secretKey);
    const key=decoded.split('.')[0];
    if(!key)return false;
    const cryptoKey=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const signature=new Uint8Array(await crypto.subtle.sign('HMAC',cryptoKey,new TextEncoder().encode(`${orderId}${status}${domain}`)));
    const expected=[...signature].map(v=>v.toString(16).padStart(2,'0')).join('');
    if(expected.length!==hash.length)return false;
    let mismatch=0;for(let i=0;i<expected.length;i++)mismatch|=expected.charCodeAt(i)^hash.toLowerCase().charCodeAt(i);
    return mismatch===0;
  }catch{return false;}
}
