import { NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';
import { ensureDatabase } from '../../../../db/runtime';
import { priceCheckoutItems,type CheckoutItemInput } from '../../../lib/checkout-pricing';
import { validateCoupon,type CouponItem } from '../../../lib/coupons';
import { verifyTurnstile } from '../../../lib/turnstile';
import { getPaymentMethods } from '../../../lib/settings';
import { yappyConfig,yappyRequest } from '../../../lib/yappy';
import { getChatGPTUser } from '../../../chatgpt-auth';

export async function POST(request:Request){
  let pendingOrderId='';
  try{
    if(!(await getPaymentMethods()).yappy)return NextResponse.json({success:false,message:'El pago con Yappy está deshabilitado temporalmente.'},{status:400});
    const body=await request.json() as Record<string,unknown>;
    if(body.liabilityAccepted!==true)return NextResponse.json({success:false,message:'Debes aceptar la Liberación de Responsabilidad.'},{status:400});
    if(!await verifyTurnstile(request,body.turnstileToken,'checkout'))return NextResponse.json({success:false,message:'Completa la verificación de seguridad.'},{status:400});
    const config=yappyConfig();
    if(!config.merchantId||!config.secretKey)return NextResponse.json({success:false,message:'Yappy aún no está configurado para este comercio.'},{status:503});
    const contact=body.contact&&typeof body.contact==='object'?body.contact as Record<string,unknown>:{};
    const customerName=String(contact.customerName??'').trim().slice(0,120),email=String(contact.email??'').trim().toLowerCase().slice(0,254),phone=String(contact.phone??'').trim().slice(0,40);
    if(customerName.length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||phone.length<7)return NextResponse.json({success:false,message:'Revisa tu nombre, correo y teléfono.'},{status:400});
    const aliasYappy = config.mode === 'sandbox' && config.aliasYappy
      ? config.aliasYappy
      : String(body.aliasYappy ?? '').trim();
    if (!/^6\d{7}$/.test(aliasYappy)) {
      return NextResponse.json({ success: false, message: 'Escribe el celular registrado en Yappy: 8 dígitos, sin +507.' }, { status: 400 });
    }
    const [{items,subtotal},db,user]=await Promise.all([priceCheckoutItems(Array.isArray(body.items)?body.items as CheckoutItemInput[]:[]),ensureDatabase(),getChatGPTUser()]);
    const checkoutKey=String(body.checkoutKey??crypto.randomUUID()).trim().slice(0,80),couponCode=String(body.couponCode??'').trim();
    const priorOrders=await db.prepare('SELECT reference FROM bookings WHERE checkout_key=? LIMIT 1').bind(checkoutKey).first();
    if(priorOrders)return NextResponse.json({success:false,message:'Este carrito ya tiene una orden registrada. Revisa Mi cuenta antes de volver a pagar.'},{status:409});
    const recent=await db.prepare("SELECT payload,created_at FROM pending_payments WHERE provider='yappy' AND status='pending' ORDER BY created_at DESC LIMIT 20").all<{payload:string;created_at:string}>();
    const nowMs=Date.now();
    for(const attempt of recent.results){try{const previous=JSON.parse(attempt.payload) as {checkoutKey?:string};if(previous.checkoutKey===checkoutKey&&nowMs-Date.parse(attempt.created_at)<8*60*1000)return NextResponse.json({success:false,message:'Ya hay un intento Yappy activo para este carrito. Espera su resultado antes de iniciar otro.'},{status:409});}catch{}}
    const couponResult=couponCode?await validateCoupon(db,{code:couponCode,items:items as CouponItem[],email,userId:user?.userId,checkoutKey}):null;
    if(couponResult&&!couponResult.valid)return NextResponse.json({success:false,message:couponResult.error},{status:400});
    const coupon=couponResult?.valid?couponResult:null,total=coupon?.total??subtotal;
    if(total<=0)return NextResponse.json({success:false,message:'El total debe ser mayor a cero para pagar con Yappy.'},{status:400});
    const site=String((env as unknown as Record<string,unknown>).SITE_URL||new URL(request.url).origin).replace(/\/$/,'');
    const orderId=`Y${Date.now().toString(36)}${crypto.randomUUID().replaceAll('-','').slice(0,5)}`.slice(0,15).toUpperCase();pendingOrderId=orderId;
    const payload=JSON.stringify({contact:{customerName,email,phone},items,subtotal,discount:coupon?.discount??0,total,couponCode:coupon?.code??'',checkoutKey});
    await db.prepare(`INSERT INTO pending_payments (provider,reference,payload,status,created_at) VALUES ('yappy',?,?, 'pending',?)`).bind(orderId,payload,new Date().toISOString()).run();
    const auth=await yappyRequest({merchantId:config.merchantId,urlDomain:config.domain});
    const token=String(auth.body?.token??'');
    const paymentDate = Number(auth.body?.epochTime);
    if (!token || !Number.isSafeInteger(paymentDate) || paymentDate <= 0) {
      throw new Error('Yappy no devolvió los datos de autorización del comercio.');
    }
    const transaction = await yappyRequest({
      merchantId: config.merchantId,
      orderId,
      domain: config.domain,
      paymentDate,
      aliasYappy,
      ipnUrl: `${site}/api/webhooks/yappy`,
      shipping: '0.00',
      discount: (coupon?.discount ?? 0).toFixed(2),
      taxes: '0.00',
      subtotal: subtotal.toFixed(2),
      total: total.toFixed(2),
    }, token);
    const {transactionId,documentName,token:paymentToken}=transaction.body??{};
    if(!transactionId||!documentName||!paymentToken)throw new Error(String(transaction.status?.description||'Yappy no devolvió los datos necesarios para abrir el pago.'));
    const sdkUrl=config.mode==='sandbox'?'https://bt-cdn-uat.yappycloud.com/v1/cdn/web-component-btn-yappy.js':'https://bt-cdn.yappy.cloud/v1/cdn/web-component-btn-yappy.js';
    return NextResponse.json({success:true,orderId,sdkUrl,body:{transactionId,documentName,token:paymentToken}});
  }catch(error){if(pendingOrderId){try{const db=await ensureDatabase();await db.prepare("UPDATE pending_payments SET status='failed' WHERE provider='yappy' AND reference=? AND status='pending'").bind(pendingOrderId).run()}catch{}}return NextResponse.json({success:false,message:error instanceof Error?error.message:'No se pudo iniciar Yappy.'},{status:502});}
}
