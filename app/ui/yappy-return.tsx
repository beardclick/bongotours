'use client';
import { useEffect,useState } from 'react';
import { SiteLink as Link } from './site-link';
import { CART_KEY } from './booking-widget';
export function YappyReturn(){
  const [message,setMessage]=useState('Esperando confirmación segura de Yappy…');
  useEffect(()=>{
    const orderId=new URLSearchParams(location.search).get('orderId')||'';let stopped=false,attempt=0;
    if(!/^[A-Z0-9]{8,15}$/.test(orderId)){setMessage('No encontramos los datos del pago.');return;}
    const poll=async()=>{
      if(stopped)return;attempt++;
      try{
        const response=await fetch(`/api/payments/yappy/status?orderId=${encodeURIComponent(orderId)}`,{cache:'no-store'}),data=await response.json() as {status?:string;orders?:Array<Record<string,unknown>>};
        if(data.status==='completed'&&data.orders?.length){
          const pending=JSON.parse(sessionStorage.getItem('bongo-pending-yappy')||'null');
          if(!pending){setMessage('Pago confirmado. Accede a Mi cuenta para ver tus reservas.');return;}
          sessionStorage.setItem('bongo-last-order',JSON.stringify({orders:data.orders,items:pending.items,contact:pending.contact,total:pending.total,subtotal:pending.subtotal,discount:pending.discount,couponCode:pending.couponCode,createdAt:new Date().toISOString()}));
          sessionStorage.removeItem('bongo-pending-yappy');sessionStorage.removeItem('bongo-checkout-draft');localStorage.removeItem(CART_KEY);
          window.location.replace('/orden/confirmada');return;
        }
        if(['rejected','cancelled','expired'].includes(data.status||'')){setMessage('El pago no se completó. Puedes volver al carrito e intentarlo nuevamente.');return;}
      }catch{}
      if(attempt>=60){setMessage('Aún esperamos la confirmación del banco. Revisa Mi cuenta en unos minutos; no vuelvas a pagar mientras verificamos.');return;}
      setTimeout(()=>void poll(),3000);
    };
    void poll();return()=>{stopped=true};
  },[]);
  return <div className="cart-empty"><span>…</span><h1>Verificando tu pago</h1><p>{message}</p><Link className="button button--primary" href="/carrito">Volver al carrito</Link></div>;
}
