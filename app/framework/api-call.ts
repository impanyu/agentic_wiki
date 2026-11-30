import type {EntityDb} from '@/app/entity-db/client';
import {parseListParams} from './rest-params';
// The Presentation layer's one door to data: every data API, framework or project, public or internal, is answered
// here by name and parameters. The REST endpoint (/api/v1) maps an address to a name and parameters and calls it; pages
// call it inside the server for each of their parts. Answers are cached by API and parameters, shared by both.
type Row=Record<string,unknown>;
export type ApiAnswer={status:number;body:unknown;maxAge?:number};
type Params=Record<string,string>;
const at=()=>new Date().toISOString();
const sp=(p:Params)=>new URLSearchParams(Object.entries(p).filter(([k])=>!k.startsWith('_')));

async function run(db:EntityDb,q:Row):Promise<ApiAnswer>{
 const {answerFromStore}=await import('./data-interpreter');const {queryProblem}=await import('./query');
 const p=queryProblem(q);if(p)return {status:400,body:{error:p}};return {status:200,body:await answerFromStore(db,q as never)};
}

// The framework's handlers. Internal ones (…_view, nav) give a page part its data in the page's shape.
const HANDLERS:Record<string,(db:EntityDb,p:Params,o:{fresh:boolean})=>Promise<ApiAnswer>>={
 index:async db=>({status:200,maxAge:3600,body:{version:'v1',project:(await (await import('./presentation')).projectApis(db)).filter(a=>a.public).map(a=>({name:a.name,path:'/api/v1/'+a.name,means:a.means,params:a.params})),
  endpoints:['/api/v1/classes','/api/v1/classes/{class}','/api/v1/classes/{class}/members','/api/v1/classes/{class}/subclasses','/api/v1/entities/{id}','/api/v1/entities/{id}/series/{measure}','/api/v1/rankings/{slug}','/api/v1/search?q='],
  parameters:'fields=a,b  sort=-field  limit  offset  period  where[field]=value  where[field][gt|gte|lt|lte|ne]=value  q=words  like=text  related=name&by=predicate'}}),
 classes:async(db,p)=>{const lim=Math.min(500,Number(p.limit)||200),off=Number(p.offset)||0;
  const r=(await db.query<Row>(`select type, label, description, schema->>'extends' parent from entity_types where schema->>'kind'='class' and coalesce(schema->>'retiredInto','')='' order by type limit $1 offset $2`,[lim,off])).rows;
  return {status:200,maxAge:3600,body:{shape:'records',data:r,count:r.length,provenance:{source:'local',operation:'classes',retrievedAt:at()},paging:{complete:r.length<lim,...(r.length===lim?{next:{limit:lim,offset:off+lim}}:{})}}};},
 class:async(db,p)=>{const c=(await db.query<Row>(`select type, label, description, schema->>'extends' parent from entity_types where type=$1 and schema->>'kind'='class'`,[p.class])).rows[0];
  if(!c)return {status:404,body:{error:'No class '+p.class+'.'}};const {classFields}=await import('./alignment');
  return {status:200,maxAge:3600,body:{shape:'document',data:{...c,fields:(await classFields(db,p.class)).map(f=>({key:f.key,kind:f.kind,type:f.type,unit:f.unit,label:f.label,means:f.means}))},provenance:{source:'local',operation:'class',retrievedAt:at()}}};},
 members:async(db,p)=>run(db,{find:p.class,...parseListParams(sp(p))}),
 similar:async(db,p)=>run(db,{find:p.class,...parseListParams(sp(p)),like:p.like||''}),
 subclasses:async(db,p)=>{const r=(await db.query<Row>(`select et.type, et.label, (select count(*) from entities e where e.type=et.type)::int members from entity_types et
    where et.schema->>'extends'=$1 and et.schema->>'kind'='class' and coalesce(et.schema->>'retiredInto','')='' order by et.label`,[p.class])).rows;
  return {status:200,maxAge:3600,body:{shape:'records',data:r,count:r.length,provenance:{source:'local',operation:'subclasses',retrievedAt:at()},paging:{complete:true}}};},
 entity:async(db,p)=>{const {getEntity}=await import('@/app/entity-db/repo');const e=await getEntity(db,p.id);
  if(!e)return {status:404,body:{error:'No entity '+p.id+'.'}};const {history:_h,alternatives:_a,...rest}=e as Row;
  return {status:200,body:{shape:'document',data:rest,provenance:{source:'local',operation:'entity',retrievedAt:at()}}};},
 series:async(db,p)=>{const {getEntity}=await import('@/app/entity-db/repo');const e=await getEntity(db,p.id) as Row|null;
  if(!e)return {status:404,body:{error:'No entity '+p.id+'.'}};
  const r=(await db.query<Row>(`select distinct on (o.period) o.period, o.value::float value, o.source from observations o where o.entity_id=$1 and o.metric=$2 and o.period <> '' order by o.period, o.retrieved_at desc`,[e.id,p.measure])).rows;
  const unit=(await db.query<{unit:string}>(`select unit from metrics where key=$1 order by version desc limit 1`,[p.measure])).rows[0]?.unit||'';
  return {status:200,body:{shape:'records',data:r,count:r.length,entity:{id:e.id,name:e.name,type:e.type},measure:{key:p.measure,unit},provenance:{source:'local',operation:'series',retrievedAt:at()},paging:{complete:true}}};},
 ranking:async(db,p)=>{const d=(await db.query<Row>(`select slug, title, scope, criteria from rankings where slug=$1 and status = 'published'`,[p.slug])).rows[0];
  if(!d)return {status:404,body:{error:'No published ranking '+p.slug+'.'}};
  const scope=(d.scope||{}) as Row;const criteria=(d.criteria||[]) as string[];const by=p.by||criteria[0]||'';
  const order=by?(await db.query<{o:string}>(`select sort_order o from metrics where key=$1 order by version desc limit 1`,[by])).rows[0]?.o||'desc':'desc';
  const q=parseListParams(sp(p));
  const r=await run(db,{find:String(scope.type||'*'),...q,where:{...((q.where||{}) as Row),ranking:p.slug},fields:(q.fields as string[]|undefined)||criteria,...(by?{sort:by+' '+order}:{})});
  return {...r,body:{...(r.body as Row),ranking:{slug:d.slug,title:d.title,criteria,by}}};},
 search:async(db,p)=>run(db,{find:'*',...parseListParams(sp(p)),search:p.q||''}),
 // Page parts (internal): a ranking page's data, an entity page's data, a place in the address tree, a topic's directory.
 ranking_view:async(db,p,o)=>{const {loadRankingPage}=await import('@/app/entity-db/pages');const v=await loadRankingPage(db,p.slug,{fresh:o.fresh,theme:p.theme||''});
  return v?{status:200,body:v}:{status:404,body:{error:'No ranking '+p.slug+'.'}};},
 entity_view:async(db,p,o)=>{const {loadEntityPage,loadEntityPageByNum}=await import('@/app/entity-db/pages');
  const v=p.num?await loadEntityPageByNum(db,p.num,{fresh:o.fresh}):await loadEntityPage(db,p.type,p.slug,{fresh:o.fresh});
  return v?{status:200,body:v}:{status:404,body:{error:'No entity page.'}};},
 nav:async(db,p)=>{const {resolvePath}=await import('@/app/entity-db/pages');const v=await resolvePath(db,p.path.split('/'));
  return v?{status:200,body:v}:{status:404,body:{error:'No page at '+p.path+'.'}};},
 topic:async(db,p)=>{const {loadTopicNav}=await import('@/app/entity-db/pages');const v=await loadTopicNav(db,p.slug||null,{rankings:p.rankings!=='0'});
  return v?{status:200,body:v}:{status:404,body:{error:'No topic '+p.slug+'.'}};},
};
export const FRAMEWORK_HANDLERS=Object.keys(HANDLERS);

