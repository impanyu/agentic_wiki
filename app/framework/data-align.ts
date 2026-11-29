import type {EntityDb} from '@/app/entity-db/client';
import {classFields,matchColumn,valuesFit,type Field} from './alignment';
// Stored data aligned to the cleaned templates, class by class: every attribute key and every measure an entity of the
// class holds must be a field of its class's template. A key that is not is aligned like an outside column (a stored
// decision, the program's match rules, a model once per class and key); aligned keys are renamed, the rest are moved to
// the archive (attribute_archive, observation_archive), never deleted. System bookkeeping keys are the framework's.
type Row=Record<string,unknown>;
export const SYSTEM_KEYS=new Set(['intro_checked_at','description_source']);
const SOURCE='stored-data';

async function decide(type:string,items:{key:string;samples:unknown[];kind:'attribute'|'metric'}[],fields:Field[],db:EntityDb,model:boolean):Promise<Map<string,Field|null>>{
 const out=new Map<string,Field|null>();const byKey=new Map(fields.map(f=>[f.key,f]));
 const stored=new Map((await db.query<{column_name:string;field:string}>('select column_name, field from field_mappings where source=$1 and type=$2',[SOURCE,type])).rows.map(r=>[r.column_name,r.field]));
 const ask:typeof items=[];
 for(const it of items){
  if(stored.has(it.key)){out.set(it.key,byKey.get(stored.get(it.key)!)||null);continue;}
  const same=fields.filter(f=>f.kind===it.kind);const m=matchColumn(it.key,it.samples,same);
  if(m.decided){out.set(it.key,m.decided);continue;}
  ask.push(it);
 }
 if(ask.length&&model){
  const {respond}=await import('@/app/llm');
  const textOf=(o:unknown)=>((o as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(x=>x.content||[]).map(x=>x.type==='output_text'?x.text||'':'').join('');
  for(let i=0;i<ask.length;i+=40){const part=ask.slice(i,i+40);
   const j=await respond({class:'fast',store:false,
    instructions:'Entities of a class hold values under keys that are not fields of the class template. For each key, give the template field that means exactly the same thing (same property or quantity, same unit family), or "" when none does. A narrower or qualified key is not the same field. JSON only: {"keys":{"<key>":"<field or empty>"}}.',
    input:JSON.stringify({class:type,fields:fields.map(f=>({key:f.key,kind:f.kind,unit:f.unit||'',means:(f.means||f.label||'').slice(0,120)})),keys:part.map(p=>({key:p.key,kind:p.kind,samples:p.samples.slice(0,4)}))}),
    text:{format:{type:'json_object'}},max_output_tokens:1500} as never).then(o=>JSON.parse(textOf(o))).catch(()=>({keys:{}}));
   for(const p of part){const f=byKey.get(String((j.keys||{})[p.key]||''))||null;out.set(p.key,f&&f.kind===p.kind&&valuesFit(f,p.samples)?f:null);}
  }
 }
 for(const it of items)if(!stored.has(it.key)&&out.has(it.key))
  await db.query(`insert into field_mappings(source,type,column_name,field,decided_by) values ($1,$2,$3,$4,'data-align') on conflict (source,type,column_name) do update set field=excluded.field, updated_at=now()`,[SOURCE,type,it.key,out.get(it.key)?.key||'']);
 return out;
}

// One class's own members (entities whose type is the class).
export async function alignClassData(db:EntityDb,type:string,{model=true,dryRun=false}:{model?:boolean;dryRun?:boolean}={}):Promise<Row>{
 const fields=await classFields(db,type);if(!fields.length)return {type,skipped:'no template'};
 const allowed=new Set(fields.map(f=>f.key));
 const attrs=(await db.query<{k:string;n:number;s:unknown[]}>(`select k, count(*)::int n, (array_agg(attributes->k))[1:5] s from entities, jsonb_object_keys(attributes) k where type=$1 group by k`,[type])).rows
  .filter(r=>!allowed.has(r.k)&&!SYSTEM_KEYS.has(r.k));
 const mets=(await db.query<{k:string;n:number;s:unknown[]}>(`select o.metric k, count(*)::int n, (array_agg(o.value))[1:5] s from observations o join entities e on e.id=o.entity_id where e.type=$1 group by o.metric`,[type])).rows
  .filter(r=>!allowed.has(r.k));
 const items=[...attrs.map(r=>({key:r.k,samples:r.s,kind:'attribute' as const})),...mets.map(r=>({key:r.k,samples:r.s,kind:'metric' as const}))];
 if(!items.length)return {type,clean:true};
 const d=await decide(type,items,fields,db,model);
 const renamed:string[]=[],archived:string[]=[];
 for(const it of items){const f=d.get(it.key);if(f===undefined)continue;
  if(f)renamed.push(it.key+'→'+f.key);else archived.push(it.key);
  if(dryRun)continue;
  if(it.kind==='attribute'){
   if(!f)await db.query(`insert into attribute_archive(entity_id,type,key,value) select id, type, $2::text, attributes->$2::text from entities where type=$1 and attributes ? $2::text on conflict (entity_id,key) do update set value=excluded.value, at=now()`,[type,it.key]);
   await db.query(`update entities set attributes = (attributes - $2::text) || case when $3::text = '' or attributes ? $3::text then '{}'::jsonb else jsonb_build_object($3::text, attributes->$2::text) end where type=$1 and attributes ? $2::text`,[type,it.key,f?.key||'']);
  }else{
   if(f){
    // Same move as a template merge, for this class's own members only: insert under the field, archive the rest.
    const moved=await db.query<{entity_id:string}>(`with src as (delete from observations o using entities e where o.entity_id=e.id and o.metric=$2::text and e.type=$1 returning o.*)
      insert into observations(entity_id,metric,metric_version,value,period,source,retrieved_at) select entity_id,$3::text,0,value,period,source,retrieved_at from src on conflict do nothing returning entity_id`,[type,it.key,f.key]);
    if(moved.rows.length){const {syncLatest}=await import('@/app/entity-db/repo');await syncLatest(db,[...new Set(moved.rows.map(r=>r.entity_id))],[{key:f.key,version:0}]).catch(()=>{});}
   }else{
    const gone=await db.query<{entity_id:string}>(`with src as (delete from observations o using entities e where o.entity_id=e.id and o.metric=$2::text and e.type=$1 returning o.*)
      insert into observation_archive(entity_id,metric,value,period,source,retrieved_at) select entity_id,metric,value,period,source,retrieved_at from src returning entity_id`,[type,it.key]);
    if(gone.rows.length){const {syncLatest}=await import('@/app/entity-db/repo');await syncLatest(db,[...new Set(gone.rows.map(r=>r.entity_id))],[{key:it.key,version:0}]).catch(()=>{});}
   }
  }
 }
 return {type,renamed,archived};
}

export async function alignAllData(db:EntityDb,{limit=5000,concurrency=6,model=true,dryRun=false,log=(e:Row)=>console.log('[data-align]',JSON.stringify(e))}:{limit?:number;concurrency?:number;model?:boolean;dryRun?:boolean;log?:(e:Row)=>void}={}):Promise<{classes:number;renamed:number;archived:number;sample:Row[]}>{
 const types=(await db.query<{type:string}>(`select type from (select type, count(*) n from entities group by type) x where exists (select 1 from entity_types et where et.type=x.type) order by n limit $1`,[limit])).rows.map(r=>r.type);
 const out={classes:0,renamed:0,archived:0,sample:[] as Row[]};let i=0;
 await Promise.all(Array.from({length:Math.min(concurrency,types.length)},async()=>{while(i<types.length){const t=types[i++];
  try{const r=await alignClassData(db,t,{model,dryRun});out.classes++;const rn=(r.renamed as string[]|undefined)||[],ar=(r.archived as string[]|undefined)||[];
   out.renamed+=rn.length;out.archived+=ar.length;if((rn.length||ar.length)&&out.sample.length<200)out.sample.push(r);if(rn.length||ar.length)log(r);}
  catch(e){log({type:t,error:(e as Error).message});}}}));
 return out;
}
