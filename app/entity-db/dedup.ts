import type {Queryable,EntityDb} from './client';
// Entity identity across the type hierarchy. Topics may overlap (universities in Asia, research universities), so the
// same real thing can be collected from several places; it must stay one entity. Its "family" is where a duplicate
// can arise: its own type, its ancestors, its descendants, and — below a non-root parent — its siblings' subtrees
// (research_university and asian_university share university). Matching in the family uses the standard ids, then
// the normalised name with the same country (when both entities have one).
type Row={type:string;parent:string|null};
let cache:{at:number;parent:Map<string,string|null>;kids:Map<string,string[]>}|null=null;
async function hierarchy(db:Queryable){
 if(!cache||Date.now()-cache.at>60_000){
  const rows=(await db.query<Row>("select type, schema->>'extends' parent from entity_types")).rows;
  const parent=new Map<string,string|null>(),kids=new Map<string,string[]>();
  for(const r of rows){parent.set(r.type,r.parent||null);if(r.parent){const l=kids.get(r.parent)??[];l.push(r.type);kids.set(r.parent,l);}}
  cache={at:Date.now(),parent,kids};
 }
 return cache;
}
const subtree=(kids:Map<string,string[]>,root:string)=>{const out=[root],seen=new Set(out);for(let i=0;i<out.length&&out.length<800;i++)for(const k of kids.get(out[i])||[])if(!seen.has(k)){seen.add(k);out.push(k);}return out;};
export async function typeFamily(db:Queryable,type:string):Promise<string[]>{
 const h=await hierarchy(db);const out=new Set<string>(subtree(h.kids,type));
 // Ancestors (at most 8 levels).
 for(let t=h.parent.get(type)??null,n=0;t&&n<8;t=h.parent.get(t)??null,n++)out.add(t);
 // Siblings' subtrees, when the parent is itself a specific type (it extends something): not under a root such as
 // "place", where a city and a country may share a name.
 const p=h.parent.get(type)??null;
 if(p&&h.parent.get(p))for(const s of subtree(h.kids,p))out.add(s);
 return [...out];
}
export function clearFamilyCache(){cache=null;}

// One entity absorbs another: the dropped one's facts, relations, ids, aliases and attributes move to the kept one
// (the kept one's own values win), its page address redirects, and it is deleted.
export async function mergeEntities(edb:EntityDb,keepId:string,dropId:string):Promise<void>{
 if(keepId===dropId)return;
 await edb.tx(async db=>{
  await db.query(`update observations o set entity_id=$1::uuid where entity_id=$2::uuid and not exists (select 1 from observations x where x.entity_id=$1::uuid and x.metric=o.metric and x.period=o.period and x.source=o.source)`,[keepId,dropId]);
  await db.query(`update relations r set subject_id=$1::uuid where subject_id=$2::uuid and object_id<>$1::uuid and not exists (select 1 from relations x where x.subject_id=$1::uuid and x.predicate=r.predicate and x.object_id=r.object_id)`,[keepId,dropId]);
  await db.query(`update relations r set object_id=$1::uuid where object_id=$2::uuid and subject_id<>$1::uuid and not exists (select 1 from relations x where x.object_id=$1::uuid and x.predicate=r.predicate and x.subject_id=r.subject_id)`,[keepId,dropId]);
  const d=(await db.query<{name:string;aliases:string[];ids:Record<string,string>;attributes:Record<string,unknown>;description:string;image:string|null;num:string;type:string;also:string[]}>('select name, aliases, ids, attributes, description, image, num::text num, type, also_types also from entities where id=$1::uuid',[dropId])).rows[0];
  if(d){
   // Unique id indexes: the dropped entity's ids are released before the kept one takes those it lacks.
   // (Not to the empty set: an entity without ids must be the only one of its name in its class.)
   await db.query(`update entities set ids=jsonb_build_object('merged',$1::text) where id=$1::uuid`,[dropId]);
   await db.query(`update entities set aliases=ent_merge_aliases(name, aliases || $2::text[]), ids=$3::jsonb || ids, attributes=$4::jsonb || attributes,
    description=case when description='' then $5::text else description end, image=coalesce(image, $6::text),
    also_types=array(select distinct t from unnest(also_types||$7::text[]) t where t<>type), updated_at=now() where id=$1::uuid`,
    [keepId,[d.name,...(d.aliases||[])],JSON.stringify(d.ids||{}),JSON.stringify(d.attributes||{}),d.description||'',d.image,[d.type,...(d.also||[])]]);
   await db.query(`insert into entity_redirects(num, to_id) values ($1::bigint, $2::uuid) on conflict (num) do update set to_id=excluded.to_id`,[d.num,keepId]);
   await db.query(`update entity_redirects set to_id=$1::uuid where to_id=$2::uuid`,[keepId,dropId]);
  }
  await db.query('delete from entities where id=$1::uuid',[dropId]);
 });
}

