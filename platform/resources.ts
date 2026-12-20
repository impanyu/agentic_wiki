import type {Db,Row} from './db';import type {Caller} from './layers';import {fileStore} from './files';
// The resources: what the platform runs on — the database, the file store, later the models and the connections to
// outside — as objects of class "resource" the manager keeps, so an administrator sees what there is, where it is,
// what it can do and how full it is, and decides what is used.
//
// What an object holds: what it is (kind, provider, where, can) and what the administrator decides (status, limit,
// note), plus the last reading (reachable, used, checked_at). A secret is never part of it: where a key is needed
// the object names it (key_name) and the value stays in how the process was started.
//
// The platform writes down what it actually runs on at start (observe), and reads it again on a timer (check).
export type Reading={reachable:boolean;used?:Record<string,number>;problem?:string};
export type Resource={id:string;kind:'database'|'files'|'model'|'connection';provider:string;where:string;can:string[];key_name?:string};
const PLATFORM:Caller={writes:['work'],sees:['io_in','data','refine','io_out','audit','work'],by:'platform'} as Caller;
// Where a PostgreSQL address points, without the name and password in it.
export function placeOf(url:string|undefined):string{
 if(!url)return 'given by the application';
 try{const u=new URL(url);return (u.hostname||'local socket')+(u.port?':'+u.port:'')+(u.pathname&&u.pathname!=='/'?u.pathname:'');}catch{return 'a PostgreSQL address';}
}
// What the database can do, from what is installed in it. The general abilities are always there; the search ones
// depend on its extensions.
async function databaseFacts(db:Db):Promise<{resource:Resource;reading:Reading}>{
 const can=['relational','document','graph by recursive queries','keyword search'];let version='',problem:string|undefined,used:Record<string,number>|undefined;
 try{
  version=String((await db.query<{v:string}>('select version() as v')).rows[0]?.v||'').split(' ').slice(0,2).join(' ');
  const ext=(await db.query<{name:string;installed:boolean}>(`select name, installed_version is not null as installed from pg_available_extensions where name in ('vector','pg_trgm')`).catch(()=>({rows:[]}))).rows;
  for(const e of ext)can.push(e.name==='vector'?(e.installed?'vector search':'vector search (extension available, not turned on)'):(e.installed?'fuzzy matching':'fuzzy matching (extension available, not turned on)'));
  const size=(await db.query<{b:number}>('select pg_database_size(current_database()) as b').catch(()=>({rows:[]}))).rows[0]?.b;
  const objects=Number((await db.query<{n:number}>('select count(*)::int as n from objects')).rows[0]?.n||0);
  used={objects,...(size!==undefined?{bytes:Number(size)}:{})};
 }catch(e){problem=(e as Error).message;}
 const memory=db.kind==='pglite'&&!process.env.PLATFORM_DB_DIR;
 return {resource:{id:'database',kind:'database',provider:db.kind==='postgres'?'PostgreSQL':'PostgreSQL in this process (PGlite)',
   where:db.kind==='postgres'?placeOf(process.env.PLATFORM_DB_URL):memory?'in memory: nothing is kept':'a folder of this machine',can,
   ...(db.kind==='postgres'&&process.env.PLATFORM_DB_URL?{key_name:'PLATFORM_DB_URL'}:{})},
  reading:{reachable:!problem,used,...(problem?{problem}:{}),...(version?{version} as object:{})} as Reading};
}
async function filesFacts():Promise<{resource:Resource;reading:Reading}>{
 const s=await fileStore();let used:Record<string,number>|undefined,problem:string|undefined;
 try{const u=await s.usage();used={files:u.files,bytes:u.bytes};}catch(e){problem=(e as Error).message;}
 return {resource:{id:'files',kind:'files',provider:s.kind==='disk'?'a folder on a disk':s.kind==='memory'?'memory':s.kind==='object storage'?'a cloud\'s object storage':s.kind,where:s.where,can:['files by the hash of their content']},reading:{reachable:!problem,used,...(problem?{problem}:{})}};
}
export async function observe(db:Db):Promise<{resource:Resource;reading:Reading}[]>{return [await databaseFacts(db),await filesFacts()];}
// Usage is written down in whole megabytes, so a reading that says the same is not a new version of the object.
const rounded=(r:Reading):Row=>({reachable:r.reachable,...(r.problem?{problem:r.problem}:{}),...Object.fromEntries(Object.entries(r).filter(([k])=>!['reachable','used','problem'].includes(k))),
 ...(r.used?{used:Object.fromEntries(Object.entries(r.used).map(([k,v])=>[k,k==='bytes'?Math.round(v/1048576)*1048576:v]))}:{})});
