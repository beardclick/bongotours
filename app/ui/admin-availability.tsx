'use client';
import { useEffect,useState,type FormEvent } from 'react';
import type { AvailabilityRule } from '../lib/tour-availability';
import { displayDate } from '../lib/display-date';
import { PaginatedItems } from './admin-pagination';
import { AdminToolbar } from './admin-toolbar';

type Option={id:string;name:string};
const scopeNames={all:'Todos los tours',tour:'Tours específicos',category:'Categorías',destination:'Destinos'};
export function AdminAvailability({tours,categories,destinations}:{tours:Option[];categories:Option[];destinations:Option[]}){
  const [rules,setRules]=useState<AvailabilityRule[]>([]);
  const [creating,setCreating]=useState(false);
  const [editing,setEditing]=useState<AvailabilityRule|null>(null);
  const [scope,setScope]=useState<AvailabilityRule['scope']>('all');
  const [selected,setSelected]=useState<string[]>([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const options=scope==='tour'?tours:scope==='category'?categories:destinations;
  async function load(){const response=await fetch('/api/admin/availability',{cache:'no-store'});if(!response.ok)throw new Error('No se pudo cargar la disponibilidad.');setRules((await response.json()).rules);}
  useEffect(()=>{void load().catch(error=>setMessage(error.message))},[]);
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setMessage('');
    const form=new FormData(event.currentTarget);
    try{
      const response=await fetch('/api/admin/availability',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:editing?.id,start:form.get('start'),end:form.get('end')||form.get('start'),scope,targets:selected,note:form.get('note')})});
      const data=await response.json();if(!response.ok)throw new Error(data.error);
      await load();setCreating(false);setSelected([]);setMessage('Fechas bloqueadas.');
    }catch(error){setMessage(error instanceof Error?error.message:'No se pudo guardar.')}finally{setBusy(false)}
  }
  async function remove(rule:AvailabilityRule){
    if(!confirm('¿Desbloquear estas fechas? Otros bloqueos que coincidan seguirán aplicándose.'))return;
    setBusy(true);
    try{const response=await fetch('/api/admin/availability',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({id:rule.id})});if(!response.ok)throw new Error('No se pudo desbloquear.');await load();setMessage('Bloqueo eliminado.');}
    catch(error){setMessage(error instanceof Error?error.message:'No se pudo desbloquear.')}finally{setBusy(false)}
  }
  function targetNames(rule:AvailabilityRule){const list=rule.scope==='tour'?tours:rule.scope==='category'?categories:destinations;return rule.targets.map(id=>list.find(option=>option.id===id)?.name||id).join(', ');}
  return <section className="admin-list"><AdminToolbar className="admin-list__head"><button type="button" className="button button--primary button--small" onClick={()=>{setEditing(null);setCreating(true);setScope('all');setSelected([])}}>Bloquear fechas</button></AdminToolbar>
    {creating&&<form key={editing?.id||"new"} className="admin-form" onSubmit={save}><h2>{editing?"Editar bloqueo":"Bloquear disponibilidad"}</h2><div className="form-row"><label>Desde<input name="start" type="date" defaultValue={editing?.start} required/></label><label>Hasta<input name="end" type="date" defaultValue={editing?.end}/><small>Déjalo vacío para bloquear solo un día.</small></label></div>
      <label>Aplicar a<select value={scope} onChange={event=>{setScope(event.target.value as AvailabilityRule['scope']);setSelected([])}}>{Object.entries(scopeNames).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      {scope!=='all'&&<fieldset className="availability-targets"><legend>Selecciona uno o varios</legend>{options.map(option=><label className="check-row" key={option.id}><input type="checkbox" checked={selected.includes(option.id)} onChange={event=>setSelected(current=>event.target.checked?[...current,option.id]:current.filter(id=>id!==option.id))}/>{option.name}</label>)}{!options.length&&<p>No hay opciones disponibles.</p>}</fieldset>}
      <label>Nota interna<input name="note" maxLength={300} defaultValue={editing?.note}/></label><div className="admin-form__actions"><button type="button" className="button" onClick={()=>setCreating(false)}>Cancelar</button><button className="button button--primary" disabled={busy}>{busy?'Guardando…':'Guardar bloqueo'}</button></div></form>}
    <PaginatedItems className="admin-content-rows">{rules.map(rule=><article key={rule.id}><div><b>{displayDate(rule.start)}{rule.start!==rule.end&&` — ${displayDate(rule.end)}`}</b><small>{scopeNames[rule.scope]}{rule.scope!=='all'&&` · ${targetNames(rule)}`}</small>{rule.note&&<small>{rule.note}</small>}</div><div className="admin-row-actions"><button type="button" disabled={busy} onClick={()=>{setEditing(rule);setScope(rule.scope);setSelected(rule.targets);setCreating(true)}}>Editar</button><button type="button" disabled={busy} onClick={()=>void remove(rule)}>Desbloquear</button></div></article>)}</PaginatedItems>
    {!rules.length&&!creating&&<p className="admin-message">No hay fechas bloqueadas.</p>}{message&&<p role="status" className="admin-message">{message}</p>}
  </section>;
}
