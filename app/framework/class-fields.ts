import type {EntityDb} from '@/app/entity-db/client';
// The database's own enforcement of the templates. class_fields holds every class's allowed fields (its own, inherited
// and from interfaces), refreshed from the templates; triggers on entities and observations check each write against it.
// Modes (platform_state 'templates.enforce'): off, record (violations counted in template_violations, writes pass),
// enforce (a write with a field outside its class's template fails). The write door aligns before writing, so in
// enforce mode only writes that bypass it can fail.
type Row=Record<string,unknown>;
export async function refreshClassFields(db:EntityDb,{types}:{types?:string[]}={}):Promise<{types:number;fields:number}>{
 const {effectiveType}=await import('@/app/entity-db/inherit');
 const list=types||(await db.query<{type:string}>(`select type from entity_types where coalesce(schema->>'retiredInto','')=''`)).rows.map(r=>r.type);
 let fields=0;
 for(const type of list){
  const s=(await effectiveType(db,type).catch(()=>null))?.schema;if(!s)continue;
  const rows=[...(Array.isArray(s.metrics)?s.metrics as Row[]:[]).map(f=>({key:String(f.key),kind:'metric'})),...(Array.isArray(s.attributes)?s.attributes as Row[]:[]).map(f=>({key:String(f.key),kind:'attribute'}))]
   .filter(f=>f.key&&f.key!=='undefined');
  if(!rows.length)continue;
  await db.tx(async q=>{await q.query('delete from class_fields where type=$1',[type]);
   await q.query(`insert into class_fields(type,key,kind) select $1, x->>'key', x->>'kind' from jsonb_array_elements($2::jsonb) x on conflict do nothing`,[type,JSON.stringify(rows)]);});
  fields+=rows.length;
 }
 return {types:list.length,fields};
}
export async function enforcementMode(db:EntityDb):Promise<string>{
 return (await db.query<{m:string}>(`select value->>'mode' m from platform_state where key='templates.enforce'`)).rows[0]?.m||'off';
}
export async function setEnforcementMode(db:EntityDb,mode:'off'|'record'|'enforce'):Promise<void>{
 await db.query(`insert into platform_state(key,value) values ('templates.enforce',jsonb_build_object('mode',$1::text)) on conflict (key) do update set value=excluded.value, updated_at=now()`,[mode]);
}
