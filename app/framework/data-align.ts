import type {EntityDb} from '@/app/entity-db/client';
import {classFields,matchColumn,valuesFit,norm,FILLER,type Field} from './alignment';
// Stored data aligned to the cleaned templates, class by class: every attribute key and every measure an entity of the
// class holds must be a field of its class's template. A key that is not is decided once per class and key:
//  - the same field under another name (program match, or a model's proposal the data confirms) → renamed;
//  - real data readers want that the template lacks → added to the template as a defined field (the curator's
//    "add a defined field", with its meaning), so nothing useful leaves the pages;
//  - an identifier (a code in another catalogue) → moved to the entity's identifiers;
//  - bookkeeping (links to source pages, labels, query leftovers) → archived (attribute_archive, observation_archive),
//    never deleted.
// System bookkeeping keys are the framework's. A dry run decides and reports but writes nothing.
type Row=Record<string,unknown>;
// (app/framework/data-internal.ts keeps the same list: the bookkeeping never handed to pages.)
export const SYSTEM_KEYS=new Set(['intro_checked_at','description_source']);
const SOURCE='stored-data';
type Item={key:string;samples:unknown[];kind:'attribute'|'metric';n:number};
export type Outcome={to:'field';field:Field}|{to:'add';means:string;label:string;unit?:string;type?:string}|{to:'id'}|{to:'image'}|{to:'aliases'}|{to:'archive'};
// An image under an attribute key belongs in the entity's own image (a built-in field of every member).
const IMAGE_KEY=/^(image|image_url|img|photo|picture|thumbnail|logo_image)$/i;

