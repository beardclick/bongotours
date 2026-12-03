'use client';
import { useEffect,useState,type ReactNode } from 'react';
import { createPortal } from 'react-dom';
export function AdminToolbar({children,className}:{children:ReactNode;className:string}){
  const [target,setTarget]=useState<HTMLElement|null>(null);
  useEffect(()=>{setTarget(document.getElementById('admin-page-tools'))});
  const content=<div className={className}>{children}</div>;
  return target?createPortal(content,target):content;
}
