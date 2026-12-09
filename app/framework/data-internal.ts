import type {Queryable,Row} from '@/app/entity-db/client';
// The Data layer's internal API: functions for programs in the server (the Presentation layer's page assemblies, the
// Refinery, agents' tools). Richer than the REST service (structured arguments, page-sized reads) and never served
// outside; the REST service (data-api.ts) covers what outside programs read. The layers above read data only through
// these and dataApi, never with their own queries.
import {metricTable,getEntity,RANK_LIMIT,WORD_MATCH_CAP} from '@/app/entity-db/repo';
export {RANK_LIMIT};
// The platform's bookkeeping keys (the same as data-align's SYSTEM_KEYS).
const BOOKKEEPING=new Set(['intro_checked_at','description_source']);
const obj=(v:unknown):Row=>v&&typeof v==='object'&&!Array.isArray(v)?v as Row:{};
import {slugify} from '@/app/seo/urls';
const iso=(d:unknown)=>d instanceof Date?d.toISOString():d==null?null:String(d);

export type TableArgs={type?:string;topicId?:string;filters?:Record<string,unknown>;metrics:string[];period?:string;limit?:number;pagesOnly?:boolean};
// A table of members by measures: each member's value, rank, period and source per measure (period "all": every
// period, long form), the members ranked within the top `limit` on at least one measure.
export const table=(db:Queryable,a:TableArgs)=>metricTable(db,a);

// Members' display basics: a grouping attribute, a short code, their attributes (for pictures).
export async function memberCards(db:Queryable,ids:string[],group=''):Promise<Map<string,{group:string|null;code:string|null;attributes:Row}>>{
 if(!ids.length)return new Map();
 const r=await db.query<Row>(`select id, case when $2::text <> '' then attributes->>$2::text end as g, coalesce(ids->>'iso3', attributes->>'iso3', attributes->>'code', ids->>'iso2') as code, attributes
   from entities where id = any($1::uuid[])`,[ids,group]);
 return new Map(r.rows.map(x=>[String(x.id),{group:(x.g as string)||null,code:(x.code as string)||null,attributes:obj(x.attributes)}]));
}

export type Fact={metric:string;version?:number;value:number;period:string;source:string;retrievedAt:string|null;rank?:number;of?:number};
export type MemberFacts={entity:Row&{id:string;name:string;type:string;relations:{outgoing:Row[];incoming:Row[]}};
 measures:Record<string,{version:number;value:number;period:string;source?:string;retrievedAt:string|null;rank:number|null;of:number|null;history:{period:string;value:number}[]}>;
 updatedAt:string|null;num:string};
