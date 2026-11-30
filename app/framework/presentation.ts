import type {EntityDb} from '@/app/entity-db/client';
// The Presentation layer's framework part: the data APIs and page classes every project has, fixed here. A project's
// editor adds only its own: an API is a stored query template with parameters (no code), a page class is a template
// whose parts name the APIs that fill them. Pages hold only their class and parameters.
type Row=Record<string,unknown>;
export type ApiDef={name:string;path:string;means:string;params:Record<string,string>;public:boolean;cacheSeconds:number;
 // A project API: the query it runs, with {param} placeholders filled from the path and the address's parameters.
 query?:Row;owner:'framework'|'project'};
export type PagePart={part:string;api:string;params:Record<string,string>;means:string};
export type PageClass={name:string;means:string;path:string;parts:PagePart[];outputs:('web'|'api')[];owner:'framework'|'project'};

// The framework's APIs (served by app/api/v1). {x} in a path is a parameter.
export const FRAMEWORK_APIS:ApiDef[]=[
 {name:'classes',path:'/api/v1/classes',means:'Every class, with its parent.',params:{limit:'page size',offset:'start'},public:true,cacheSeconds:3600,owner:'framework'},
 {name:'class',path:'/api/v1/classes/{class}',means:'A class and its template: fields with kinds, units and meanings.',params:{class:'class key'},public:true,cacheSeconds:3600,owner:'framework'},
 {name:'members',path:'/api/v1/classes/{class}/members',means:'Members of a class, filtered, ordered, with chosen fields.',params:{class:'class key',fields:'a,b',sort:'-field','where[field]':'value or [op]=value',q:'words',like:'meaning',related:'entity',by:'relation',period:'period',limit:'page size',offset:'start'},public:true,cacheSeconds:300,owner:'framework'},
 {name:'entity',path:'/api/v1/entities/{id}',means:'One entity: names, identifiers, attributes, latest measures with sources, relations.',params:{id:'id, QID or key:value'},public:true,cacheSeconds:300,owner:'framework'},
 {name:'series',path:'/api/v1/entities/{id}/series/{measure}',means:'One measure of one entity over time.',params:{id:'entity',measure:'measure key'},public:true,cacheSeconds:300,owner:'framework'},
 {name:'ranking',path:'/api/v1/rankings/{slug}',means:'A published ranking: its members ordered by its measure.',params:{slug:'ranking',by:'another of its measures',limit:'page size',offset:'start'},public:true,cacheSeconds:300,owner:'framework'},
 {name:'search',path:'/api/v1/search',means:'Anything matching words.',params:{q:'words',limit:'page size'},public:true,cacheSeconds:300,owner:'framework'},
 {name:'similar',path:'/api/v1/classes/{class}/members?like={entity}',means:'Members closest in meaning to an entity or a description.',params:{class:'class key',like:'entity or text'},public:true,cacheSeconds:300,owner:'framework'},
 {name:'subclasses',path:'/api/v1/classes/{class}/subclasses',means:'The classes directly under a class, with member counts (navigation).',params:{class:'class key'},public:true,cacheSeconds:3600,owner:'framework'},
 // Page parts (internal: answered in the server, never at an outside address): a page's data in the page's shape,
 // kept as stored copies (page_data) and rebuilt when the data under them changes.
 {name:'ranking_view',path:'(internal)',means:'A ranking page\'s data: definition, criteria, every member\'s values by period, sources.',params:{slug:'ranking',theme:'criteria theme'},public:false,cacheSeconds:600,owner:'framework'},
 {name:'entity_view',path:'(internal)',means:'An entity page\'s data: the entity, its class template, its ranks, relations and texts.',params:{num:'page number',type:'class (older addresses)',slug:'name slug'},public:false,cacheSeconds:600,owner:'framework'},
 {name:'nav',path:'(internal)',means:'What an address in the tree is: a directory, a ranking, or a move to a new address.',params:{path:'address'},public:false,cacheSeconds:300,owner:'framework'},
 {name:'topic',path:'(internal)',means:'A directory node: its children and their counts.',params:{slug:'node',rankings:'0 to leave out its rankings'},public:false,cacheSeconds:300,owner:'framework'},
];

