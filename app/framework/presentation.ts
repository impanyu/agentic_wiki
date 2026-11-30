import type {EntityDb} from '@/app/entity-db/client';
import {DATA_APIS,projectApis} from './data-api';
// The Presentation layer. It reads data only through the Data layer's exact APIs (app/framework/data-api.ts) and does
// the combining: each page class knows which APIs its parts read. Its one smart part is the question translator
// (ask.ts, /api/question): words → an exact Data layer address. It holds page classes — templates whose parts each name where their data comes from — and the
// framework's page components (app/workflows/viz: tables, rankings, charts, cards, maps).
//  - A part reads a data API (members, member, series, schema, search, ask, or a project's named query), or one of the
//    framework's page assemblies below, which combine several reads into a page's shape and keep a stored copy
//    (page_data) rebuilt when the data under it changes.
//  - Page addresses use the same grammar as data addresses: the path from broad to narrow, the query string for the
//    view (?rank=…&year=…). In RankWiki the path is the site map's (its nodes), which the editor designs.
// The framework's page classes serve every project; a project's editor adds its own page classes.
type Row=Record<string,unknown>;
type Params=Record<string,string>;
export type PagePart={part:string;api:string;params:Record<string,string>;means:string};
export type PageClass={name:string;means:string;path:string;parts:PagePart[];outputs:('web'|'api')[];owner:'framework'|'project'};

// Page assemblies (framework, in-server): a page's data in its shape.
export const ASSEMBLIES:{name:string;means:string;params:Record<string,string>}[]=[
 {name:'ranking_view',means:'A ranking page: definition, criteria, every member\'s values by period, sources.',params:{slug:'ranking',theme:'criteria theme'}},
 {name:'entity_view',means:'A member\'s page: the member, its class template, its ranks, relations and texts.',params:{num:'page number',type:'class (older addresses)',slug:'name slug'}},
 {name:'nav',means:'What an address of the site map is: a directory, a ranking, or a move.',params:{path:'address'}},
 {name:'topic',means:'A directory node: its children and their counts.',params:{slug:'node',rankings:'0 to leave out its rankings'}},
 {name:'ask',means:'A question in words, turned into an exact Data layer address and answered (the layer\'s only smart part; also at /api/question).',params:{q:'the question'}},
];
type Answer={status:number;body:unknown};
const LOAD:Record<string,(db:EntityDb,p:Params,fresh:boolean)=>Promise<unknown>>={
 ranking_view:async(db,p,fresh)=>{const {loadRankingPage}=await import('@/app/entity-db/pages');return loadRankingPage(db,p.slug,{fresh,theme:p.theme||''});},
 entity_view:async(db,p,fresh)=>{const {loadEntityPage,loadEntityPageByNum}=await import('@/app/entity-db/pages');return p.num?loadEntityPageByNum(db,p.num,{fresh}):loadEntityPage(db,p.type,p.slug,{fresh});},
 nav:async(db,p)=>{const {resolvePath}=await import('@/app/entity-db/pages');return resolvePath(db,p.path.split('/'));},
 ask:async(_db,p)=>{const {ask}=await import('./ask');const r=await ask(p.q||'');return r.status===200?r.body:null;},
 topic:async(db,p)=>{const {loadTopicNav}=await import('@/app/entity-db/pages');return loadTopicNav(db,p.slug||null,{rankings:p.rankings!=='0'});},
};
const TTL:Record<string,number>={ranking_view:600,entity_view:600,nav:300,topic:300};
const cache=new Map<string,{at:number;ttl:number;v:Promise<Answer>}>();
// One part's data: an assembly, or a data API.
export async function pagePart(name:string,params:Params,{fresh=false}:{fresh?:boolean}={}):Promise<Answer>{
 if(!LOAD[name]){const {dataApi}=await import('./data-api');return dataApi(name,params,{fresh});}
 const key=name+'?'+Object.entries(params).sort().map(([a,b])=>a+'='+b).join('&');
 const hit=cache.get(key);if(!fresh&&hit&&Date.now()-hit.at<hit.ttl*1000)return hit.v;
 const v=(async():Promise<Answer>=>{const {entityDb}=await import('@/app/entity-db/client');const r=await LOAD[name](await entityDb(),params,fresh);return r?{status:200,body:r}:{status:404,body:null};})();
 cache.set(key,{at:Date.now(),ttl:TTL[name]??300,v});if(cache.size>8000)cache.delete(cache.keys().next().value!);
 v.then(r=>{if(r.status!==200)cache.delete(key);},()=>cache.delete(key));
 return v;
}
// Every part of a page at once: {part: data} (a part that fails is null).
export async function pageParts(parts:{part:string;api:string;params:Params}[],o:{fresh?:boolean}={}):Promise<Record<string,unknown>>{
 const r=await Promise.all(parts.map(p=>pagePart(p.api,p.params,o).then(a=>a.status===200?a.body:null).catch(()=>null)));
 return Object.fromEntries(parts.map((p,i)=>[p.part,r[i]]));
}