const SLICE=Number(process.env.SWEEP_SLICE)||40000;
// A pass over everything stored works a slice at a time: the next `size` entities by id after where the last run of
// this pass stopped (kept in platform_state), starting over at the end. Each run costs the same however large the
// table grows, and the whole table is covered every (rows / size) runs.
export async function nextSlice(db:Queryable,pass:string,size:number):Promise<{from:string;to:string}|null>{
 const key='sweep.'+pass,zero='00000000-0000-0000-0000-000000000000';
 const after=String((await db.query<{a:string|null}>(`select value->>'after' a from platform_state where key=$1`,[key])).rows[0]?.a||zero);
 const to=(await db.query<{id:string|null}>(`select max(id::text) id from (select id from entities where id > $1::uuid order by id limit $2::int) s`,[after,size])).rows[0]?.id;
 await db.query(`insert into platform_state(key,value) values ($1,jsonb_build_object('after',$2::text)) on conflict (key) do update set value=excluded.value, updated_at=now()`,[key,to||zero]);
 return to?{from:after,to}:null;
}
// Duplicates already in the database: same normalised name and the same country (both have one), types in one family;
// same-name pairs without a country go to the resolver (findCandidates).
// The entity of the more general type is kept (the ancestor), else the one with more facts. At most `limit` merges,
// among the pairs with one side in this run's slice.
export async function dedupSweep(db:EntityDb,limit=300):Promise<{merged:number}>{
 const sl=await nextSlice(db,'duplicates',SLICE);if(!sl)return {merged:0};
 const pairs=(await db.query<{a:string;b:string;ta:string;tb:string;na:number;nb:number}>(`select a.id a, b.id b, a.type ta, b.type tb, (select count(*)::int from observations o where o.entity_id=a.id) na, (select count(*)::int from observations o where o.entity_id=b.id) nb
  from entities a join entities b on ent_norm(b.name)=ent_norm(a.name) and b.id<>a.id and b.type<>a.type and b.attributes->>'country'=a.attributes->>'country'
  where a.id > $2::uuid and a.id <= $3::uuid and ent_norm(a.name)<>'' and coalesce(a.attributes->>'country','')<>'' limit $1::int`,[limit*20,sl.from,sl.to])).rows;
 const h=await hierarchy(db);const ancestors=(t:string)=>{const s=new Set<string>();for(let x=h.parent.get(t)??null,n=0;x&&n<8;x=h.parent.get(x)??null,n++)s.add(x);return s;};
 const gone=new Set<string>();let merged=0;
 for(const p of pairs){
  if(merged>=limit)break;if(gone.has(p.a)||gone.has(p.b))continue;
  const fam=await typeFamily(db,p.ta);if(!fam.includes(p.tb))continue;
  const keepA=ancestors(p.tb).has(p.ta)?true:ancestors(p.ta).has(p.tb)?false:p.na>=p.nb;
  const [keep,drop]=keepA?[p.a,p.b]:[p.b,p.a];
  await mergeEntities(db,keep,drop);gone.add(drop);merged++;
 }
 return {merged};
}

