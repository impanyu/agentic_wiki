import type {Queryable} from '@/app/entity-db/client';
import type {DataQuery} from './query';
// The Data layer's interpreter. A query is split into lookups, one per angle it asks from, each answered by the index
// for that angle; the lookups are combined (every condition must hold), ordered, and the fields are then read from the
// storages by address. The answer is the framework's envelope, with the plan that produced it.
//   class + conditions  → class/attribute/measure index (members of the class whose attributes, measures, identifiers
//                         and relations match)
//   name                → name index (names and aliases)
//   search              → keyword index (full text)
//   like                → meaning index (vectors: nearest to an entity or to a text)
//   related             → graph (members related to an entity)
type Row=Record<string,unknown>;
type Hits={index:string;condition:unknown;ids:string[];scores?:Map<string,number>};
const CORE=new Set(['name','description','image','ids','type','aliases']);
const CAP=20000;

async function classOf(db:Queryable,find:string):Promise<string|null>{
 const k=find.trim().toLowerCase().replace(/\s+/g,'_');
 const r=(await db.query<{type:string}>(`select et.type from entity_types et where coalesce(et.schema->>'retiredInto','')='' and
   (et.type=$1 or lower(et.label)=lower($2) or lower(et.plural)=lower($2) or lower(et.label) like lower($2)||'%')
   order by (et.type=$1) desc, (lower(et.label)=lower($2) or lower(et.plural)=lower($2)) desc, (select count(*) from entities e where e.type=et.type) desc limit 1`,[k,find.trim()])).rows[0];
 return r?.type||null;
}

// The indexes, one per angle. Each returns the addresses (entity ids) it finds, with a score where it ranks them.
const INDEXES={
 async scope(db:Queryable,type:string|null,where:Row){const {entitySearchIds}=await import('@/app/entity-db/repo');
  return entitySearchIds(db,{...(type?{type}:{}),filters:where} as never,CAP);},
 async name(db:Queryable,name:string,types:string[]|null){
  return (await db.query<{id:string}>(`select id from entities where name_keys && ent_keys($1::text,'{}'::text[]) and ($2::text[] is null or type = any($2::text[]) or also_types && $2::text[]) limit 200`,[name,types])).rows.map(r=>r.id);},
 async keyword(db:Queryable,words:string,types:string[]|null){
  // A member whose name is the words (or one of the "or" alternatives) comes first: "China" is the country before the
  // companies whose names contain it.
  const exact=[words,...words.split(/\s+or\s+/i)].map(w=>w.trim().toLowerCase()).filter(Boolean);
  const r=(await db.query<{id:string;s:number}>(`select id, ts_rank(tsv, websearch_to_tsquery('simple',$1)) + case when lower(name) = any($3::text[]) then 10 else 0 end s from entities where tsv @@ websearch_to_tsquery('simple',$1)
    and ($2::text[] is null or type = any($2::text[]) or also_types && $2::text[]) order by s desc limit 2000`,[words,types,exact])).rows;
  return {ids:r.map(x=>x.id),scores:new Map(r.map(x=>[x.id,Number(x.s)]))};},
 async meaning(db:Queryable,like:string,types:string[]|null,limit:number){
  // Nearest to a named entity's vector, else to the text's own vector.
  let vec=(await db.query<{v:string}>(`select embedding::text v from entities where name_keys && ent_keys($1::text,'{}'::text[]) and embedding is not null order by (ids ? 'wikidata') desc limit 1`,[like])).rows[0]?.v||'';
  // The text is embedded by the same model as the stored vectors (the entity embedder, not the site's search model).
  if(!vec){const {getEmbedder,setEmbedder}=await import('@/app/entity-db/embeddings');
   if(!getEmbedder()){const {embedder}=await import('@/app/llm');setEmbedder(t=>embedder()(t));}
   const e=await getEmbedder()!([like]).then(v=>v[0]).catch(()=>[] as number[]);if(e?.length)vec='['+e.join(',')+']';}
  if(!vec)return {ids:[],scores:new Map<string,number>()};
  if(!(await (await import('@/app/entity-db/repo')).pageVectorIndex(db)))return {ids:[],scores:new Map<string,number>()};
  // The meaning index covers members with a page, at half precision (entities_embedding_page): the query matches it.
  const dim=vec.split(',').length;
  const r=(await db.query<{id:string;d:number}>(`select id, (embedding::halfvec(${dim})) <=> $1::halfvec(${dim}) d from entities where has_page and embedding is not null and ent_norm(name) <> ent_norm($2)
    and ($3::text[] is null or type = any($3::text[]) or also_types && $3::text[]) order by (embedding::halfvec(${dim})) <=> $1::halfvec(${dim}) limit $4`,[vec,like,types,Math.min(2000,limit*5)])).rows;
  return {ids:r.map(x=>x.id),scores:new Map(r.map(x=>[x.id,1-Number(x.d)]))};},
 // A published ranking's stored member set (its definition through the class tree, materialized).
 async ranking(db:Queryable,slug:string){
  return (await db.query<{id:string}>(`select m.entity_id id from ranking_members m join rankings r on r.id=m.ranking_id where r.slug=$1`,[slug])).rows.map(r=>r.id);},
 async related(db:Queryable,to:string,by:string){
  const t=(await db.query<{id:string}>(`select id from entities where name_keys && ent_keys($1::text,'{}'::text[]) order by (ids ? 'wikidata') desc limit 1`,[to])).rows[0];
  if(!t)return [];
  return (await db.query<{id:string}>(`select case when subject_id=$1 then object_id else subject_id end id from relations where (subject_id=$1 or object_id=$1) and ($2::text='' or predicate=$2) limit $3`,[t.id,by,CAP])).rows.map(r=>r.id);},
};