// The framework's page classes: what every project's readers can open.
export const FRAMEWORK_PAGES:PageClass[]=[
 {name:'home',means:'The front page: where to start browsing.',path:'/',outputs:['web'],owner:'framework',parts:[
  {part:'directory',api:'topic',params:{slug:''},means:'The top of the site map.'}]},
 {name:'directory',means:'A node of the site map: its children (narrower nodes and rankings).',path:'/{path}',outputs:['web'],owner:'framework',parts:[
  {part:'place',api:'nav',params:{path:'{path}'},means:'What the address is.'},
  {part:'directory',api:'topic',params:{slug:'{slug}',rankings:'0'},means:'Its children.'}]},
 {name:'ranking',means:'Members of a class ordered by measures, with periods and views.',path:'/{path}?rank={measure}&year={period}',outputs:['web'],owner:'framework',parts:[
  {part:'place',api:'nav',params:{path:'{path}'},means:'What the address is.'},
  {part:'table',api:'ranking_view',params:{slug:'{slug}',theme:'{theme}'},means:'Definition, criteria and members\' values by period.'}]},
 {name:'member',means:'Everything about one member, laid out from its class\'s fields (one template for every class).',path:'/e/{num}/{slug}',outputs:['web'],owner:'framework',parts:[
  {part:'page',api:'entity_view',params:{num:'{num}'},means:'The member, its template, ranks, relations and texts.'}]},
 {name:'search',means:'Results for the reader\'s words.',path:'/search?q={q}',outputs:['web'],owner:'framework',parts:[
  {part:'results',api:'search',params:{q:'{q}'},means:'Matches.'}]},
];

export async function projectPages(db:EntityDb):Promise<PageClass[]>{
 return (await db.query<{def:PageClass}>(`select def from presentation_defs where kind='page_class' and status='published'`).catch(()=>({rows:[]}))).rows.map(r=>({...r.def,owner:'project' as const}));
}
export async function savePageClass(db:EntityDb,pc:PageClass,by:string):Promise<{name:string;problems:string[]}>{
 const problems:string[]=[];const name=String(pc.name||'');
 if(!/^[a-z][a-z0-9_-]{1,60}$/.test(name))problems.push('name: lower case letters, digits, - and _.');
 if(FRAMEWORK_PAGES.some(f=>f.name===name))problems.push('the framework already has a page class named '+name+'.');
 const known=new Set([...DATA_APIS.map(a=>a.name),...ASSEMBLIES.map(a=>a.name),...(await projectApis(db)).map(a=>a.name)]);
 for(const p of pc.parts||[])if(!known.has(p.api))problems.push('part '+p.part+': no data API or assembly named '+p.api+'.');
 if(!problems.length)await db.query(`insert into presentation_defs(kind,name,def,status,updated_by) values ('page_class',$1,$2::jsonb,'published',$3)
   on conflict (kind,name) do update set def=excluded.def, updated_by=excluded.updated_by, updated_at=now()`,[name,JSON.stringify({...pc,owner:'project'}),by]);
 return {name,problems};
}
export type {Row};