// The framework's page classes: what every project's readers can open.
export const FRAMEWORK_PAGES:PageClass[]=[
 {name:'home',means:'The front page: top classes and popular pages.',path:'/',outputs:['web'],owner:'framework',parts:[
  {part:'directory',api:'topic',params:{slug:''},means:'Where to start browsing.'}]},
 {name:'category',means:'A node of the address tree: its children (narrower nodes and rankings).',path:'/{path}',outputs:['web'],owner:'framework',parts:[
  {part:'place',api:'nav',params:{path:'{path}'},means:'What the address is.'},
  {part:'directory',api:'topic',params:{slug:'{slug}',rankings:'0'},means:'Its children.'}]},
 {name:'entity',means:'Everything about one member, laid out from its class\'s fields (one template for every class).',path:'/e/{num}/{slug}',outputs:['web','api'],owner:'framework',parts:[
  {part:'page',api:'entity_view',params:{num:'{num}'},means:'The entity, its template, ranks, relations and texts.'}]},
 {name:'ranking',means:'The members of a class ordered by a measure.',path:'/{path}',outputs:['web','api'],owner:'framework',parts:[
  {part:'place',api:'nav',params:{path:'{path}'},means:'What the address is.'},
  {part:'table',api:'ranking_view',params:{slug:'{slug}',theme:'{theme}'},means:'Definition, criteria and members\' values by period.'}]},
 {name:'series',means:'One measure of one member over time.',path:'/e/{id}/{measure}',outputs:['api'],owner:'framework',parts:[
  {part:'chart',api:'series',params:{id:'{id}',measure:'{measure}'},means:'Values by period.'}]},
 {name:'search',means:'Results for the reader\'s words.',path:'/search?q={q}',outputs:['web','api'],owner:'framework',parts:[
  {part:'results',api:'search',params:{q:'{q}'},means:'Matches.'}]},
];

// The project's own APIs and page classes (designed by its editor), stored as system-class records.
export async function projectApis(db:EntityDb):Promise<ApiDef[]>{
 return (await db.query<{def:ApiDef}>(`select def from presentation_defs where kind='api' and status='published'`).catch(()=>({rows:[]}))).rows.map(r=>({...r.def,owner:'project' as const}));
}
export async function saveProjectDef(db:EntityDb,kind:'api'|'page_class',def:ApiDef|PageClass,by:string):Promise<{name:string;problems:string[]}>{
 const problems:string[]=[];const name=String(def.name||'');
 if(!/^[a-z][a-z0-9_-]{1,60}$/.test(name))problems.push('name: lower case letters, digits, - and _.');
 if(kind==='api'){const a=def as ApiDef;if(FRAMEWORK_APIS.some(f=>f.name===name))problems.push('the framework already has an API named '+name+'.');
  if(!a.query||typeof a.query!=='object')problems.push('query: the query template it runs.');
  else{const {queryProblem}=await import('./query');const p=queryProblem(fill(a.query,new Proxy({},{get:()=>'x'}) as Record<string,string>));if(p)problems.push('query: '+p);}}
 else{const pc=def as PageClass;if(FRAMEWORK_PAGES.some(f=>f.name===name))problems.push('the framework already has a page class named '+name+'.');
  const known=new Set([...FRAMEWORK_APIS.map(a=>a.name),...(await projectApis(db)).map(a=>a.name)]);
  for(const p of pc.parts||[])if(!known.has(p.api))problems.push('part '+p.part+': no API named '+p.api+'.');}
 if(!problems.length)await db.query(`insert into presentation_defs(kind,name,def,status,updated_by) values ($1,$2,$3::jsonb,'published',$4)
   on conflict (kind,name) do update set def=excluded.def, updated_by=excluded.updated_by, updated_at=now()`,[kind,name,JSON.stringify({...def,owner:'project'}),by]);
 return {name,problems};
}
// {param} placeholders in a query template, filled from the call's parameters (a whole-string placeholder keeps the type).
export function fill(v:unknown,params:Record<string,string>):unknown{
 if(typeof v==='string'){const m=/^\{(\w+)\}$/.exec(v);if(m){const x=params[m[1]]??'';return /^-?\d+(\.\d+)?$/.test(x)?Number(x):x;}return v.replace(/\{(\w+)\}/g,(_,k)=>params[k]??'');}
 if(Array.isArray(v))return v.map(x=>fill(x,params));
 if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v as Row).map(([k,x])=>[k,fill(x,params)]));
 return v;
}