export async function answerFromStore(db:Queryable,q:DataQuery):Promise<Row>{
 const at=new Date().toISOString();const prov={source:'local',adapter:'store',operation:'query',params:q,retrievedAt:at};
 const type=q.find&&q.find!=='*'?await classOf(db,q.find):null;
 if(q.find&&q.find!=='*'&&!type)return {shape:'records',data:[],count:0,provenance:prov,paging:{complete:true},plan:[],note:'No class matches "'+q.find+'".'};
 const {withSubtypes}=await import('@/app/entity-db/inherit');const types=type?await withSubtypes(db,type):null;
 const limit=Math.min(1000,Math.max(1,Number(q.limit)||100));const offset=Math.max(0,Math.floor(Number(q.offset)||0));
 const fields=(q.fields||[]).map(f=>f.trim()).filter(Boolean);
 const known=new Map((await db.query<{key:string;unit:string}>(`select distinct on (key) key, unit from metrics where key = any($1::text[]) order by key, version desc`,[fields])).rows.map(r=>[r.key,r]));
 const where={...(q.where||{})} as Row;const name=typeof where.name==='string'?String(where.name):'';delete where.name;
 const ranking=typeof where.ranking==='string'?String(where.ranking):'';delete where.ranking;

 // 1. Plan: one lookup per angle the query asks from (a class or conditions always go through the scope index).
 const plan:Hits[]=[];
 const lookups:Promise<void>[]=[];
 if(type||Object.keys(where).length)lookups.push(INDEXES.scope(db,type,where).then(ids=>{plan.push({index:'class+conditions',condition:{class:type,where},ids});}));
 if(ranking)lookups.push(INDEXES.ranking(db,ranking).then(ids=>{plan.push({index:'ranking members',condition:ranking,ids});}));
 if(name)lookups.push(INDEXES.name(db,name,types).then(ids=>{plan.push({index:'name',condition:name,ids});}));
 if(q.search)lookups.push(INDEXES.keyword(db,q.search,types).then(h=>{plan.push({index:'keyword',condition:q.search,...h});}));
 if(q.like)lookups.push(INDEXES.meaning(db,q.like,types,limit).then(h=>{plan.push({index:'meaning',condition:q.like,...h});}));
 if(q.related?.to)lookups.push(INDEXES.related(db,q.related.to,q.related.by||'').then(ids=>{plan.push({index:'graph',condition:q.related,ids});}));
 await Promise.all(lookups);
 if(!plan.length)return {shape:'records',data:[],count:0,provenance:prov,paging:{complete:true},plan:[],note:'Say what is wanted: find a class, or name, search, like or related.'};

 // 2. Combine: every lookup must hold; the ranked lookups (meaning, keyword) give the default order.
 plan.sort((a,b)=>a.ids.length-b.ids.length);
 let ids=plan[0].ids;for(const h of plan.slice(1)){const s=new Set(h.ids);ids=ids.filter(id=>s.has(id));}
 const scored=plan.find(h=>h.index==='meaning')||plan.find(h=>h.index==='keyword');
 if(scored?.scores)ids=[...ids].sort((a,b)=>(scored.scores!.get(b)??-1)-(scored.scores!.get(a)??-1));
 const count=ids.length;

 // 3. Read the fields from the storages by address: measures (series, with unit, period, source), attributes and
 //    core fields (table). A sort on a measure needs every member's value, so all are read before cutting.
 const sortKey=q.sort?String(q.sort).split(' ')[0]:'';const desc=/desc/i.test(String(q.sort||''));
 const metrics=fields.filter(f=>known.has(f));if(sortKey&&known.has(sortKey)&&!metrics.includes(sortKey))metrics.push(sortKey);
 const readIds=sortKey?ids.slice(0,CAP):ids.slice(offset,offset+limit);
 const values=new Map<string,Row>();
 if(metrics.length&&readIds.length){
  const per=q.period&&q.period!=='latest'&&q.period!=='all'?String(q.period):'';
  const r=await db.query<{entity_id:string;metric:string;value:number;period:string;source:string}>(`select distinct on (o.entity_id, o.metric) o.entity_id, o.metric, o.value, o.period, o.source
    from observations o join (select distinct on (key) key, version from metrics where key = any($2::text[]) order by key, version desc) m on m.key=o.metric
    where o.entity_id = any($1::uuid[]) and o.scope = 'public' ${per?'and o.period = $3':''} order by o.entity_id, o.metric, o.period desc, o.retrieved_at desc`,per?[readIds,metrics,per]:[readIds,metrics]);
  for(const x of r.rows){const v=values.get(x.entity_id)||{};v[x.metric]={value:Number(x.value),unit:known.get(x.metric)?.unit||undefined,period:x.period||undefined,source:x.source||undefined};values.set(x.entity_id,v);}
 }
 const ent=new Map((readIds.length?(await db.query<Row>(`select id, name, aliases, type, description, image, ids, attributes from entities where id = any($1::uuid[]) and scope = 'public'`,[readIds])).rows:[]).map(r=>[String(r.id),r]));
 // Across classes (find "*"), each record says its class.
 let rows:Row[]=readIds.map(id=>{const e=ent.get(id);if(!e)return null;const o:Row={id,name:e.name,...(q.find==='*'?{type:e.type}:{})};const a=(e.attributes||{}) as Row;
  for(const f of fields){if(known.has(f)){const v=values.get(id)?.[f];if(v)o[f]=v;}else if(CORE.has(f))o[f]=e[f];else if(a[f]!==undefined)o[f]=a[f];}
  if(sortKey&&!(sortKey in o)){const v=values.get(id)?.[sortKey]??a[sortKey]??e[sortKey];if(v!==undefined)o[sortKey]=v;}
  return o;}).filter(Boolean) as Row[];
 if(sortKey){const v=(r:Row)=>{const x=r[sortKey];return x&&typeof x==='object'&&'value' in (x as Row)?(x as Row).value:x;};
  rows.sort((a,b)=>{const x=v(a),y=v(b);if(x==null)return 1;if(y==null)return -1;const c=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y));return desc?-c:c;});}
 rows=sortKey?rows.slice(offset,offset+limit):rows.slice(0,limit);

 const {inferSchema,mergeSchema}=await import('@/app/sources/get');
 const schema=rows.slice(0,100).map(r=>inferSchema(r)).reduce(mergeSchema,{type:'null'} as never);
 const attrs=fields.filter(f=>!known.has(f)&&!CORE.has(f));
 return {shape:'records',data:rows,count,schema,class:type,provenance:prov,
  plan:plan.map(h=>({index:h.index,condition:h.condition,found:h.ids.length})),
  paging:{complete:offset+limit>=count,...(offset+limit<count?{next:{limit,offset:offset+limit}}:{})},
  ...(attrs.length&&rows.length&&!rows.some(r=>attrs.some(a=>r[a]!==undefined))?{note:'No member has '+attrs.join(', ')+' (not a measure or attribute of this class).'}:{})};
}
