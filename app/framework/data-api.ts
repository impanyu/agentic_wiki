import type {EntityDb} from '@/app/entity-db/client';
import {parseListParams,fill} from './rest-params';
export {fill};
// The Data layer's APIs: the one way anything outside the layer reads its data — pages, agents and outside programs.
// Two kinds:
//  - raw APIs: exact. The address is the query: the path names classes from broad to narrow (any ancestors may be left
//    out), then a member, then a measure; the query string holds conditions, order, fields and paging
//    (app/framework/rest-params.ts). No agent is involved; a wrong field name is an error, not a guess.
//      /api/v1/data/place/water_body/lake?country=Canada&sort=-area&fields=area,depth&limit=10
//      /api/v1/data/place/country/china                 one member
//      /api/v1/data/place/country/china/population       one measure of it over time
//      /api/v1/schema/place/country                     the class's template and its subclasses
//      /api/v1/search?q=…                               keyword, every class
//  - ask: loose. /api/v1/ask?q=largest lakes in Canada. The words are turned into a raw query (the class found by
//    words, its fields from its template; a model writes the query), which is checked and run; the answer carries the
//    raw query, so a caller can reuse it as an exact address.
// A project adds named queries (its editor's query templates with {parameters}), served at /api/v1/{name}/….
// Answers are cached by API and parameters.
type Row=Record<string,unknown>;
type Params=Record<string,string>;
export type ApiAnswer={status:number;body:unknown;maxAge?:number};
export type ApiDef={name:string;path:string;means:string;params:Record<string,string>;public:boolean;cacheSeconds:number;query?:Row;owner:'framework'|'project'};
const at=()=>new Date().toISOString();
const sp=(p:Params)=>new URLSearchParams(Object.entries(p).filter(([k])=>!k.startsWith('_')));

// The framework's data APIs (the same in every project).
export const DATA_APIS:ApiDef[]=[
 {name:'members',path:'/api/v1/data/{class path}',means:'Members of a class: conditions, order, fields, paging, keyword, meaning, relations, a published ranking\'s members.',params:{'{field}':'value, a,b (any of) or [gt|gte|lt|lte|ne]=value',sort:'-field',fields:'a,b',period:'period',ranking:'ranking slug',q:'words',like:'meaning',related:'member',by:'relation',limit:'page size (≤200)',offset:'start'},public:true,cacheSeconds:300,owner:'framework'},
 {name:'member',path:'/api/v1/data/{class path}/{member}',means:'One member: names, identifiers, attributes, latest measures with sources, relations.',params:{member:'name slug, Wikidata QID or key:value'},public:true,cacheSeconds:300,owner:'framework'},
 {name:'series',path:'/api/v1/data/{class path}/{member}/{measure}',means:'One measure of one member over time.',params:{},public:true,cacheSeconds:300,owner:'framework'},
 {name:'schema',path:'/api/v1/schema/{class path}',means:'A class: its template (fields with kinds, units, meanings) and its subclasses with member counts; /api/v1/schema lists the top classes.',params:{},public:true,cacheSeconds:3600,owner:'framework'},
 {name:'search',path:'/api/v1/search',means:'Members of any class matching words.',params:{q:'words',limit:'page size'},public:true,cacheSeconds:300,owner:'framework'},
 {name:'ask',path:'/api/v1/ask',means:'A question in words, turned into a raw query by an agent and answered; the answer includes the raw query.',params:{q:'the question',limit:'page size'},public:true,cacheSeconds:3600,owner:'framework'},
];
const RESERVED_ROOTS=new Set(['data','schema','search','ask']);

async function run(db:EntityDb,q:Row):Promise<ApiAnswer>{
 const {answerFromStore}=await import('./data-interpreter');const {queryProblem}=await import('./query');
 const p=queryProblem(q);if(p)return {status:400,body:{error:p,query:q}};return {status:200,body:await answerFromStore(db,q as never)};
}