// The same whatever order the database gives the names back in.
const plain=(v:unknown):unknown=>Array.isArray(v)?v.map(plain):v&&typeof v==='object'?Object.fromEntries(Object.keys(v as Row).sort().map(k=>[k,plain((v as Row)[k])])):v;
const same=(a:unknown,b:unknown):boolean=>JSON.stringify(plain(a))===JSON.stringify(plain(b));
// Write down what the platform runs on: a resource not yet known is made (in use), a known one gets its facts and
// its reading brought up to date; what the administrator decided (status, limit, note) is never touched here.
export async function check(db:Db,o:{id?:string}={}):Promise<{checked:number;changed:string[];unreachable:string[]}>{
 const {get,create,update}=await import('./objects');const changed:string[]=[],unreachable:string[]=[];let checked=0;
 for(const {resource,reading} of await observe(db)){
  if(o.id&&o.id!==resource.id)continue;checked++;
  const {id,...facts}=resource;const want:Row={...facts,reading:rounded(reading)};
  const cur=await get(db,PLATFORM,{class:'resource',id}).catch(()=>null) as Row|null;
  if(!cur){await create(db,PLATFORM,{class:'resource',id,data:{...want,status:'on',checked_at:new Date().toISOString()},reason:'what the platform runs on'});changed.push(id);}
  else{const diff:Row={};for(const [k,v] of Object.entries(want))if(!same(cur[k],v))diff[k]=v;
   if(Object.keys(diff).length){await update(db,PLATFORM,{class:'resource',id,data:{...diff,checked_at:new Date().toISOString()},reason:'read again'});changed.push(id);}}
  if(!reading.reachable)unreachable.push(id);
 }
 return {checked,changed,unreachable};
}
// What may not be decided: a resource that holds what the platform is using cannot be turned off — its content is
// moved first. (The database the platform runs on is never turned off from inside.)
export async function checkResource(id:string,next:Row,cur:Row|null):Promise<void>{
 const kinds=['database','files','model','connection'];
 if(!kinds.includes(String(next.kind)))throw new Error('kind is one of: '+kinds.join(', ')+'.');
 if(next.status!==undefined&&next.status!==null&&!['on','off'].includes(String(next.status)))throw new Error('status is on or off.');
 for(const k of Object.keys(next)){if(/secret|password|token/i.test(k)||(typeof next[k]==='string'&&/^(sk-|adp_|ghp_|AKIA)[A-Za-z0-9_-]{16,}/.test(String(next[k]))))throw new Error('A resource never holds a secret: name the key (key_name) and keep its value where the process is started.');}
 if(typeof next.where==='string'&&/\/\/[^/@\s]+:[^/@\s]+@/.test(next.where))throw new Error('where must not carry a name and password: give the place only.');
 if(next.kind==='model')(await import('./models')).checkModel(next);
 if(cur&&String(next.status)==='off'&&String(cur.status||'on')!=='off'){
  if(id==='database')throw new Error('The database the platform runs on cannot be turned off from inside it.');
  if(id==='files'){const u=await (await fileStore()).usage();if(u.files>0)throw new Error('The file store holds '+u.files+' file'+(u.files===1?'':'s')+' in use: move them to another store first.');}
 }
}