// Everything about one member: names, identifiers, attributes, relations, and each measure's latest value (a derived
// measure's newest version) with its rank in its class and its history.
export async function memberFacts(db:Queryable,id:string):Promise<MemberFacts|null>{
 const e=await getEntity(db,id) as (Row&{id:string;name:string;type:string;facts:Fact[];relations:{outgoing:Row[];incoming:Row[]}})|null;if(!e)return null;
 const snap=(await db.query<{latest:Row;updated_at:unknown;num:string;scope:string}>('select latest, updated_at, num, scope from entities where id = $1::uuid',[e.id])).rows[0];
 // A tenant's member is not read here (the public internal API): its reads go through the tenant's context.
 if(snap?.scope&&snap.scope!=='public')return null;
 const snapMetrics=obj(obj(snap?.latest).metrics);
 const ranks=new Map((await db.query<{slot:string;rank:number;of:number}>('select slot, rank, of from metric_ranks where entity_id = $1::uuid',[e.id]).catch(()=>({rows:[]}))).rows.map(r=>[r.slot,r]));
 const latest=new Map<string,Fact&{version:number}>();
 for(const f of e.facts){const v=f.version||0,prev=latest.get(f.metric);if(!prev||v>prev.version)latest.set(f.metric,{...f,version:v});}
 const hist=await db.query<{metric:string;metric_version:number;period:string;value:number}>(`select distinct on (metric, metric_version, period) metric, metric_version, period, value from observations
  where entity_id = $1::uuid and scope = 'public' and period <> '' order by metric, metric_version, period, retrieved_at desc limit 5000`,[e.id]);
 const measures:MemberFacts['measures']={};
 for(const [k,f] of latest){const slot=f.version?k+'@'+f.version:k;const s=obj(snapMetrics[slot]);const rk=ranks.get(slot);
  measures[k]={version:f.version,value:f.value,period:String(f.period||''),source:f.source||undefined,retrievedAt:f.retrievedAt,
   rank:rk?.rank||Number(s.rank)||f.rank||null,of:rk?.of||Number(s.of)||f.of||null,
   history:hist.rows.filter(h=>h.metric===k&&Number(h.metric_version)===f.version).map(h=>({period:String(h.period),value:Number(h.value)}))};}
 // The platform's bookkeeping keys are not facts about the member: never handed to pages.
 // Identifiers are links of the page (its Wikidata, IMDb… links), not facts: an attribute holding one is not listed.
 const identifier=(k:string,v:unknown)=>/(^|_)(wikidata(_id)?|qid|wikidata_item)$/i.test(k)||(/(^|_)id$/i.test(k)&&/^Q\d+$/.test(String(v)));
 const attributes=Object.fromEntries(Object.entries(obj(e.attributes)).filter(([k,v])=>!BOOKKEEPING.has(k)&&!identifier(k,v)));
 return {entity:{...e,attributes},measures,updatedAt:iso(snap?.updated_at),num:String(snap?.num??'')};
}

// A class as pages need it: label, plural, description, and its effective template and schema (inherited from the
// classes above it, plus its own).
export type ClassInfo={type:string;label:string;plural:string;description:string;template:Row|null;schema:Row};
export async function classInfo(db:Queryable,type:string):Promise<ClassInfo>{
 const r=(await db.query('select type, label, plural, description, template, schema from entity_types where type = $1::text',[type])).rows[0];
 const label=String(r?.label||'')||type.replace(/_/g,' ');
 // The page uses the effective template and schema: everything the type inherits from the types above it, plus its own.
 const {effectiveType}=await import('@/app/entity-db/inherit');const eff=await effectiveType(db,type).catch(()=>({template:obj(r?.template),schema:obj(r?.schema)}));
 const t=obj(eff.template);
 return {type,label,plural:String(r?.plural||'')||label+'s',description:String(r?.description||''),template:Object.keys(t).length?t:null,schema:obj(eff.schema)};
}

// Measure definitions by key: the published version, else the latest; a derived measure carries its formula in
// readers' words (its inputs by their labels).
export type MeasureInfo={key:string;label:string;unit:string;order:'asc'|'desc';format:string;description:string;methodology:string;formula?:string};
export async function measureInfos(db:Queryable,keys:string[]):Promise<Record<string,MeasureInfo>>{
 if(!keys.length)return {};
 const r=await db.query(`select distinct on (key) key, label, unit, sort_order, format, description, methodology, kind, definition from metrics where key = any($1::text[])
  order by key, (status = 'published') desc, version desc`,[[...new Set(keys)]]);
 // A derived metric carries its formula in readers' words (its inputs by their labels).
 const {formulaText,isComposite,parseDefinition}=await import('@/app/entity-db/metrics');
 const defs=new Map<string,ReturnType<typeof parseDefinition>>();
 for(const x of r.rows)if(x.kind==='derived'&&x.definition){try{defs.set(String(x.key),parseDefinition(x.definition));}catch{}}
 const inputKeys=[...new Set([...defs.values()].flatMap(d=>d.inputs.map(i=>i.metric.split('@')[0])))];
 const labels=new Map((inputKeys.length?(await db.query<{key:string;label:string}>(`select distinct on (key) key, label from metrics where key = any($1::text[]) order by key, version desc`,[inputKeys])).rows:[]).map(x=>[String(x.key),String(x.label||x.key)]));
 return Object.fromEntries(r.rows.map(x=>{const d=defs.get(String(x.key));const composite=!!d&&isComposite(d);
  return [String(x.key),{key:String(x.key),label:String(x.label||x.key),unit:composite?'':String(x.unit||''),order:composite?'desc':x.sort_order==='asc'?'asc':'desc',format:composite?'decimal:1':String(x.format||''),
  description:String(x.description||''),methodology:String(x.methodology||''),...(d?{formula:formulaText(d,k=>labels.get(k)||k.replace(/_/g,' '))}:{})} satisfies MeasureInfo];}));
}


