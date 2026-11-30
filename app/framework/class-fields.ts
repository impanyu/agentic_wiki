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
  // The Refinery's outputs are fields of the classes they are computed for: a derived measure (index, ratio, score)
  // defined over this class or one of its ancestors is declared by that definition.
  const derived=(await db.query<{key:string}>(`with recursive up(t,d) as (select $1::text, 0 union all select e.schema->>'extends', up.d+1 from up join entity_types e on e.type=up.t
     where coalesce(e.schema->>'extends','')<>'' and up.d<12)
   select distinct m.key from metrics m where m.kind='derived' and m.definition->'scope'->>'type' in (select t from up)`,[type])).rows;
  for(const d of derived)if(!rows.some(r=>r.key===d.key&&r.kind==='metric'))rows.push({key:d.key,kind:'metric'});
  if(!rows.length)continue;
  // Only the difference is written (a refresh of an unchanged class writes nothing).
  await db.tx(async q=>{const j=JSON.stringify(rows);
   await q.query(`delete from class_fields c where c.type=$1 and not exists (select 1 from jsonb_array_elements($2::jsonb) x where x->>'key'=c.key and x->>'kind'=c.kind)`,[type,j]);
   await q.query(`insert into class_fields(type,key,kind) select $1, x->>'key', x->>'kind' from jsonb_array_elements($2::jsonb) x on conflict do nothing`,[type,j]);});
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

// Classes with writes outside their templates in the last day (template_violations), most first: each is aligned
// again (data-align: renamed, added as a defined field, identifiers, archived) and its counts cleared.
export async function realignViolations(db:EntityDb,{limit=10}:{limit?:number}={}):Promise<{classes:number;results:Row[]}>{
 const types=(await db.query<{type:string}>(`select type from template_violations where last_at > now() - interval '1 day' group by type order by sum(n) desc limit $1`,[limit]).catch(()=>({rows:[]}))).rows.map(r=>r.type);
 const {alignClassData}=await import('./data-align');const results:Row[]=[];
 for(const t of types){try{const r=await alignClassData(db,t);results.push(r);await db.query('delete from template_violations where type=$1',[t]);}catch(e){results.push({type:t,error:(e as Error).message});}}
 return {classes:types.length,results};
}
