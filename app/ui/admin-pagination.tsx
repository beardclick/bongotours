'use client';
import { Children, type ReactNode, useEffect, useState } from 'react';

export function PaginatedItems({children,className}:{children:ReactNode;className:string}){
  const items=Children.toArray(children);
  const [page,setPage]=useState(1);
  const pages=Math.max(1,Math.ceil(items.length/10));
  const current=Math.min(page,pages);
  const keys=items.map((item)=>typeof item==='object'&&item&&'key' in item?String(item.key):'').join('|');
  useEffect(()=>setPage(1),[keys]);
  return <><div className={className}>{items.slice((current-1)*10,current*10)}</div>{pages>1&&<nav className="admin-pagination" aria-label="Paginación del listado"><span>Página {current} de {pages} · {items.length} elementos</span><div><button type="button" disabled={current===1} onClick={()=>setPage(current-1)}>Anterior</button><button type="button" disabled={current===pages} onClick={()=>setPage(current+1)}>Siguiente</button></div></nav>}</>;
}
