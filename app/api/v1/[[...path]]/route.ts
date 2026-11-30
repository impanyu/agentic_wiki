// The Presentation layer's data APIs (REST, versioned). Every answer is the framework's envelope (shape, data, count,
// schema, provenance, paging); pages call the same APIs inside the server. Parameters, shared by the list endpoints:
//   fields=a,b   sort=-gdp (minus: descending)   limit=50   offset=0   period=2023
//   where[continent]=Asia   where[population][gt]=1000000   where[region]=Asia,Europe (any of)
//   q=words (keyword)   like=text or an entity name (meaning)   related=FC Barcelona&by=member_of
// Endpoints:
//   GET /api/v1                                   the endpoints
//   GET /api/v1/classes                           classes
//   GET /api/v1/classes/{class}                   a class and its template (fields with meanings)
//   GET /api/v1/classes/{class}/members           members of a class (conditions, order, fields)
//   GET /api/v1/entities/{id}                     one entity (id, Wikidata QID, or key:value such as iso3:FRA)
//   GET /api/v1/entities/{id}/series/{measure}    a measure over time
//   GET /api/v1/rankings/{slug}                   a published ranking
//   GET /api/v1/search?q=…                        anything by words
type Row=Record<string,unknown>;
import {parseListParams} from '@/app/framework/rest-params';
const json=(body:unknown,status=200,maxAge=300)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8',
 'access-control-allow-origin':'*','cache-control':status===200?`public, max-age=${maxAge}, s-maxage=${maxAge*6}`:'no-store'}});
const fail=(status:number,message:string)=>json({error:message},status);

// A short cache by address, shared by every caller (pages and outside programs), and a per-address rate limit.
const cache=new Map<string,{at:number;body:unknown}>();const TTL=300_000;
const hits=new Map<string,{at:number;n:number}>();
function limited(ip:string):boolean{const now=Date.now();const h=hits.get(ip);if(!h||now-h.at>60_000){hits.set(ip,{at:now,n:1});return false;}h.n++;return h.n>120;}

