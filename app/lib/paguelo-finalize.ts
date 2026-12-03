import { ensureDatabase } from '../../db/runtime';
import { ensureCouponSchema, validateCoupon, type CouponItem } from './coupons';
import { getChatGPTUser } from '../chatgpt-auth';
import { notifyNewBooking } from './email';
import { syncBookingToNotion } from './notion';

type BookingRow={reference:string;customer_name:string;email:string;phone:string;tour_slug:string;tour_date:string;quantity:number;price_mode:string;total:number;status:string;payment_method:string;admin_notes?:string|null;notion_page_id?:string|null};
type PendingItem={tourSlug?:unknown;tourName?:unknown;tourDate?:unknown;quantity?:unknown;priceMode?:unknown;total?:unknown};
type PendingPayload={contact:Record<string,unknown>;items:PendingItem[];subtotal:number;discount:number;total:number;couponCode?:string;checkoutKey?:string};
const money=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;

export async function finalizePagueloOrder(checkoutKey:string,paymentReference:string,confirmed=false,provider:'paguelo'|'yappy'='paguelo'){
  const db=await ensureDatabase();await ensureCouponSchema(db);
  const pendingRow=await db.prepare('SELECT payload FROM pending_payments WHERE provider=? AND reference=?').bind(provider,checkoutKey).first<{payload:string}>();
  if(!pendingRow)return{ok:false as const,error:'No encontramos los datos del pedido. Inicia el pago de nuevo.',status:404};
  let payload:PendingPayload;
  try{payload=JSON.parse(pendingRow.payload) as PendingPayload;}catch{return{ok:false as const,error:'Los datos del pedido están dañados.',status:400};}
  const total=Math.max(0,Number(payload.total||0));
  const items=Array.isArray(payload.items)?payload.items:[];
  const contact=payload.contact&&typeof payload.contact==='object'?payload.contact:{};
  const key=String(payload.checkoutKey||checkoutKey);
  if(!items.length||!contact.customerName||!contact.email||!contact.phone||total<=0)return{ok:false as const,error:'Faltan datos del pedido pagado.',status:400};
  const previous=await db.prepare('SELECT * FROM bookings WHERE checkout_key=? AND payment_method=? ORDER BY id').bind(key,provider).all();
  if(previous.results.length){
    if(confirmed){
      const now=new Date().toISOString();
      const statements=[];
      for(const row of previous.results as BookingRow[]){
        if (provider === 'paguelo' ? !['pending','confirmed'].includes(row.status) : ['completed','confirmed'].includes(row.status)) continue;
        const note = provider === 'paguelo' ? 'Pago verificado con Páguelo Fácil' : 'Pago aprobado por Yappy';
        statements.push(db.prepare(`UPDATE bookings SET status='completed',payment_reference=?,updated_at=? WHERE reference=? AND status=?`).bind(paymentReference,now,row.reference,row.status));
        statements.push(db.prepare(`INSERT INTO booking_status_history (booking_reference,status,note,changed_by,created_at) SELECT ?,'completed',?,?,? WHERE changes()=1`).bind(row.reference,note,provider,now));
      }
      if(statements.length)await db.batch(statements);
    }
    await db.prepare(`UPDATE pending_payments SET status='completed' WHERE provider=? AND reference=?`).bind(provider,checkoutKey).run();
    const updated=await db.prepare('SELECT * FROM bookings WHERE checkout_key=? AND payment_method=? ORDER BY id').bind(key,provider).all();
    return{ok:true as const,orders:updated.results as BookingRow[],recovered:true,contact,items,total,subtotal:payload.subtotal,discount:payload.discount,couponCode:payload.couponCode};
  }
  const user=await getChatGPTUser();const now=new Date().toISOString();const email=String(contact.email).trim().toLowerCase();
  const cartItems=items.map(item=>({tourSlug:String(item.tourSlug??''),total:Math.max(0,Number(item.total||0))})) as CouponItem[];
  const cartSubtotal=cartItems.reduce((sum,item)=>sum+item.total,0);const paidDiscount=Math.max(0,Number(payload.discount||0));
  if(Math.abs(Math.max(0,cartSubtotal-paidDiscount)-total)>0.01)return{ok:false as const,error:'El resumen del carrito no coincide con el pago.',status:400};
  const couponCode=String(payload.couponCode??'').trim();
  const couponResult=couponCode?await validateCoupon(db,{code:couponCode,items:cartItems,email,userId:user?.userId,checkoutKey:key}):null;
  const coupon=couponResult?.valid?couponResult:null;
  let allocated=0;const eligibleIndexes=coupon?items.map((item,index)=>coupon.eligibleSlugs.has(String(item.tourSlug??''))?index:-1).filter(i=>i>=0):[];const lastEligible=eligibleIndexes.at(-1);
  const checkoutHash = provider === 'paguelo' ? Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))).toString('hex').slice(0, 20).toUpperCase() : null;
  const records=items.map((item,index)=>{const slug=String(item.tourSlug??'');if(!slug||!item.tourDate||!item.quantity||!item.priceMode)throw new Error('Uno de los productos pagados está incompleto.');const eligible=Boolean(coupon?.eligibleSlugs.has(slug));const itemDiscount=!coupon||!eligible?0:index===lastEligible?money(paidDiscount-allocated):money(paidDiscount*(Number(item.total)/coupon.eligibleSubtotal));allocated=money(allocated+itemDiscount);return{tourSlug:slug,tourDate:String(item.tourDate),quantity:Math.max(1,Number(item.quantity)),priceMode:String(item.priceMode),unitTotal:Math.max(0,Number(item.total||0)),discount:itemDiscount,total:money(Math.max(0,Number(item.total||0))-itemDiscount),reference:checkoutHash ? `BO-PF-${checkoutHash}-${index+1}` : `BO-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0,4).toUpperCase()}`};});
  const status=confirmed?'completed':'pending';
  const providerName=provider==='yappy'?'Yappy':'Paguelo Fácil';
  const note=confirmed?`Pago aprobado por ${providerName} (IPN)`:`Pago con tarjeta (${providerName}) — pendiente de verificación`;
  const statements=[];
  for(const r of records){statements.push(db.prepare(`INSERT OR IGNORE INTO bookings (reference,user_id,tour_slug,customer_name,email,phone,tour_date,quantity,price_mode,total,payment_method,payment_reference,coupon_code,discount_amount,cart_subtotal,checkout_key,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(r.reference,user?.userId??null,r.tourSlug,String(contact.customerName),email,String(contact.phone),r.tourDate,r.quantity,r.priceMode,r.total,provider,paymentReference,couponCode||null,r.discount,cartSubtotal,key,status,now,now));statements.push(db.prepare(`INSERT INTO booking_status_history (booking_reference,status,note,changed_by,created_at) SELECT ?,?,?,?,? WHERE changes()=1`).bind(r.reference,status,note,email,now));}
  if(coupon&&records[0])statements.push(db.prepare(`INSERT OR IGNORE INTO coupon_redemptions (coupon_id,checkout_key,booking_reference,user_id,email,discount_amount,created_at) VALUES (?,?,?,?,?,?,?)`).bind(coupon.coupon.id,key,records[0].reference,user?.userId??null,email,paidDiscount,now));
  statements.push(db.prepare(`UPDATE pending_payments SET status='completed' WHERE provider=? AND reference=?`).bind(provider,checkoutKey));
  const writes = await db.batch(statements);
  const saved=await db.prepare('SELECT * FROM bookings WHERE checkout_key=? AND email=? ORDER BY id').bind(key,email).all();
  const orders=saved.results as BookingRow[];
  const inserted = new Set(records.filter((_, i) => writes[i * 2]?.meta.changes === 1).map(record => record.reference));
  for(const order of orders){if (!inserted.has(order.reference)) continue; await notifyNewBooking(db,order);const pageId=await syncBookingToNotion(order);if(pageId)await db.prepare('UPDATE bookings SET notion_page_id=? WHERE reference=?').bind(pageId,order.reference).run();}
  return{ok:true as const,orders,contact,items,total,subtotal:payload.subtotal,discount:payload.discount,couponCode:payload.couponCode};
}