// Cache by API and parameters (seconds from the API's definition; page parts keep their stored copies in page_data).
const cache=new Map<string,{at:number;ttl:number;v:Promise<ApiAnswer>}>();
const TTL:Record<string,number>={index:3600,classes:3600,class:3600,subclasses:3600,ranking_view:600,entity_view:600,nav:300,topic:300};

export async function callApi(name:string,params:Params,{fresh=false}:{fresh?:boolean}={}):Promise<ApiAnswer>{
 const key=name+'?'+Object.entries(params).sort().map(([a,b])=>a+'='+b).join('&');
 const hit=cache.get(key);if(!fresh&&hit&&Date.now()-hit.at<hit.ttl*1000)return hit.v;
 const v=(async():Promise<ApiAnswer>=>{const {entityDb}=await import('@/app/entity-db/client');const db=await entityDb();
  const h=HANDLERS[name];if(h)return h(db,params,{fresh});
  // A project's API: its editor's stored query template, filled from the parameters.
  const {projectApis,fill}=await import('./presentation');const api=(await projectApis(db)).find(a=>a.name===name);
  if(!api?.query)return {status:404,body:{error:'Unknown API '+name+'. See /api/v1.'}};
  const r=await run(db,{...(fill(api.query,params) as Row),...(params.limit?{limit:Math.min(200,Number(params.limit)||50)}:{}),...(params.offset?{offset:Number(params.offset)||0}:{})});
  return {...r,maxAge:api.cacheSeconds||300,body:{...(r.body as Row),api:{name:api.name,means:api.means}}};})();
 const ttl=TTL[name]??300;cache.set(key,{at:Date.now(),ttl,v});if(cache.size>8000)cache.delete(cache.keys().next().value!);
 v.then(r=>{if(r.status!==200)cache.delete(key);},()=>cache.delete(key));
 return v;
}
// The page parts' data, all at once: {part name: answer body} (an answer that fails is null).
export async function pageParts(parts:{part:string;api:string;params:Params}[],o:{fresh?:boolean}={}):Promise<Record<string,unknown>>{
 const r=await Promise.all(parts.map(p=>callApi(p.api,p.params,o).then(a=>a.status===200?a.body:null).catch(()=>null)));
 return Object.fromEntries(parts.map((p,i)=>[p.part,r[i]]));
}

