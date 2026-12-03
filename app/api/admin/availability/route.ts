import { NextResponse } from 'next/server';
import { getChatGPTUser,isAdminEmail } from '../../../chatgpt-auth';
import { ensureDatabase } from '../../../../db/runtime';
import { getAvailabilityRules,validAvailabilityDate,type AvailabilityRule } from '../../../lib/tour-availability';
async function authorized(){const user=await getChatGPTUser();return !!user&&isAdminEmail(user.email);}
export async function GET(){
  if(!await authorized())return NextResponse.json({error:'Acceso requerido.'},{status:403});
  return NextResponse.json({rules:await getAvailabilityRules()});
}
export async function POST(request:Request){
  if(!await authorized())return NextResponse.json({error:'Acceso requerido.'},{status:403});
  try{
    const body=await request.json() as Partial<AvailabilityRule>;
    const start=String(body.start||''),end=String(body.end||start);
    const scope=body.scope;
    const targets=Array.isArray(body.targets)?[...new Set(body.targets.map(String))]:[];
    if(!validAvailabilityDate(start)||!validAvailabilityDate(end)||end<start||!scope||!['all','tour','category','destination'].includes(scope)||
      (scope!=='all'&&(!targets.length||targets.length>500)))throw new Error('Revisa el rango de fechas y los elementos seleccionados.');
    const rule:AvailabilityRule={id:body.id?String(body.id):crypto.randomUUID(),start,end,scope,targets:scope==='all'?[]:targets,note:String(body.note||'').trim().slice(0,300)};
    const db=await ensureDatabase();
    if(body.id){
      const result=await db.prepare(`UPDATE settings SET value=json_set(value,(SELECT '$['||key||']' FROM json_each(settings.value) WHERE json_extract(value,'$.id')=?),json(?)),updated_at=? WHERE key='tour_availability' AND EXISTS(SELECT 1 FROM json_each(settings.value) WHERE json_extract(value,'$.id')=?)`)
        .bind(rule.id,JSON.stringify(rule),new Date().toISOString(),rule.id).run();
      if(!result.meta.changes)return NextResponse.json({error:'Este bloqueo ya no existe. Recarga la lista.'},{status:409});
      return NextResponse.json({ok:true});
    }
    await db.prepare(`INSERT INTO settings (key,value,updated_at) VALUES ('tour_availability',json_array(json(?)),?)
      ON CONFLICT(key) DO UPDATE SET value=json_insert(settings.value,'$[#]',json(?)),updated_at=excluded.updated_at`)
      .bind(JSON.stringify(rule),new Date().toISOString(),JSON.stringify(rule)).run();
    return NextResponse.json({ok:true});
  }catch(error){return NextResponse.json({error:error instanceof Error?error.message:'No se pudo guardar.'},{status:400});}
}
export async function DELETE(request:Request){
  if(!await authorized())return NextResponse.json({error:'Acceso requerido.'},{status:403});
  const {id}=await request.json() as {id?:string};
  if(!id)return NextResponse.json({error:'Bloqueo inválido.'},{status:400});
  const db=await ensureDatabase();
  await db.prepare(`UPDATE settings SET value=COALESCE((SELECT json_group_array(json(value)) FROM json_each(settings.value) WHERE json_extract(value,'$.id')<>?),'[]'),updated_at=? WHERE key='tour_availability'`)
    .bind(id,new Date().toISOString()).run();
  return NextResponse.json({ok:true});
}
