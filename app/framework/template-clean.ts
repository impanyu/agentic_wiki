import type {EntityDb,Queryable} from '@/app/entity-db/client';
import {matchColumn,type Field} from './alignment';
// Template cleanup: one field per meaning in every class. A class's own field that means the same as an inherited field
// (or as another of its own) is merged into it; keys are written one way (lower case with underscores). The program
// proposes merges with the same match rules as the alignment of outside data, a model confirms them (one call per
// class), and the class's data follows: attribute and metric values move to the kept key for the class and its
// subclasses, and ranking criteria are updated. Every rename is recorded (field_renames).
type Row=Record<string,unknown>;
export type Merge={from:string;to:string;kind:'attribute'|'metric';why:'style'|'inherited'|'own'};
const KEY=/^[a-z][a-z0-9_]*$/;
const styleKey=(k:string)=>k.replace(/([a-z0-9])([A-Z])/g,'$1_$2').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').replace(/^(\d)/,'f_$1');
const fieldsOf=(s:Row):(Field&{deprecated?:boolean})[]=>[
 ...(Array.isArray(s.metrics)?s.metrics as Row[]:[]).map(f=>({...f,kind:'metric' as const})),
 ...(Array.isArray(s.attributes)?s.attributes as Row[]:[]).map(f=>({...f,kind:'attribute' as const}))].filter((f:Row)=>typeof f.key==='string'&&!f.deprecated) as never;

// The program's proposals for one class: its own fields against the inherited ones and against each other.
export function planClass(own:Field[],inherited:Field[]):Merge[]{
 const out:Merge[]=[];const inh=new Map(inherited.map(f=>[f.key,f]));const taken=new Set<string>();
 for(const f of own){
  if(inh.has(f.key))continue;// restating an inherited field keeps the same key: aligned already
  if(!KEY.test(f.key)){const k=styleKey(f.key);if(k&&k!==f.key){out.push({from:f.key,to:k,kind:f.kind,why:'style'});taken.add(f.key);continue;}}
  const same=(g:Field)=>g.kind===f.kind;
  const m=matchColumn(f.key,[],inherited.filter(same));
  if(m.decided){out.push({from:f.key,to:m.decided.key,kind:f.kind,why:'inherited'});taken.add(f.key);continue;}
 }
 // Two own fields with the same meaning: the later one merges into the earlier (templates list the main fields first).
 const rest=own.filter(f=>!inh.has(f.key)&&!taken.has(f.key));
 for(let i=0;i<rest.length;i++){const f=rest[i];if(taken.has(f.key))continue;
  const before=rest.slice(0,i).filter(g=>g.kind===f.kind&&!taken.has(g.key)).map(g=>({...g,match:[]}));
  const m=matchColumn(f.key,[],before);
  if(m.decided&&m.candidates[0].score>=0.9){out.push({from:f.key,to:m.decided.key,kind:f.kind,why:'own'});taken.add(f.key);}
 }
 return out;
}