// The class tree: each class's chain from the top (thing → place → water_body → lake).
let tree:{at:number;parent:Map<string,string>}|null=null;
async function parents(db:EntityDb):Promise<Map<string,string>>{
 if(tree&&Date.now()-tree.at<600_000)return tree.parent;
 const r=(await db.query<{type:string;p:string}>(`select type, coalesce(schema->>'extends','') p from entity_types where schema->>'kind'='class' and coalesce(schema->>'retiredInto','')=''`)).rows;
 tree={at:Date.now(),parent:new Map(r.map(x=>[x.type,x.p]))};return tree.parent;
}
export async function classPath(db:EntityDb,type:string):Promise<string[]>{
 const p=await parents(db);const out=[type];let t=type;
 for(let i=0;i<30&&p.get(t);i++){t=p.get(t)!;if(out.includes(t))break;out.unshift(t);}
 return out;
}
// A path's class (its last class segment; the segments before it must be its ancestors, in order) and what follows.
export async function resolveClassPath(db:EntityDb,segs:string[]):Promise<{type:string;path:string[];rest:string[]}|{error:string}>{
 const p=await parents(db);let i=-1;for(let j=0;j<segs.length;j++)if(p.has(segs[j]))i=j;else if(i>=0)break;
 if(i<0)return {error:'No class '+(segs[0]||'')+'. See /api/v1/schema.'};
 const type=segs[i],path=await classPath(db,type);let k=0;
 for(const s of segs.slice(0,i)){k=path.indexOf(s,k);if(k<0)return {error:s+' is not above '+type+': its path is /'+path.join('/')+'.'};}
 return {type,path,rest:segs.slice(i+1)};
}

async function member(db:EntityDb,type:string,key:string):Promise<Row|null>{
 const {getEntity}=await import('@/app/entity-db/repo');const {findEntityBySlug}=await import('@/app/entity-db/pages');
 const f=await findEntityBySlug(db,type,key).catch(()=>null);
 return (await getEntity(db,f?.id||key)) as Row|null;
}

const HANDLERS:Record<string,(db:EntityDb,p:Params)=>Promise<ApiAnswer>>={
 index:async db=>({status:200,maxAge:3600,body:{version:'v1',apis:DATA_APIS.map(a=>({name:a.name,path:a.path,means:a.means,params:a.params})),
  project:(await projectApis(db)).filter(a=>a.public).map(a=>({name:a.name,path:'/api/v1/'+a.name,means:a.means,params:a.params}))}}),
 schema:async(db,p)=>{const at_=at();
  const sub=async(t:string)=>(await db.query<Row>(`select et.type, et.label, (select count(*) from entities e where e.type=et.type)::int members from entity_types et
    where coalesce(et.schema->>'extends','')=$1 and et.schema->>'kind'='class' and coalesce(et.schema->>'retiredInto','')='' order by et.label`,[t])).rows;
  if(!p.class)return {status:200,maxAge:3600,body:{shape:'records',data:await sub(''),provenance:{source:'local',operation:'schema',retrievedAt:at_}}};
  const c=(await db.query<Row>(`select type, label, description from entity_types where type=$1`,[p.class])).rows[0];
  const {classFields}=await import('./alignment');
  return {status:200,maxAge:3600,body:{shape:'document',data:{...c,path:'/'+(await classPath(db,p.class)).join('/'),
   fields:(await classFields(db,p.class)).map(f=>({key:f.key,kind:f.kind,type:f.type,unit:f.unit,label:f.label,means:f.means})),subclasses:await sub(p.class)},provenance:{source:'local',operation:'schema',retrievedAt:at_}}};},
 members:async(db,p)=>run(db,{find:p.class,...parseListParams(sp(p))}),
 member:async(db,p)=>{const e=await member(db,p.class,p.member);if(!e)return {status:404,body:{error:'No '+p.class+' '+p.member+'.'}};
  const {history:_h,alternatives:_a,...rest}=e;void _h;void _a;return {status:200,body:{shape:'document',data:rest,provenance:{source:'local',operation:'member',retrievedAt:at()}}};},
 series:async(db,p)=>{const e=await member(db,p.class,p.member);if(!e)return {status:404,body:{error:'No '+p.class+' '+p.member+'.'}};
  const r=(await db.query<Row>(`select distinct on (o.period) o.period, o.value::float value, o.source from observations o where o.entity_id=$1 and o.metric=$2 and o.period <> '' order by o.period, o.retrieved_at desc`,[e.id,p.measure])).rows;
  const unit=(await db.query<{unit:string}>(`select unit from metrics where key=$1 order by version desc limit 1`,[p.measure])).rows[0]?.unit||'';
  return {status:200,body:{shape:'records',data:r,count:r.length,member:{id:e.id,name:e.name,type:e.type},measure:{key:p.measure,unit},provenance:{source:'local',operation:'series',retrievedAt:at()},paging:{complete:true}}};},
 search:async(db,p)=>run(db,{find:'*',...parseListParams(sp(p)),search:p.q||''}),
 ask:async(db,p)=>ask(db,p.q||'',Math.min(200,Number(p.limit)||20)),
};