// ───────────── system-wide resolution ─────────────
// Pairs that may be the same real thing across unrelated types (recorded when an entity is created, and found here in
// what is already stored: the same normalised name under two types outside one family) are judged by a model on both
// records (type, country, description, ids) and the same ones merged. Our own GPUs first (class "fast").
export async function findCandidates(db:Queryable,limit=2000):Promise<number>{
 const sl=await nextSlice(db,'candidates',SLICE);if(!sl)return 0;
 const r=await db.query(`insert into entity_candidates(a,b,reason) select least(a.id,b.id), greatest(a.id,b.id), 'name' from entities a join entities b on ent_norm(b.name)=ent_norm(a.name) and b.id<>a.id and a.type<>b.type
  and coalesce(a.attributes->>'country',b.attributes->>'country','')=coalesce(b.attributes->>'country',a.attributes->>'country','')
  where a.id > $2::uuid and a.id <= $3::uuid and length(ent_norm(a.name))>=3
  and not exists (select 1 from entity_candidates c where c.a=least(a.id,b.id) and c.b=greatest(a.id,b.id)) limit $1::int on conflict do nothing`,[limit,sl.from,sl.to]);
 return (r as unknown as {rowCount?:number}).rowCount??0;
}
type Rec={id:string;name:string;type:string;label:string;country:string|null;description:string;ids:Record<string,string>;facts:number};
const SAME_SCHEMA={type:'object',additionalProperties:false,required:['items'],properties:{items:{type:'array',items:{type:'object',additionalProperties:false,required:['pair','same'],properties:{pair:{type:'integer'},same:{type:'boolean'}}}}}};
// Global identifiers: two records holding the same kind with different values are two different things.
const GLOBAL_IDS=['wikidata','imdb','openalex','orcid','isni','viaf','geonames','pantheon','musicbrainz','iso3','ioc_code','gnd','lccn'];
export async function differentByIds(db:Queryable,limit=20000):Promise<number>{
 const r=await db.query(`with d as (select c.a, c.b from entity_candidates c join entities x on x.id=c.a join entities y on y.id=c.b where c.verdict is null
   and exists (select 1 from jsonb_each_text(x.ids) i join jsonb_each_text(y.ids) j on i.key=j.key where i.key = any($2::text[]) and i.value<>j.value) limit $1::int)
  update entity_candidates c set verdict='different', judged_at=now() from d where c.a=d.a and c.b=d.b`,[limit,GLOBAL_IDS]);
 return (r as unknown as {rowCount?:number}).rowCount??0;
}
// Records of two different kinds (the class's common class under "thing") are two different things: a tennis player is
// never an album, a shop or a region. An organization and a place may be one thing (a museum, a stadium), so that pair
// stays for the model; so do pairs whose kinds are not known.
const KINDS=['person','creative_work','place','product','event','organization','taxon','disease','gene'];
export async function differentByKind(db:Queryable,limit=50000):Promise<number>{
 const r=await db.query(`with recursive a(type, anc, d) as (select type, type, 0 from entity_types
    union all select a.type, e.schema->>'extends', a.d+1 from a join entity_types e on e.type=a.anc where a.d<12 and coalesce(e.schema->>'extends','')<>''),
  k as (select distinct on (type) type, anc kind from a where anc = any($2::text[]) order by type, d),
  d as (select c.a, c.b from entity_candidates c join entities x on x.id=c.a join entities y on y.id=c.b join k kx on kx.type=x.type join k ky on ky.type=y.type
   where c.verdict is null and kx.kind<>ky.kind and not (kx.kind in ('organization','place') and ky.kind in ('organization','place')) limit $1::int)
  update entity_candidates c set verdict='different', judged_at=now() from d where c.a=d.a and c.b=d.b`,[limit,KINDS]);
 return (r as unknown as {rowCount?:number}).rowCount??0;
}
// Two people born in different years are two people.
export async function differentByBirth(db:Queryable,limit=20000):Promise<number>{
 const y=(t:string)=>`left(coalesce(${t}.attributes->>'birth_date',${t}.attributes->>'date_of_birth'),4)`;
 const r=await db.query(`with d as (select c.a, c.b from entity_candidates c join entities x on x.id=c.a join entities y on y.id=c.b
   where c.verdict is null and ${y('x')} ~ '^[0-9]{4}$' and ${y('y')} ~ '^[0-9]{4}$' and ${y('x')} <> ${y('y')} limit $1::int)
  update entity_candidates c set verdict='different', judged_at=now() from d where c.a=d.a and c.b=d.b`,[limit]);
 return (r as unknown as {rowCount?:number}).rowCount??0;
}
export async function resolveCandidates(db:EntityDb,limit=200):Promise<{judged:number;merged:number}>{
 // Pairs the identifiers already tell apart need no model.
 const byIds=await differentByIds(db).catch(()=>0),byKind=await differentByKind(db).catch(()=>0),byBirth=await differentByBirth(db).catch(()=>0);if(byIds||byKind||byBirth)console.log('[dedup] different by ids',byIds,'by kind',byKind,'by birth',byBirth);
 // Pairs where one side carries a standard id (a country's ISO code, a Wikidata id) first: those duplicates show on pages.
 const pend=(await db.query<{a:string;b:string}>(`select c.a, c.b from entity_candidates c join entities x on x.id=c.a join entities y on y.id=c.b where c.verdict is null
  order by (x.ids<>'{}'::jsonb or y.ids<>'{}'::jsonb) desc, c.created_at limit $1::int`,[limit])).rows;
 if(!pend.length)return {judged:0,merged:0};
 const ids=[...new Set(pend.flatMap(p=>[p.a,p.b]))];
 const recs=new Map((await db.query<Rec>(`select e.id, e.name, e.type, coalesce(et.label,e.type) label, e.attributes->>'country' country, left(e.description,300) description, e.ids,
  (select count(*)::int from observations o where o.entity_id=e.id) facts from entities e left join entity_types et on et.type=e.type where e.id = any($1::uuid[])`,[ids])).rows.map(r=>[r.id,r]));
 const {respond}=await import('@/app/llm');
 let judged=0,merged=0;const gone=new Set<string>();
 for(let i=0;i<pend.length;i+=20){
  const batch=pend.slice(i,i+20).filter(p=>recs.has(p.a)&&recs.has(p.b));
  if(!batch.length)continue;
  const show=(r:Rec)=>({name:r.name,kind:r.label,country:r.country||'',description:r.description||'',ids:r.ids});
  let items:{pair:number;same:boolean}[]=[];
  try{
   const out=await respond({class:'fast',store:false,instructions:'Entity resolution for a public encyclopedia of rankings. For each pair, decide whether both records describe the same single real-world thing (the same country, the same company, the same person…). The kind labels may differ (a country stored once as "Country" and once as "Expat destination" is the same country). Different things that share a name are not the same (Apple the company vs apple the fruit; Paris, France vs Paris, Texas; a film vs the book it adapts). When unsure, answer false.',
    input:JSON.stringify(batch.map((p,k)=>({pair:k,a:show(recs.get(p.a)!),b:show(recs.get(p.b)!)}))),text:{format:{type:'json_schema',name:'same_entities',schema:SAME_SCHEMA,strict:true}},max_output_tokens:2000} as never);
   const text=((out as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(o=>o.content||[]).map(c=>c.type==='output_text'?c.text||'':'').join('');
   items=(JSON.parse(text) as {items:{pair:number;same:boolean}[]}).items||[];
  }catch{break;}// no model now: try again next run
  for(const it of items){
   const p=batch[it.pair];if(!p)continue;judged++;
   await db.query(`update entity_candidates set verdict=$3::text, judged_at=now() where a=$1::uuid and b=$2::uuid`,[p.a,p.b,it.same?'same':'different']);
   if(!it.same||gone.has(p.a)||gone.has(p.b))continue;
   const A=recs.get(p.a)!,B=recs.get(p.b)!;
   // Keep the record with more facts (then the older one): its type stays primary, the other's joins also_types.
   const [keep,drop]=A.facts>=B.facts?[A,B]:[B,A];
   await mergeEntities(db,keep.id,drop.id);gone.add(drop.id);merged++;
  }
 }
 return {judged,merged};
}

// The same feature from a dataset and from Wikidata under two spellings ("Victoria" from HydroLAKES, "Lake Victoria"
// from Wikidata): one class, the same core name once generic words (lake, mount, river …) are dropped, one side with a
// Wikidata id and the other without, and a shared measure within 15 %. Only one-to-one pairs merge (the Wikidata one
// is kept); several lakes called Victoria with other areas stay apart. Twenty classes per run, in turn (the cursor
// is kept in platform_state), so a run reads those classes' members and not the whole table.
export async function measureTwins(db:EntityDb,limit=500):Promise<{merged:number}>{
 const after=String((await db.query<{a:string|null}>(`select value->>'after' a from platform_state where key='sweep.twins'`)).rows[0]?.a||'');
 const types=(await db.query<{type:string}>(`select type from entity_types where type > $1::text order by type limit 20`,[after])).rows.map(r=>r.type);
 await db.query(`insert into platform_state(key,value) values ('sweep.twins',jsonb_build_object('after',$1::text)) on conflict (key) do update set value=excluded.value, updated_at=now()`,[types.length<20?'':types[types.length-1]]);
 if(!types.length)return {merged:0};
 const pairs=(await db.query<{a:string;b:string}>(`with c as (select id, type, (ids ? 'wikidata') wd, regexp_replace(regexp_replace(ent_norm(name),
    '^(lake|lago|lac|loch|lough|laguna|mount|mt\\.?|monte|mont|river|rio|río|isla|island|cape|glacier) ', ''), ' (lake|river|island|mountain|reservoir|glacier|volcano)$', '') k from entities where type = any($2::text[])),
  p as (select a.id a, b.id b from c a join c b on a.type=b.type and a.k=b.k and a.wd and not b.wd and length(a.k)>=3
   where exists (select 1 from observations oa join observations ob on ob.metric=oa.metric where oa.entity_id=a.id and ob.entity_id=b.id and oa.value>0 and ob.value>0
    and greatest(oa.value,ob.value)/least(oa.value,ob.value)<=1.15 and oa.metric !~ '(^|_)(year|date|founded|rank|id)($|_)'))
  select a, b from p where b in (select b from p group by b having count(*)=1) and a in (select a from p group by a having count(*)=1) limit $1::int`,[limit,types])).rows;
 let merged=0;
 for(const p of pairs){await mergeEntities(db,p.a,p.b);merged++;}
 return {merged};
}