async function confirm(type:string,merges:Merge[],own:Field[],inherited:Field[]):Promise<Merge[]>{
 const sem=merges.filter(m=>m.why!=='style');if(!sem.length)return merges;
 const all=new Map([...inherited,...own].map(f=>[f.key,f]));
 const d=(k:string)=>{const f=all.get(k);return {key:k,label:f?.label||'',unit:f?.unit||'',means:(f?.means||'').slice(0,160)};};
 const {respond}=await import('@/app/llm');
 const textOf=(out:unknown)=>((out as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(o=>o.content||[]).map(x=>x.type==='output_text'?x.text||'':'').join('');
 const j=JSON.parse(textOf(await respond({class:'fast',store:false,
  instructions:'Each pair is two fields of one class template. Answer whether they mean exactly the same thing for a member of the class (same quantity or property, same unit family), so one can replace the other. A narrower or qualified field (maximum width vs width, female rate vs rate, 5-year count vs count, a count vs a name) is NOT the same. JSON only: {"same":[true,false,…]} in the order given.',
  input:JSON.stringify({class:type,pairs:sem.map(m=>({a:d(m.from),b:d(m.to)}))}),text:{format:{type:'json_object'}},max_output_tokens:800} as never)));
 const ok=Array.isArray(j.same)?j.same as unknown[]:[];
 return [...merges.filter(m=>m.why==='style'),...sem.filter((_,i)=>ok[i]===true)];
}

// Applies one class's merges: its template, its and its subclasses' data, ranking criteria; records the renames.
export async function applyMerges(db:Queryable,type:string,merges:Merge[]):Promise<{attributes:number;observations:number}>{
 if(!merges.length)return {attributes:0,observations:0};
 const cur=(await db.query<{schema:Row}>('select schema from entity_types where type=$1',[type])).rows[0];if(!cur)return {attributes:0,observations:0};
 const schema={...cur.schema};const map=new Map(merges.map(m=>[m.from,m]));
 for(const list of ['metrics','attributes'] as const){
  const items=(Array.isArray(schema[list])?schema[list] as Row[]:[]);const keys=new Set(items.map(f=>String(f.key)));const out:Row[]=[];
  for(const f of items){const m=map.get(String(f.key));
   if(!m){out.push(f);continue;}
   // Merged into another field: the kept field gets the dropped one's sources and match words; a style rename keeps the field.
   if(m.why==='style'&&!keys.has(m.to)){out.push({...f,key:m.to});continue;}
   const keep=out.find(g=>g.key===m.to)||items.find(g=>g.key===m.to);
   if(keep){keep.sources=[...(Array.isArray(keep.sources)?keep.sources:[]),...(Array.isArray(f.sources)?f.sources:[])];keep.match=[...new Set([...(Array.isArray(keep.match)?keep.match as string[]:[]),String(f.key).replace(/_/g,' '),String(f.label||'')].filter(Boolean))];}
  }
  schema[list]=out;
 }
 for(const k of ['rankingCriteria','criteria'])if(Array.isArray(schema[k]))schema[k]=[...new Set((schema[k] as unknown[]).map(x=>typeof x==='string'&&map.has(x)?map.get(x)!.to:x))];
 if(Array.isArray(schema.composites))schema.composites=(schema.composites as Row[]).map(c=>({...c,inputs:(Array.isArray(c.inputs)?c.inputs as Row[]:[]).map(i=>typeof i.metric==='string'&&map.has(i.metric)?{...i,metric:map.get(i.metric)!.to}:i)}));
 // The class's page template names fields too (card, sections).
 const tpl=(await db.query<{template:Row}>('select template from entity_types where type=$1',[type])).rows[0]?.template||{};
 const swap=(v:unknown):unknown=>typeof v==='string'&&map.has(v)?map.get(v)!.to:Array.isArray(v)?[...new Set(v.map(swap))]:v&&typeof v==='object'?Object.fromEntries(Object.entries(v as Row).map(([k,x])=>[k,k==='metrics'||k==='card'||k==='fields'||k==='metric'?swap(x):k==='sections'?swap(x):x])):v;
 await db.query(`update entity_types set schema=$2::jsonb, template=$3::jsonb, updated_by='template-clean', updated_at=now() where type=$1`,[type,JSON.stringify(schema),JSON.stringify(swap(tpl))]);
 // The class and its subclasses' data.
 const {withSubtypes}=await import('@/app/entity-db/inherit');const types=await withSubtypes(db,type);
 let attributes=0,observations=0;
 for(const m of merges){
  if(m.kind==='attribute'){
   // A member holding both keeps the field's value; the other's differing value is archived, not lost.
   await db.query(`insert into attribute_archive(entity_id,type,key,value) select id, type, $1::text, attributes->$1::text from entities
     where (type = any($3::text[]) or also_types && $3::text[]) and attributes ? $1::text and attributes ? $2::text and attributes->$1::text is distinct from attributes->$2::text
     on conflict (entity_id,key) do update set value=excluded.value, at=now()`,[m.from,m.to,types]);
   attributes+=(await db.query(`update entities set attributes = (attributes - $1::text) || case when attributes ? $2::text then '{}'::jsonb else jsonb_build_object($2::text, attributes->$1::text) end
     where (type = any($3::text[]) or also_types && $3::text[]) and attributes ? $1::text returning id`,[m.from,m.to,types])).rows.length;
  }else{
   const unit=(await db.query<{unit:string}>('select unit from metrics where key=$1 order by version desc limit 1',[m.from])).rows[0]?.unit||'';
   await db.query(`insert into metrics(key,version,label,unit,kind,created_by,status,used) select $1::text,1,$2::text,$3::text,'observed','template-clean','published',true where not exists (select 1 from metrics where key=$1::text)`,[m.to,m.to.replace(/_/g,' ').replace(/^./,x=>x.toUpperCase()),unit]);
   const moved=await db.query<{entity_id:string}>(`with src as (delete from observations o using entities e where o.entity_id=e.id and o.metric=$1::text and (e.type = any($3::text[]) or e.also_types && $3::text[]) returning o.*)
     insert into observations(entity_id,metric,metric_version,value,period,source,retrieved_at) select entity_id,$2::text,0,value,period,source,retrieved_at from src on conflict do nothing returning entity_id`,[m.from,m.to,types]);
   observations+=moved.rows.length;
   if(moved.rows.length){const {syncLatest}=await import('@/app/entity-db/repo');await syncLatest(db as EntityDb,[...new Set(moved.rows.map(r=>r.entity_id))],[{key:m.to,version:0}]).catch(()=>{});}
  }
  await db.query(`update rankings set criteria=array_replace(criteria,$1::text,$2::text) where $1::text = any(criteria) and scope->>'type' = any($3::text[])`,[m.from,m.to,types]).catch(()=>{});
  await db.query(`insert into field_renames(type,from_key,to_key,kind,why) values ($1,$2,$3,$4,$5) on conflict (type,from_key) do update set to_key=excluded.to_key, at=now()`,[type,m.from,m.to,m.kind,m.why]);
 }
 return {attributes,observations};
}

// One pass over the classes not cleaned since their template last changed, most general first (a parent's merges are
// in place before its subclasses are planned against it).
export async function cleanTemplates(db:EntityDb,{limit=500,concurrency=8,model=true,dryRun=false,log=(e:Row)=>console.log('[template-clean]',JSON.stringify(e))}:{limit?:number;concurrency?:number;model?:boolean;dryRun?:boolean;log?:(e:Row)=>void}={}):Promise<{classes:number;merges:number;attributes:number;observations:number;sample:string[]}>{
 // The class tree walked here (reading each class row once), most general first.
 const all=(await db.query<{type:string;ext:string;done:boolean}>(`select type, coalesce(schema->>'extends','') ext,
   (schema ? 'cleanedAt' and schema->>'cleanedAt' >= coalesce(to_char(updated_at,'YYYY-MM-DD"T"HH24:MI:SS'),'')) done
   from entity_types where schema->>'kind'='class' and coalesce(schema->>'retiredInto','')=''`)).rows;
 const ext=new Map(all.map(r=>[r.type,r.ext]));
 const depthOf=(t:string)=>{let d=0;const seen=new Set<string>();for(let c=ext.get(t);c&&ext.has(c)&&!seen.has(c)&&d<20;c=ext.get(c)){seen.add(c);d++;}return d;};
 const rows=all.filter(r=>!r.done).map(r=>({type:r.type,depth:depthOf(r.type)})).sort((a,b)=>a.depth-b.depth||a.type.localeCompare(b.type)).slice(0,limit);
 const {effectiveType}=await import('@/app/entity-db/inherit');
 const out={classes:0,merges:0,attributes:0,observations:0,sample:[] as string[]};
 // Depth by depth, so parents are clean before their children.
 for(const depth of [...new Set(rows.map(r=>r.depth))]){
  const level=rows.filter(r=>r.depth===depth);let i=0;
  await Promise.all(Array.from({length:Math.min(concurrency,level.length)},async()=>{
   while(i<level.length){const {type}=level[i++];
    try{
     const ownSchema=(await db.query<{schema:Row}>('select schema from entity_types where type=$1',[type])).rows[0]?.schema||{};
     const parent=typeof ownSchema.extends==='string'?ownSchema.extends:'';
     const inherited=parent?fieldsOf((await effectiveType(db,parent)).schema):[];
     const {COMMON_CLASSES}=await import('./common-classes');const fw=new Map(Object.values(COMMON_CLASSES).flatMap(c=>c.fields).map(f=>[f.key,f]));
     const inh=inherited.map(f=>fw.has(f.key)?{...f,...fw.get(f.key)}:f);const own=fieldsOf(ownSchema);
     let merges=planClass(own,inh);
     if(model&&merges.some(m=>m.why!=='style'))merges=await confirm(type,merges,own,inh).catch(()=>merges.filter(m=>m.why==='style'));
     else if(!model)merges=merges.filter(m=>m.why==='style');
     // Values decide where both fields hold data for the same members: they must agree (median gap under 3%).
     if(merges.length){const {withSubtypes}=await import('@/app/entity-db/inherit');const types=await withSubtypes(db,type);const keep:Merge[]=[];
      for(const m of merges){if(m.why==='style'||m.kind!=='metric'){keep.push(m);continue;}
       const r=(await db.query<{n:number;gap:number|null}>(`with a as (select distinct on (o.entity_id) o.entity_id, o.value from observations o join entities e on e.id=o.entity_id where o.metric=$1 and e.type = any($3::text[]) order by o.entity_id, o.period desc),
         b as (select distinct on (o.entity_id) o.entity_id, o.value from observations o join entities e on e.id=o.entity_id where o.metric=$2 and e.type = any($3::text[]) order by o.entity_id, o.period desc)
         select count(*)::int n, percentile_cont(0.5) within group (order by abs(a.value-b.value)/nullif(greatest(abs(a.value),abs(b.value)),0)) gap from a join b using (entity_id)`,[m.from,m.to,types])).rows[0];
       if(r&&r.n>=3&&(r.gap??0)>0.03){log({type,refused:m.from+'→'+m.to,overlap:r.n,medianGap:r.gap});continue;}keep.push(m);}
      merges=keep;}
     if(dryRun){out.classes++;out.merges+=merges.length;for(const m of merges)if(out.sample.length<300)out.sample.push(type+': '+m.from+' → '+m.to+' ('+m.why+')');continue;}
     const r=await applyMerges(db,type,merges);
     await db.query(`update entity_types set schema = schema || jsonb_build_object('cleanedAt', to_char(now() + interval '1 second','YYYY-MM-DD"T"HH24:MI:SS')) where type=$1`,[type]);
     out.classes++;out.merges+=merges.length;out.attributes+=r.attributes;out.observations+=r.observations;
     if(merges.length)log({type,merges:merges.map(m=>m.from+'→'+m.to),...r});
    }catch(e){log({type,error:(e as Error).message});}
   }}));
 }
 return out;
}