// A member of a class by its address slug (slugify(name)): candidates from the name keys and full text, then the slug
// compared exactly; an alias's slug finds it too (canonical false). Same slug for two members: the oldest wins.
export async function findMember(db:Queryable,type:string,slug:string):Promise<{id:string;name:string;canonical:boolean}|null>{
 const s=slugify(slug);const words=s.split('-').filter(w=>/^[\p{L}\p{N}]+$/u.test(w));if(!words.length)return null;
 const query=words.filter(w=>w.length>=2||words.length===1).map(w=>w+':*').join(' | ')||words[0]+':*';
 const r=await db.query<{id:string;name:string;aliases:string[]}>(`select e.id, e.name, e.aliases from entities e
  where e.type = $1::text and e.has_page and (e.name_keys && ent_keys($2::text, '{}'::text[]) or e.tsv @@ to_tsquery('simple', $3::text))
  order by (e.name_keys && ent_keys($2::text, '{}'::text[])) desc, ts_rank_cd(e.tsv, to_tsquery('simple', $3::text)) desc, e.created_at limit 500`,[type,words.join(' '),query]);
 const exact=r.rows.find(x=>slugify(x.name)===s);if(exact)return {id:exact.id,name:exact.name,canonical:true};
 const alias=r.rows.find(x=>(x.aliases||[]).some(a=>slugify(a)===s));
 return alias?{id:alias.id,name:alias.name,canonical:false}:null;
}


// Members with a page (their class has a page template): id, class, name and permanent number, for linking.
export async function memberPages(db:Queryable,ids:string[]):Promise<{id:string;type:string;name:string;num:string}[]>{
 if(!ids.length)return [];
 return (await db.query<{id:string;type:string;name:string;num:string}>(`select id, type, name, num from entities where has_page and id = any($1::uuid[])`,[ids])).rows
  .map(r=>({id:String(r.id),type:String(r.type),name:String(r.name),num:String(r.num)}));
}
// A member with a page by its permanent number; a merged duplicate's number leads to the member that absorbed it.
export async function memberByNum(db:Queryable,num:string):Promise<{id:string;type:string}|null>{
 return (await db.query<{id:string;type:string}>('select id, type from entities where num = $1::bigint and has_page',[num])).rows[0]
  ??(await db.query<{id:string;type:string}>('select e.id, e.type from entity_redirects d join entities e on e.id=d.to_id where d.num=$1::bigint and e.has_page',[num]).catch(()=>({rows:[] as {id:string;type:string}[]}))).rows[0]??null;
}