async function answer(path:string[],sp:URLSearchParams):Promise<{status:number;body:unknown;maxAge?:number}>{
 const {entityDb}=await import('@/app/entity-db/client');const db=await entityDb();
 const {answerFromStore}=await import('@/app/framework/data-interpreter');const {queryProblem}=await import('@/app/framework/query');
 const at=new Date().toISOString();const [root,id,sub,arg]=path;
 const run=async(q:Row)=>{const p=queryProblem(q);if(p)return {status:400,body:{error:p}};return {status:200,body:await answerFromStore(db,q as never)};};
 if(!root)return {status:200,maxAge:3600,body:{version:'v1',project:(await (await import('@/app/framework/presentation')).projectApis(db)).filter(a=>a.public).map(a=>({name:a.name,path:'/api/v1/'+a.name,means:a.means,params:a.params})),endpoints:['/api/v1/classes/{class}/subclasses','/api/v1/classes','/api/v1/classes/{class}','/api/v1/classes/{class}/members','/api/v1/entities/{id}','/api/v1/entities/{id}/series/{measure}','/api/v1/rankings/{slug}','/api/v1/search?q='],
  parameters:'fields=a,b  sort=-field  limit  offset  period  where[field]=value  where[field][gt|gte|lt|lte|ne]=value  q=words  like=text  related=name&by=predicate'}};
 if(root==='classes'&&!id){
  const lim=Math.min(500,Number(sp.get('limit'))||200),off=Number(sp.get('offset'))||0;
  const r=(await db.query<Row>(`select type, label, description, schema->>'extends' parent from entity_types where schema->>'kind'='class' and coalesce(schema->>'retiredInto','')=''
    order by type limit $1 offset $2`,[lim,off])).rows;
  return {status:200,maxAge:3600,body:{shape:'records',data:r,count:r.length,provenance:{source:'local',operation:'classes',retrievedAt:at},paging:{complete:r.length<lim,...(r.length===lim?{next:{limit:lim,offset:off+lim}}:{})}}};}
 if(root==='classes'&&id&&!sub){
  const c=(await db.query<Row>(`select type, label, description, schema->>'extends' parent from entity_types where type=$1 and schema->>'kind'='class'`,[id])).rows[0];
  if(!c)return {status:404,body:{error:'No class '+id+'.'}};
  const {classFields}=await import('@/app/framework/alignment');
  return {status:200,maxAge:3600,body:{shape:'document',data:{...c,fields:(await classFields(db,id)).map(f=>({key:f.key,kind:f.kind,type:f.type,unit:f.unit,label:f.label,means:f.means}))},provenance:{source:'local',operation:'class',retrievedAt:at}}};}
 if(root==='classes'&&id&&sub==='members')return run({find:id,...parseListParams(sp)});
 if(root==='classes'&&id&&sub==='subclasses'){
  const r=(await db.query<Row>(`select et.type, et.label, (select count(*) from entities e where e.type=et.type)::int members from entity_types et
    where et.schema->>'extends'=$1 and et.schema->>'kind'='class' and coalesce(et.schema->>'retiredInto','')='' order by et.label`,[id])).rows;
  return {status:200,maxAge:3600,body:{shape:'records',data:r,count:r.length,provenance:{source:'local',operation:'subclasses',retrievedAt:at},paging:{complete:true}}};}
 if(root==='entities'&&id&&!sub){
  const {getEntity}=await import('@/app/entity-db/repo');const e=await getEntity(db,decodeURIComponent(id));
  if(!e)return {status:404,body:{error:'No entity '+id+'.'}};
  const {history:_h,alternatives:_a,...rest}=e as Row;
  return {status:200,body:{shape:'document',data:rest,provenance:{source:'local',operation:'entity',retrievedAt:at}}};}
 if(root==='entities'&&id&&sub==='series'&&arg){
  const {getEntity}=await import('@/app/entity-db/repo');const e=await getEntity(db,decodeURIComponent(id)) as Row|null;
  if(!e)return {status:404,body:{error:'No entity '+id+'.'}};
  const r=(await db.query<Row>(`select distinct on (o.period) o.period, o.value::float value, o.source from observations o where o.entity_id=$1 and o.metric=$2 and o.period <> '' order by o.period, o.retrieved_at desc`,[e.id,arg])).rows;
  const unit=(await db.query<{unit:string}>(`select unit from metrics where key=$1 order by version desc limit 1`,[arg])).rows[0]?.unit||'';
  return {status:200,body:{shape:'records',data:r,count:r.length,entity:{id:e.id,name:e.name,type:e.type},measure:{key:arg,unit},provenance:{source:'local',operation:'series',retrievedAt:at},paging:{complete:true}}};}
 if(root==='rankings'&&id){
  const d=(await db.query<Row>(`select slug, title, scope, criteria from rankings where slug=$1 and status = 'published'`,[id])).rows[0];
  if(!d)return {status:404,body:{error:'No published ranking '+id+'.'}};
  const scope=(d.scope||{}) as Row;const criteria=(d.criteria||[]) as string[];const by=sp.get('by')||criteria[0]||'';
  const order=by?(await db.query<{o:string}>(`select sort_order o from metrics where key=$1 order by version desc limit 1`,[by])).rows[0]?.o||'desc':'desc';
  const p=parseListParams(sp);
  const r=await run({find:String(scope.type||'*'),...p,where:{...((p.where||{}) as Row),ranking:id},fields:(p.fields as string[]|undefined)||criteria,...(by?{sort:by+' '+order}:{})});
  return {...r,body:{...(r.body as Row),ranking:{slug:d.slug,title:d.title,criteria,by}}};}
 if(root==='search')return run({find:'*',...parseListParams(sp),search:sp.get('q')||''});
 // A project's own API (its editor's stored query template): /api/v1/{name}/{positional params}?named params.
 const {projectApis,fill}=await import('@/app/framework/presentation');
 const api=(await projectApis(db)).find(a=>a.name===root&&a.public);
 if(api?.query){const names=Object.keys(api.params||{});const params:Record<string,string>={};
  path.slice(1).forEach((v,i)=>{if(names[i])params[names[i]]=decodeURIComponent(v);});
  for(const [k,v] of sp.entries())params[k]=v;
  const r=await run({...(fill(api.query,params) as Row),...(sp.get('limit')?{limit:Math.min(200,Number(sp.get('limit'))||50)}:{}),...(sp.get('offset')?{offset:Number(sp.get('offset'))||0}:{})});
  return {...r,maxAge:api.cacheSeconds||300,body:{...(r.body as Row),api:{name:api.name,means:api.means}}};}
 return {status:404,body:{error:'Unknown endpoint. See /api/v1.'}};
}

export async function GET(req:Request,{params}:{params:Promise<{path?:string[]}>}){
 const url=new URL(req.url);const path=(await params).path||[];
 const ip=req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'local';
 if(limited(ip))return fail(429,'Too many requests: at most 120 a minute.');
 const k=path.join('/')+'?'+[...url.searchParams.entries()].sort().map(([a,b])=>a+'='+b).join('&');
 const hit=cache.get(k);if(hit&&Date.now()-hit.at<TTL)return json(hit.body);
 try{const r=await answer(path,url.searchParams);if(r.status===200){cache.set(k,{at:Date.now(),body:r.body});if(cache.size>5000)cache.delete(cache.keys().next().value!);}
  return json(r.body,r.status,r.maxAge);}
 catch(e){return fail(500,(e as Error).message.slice(0,300));}
}
export function OPTIONS(){return new Response(null,{headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS'}});}