// An outside address (/api/v1/…) as an API name and parameters. Internal APIs are not served.
export async function publicRoute(path:string[],q:URLSearchParams):Promise<{name:string;params:Params}|null>{
 const [root,id,sub,arg]=path.map(s=>decodeURIComponent(s));const p:Params=Object.fromEntries(q.entries());
 if(!root)return {name:'index',params:{}};
 if(root==='classes'&&!id)return {name:'classes',params:p};
 if(root==='classes'&&!sub)return {name:'class',params:{...p,class:id}};
 if(root==='classes'&&sub==='members')return {name:'members',params:{...p,class:id}};
 if(root==='classes'&&sub==='subclasses')return {name:'subclasses',params:{class:id}};
 if(root==='entities'&&id&&!sub)return {name:'entity',params:{id}};
 if(root==='entities'&&id&&sub==='series'&&arg)return {name:'series',params:{id,measure:arg}};
 if(root==='rankings'&&id)return {name:'ranking',params:{...p,slug:id}};
 if(root==='search')return {name:'search',params:p};
 if(HANDLERS[root])return null;
 const {entityDb}=await import('@/app/entity-db/client');const {projectApis}=await import('./presentation');
 const api=(await projectApis(await entityDb())).find(a=>a.name===root&&a.public);if(!api)return null;
 const names=Object.keys(api.params||{});const params:Params={};path.slice(1).forEach((v,i)=>{if(names[i])params[names[i]]=decodeURIComponent(v);});
 return {name:root,params:{...params,...p}};
}