// Members listed on the site (with a page, of a class with a page template and one of the given statuses).
const LISTED_CLASSES=`select type from entity_types where template <> '{}'::jsonb and status = any($1::text[])`;
export async function countListedMembers(db:Queryable,statuses:string[]):Promise<number>{
 return Number((await db.query<{n:number}>(`select count(*)::int as n from entities e where e.has_page and e.type in (${LISTED_CLASSES})`,[statuses])).rows[0]?.n||0);
}
export async function listedMembers(db:Queryable,statuses:string[],offset:number,limit:number):Promise<{type:string;name:string;num:string;updatedAt:string|null}[]>{
 return (await db.query<{type:string;name:string;num:string;updated_at:unknown}>(`select e.type, e.name, e.num, e.updated_at from entities e where e.has_page and e.type in (${LISTED_CLASSES})
  order by e.type, e.created_at, e.id limit $2::int offset $3::int`,[statuses,limit,offset])).rows.map(x=>({type:String(x.type),name:String(x.name),num:String(x.num),updatedAt:iso(x.updated_at)}));
}
// Members with a page whose name or alias is one of the names.
export async function membersNamed(db:Queryable,names:string[]):Promise<{type:string;name:string;num:string;aliases:string[]}[]>{
 if(!names.length)return [];
 return (await db.query<{type:string;name:string;num:string;aliases:string[]}>(`select e.type, e.name, e.num, e.aliases from entities e
  where e.has_page and e.name_keys && ent_keys('', $1::text[]) order by e.created_at limit 5000`,[names])).rows;
}
// Members with a page, counted per class (all classes, or the given ones).
// Read from class_counts (refreshed by a background pass, refreshClassCounts), never by counting the entities table
// on a reader's request.
// Before the first pass (a new database), the counts are taken once directly.
async function ensureCounted(db:Queryable){
 if(!(await db.query('select 1 from class_counts limit 1')).rows.length)await refreshClassCounts(db);
}
export async function classMemberCounts(db:Queryable):Promise<Map<string,number>>{
 await ensureCounted(db);
 return new Map((await db.query<{type:string;n:number}>('select type, members n from class_counts')).rows.map(r=>[r.type,Number(r.n)]));
}
export async function pagesPerClass(db:Queryable,types?:string[]):Promise<{type:string;n:number}[]>{
 await ensureCounted(db);
 return (await db.query<{type:string;n:number}>(`select type, pages n from class_counts where pages > 0 and ($1::text[] is null or type = any($1::text[]))`,[types||null])).rows;
}
// Members belonging to a topic (through the classes it holds, plus members placed on it directly).
export async function countTopicMembers(db:Queryable,topicId:string):Promise<number>{
 await ensureCounted(db);
 const r=(await db.query<{n:number}>(`select (select coalesce(sum(c.members),0) from class_counts c join entity_types t on t.type=c.type where t.topic_id=$1::uuid)
   + (select count(*) from entities e where e.topic_id=$1::uuid and not exists (select 1 from entity_types t where t.type=e.type and t.topic_id=$1::uuid)) n`,[topicId])).rows[0];
 return Number(r?.n||0);
}
// The measures of every class, summarized in one pass over the values (the agents' tools read class_measures).
// One pass at a time (a second one finds the lock taken and writes nothing), and the rows a pass did not write are dropped by the moment the
// pass began: a pass that takes an hour must not see its own rows as stale.
export async function refreshClassMeasures(db:Queryable):Promise<number>{
 const began=(await db.query<{t:string}>('select clock_timestamp()::text t')).rows[0].t;
 const rows=(await db.query<{type:string}>(`insert into class_measures(type, metric, entities, first, last, periods, observations, derived, counted_at)
   select e.type, o.metric, count(distinct o.entity_id)::int, min(o.period), max(o.period), count(distinct o.period)::int, count(*)::int, bool_and(o.source like 'derived:%'), $1::timestamptz
   from (select pg_try_advisory_xact_lock(771204) ok offset 0) g, observations o join entities e on e.id=o.entity_id where g.ok and o.scope='public' group by e.type, o.metric
   on conflict (type, metric) do update set entities=excluded.entities, first=excluded.first, last=excluded.last, periods=excluded.periods,
    observations=excluded.observations, derived=excluded.derived, counted_at=excluded.counted_at returning type`,[began])).rows;
 if(rows.length)await db.query(`delete from class_measures where counted_at < $1::timestamptz`,[began]);
 return rows.length;
}
// A class's measures, from the summary. Where the summary has nothing yet for these classes (a new database, a new
// class), they are counted directly for these classes only: a reader never starts the pass over everything.
export async function classMeasures(db:Queryable,types:string[]):Promise<{type:string;metric:string;entities:number;first:string;last:string;periods:number;observations:number;derived:boolean}[]>{
 type M={type:string;metric:string;entities:number;first:string;last:string;periods:number;observations:number;derived:boolean};
 const stored=(await db.query<M>(`select type, metric, entities, first, last, periods, observations, derived from class_measures where type = any($1::text[]) order by metric`,[types])).rows;
 if(stored.length||!types.length)return stored;
 return (await db.query<M>(`select e.type, o.metric, count(distinct o.entity_id)::int entities, min(o.period) first, max(o.period) last, count(distinct o.period)::int periods, count(*)::int observations, bool_and(o.source like 'derived:%') derived
   from entities e join observations o on o.entity_id=e.id where e.type = any($1::text[]) and o.scope='public' group by e.type, o.metric order by o.metric`,[types])).rows;
}
// Members with a page by any of these names (exact name first, then the oldest), the given member excluded.
export async function membersByNames(db:Queryable,names:string[],exclude?:string|null):Promise<{k:string;type:string;name:string;num:string}[]>{
 return (await db.query<{k:string;type:string;name:string;num:string}>(`select distinct on (n.k) n.k, e.type, e.name, e.num from unnest($1::text[]) n(k)
  join entities e on e.has_page and e.name_keys && ent_keys(n.k,'{}'::text[])
  where ($2::uuid is null or e.id <> $2::uuid) order by n.k, (ent_norm(e.name)=ent_norm(n.k)) desc, e.created_at`,[names,exclude||null])).rows;
}
// ───────────── change feed ─────────────
// What changed in the Data layer, for those who keep copies of it (the Presentation layer's stored pages):
//  - classes: when each class's definition (template) last changed, and when its values last changed;
//  - members with a page that changed themselves (attributes, introduction, picture), most recent first;
//  - members marked changed by a relation added or removed (dirty marks);
//  - members with a page, in id order (to find those without a copy yet).
export async function classChanges(db:Queryable,days:number):Promise<{type:string;defined:string|null;data:string|null}[]>{
 return (await db.query<{type:string;defined:string|null;data:string|null}>(`with d as (select type, max(at) at from data_changes where at > now() - make_interval(days => $1::int) group by type),
   t as (select type, updated_at from entity_types where updated_at > now() - make_interval(days => $1::int))
  select coalesce(t.type, d.type) type, t.updated_at::text defined, d.at::text data from t full join d on d.type = t.type`,[days])).rows;
}
export async function changedMembers(db:Queryable,{days=2,limit=300}:{days?:number;limit?:number}={}):Promise<{id:string;type:string;at:string}[]>{
 return (await db.query<{id:string;type:string;at:string}>(`select e.id::text id, e.type, greatest(e.updated_at, t.updated_at)::text at from entities e left join entity_types t on t.type = e.type
  where e.has_page and e.updated_at > now() - make_interval(days => $1::int) order by e.updated_at limit $2::int`,[days,limit])).rows;
}
export async function markedMembers(db:Queryable,limit=300):Promise<{id:string;type:string;at:string}[]>{
 return (await db.query<{id:string;type:string;at:string}>(`select d.id::text id, e.type, d.at::text at from (select id, max(at) at from dirty_entities group by id) d
  join entities e on e.id = d.id and e.has_page order by d.at limit $1::int`,[limit])).rows;
}
export async function membersWithPage(db:Queryable,{after='',limit=5000}:{after?:string;limit?:number}={}):Promise<{id:string;type:string}[]>{
 return (await db.query<{id:string;type:string}>(`select id::text id, type from entities where has_page and id > coalesce(nullif($1::text,''),'00000000-0000-0000-0000-000000000000')::uuid order by id limit $2::int`,[after,limit])).rows;
}
// Change marks older than three days are dropped (the copies that needed them were rebuilt).
export async function pruneChangeMarks(db:Queryable):Promise<void>{
 await db.query(`delete from data_changes where at < now() - interval '3 days'`).catch(()=>{});
 await db.query(`delete from dirty_entities where at < now() - interval '3 days'`).catch(()=>{});
}
// Every member with a page, with its names (for linking mentions in texts).
export async function pageNames(db:Queryable,limit=300000):Promise<{type:string;name:string;num:string;aliases:string[]}[]>{
 return (await db.query<{type:string;name:string;num:string;aliases:string[]}>(`select type, name, num::text, aliases from entities where has_page limit $1::int`,[limit])).rows;
}
// The node of the site map a class calls home (its members' breadcrumb), by the node's slug.
export async function classHome(db:Queryable,type:string):Promise<string|null>{
 return (await db.query<{slug:string}>('select t.slug from entity_types et join topics t on t.id=et.topic_id where et.type=$1::text',[type])).rows[0]?.slug??null;
}
// The published classes whose home is a node of the site map (all nodes, or one).
export async function classesByNode(db:Queryable,node?:string):Promise<{node:string;type:string;label:string;plural:string}[]>{
 return (await db.query<{node:string;type:string;label:string;plural:string}>(`select topic_id::text node, type, label, plural from entity_types
  where status = 'published' and topic_id is not null and ($1::uuid is null or topic_id = $1::uuid) order by label`,[node||null])).rows;
}
// The counting pass: one scan of the entities table, for every class at once (one pass at a time: a second one finds
// the lock taken and writes nothing).
export async function refreshClassCounts(db:Queryable):Promise<number>{
 const rows=(await db.query<{type:string}>(`insert into class_counts(type, members, pages, counted_at)
   select type, count(*)::int, (count(*) filter (where has_page))::int, now() from (select pg_try_advisory_xact_lock(771205) ok offset 0) g, entities where g.ok group by type
   on conflict (type) do update set members=excluded.members, pages=excluded.pages, counted_at=excluded.counted_at returning type`)).rows;
 if(rows.length)await db.query(`delete from class_counts where counted_at < now() - interval '1 minute' and not (type = any($1::text[]))`,[rows.map(r=>r.type)]);
 return rows.length;
}
// Members with a page matching the words (prefix match of every word), exact and leading names first. Exact names
// are found by name; the word match takes a capped number of candidates (a common word matches a large part of them).
export async function membersMatching(db:Queryable,words:string[],phrase:string,limit:number):Promise<{type:string;name:string;num:string;label:string}[]>{
 if(!words.length)return [];
 return (await db.query<{type:string;name:string;num:string;label:string}>(`with c as ((select id from entities where has_page and ent_norm(name) = ent_norm($2::text) limit 50)
   union (select id from entities where has_page and tsv @@ to_tsquery('simple', $1::text) limit ${WORD_MATCH_CAP}))
  select e.type, e.name, e.num, coalesce(t.label, e.type) as label from c join entities e on e.id = c.id
  join entity_types t on t.type = e.type and t.status = 'published'
  order by (lower(e.name) = $2::text) desc, (lower(e.name) like $3::text) desc, length(e.name), e.name limit $4::int`,
  [words.map(x=>x.replace(/[^\p{L}\p{N}]/gu,'')+':*AB').filter(x=>x!==':*AB').join(' & '),phrase,phrase.replace(/[\\%_]/g,m=>'\\'+m)+'%',limit])).rows;
}
// Class labels by key.
export async function classLabels(db:Queryable):Promise<Map<string,string>>{
 return new Map((await db.query<{type:string;label:string}>('select type, label from entity_types')).rows.map(r=>[String(r.type),String(r.label||r.type)]));
}

// How many classes declare each measure in their template (a shared measure's method is per class).
export async function classesDeclaring(db:Queryable,keys:string[]):Promise<Map<string,number>>{
 if(!keys.length)return new Map();
 return new Map((await db.query<{key:string;n:number}>(`select m->>'key' key, count(*)::int n from entity_types et, jsonb_array_elements(case when jsonb_typeof(et.schema->'metrics')='array' then et.schema->'metrics' else '[]'::jsonb end) m
    where m->>'key' = any($1::text[]) group by 1`,[keys])).rows.map(r=>[r.key,r.n]));
}