// ask: words → the classes they name (keyword over class names and descriptions, members as tie-break) → a model writes
// a raw query from those classes' templates → checked and run. Unanswerable → the keyword search.
export async function ask(db:EntityDb,text:string,limit=20):Promise<ApiAnswer>{
 const words=text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>2).slice(0,10);
 if(!words.length)return {status:400,body:{error:'Ask in words: ?q=…'}};
 const classes=(await db.query<{type:string;label:string;description:string}>(`select et.type, et.label, coalesce(et.description,'') description from entity_types et
   where et.schema->>'kind'='class' and coalesce(et.schema->>'retiredInto','')='' and to_tsvector('english', et.label||' '||et.type||' '||coalesce(et.description,'')) @@ to_tsquery('english', $1)
   order by ts_rank(to_tsvector('english', et.label||' '||et.type), to_tsquery('english', $1)) desc, (select count(*) from entities e where e.type=et.type) desc limit 6`,[words.join(' | ')])).rows;
 const {classFields}=await import('./alignment');
 const cands=await Promise.all(classes.map(async c=>({class:c.type,label:c.label,means:c.description.slice(0,160),fields:(await classFields(db,c.type)).slice(0,120).map(f=>f.key+(f.unit?' ('+f.unit+')':''))})));
 let q:Row|null=null;
 if(cands.length){
  const {respond}=await import('@/app/llm');
  const textOf=(o:unknown)=>((o as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(x=>x.content||[]).map(x=>x.type==='output_text'?x.text||'':'').join('');
  const j=await respond({class:'fast',store:false,
   instructions:'Turn the question into one query over the data. Choose the class that holds the answer and use only its listed fields. Query: {"find":"<class>","where":{"<field>":"<value>" or {">":n}},"sort":"<field> desc|asc","fields":["<field>",…],"period":"<year, optional>","limit":n}. Conditions on places use the field holding the place (country, continent, region…). JSON only: {"query":{…}} or {"query":null} when no class fits.',
   input:JSON.stringify({question:text,classes:cands}),text:{format:{type:'json_object'}},max_output_tokens:600} as never).then(o=>JSON.parse(textOf(o)) as Row).catch(():Row=>({}));
  q=j.query&&typeof j.query==='object'?{...(j.query as Row),limit:Math.min(limit,Number((j.query as Row).limit)||limit)}:null;
 }
 if(q){const r=await run(db,q);if(r.status===200&&Number((r.body as Row).count||0)>0)return {...r,body:{...(r.body as Row),asked:text,query:q,address:address(q)}};}
 const r=await run(db,{find:'*',search:text,limit});
 return {...r,body:{...(r.body as Row),asked:text,query:null,note:'No class answered the question exactly; these are keyword matches.'}};
}
// A raw query written as its exact address (for reuse).
function address(q:Row):string{
 const s=new URLSearchParams();
 for(const [k,v] of Object.entries((q.where||{}) as Row)){if(v&&typeof v==='object'&&!Array.isArray(v)){for(const [op,x] of Object.entries(v as Row))s.set(k+'['+({'>':'gt','>=':'gte','<':'lt','<=':'lte','!=':'ne','=':'eq'}[op]||op)+']',String(x));}else s.set(k,Array.isArray(v)?v.join(','):String(v));}
 if(q.sort){const [f,d]=String(q.sort).split(' ');s.set('sort',(d==='desc'?'-':'')+f);}
 if(Array.isArray(q.fields))s.set('fields',(q.fields as string[]).join(','));if(q.period)s.set('period',String(q.period));if(q.limit)s.set('limit',String(q.limit));
 return '/api/v1/data/'+q.find+'?'+s.toString();
}

// The project's named queries (its editor's), stored as records of the system class "api".
export async function projectApis(db:EntityDb):Promise<ApiDef[]>{
 return (await db.query<{def:ApiDef}>(`select def from presentation_defs where kind='api' and status='published'`).catch(()=>({rows:[]}))).rows.map(r=>({...r.def,owner:'project' as const}));
}
export async function saveProjectApi(db:EntityDb,def:ApiDef,by:string):Promise<{name:string;problems:string[]}>{
 const problems:string[]=[];const name=String(def.name||'');
 if(!/^[a-z][a-z0-9_-]{1,60}$/.test(name))problems.push('name: lower case letters, digits, - and _.');
 if(RESERVED_ROOTS.has(name)||DATA_APIS.some(f=>f.name===name))problems.push('the framework already has an API named '+name+'.');
 if(!def.query||typeof def.query!=='object')problems.push('query: the query template it runs.');
 else{const {queryProblem}=await import('./query');const p=queryProblem(fill(def.query,new Proxy({},{get:()=>'x'}) as Record<string,string>));if(p)problems.push('query: '+p);}
 if(!problems.length)await db.query(`insert into presentation_defs(kind,name,def,status,updated_by) values ('api',$1,$2::jsonb,'published',$3)
   on conflict (kind,name) do update set def=excluded.def, updated_by=excluded.updated_by, updated_at=now()`,[name,JSON.stringify({...def,owner:'project'}),by]);
 return {name,problems};
}
const cache=new Map<string,{at:number;ttl:number;v:Promise<ApiAnswer>}>();
// Answers a data API by name and parameters (the one door: the REST endpoint and pages both call it).
export async function dataApi(name:string,params:Params,{fresh=false}:{fresh?:boolean}={}):Promise<ApiAnswer>{
 const key=name+'?'+Object.entries(params).sort().map(([a,b])=>a+'='+b).join('&');
 const hit=cache.get(key);if(!fresh&&hit&&Date.now()-hit.at<hit.ttl*1000)return hit.v;
 const v=(async():Promise<ApiAnswer>=>{const {entityDb}=await import('@/app/entity-db/client');const db=await entityDb();
  const h=HANDLERS[name];if(h)return h(db,params);
  const api=(await projectApis(db)).find(a=>a.name===name);
  if(!api?.query)return {status:404,body:{error:'Unknown API '+name+'. See /api/v1.'}};
  const r=await run(db,{...(fill(api.query,params) as Row),...(params.limit?{limit:Math.min(200,Number(params.limit)||50)}:{}),...(params.offset?{offset:Number(params.offset)||0}:{})});
  return {...r,maxAge:api.cacheSeconds||300,body:{...(r.body as Row),api:{name:api.name,means:api.means}}};})();
 const ttl=DATA_APIS.find(a=>a.name===name)?.cacheSeconds??300;cache.set(key,{at:Date.now(),ttl,v});if(cache.size>8000)cache.delete(cache.keys().next().value!);
 v.then(r=>{if(r.status!==200)cache.delete(key);},()=>cache.delete(key));
 return v;
}

// An address (/api/v1/…) as an API name and parameters.
export async function routeAddress(path:string[],q:URLSearchParams):Promise<{name:string;params:Params}|{error:string}>{
 const segs=path.map(s=>decodeURIComponent(s));const p:Params=Object.fromEntries(q.entries());const [root,...rest]=segs;
 if(!root)return {name:'index',params:{}};
 if(root==='search'||root==='ask')return {name:root,params:p};
 const {entityDb}=await import('@/app/entity-db/client');const db=await entityDb();
 if(root==='schema'){if(!rest.length)return {name:'schema',params:{}};const r=await resolveClassPath(db,rest);if('error' in r)return r;if(r.rest.length)return {error:'A schema address names classes only.'};return {name:'schema',params:{class:r.type}};}
 if(root==='data'){const r=await resolveClassPath(db,rest);if('error' in r)return r;
  if(!r.rest.length)return {name:'members',params:{...p,class:r.type}};
  if(r.rest.length===1)return {name:'member',params:{class:r.type,member:r.rest[0]}};
  if(r.rest.length===2)return {name:'series',params:{class:r.type,member:r.rest[0],measure:r.rest[1]}};
  return {error:'After the class come a member and a measure, nothing more.'};}
 const api=(await projectApis(db)).find(a=>a.name===root&&a.public);if(!api)return {error:'Unknown address. See /api/v1.'};
 const names=Object.keys(api.params||{});const params:Params={};rest.forEach((v,i)=>{if(names[i])params[names[i]]=v;});
 return {name:root,params:{...params,...p}};
}