const textOf=(o:unknown)=>((o as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(x=>x.content||[]).map(x=>x.type==='output_text'?x.text||'':'').join('');
async function ask(instructions:string,input:unknown):Promise<Row>{
 const {respond}=await import('@/app/llm');
 return respond({class:'fast',store:false,instructions,input:JSON.stringify(input),text:{format:{type:'json_object'}},max_output_tokens:3000} as never).then(o=>JSON.parse(textOf(o)) as Row).catch(()=>({}));
}

// Whether the members holding both keys hold the same values (the data's own check on a proposed rename). Numbers
// agree when the median gap is within 3%, text when four in five are equal. No overlap: unknown.
export async function dataAgrees(db:EntityDb,type:string,kind:'attribute'|'metric',from:string,to:string):Promise<boolean|null>{
 if(kind==='metric'){
  // Compared on the latest values (the snapshot every entity keeps), where both are for the same period.
  const r=(await db.query<{n:number;gap:number|null}>(`select count(*)::int n, percentile_cont(0.5) within group (order by abs(x-y)/nullif(greatest(abs(x),abs(y)),0)) gap
    from (select (latest->'metrics'->$2->>'value')::float8 x, (latest->'metrics'->$3->>'value')::float8 y from entities
     where type=$1 and latest->'metrics' ? $2 and latest->'metrics' ? $3 and latest->'metrics'->$2->>'period' = latest->'metrics'->$3->>'period') t where x is not null and y is not null`,[type,from,to])).rows[0];
  return r.n?(r.gap??0)<=0.03:null;
 }
 const r=(await db.query<{n:number;same:number}>(`select count(*)::int n, count(*) filter (where lower(attributes->>$2)=lower(attributes->>$3))::int same from entities where type=$1 and attributes ? $2 and attributes ? $3`,[type,from,to])).rows[0];
 return r.n?r.same/r.n>=0.8:null;
}

// The same check for many pairs at once (one pass over the class's data). Key "a|b" → agrees.
export async function pairsAgree(db:EntityDb,type:string,pairs:[string,string][],kind:'attribute'|'metric'):Promise<Map<string,boolean>>{
 const res=new Map<string,boolean>();if(!pairs.length)return res;
 const a=pairs.map(p=>p[0]),b=pairs.map(p=>p[1]);
 if(kind==='metric'){
  const r=(await db.query<{a:string;b:string;gap:number}>(`select p.a, p.b, percentile_cont(0.5) within group (order by abs(x-y)/nullif(greatest(abs(x),abs(y)),0)) gap
    from unnest($2::text[],$3::text[]) p(a,b) join entities e on e.type=$1 and e.latest->'metrics' ? p.a and e.latest->'metrics' ? p.b
     and e.latest->'metrics'->p.a->>'period' = e.latest->'metrics'->p.b->>'period',
     lateral (select (e.latest->'metrics'->p.a->>'value')::float8 x, (e.latest->'metrics'->p.b->>'value')::float8 y) v
    where x is not null and y is not null group by 1,2`,[type,a,b])).rows;
  for(const x of r)res.set(x.a+'|'+x.b,x.gap<=0.03);
 }else{
  const r=(await db.query<{a:string;b:string;n:number;same:number}>(`select p.a, p.b, count(*)::int n, count(*) filter (where lower(e.attributes->>p.a)=lower(e.attributes->>p.b))::int same
    from unnest($2::text[],$3::text[]) p(a,b) join entities e on e.type=$1 and e.attributes ? p.a and e.attributes ? p.b group by 1,2`,[type,a,b])).rows;
  for(const x of r)res.set(x.a+'|'+x.b,x.n>0&&x.same/x.n>=0.8);
 }
 return res;
}

// Words that qualify a quantity: two keys where one carries such a word and the other does not (summer medals vs
// medals, male life expectancy vs life expectancy), or that name different aggregates (GNI vs GDP), are different
// fields even when their numbers happen to agree.
const QUALIFIERS=['summer','winter','male','female','men','women','boys','girls','urban','rural','adult','adults','child','children','youth','elderly','ppp','capita','growth','net','gross','real','export','exports','import','imports','private','public','primary','secondary','tertiary','min','max','minimum','maximum','average','median','mean'];
// Words that name opposite or different things: keys that differ in them are never the same field.
const RIVALS=[['gni','gdp'],['co2','methane','ghg'],['births','deaths'],['birth','death'],['land','water','total'],['start','end'],['begin','end'],['first','last'],
 ['opening','closing'],['opened','closed'],['founded','dissolved'],['entries','starts'],['wins','losses'],['home','away'],['high','low'],['upper','lower'],
 ['arrivals','departures'],['inbound','outbound'],['buy','sell'],['bid','ask'],['height','width','depth','length'],['latitude','longitude'],['lat','lon','lng']];
export function qualifiersDiffer(a:string,b:string):boolean{
 const w=(k:string)=>new Set(k.toLowerCase().replace(/([a-z])([A-Z])/g,'$1 $2').split(/[^a-z0-9]+/).filter(Boolean));
 const x=w(a),y=w(b);
 if(QUALIFIERS.some(q=>x.has(q)!==y.has(q)))return true;
 return RIVALS.some(g=>{const i=g.filter(v=>x.has(v)),j=g.filter(v=>y.has(v));return i.length>0&&j.length>0&&i.join()!==j.join();});
}

// When no data can show that two keys hold the same thing (the field is still empty), their names must say the same
// thing: the words either has beyond the other are only filler or units, both ways ("area_km2" = "area"; not
// "citations" = "citations_5y", "states" = "country", "country_code" = "country").
const FORM=new Set(['code','name','label','id','iso','url']);
export function sameName(key:string,f:Field):boolean{
 if((f.match||[]).some(m=>norm(m)===norm(key)))return true;
 const ws=(s:string)=>norm(s).split(' ').filter(Boolean).map(w=>w.length>3&&w.endsWith('s')&&!w.endsWith('ss')?w.slice(0,-1):w);
 const a=ws(key),b=ws(f.key),A=new Set(a),B=new Set(b);
 const loose=(w:string)=>FILLER.has(w)&&!FORM.has(w);
 return a.some(w=>B.has(w))&&a.every(w=>B.has(w)||loose(w))&&b.every(w=>A.has(w)||loose(w))&&!qualifiersDiffer(key,f.key);
}

export function noMoreThan(key:string,f:Field):boolean{
 const k=norm(key),fw=new Set([...norm(f.key).split(' '),...norm(f.label||'').split(' ')]);
 if((f.match||[]).some(m=>norm(m)===k))return true;
 const extra=k.split(' ').filter(w=>w&&!fw.has(w)&&!fw.has(w.replace(/s$/,'')));
 return extra.length<k.split(' ').length&&extra.every(w=>FILLER.has(w));
}

// Class-wide updates run in batches, each its own short statement: one statement over a large class held its rows
// for twenty minutes and stalled index builds, vacuum and other writers. Each batch leaves rows that no longer match.
const BATCH=2000;
async function batched(db:{query:EntityDb['query']},sql:string,params:unknown[]):Promise<void>{
 for(let i=0;i<10000;i++){const r=await db.query(sql,params);if(r.rows.length<BATCH)break;}
}

async function decide(db:EntityDb,type:string,items:Item[],fields:Field[],members:number,{model,dryRun}:{model:boolean;dryRun:boolean}):Promise<Map<string,Outcome>>{
 const out=new Map<string,Outcome>();const byKey=new Map(fields.map(f=>[f.key,f]));
 const stored=new Map((await db.query<{column_name:string;field:string;decided_by:string}>('select column_name, field, decided_by from field_mappings where source=$1 and type=$2',[SOURCE,type])).rows.map(r=>[r.column_name,r]));
 const open:Item[]=[];
 for(const it of items){const s=stored.get(it.key);
  if(s){if(s.decided_by==='id')out.set(it.key,{to:'id'});else if(s.decided_by==='image')out.set(it.key,{to:'image'});else if(s.decided_by==='aliases')out.set(it.key,{to:'aliases'});else if(s.field&&byKey.get(s.field))out.set(it.key,{to:'field',field:byKey.get(s.field)!});else if(!s.field)out.set(it.key,{to:'archive'});else open.push(it);continue;}
  if(it.kind==='attribute'&&/Label$/.test(it.key)){out.set(it.key,{to:'archive'});continue;}
  if(it.kind==='attribute'&&IMAGE_KEY.test(it.key)){out.set(it.key,{to:'image'});continue;}
  const m=matchColumn(it.key,it.samples,fields.filter(f=>f.kind===it.kind));
  if(m.decided&&!qualifiersDiffer(it.key,m.decided.key)){const ag=await dataAgrees(db,type,it.kind,it.key,m.decided.key);
   if(ag===true||(ag===null&&sameName(it.key,m.decided))){out.set(it.key,{to:'field',field:m.decided});continue;}}
  open.push(it);
 }
 if(open.length&&model){
  // Units of the stored measures, for the model and for the unit check.
  const defs=new Map((await db.query<{key:string;label:string;unit:string;description:string}>(`select distinct on (key) key, label, coalesce(unit,'') unit, coalesce(description,'') description from metrics where key = any($1::text[]) order by key, version desc`,[open.filter(i=>i.kind==='metric').map(i=>i.key)])).rows.map(r=>[r.key,r]));
  for(let i=0;i<open.length;i+=40){const part=open.slice(i,i+40);
   const j=await ask(`Entities of the class "${type}" hold values under keys that are not fields of its template. Decide each key:
- "field": the template field that means exactly the same thing: the same property or quantity, the same unit and the same basis. A related but different quantity is NOT the same: another gas, disease, vaccine, age group, sex, season (summer medals are not total medals), aggregate (GNI is not GDP), period length, a total vs a share or per-person figure, a sub-index vs an index, a narrower or qualified key. When unsure, do not choose "field".
- "add": real information about the members that readers of a "${type}" page would want and the template lacks. Give a one-sentence meaning, a short label, and for text its type (text, number, date, url, entity).
- "id": an identifier or code of the member in another catalogue or database.
- "aliases": the member's own name in another language or spelling (name_nl, product_name_en, native_name).
- "archive": bookkeeping: links to source pages (a product's page on a shop or database is not its maker's website), display labels of other keys (keys ending in Label), coordinates already held as latitude and longitude, query leftovers, page or wiki artefacts, values about something other than the member, or a duplicate of another key in a different form.
JSON only: {"keys":{"<key>":{"to":"field|add|id|aliases|archive","field":"…","label":"…","means":"…","type":"…"}}}.`,
    {class:type,members,fields:fields.map(f=>({key:f.key,kind:f.kind,unit:f.unit||'',means:(f.means||f.label||'').slice(0,120)})),
     keys:part.map(p=>({key:p.key,kind:p.kind,heldBy:p.n,samples:p.samples.slice(0,4),...(defs.get(p.key)?{label:defs.get(p.key)!.label,unit:defs.get(p.key)!.unit,means:defs.get(p.key)!.description.slice(0,160)}:{})}))});
   for(const p of part){const d=((j.keys||{}) as Record<string,Row>)[p.key];if(!d)continue;
    const to=String(d.to||'');
    if(to==='field'){const f=byKey.get(String(d.field||''));
     // A model's rename must fit the field's values and, where members hold both, agree with the data.
     // Measures need the data's agreement (members holding both); a text attribute that no member holds together with
     // the field cannot conflict with it, so the model's judgement stands.
     const agrees=f&&f.kind===p.kind&&!qualifiersDiffer(p.key,f.key)&&valuesFit(f,p.samples)?await dataAgrees(db,type,p.kind,p.key,f.key):false;
     // With no data to compare, the key must say no more than the field (extra words only filler: "official website"
     // is website; "nylon line capacity" is not line capacity, nor is a bare "url" a website), or be one of its match words.
     if(f&&(agrees===true||(agrees===null&&p.kind==='attribute'&&noMoreThan(p.key,f)&&sameName(p.key,f)))){out.set(p.key,{to:'field',field:f});continue;}}
    if(to==='id'&&p.kind==='attribute'){out.set(p.key,{to:'id'});continue;}
    if(to==='aliases'&&p.kind==='attribute'){out.set(p.key,{to:'aliases'});continue;}
    if(to==='archive'){out.set(p.key,{to:'archive'});continue;}
    // Kept as a new field when the data is real and held by enough members; otherwise archived.
    const enough=p.n>=Math.max(3,Math.ceil(members*0.05));
    if(!enough){out.set(p.key,{to:'archive'});continue;}
    const def=defs.get(p.key);
    out.set(p.key,{to:'add',label:String(d.label||def?.label||p.key.replace(/_/g,' ')),means:String(d.means||def?.description||'').slice(0,300),
     ...(p.kind==='metric'?{unit:def?.unit||''}:{type:String(d.type||'text')})});
   }
  }
 }
 // A key about to be added that holds the same values as a template field, or as another key being added, is that
 // field under another name (four spellings of one region, a GDP under two names): one field, not several.
 const words=(k:string)=>new Set(k.toLowerCase().replace(/([a-z])([A-Z])/g,'$1 $2').split(/[^a-z0-9]+/).filter(w=>w.length>2&&!['pct','usd','per','index','rate','total','share','name','code'].includes(w)));
 const adds=[...items].filter(it=>out.get(it.key)?.to==='add'&&!stored.has(it.key)).sort((a,b)=>b.n-a.n||a.key.length-b.key.length);
 // Candidate pairs (an added key and an earlier one or a template field of the same kind; measures only when their
 // names share a word), all checked against the data in one pass.
 const pairs:[string,string][]=[];
 for(let i=0;i<adds.length;i++){const it=adds[i],w=words(it.key);
  const before=[...fields.filter(f=>f.kind===it.kind).map(f=>f.key),...adds.slice(0,i).filter(x=>x.kind===it.kind).map(x=>x.key)];
  for(const k of before)if(it.kind==='attribute'||[...words(k)].some(x=>w.has(x)))pairs.push([it.key,k]);}
 const agree=await pairsAgree(db,type,pairs.filter(p=>adds.find(a=>a.key===p[0])!.kind==='metric'),'metric');
 for(const [k,v] of await pairsAgree(db,type,pairs.filter(p=>adds.find(a=>a.key===p[0])!.kind==='attribute'),'attribute'))agree.set(k,v);
 const byField=new Map(fields.map(f=>[f.key,f]));const kept=new Map<string,Field>();
 for(const it of adds){const o=out.get(it.key) as Extract<Outcome,{to:'add'}>;
  const same=pairs.filter(p=>p[0]===it.key&&agree.get(p[0]+'|'+p[1])&&!qualifiersDiffer(p[0],p[1])).map(p=>byField.get(p[1])||kept.get(p[1])).find(Boolean);
  if(same)out.set(it.key,{to:'field',field:same});else kept.set(it.key,{key:it.key,kind:it.kind,label:o.label,means:o.means,unit:o.unit});}
 if(!dryRun)for(const [k,o] of out)if(!stored.has(k))
  await db.query(`insert into field_mappings(source,type,column_name,field,decided_by) values ($1,$2,$3,$4,$5) on conflict (source,type,column_name) do update set field=excluded.field, decided_by=excluded.decided_by, updated_at=now()`,
   [SOURCE,type,k,o.to==='field'?o.field.key:o.to==='add'?k:'',o.to==='field'?'data-align':o.to==='add'?'template-add':o.to==='id'?'id':o.to==='image'?'image':o.to==='aliases'?'aliases':'archive']);
 return out;
}

// Adds defined fields to a class's own template.
async function addFields(db:EntityDb,type:string,add:{key:string;kind:'attribute'|'metric';label:string;means:string;unit?:string;type?:string}[]):Promise<void>{
 if(!add.length)return;
 const cur=(await db.query<{schema:Row}>('select schema from entity_types where type=$1',[type])).rows[0];if(!cur)return;
 const s={...cur.schema};
 for(const list of ['attributes','metrics'] as const){const have=Array.isArray(s[list])?[...(s[list] as Row[])]:[];const keys=new Set(have.map(f=>f.key));
  for(const a of add.filter(x=>(x.kind==='metric')===(list==='metrics'))){if(keys.has(a.key))continue;
   have.push(list==='metrics'?{key:a.key,label:a.label,unit:a.unit||'',means:a.means,addedBy:'data-align'}:{key:a.key,label:a.label,kind:a.type||'text',means:a.means,addedBy:'data-align'});}
  s[list]=have;}
 await db.query(`update entity_types set schema=$2::jsonb, updated_at=now() where type=$1`,[type,JSON.stringify(s)]);
}

// One class's own members (entities whose type is the class).
export async function alignClassData(db:EntityDb,type:string,{model=true,dryRun=false}:{model?:boolean;dryRun?:boolean}={}):Promise<Row>{
 const fields=await classFields(db,type);if(!fields.length)return {type,skipped:'no template'};
 const allowed=new Set(fields.map(f=>f.key));
 const members=(await db.query<{n:number}>('select count(*)::int n from entities where type=$1',[type])).rows[0].n;
 const attrs=(await db.query<{k:string;n:number;s:unknown[]}>(`select k, count(*)::int n, (array_agg(attributes->k))[1:5] s from entities, jsonb_object_keys(attributes) k where type=$1 group by k`,[type])).rows
  .filter(r=>!allowed.has(r.k)&&!SYSTEM_KEYS.has(r.k));
 const mets=(await db.query<{k:string;n:number;s:unknown[]}>(`select k, count(*)::int n, (array_agg(latest->'metrics'->k->'value'))[1:5] s from entities, jsonb_object_keys(latest->'metrics') k where type=$1 and position('@' in k)=0 group by k`,[type])).rows
  .filter(r=>!allowed.has(r.k));
 const items:Item[]=[...attrs.map(r=>({key:r.k,samples:r.s,kind:'attribute' as const,n:r.n})),...mets.map(r=>({key:r.k,samples:r.s,kind:'metric' as const,n:r.n}))];
 if(!items.length)return {type,clean:true};
 const d=await decide(db,type,items,fields,members,{model,dryRun});
 const renamed:string[]=[],added:string[]=[],ids:string[]=[],archived:string[]=[],images:string[]=[],aliases:string[]=[];
 for(const it of items){const o=d.get(it.key);if(!o)continue;
  if(o.to==='field')renamed.push(it.key+'→'+o.field.key);else if(o.to==='add')added.push(it.key);else if(o.to==='id')ids.push(it.key);else if(o.to==='image')images.push(it.key);else if(o.to==='aliases')aliases.push(it.key);else archived.push(it.key);}
 if(dryRun)return {type,members,renamed,added,ids,images,aliases,archived};
 await addFields(db,type,items.filter(it=>d.get(it.key)?.to==='add').map(it=>{const o=d.get(it.key) as Extract<Outcome,{to:'add'}>;return {key:it.key,kind:it.kind,label:o.label,means:o.means,unit:o.unit,type:o.type};}));
 const {syncLatest}=await import('@/app/entity-db/repo');
 for(const it of items){const o=d.get(it.key);if(!o||o.to==='add'||(o.to==='field'&&o.field.key===it.key))continue;
  if(it.kind==='attribute'){
   if(o.to==='archive')await db.query(`insert into attribute_archive(entity_id,type,key,value) select id, type, $2::text, attributes->$2::text from entities where type=$1 and attributes ? $2::text on conflict (entity_id,key) do update set value=excluded.value, at=now()`,[type,it.key]);
   // Another name of the member joins its aliases.
   if(o.to==='aliases')await batched(db,`update entities set aliases = array_append(aliases, attributes->>$2::text) where id in (select id from entities where type=$1 and attributes ? $2::text
     and jsonb_typeof(attributes->$2::text)='string' and length(attributes->>$2::text) <= 200 and not (attributes->>$2::text = any(aliases)) and attributes->>$2::text <> name limit ${BATCH}) returning 1`,[type,it.key]);
   if(o.to==='image')await batched(db,`update entities set image = attributes->>$2::text where id in (select id from entities where type=$1 and attributes ? $2::text
     and jsonb_typeof(attributes->$2::text)='string' and coalesce(image,'')='' and attributes->>$2::text <> '' limit ${BATCH}) returning 1`,[type,it.key]);
   // An identifier joins the entity's identifiers (an existing one is kept).
   if(o.to==='id')await batched(db,`update entities set ids = ids || jsonb_build_object($2::text, attributes->>$2::text) where id in (select id from entities where type=$1 and attributes ? $2::text
     and jsonb_typeof(attributes->$2::text) in ('string','number') and not (ids ? $2::text) limit ${BATCH}) returning 1`,[type,it.key]).catch(()=>{});
   const to=o.to==='field'?o.field.key:'';
   // A member that already holds the field keeps its value; the other key's differing value is archived, not lost.
   if(to)await db.query(`insert into attribute_archive(entity_id,type,key,value) select id, type, $2::text, attributes->$2::text from entities
     where type=$1 and attributes ? $2::text and attributes ? $3::text and attributes->$2::text is distinct from attributes->$3::text on conflict (entity_id,key) do update set value=excluded.value, at=now()`,[type,it.key,to]);
   await batched(db,`update entities set attributes = (attributes - $2::text) || case when $3::text = '' or attributes ? $3::text then '{}'::jsonb else jsonb_build_object($3::text, attributes->$2::text) end
     where id in (select id from entities where type=$1 and attributes ? $2::text limit ${BATCH}) returning 1`,[type,it.key,to]);
  }else if(o.to==='field'){
   // A value that collides with one the field already holds is archived, not dropped.
   await db.query(`insert into observation_archive(entity_id,metric,value,period,source,retrieved_at) select o.entity_id,o.metric,o.value,o.period,o.source,o.retrieved_at
     from observations o join entities e on e.id=o.entity_id where e.type=$1 and o.metric=$2::text
      and exists (select 1 from observations x where x.entity_id=o.entity_id and x.metric=$3::text and x.metric_version=0 and x.period=o.period and x.source=o.source)`,[type,it.key,o.field.key]);
   const moved=await db.query<{entity_id:string}>(`with src as (delete from observations o using entities e where o.entity_id=e.id and o.metric=$2::text and e.type=$1 returning o.*)
     insert into observations(entity_id,metric,metric_version,value,period,source,retrieved_at) select entity_id,$3::text,0,value,period,source,retrieved_at from src on conflict do nothing returning entity_id`,[type,it.key,o.field.key]);
   if(moved.rows.length)await syncLatest(db,[...new Set(moved.rows.map(r=>r.entity_id))],[{key:o.field.key,version:0}]).catch(()=>{});
  }else{
   const gone=await db.query<{entity_id:string}>(`with src as (delete from observations o using entities e where o.entity_id=e.id and o.metric=$2::text and e.type=$1 returning o.*)
     insert into observation_archive(entity_id,metric,value,period,source,retrieved_at) select entity_id,metric,value,period,source,retrieved_at from src returning entity_id`,[type,it.key]);
   if(gone.rows.length)await syncLatest(db,[...new Set(gone.rows.map(r=>r.entity_id))],[{key:it.key,version:0}]).catch(()=>{});
  }
 }
 return {type,members,renamed,added,ids,images,aliases,archived};
}

export async function alignAllData(db:EntityDb,{limit=5000,concurrency=6,model=true,dryRun=false,log=(e:Row)=>console.log('[data-align]',JSON.stringify(e))}:{limit?:number;concurrency?:number;model?:boolean;dryRun?:boolean;log?:(e:Row)=>void}={}):Promise<{classes:number;renamed:number;added:number;ids:number;archived:number;sample:Row[]}>{
 const types=(await db.query<{type:string}>(`select type from (select type, count(*) n from entities group by type) x where exists (select 1 from entity_types et where et.type=x.type) order by n limit $1`,[limit])).rows.map(r=>r.type);
 const out={classes:0,renamed:0,added:0,ids:0,archived:0,sample:[] as Row[]};let i=0;
 const len=(r:Row,k:string)=>((r[k] as string[]|undefined)||[]).length;
 await Promise.all(Array.from({length:Math.min(concurrency,types.length)},async()=>{while(i<types.length){const t=types[i++];
  try{const r=await alignClassData(db,t,{model,dryRun});out.classes++;
   out.renamed+=len(r,'renamed');out.added+=len(r,'added');out.ids+=len(r,'ids');out.archived+=len(r,'archived');
   const any=len(r,'renamed')+len(r,'added')+len(r,'ids')+len(r,'archived');if(any&&out.sample.length<200)out.sample.push(r);if(any)log(r);}
  catch(e){log({type:t,error:(e as Error).message});}}}));
 return out;
}
