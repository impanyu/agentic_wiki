import type {Db,Row} from './db';import type {Caller} from './layers';import {readTable,columnsOf,type Table} from './formats';
// Sources: where data comes from outside. A source is an object of the way in (class "source"): where it is, under
// what licence its data may be used, and its operations — each a described way of asking it for a table (a path,
// its parameters, where the rows are in the answer). A source knows how to be asked and nothing else: what its
// data becomes is the data layer's business (feeds, below in feeds.ts).
//
// Every request to the outside world leaves through one door, fetchFrom, which is where the rules are kept, for
// whoever asks — a person, a job, an agent:
//   - https only, to public addresses only (never this machine or a private network);
//   - the site's robots.txt is read and obeyed, under the platform's own honest name;
//   - one request at a time per source, no faster than the source's pace;
//   - an answer has a largest size; an answer already had is not asked for again while it is fresh;
//   - a key the source needs is named by the source and read from where the process was started — never stored.
export type Param={name:string;in?:'path'|'query';required?:boolean;default?:string|number;means?:string};
export type Operation={path:string;means?:string;params?:Param[];rows?:string;format?:'json'|'csv'|'jsonl'};
export type Source={id:string;title?:string;base:string;licence?:string;terms?:string;status?:string;key_name?:string;key_in?:string;pace_ms?:number;fresh_s?:number;operations?:Record<string,Operation>};
const AGENT='autonomous-data-platform/0.1 (data platform; obeys robots.txt)';
const MAX=()=>(Number(process.env.PLATFORM_FETCH_MAX_MB)||20)*1024*1024;
const local=()=>process.env.PLATFORM_LOCAL_SOURCES==='on';       // for trying things out against this machine
const NAME=/^[a-z][a-z0-9_]{1,40}$/;

// What may be said of a source.
export function checkSource(next:Row):void{
 let u:URL;try{u=new URL(String(next.base||''));}catch{throw new Error('base is the address its operations start from, for example https://api.example.org/v1.');}
 if(u.protocol!=='https:'&&!(local()&&u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)))throw new Error('A source is reached over https.');
 if(u.username||u.password||u.search||u.hash)throw new Error('base is an address only: no name, password, key or query in it (name the key with key_name).');
 const status=String(next.status||'trial');if(!['trial','on','off'].includes(status))throw new Error('status is trial, on or off.');
 if(status==='on'&&!String(next.licence||'').trim())throw new Error('A source is turned on only with its licence said (licence): under what terms its data may be used.');
 if(next.key_name!==undefined&&next.key_name!==null&&!/^[A-Z][A-Z0-9_]{2,63}$/.test(String(next.key_name)))throw new Error('key_name is the name of an environment variable, in capitals.');
 if(next.key_in!==undefined&&next.key_in!==null&&!/^(header:[A-Za-z][A-Za-z0-9-]{1,40}( Bearer)?|query:[A-Za-z_][A-Za-z0-9_]{0,40})$/.test(String(next.key_in)))throw new Error('key_in says where the key goes: "header:Authorization Bearer", "header:X-Api-Key" or "query:api_key".');
 const ops=next.operations;if(ops===undefined||ops===null)return;
 if(typeof ops!=='object'||Array.isArray(ops))throw new Error('operations is an object: {"<name>": {"path": "/things", "params": [{"name": "year"}], "rows": "data.items"}}.');
 for(const [name,raw] of Object.entries(ops as Record<string,Operation>)){
  if(!NAME.test(name))throw new Error('Operation "'+name+'": a name is a lowercase word.');
  if(!raw||typeof raw.path!=='string'||!raw.path.startsWith('/')||/[?#\s]|\.\.|\/\//.test(raw.path))throw new Error('Operation "'+name+'": path starts with / and holds no query (give those as params), for example "/v1/countries/{code}".');
  if(raw.format!==undefined&&!['json','csv','jsonl'].includes(raw.format))throw new Error('Operation "'+name+'": format is json, csv or jsonl.');
  if(raw.rows!==undefined&&!/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+){0,5}$/.test(String(raw.rows)))throw new Error('Operation "'+name+'": rows is where the list of rows is in the answer, for example "data.items".');
  const inPath=[...raw.path.matchAll(/\{([a-z][a-z0-9_]*)\}/g)].map(m=>m[1]);const ps=raw.params||[];
  if(!Array.isArray(ps)||ps.some(p=>!p||!/^[A-Za-z_][A-Za-z0-9_.\-]{0,40}$/.test(String(p.name))))throw new Error('Operation "'+name+'": params is a list of {name, in?: "path"|"query", required?, default?, means?}.');
  for(const p of inPath)if(!ps.some(x=>x.name===p))throw new Error('Operation "'+name+'": the path names {'+p+'}, which is not among its params.');
 }
}
// ── the one door ──
const privateIp=(ip:string):boolean=>{
 if(ip.includes(':')){const v=ip.toLowerCase();return v==='::1'||v==='::'||v.startsWith('fc')||v.startsWith('fd')||v.startsWith('fe8')||v.startsWith('fe9')||v.startsWith('fea')||v.startsWith('feb')||v.startsWith('::ffff:')&&privateIp(v.slice(7));}
 const p=ip.split('.').map(Number);return p[0]===10||p[0]===127||p[0]===0||(p[0]===172&&p[1]>=16&&p[1]<=31)||(p[0]===192&&p[1]===168)||(p[0]===169&&p[1]===254)||(p[0]===100&&p[1]>=64&&p[1]<=127)||p[0]>=224;
};
async function publicHost(u:URL):Promise<void>{
 if(local()&&['127.0.0.1','localhost'].includes(u.hostname))return;
 if(u.protocol!=='https:')throw new Error('Only https addresses are fetched.');
 const {lookup}=await import('node:dns/promises');let found:{address:string}[];
 try{found=await lookup(u.hostname,{all:true});}catch{throw new Error('The address '+u.hostname+' is not found.');}
 if(!found.length||found.some(a=>privateIp(a.address)))throw new Error('The address '+u.hostname+' is on this machine or a private network: only public addresses are fetched.');
}
type Robots={at:number;rules:{allow:boolean;path:string}[]};
const robots=new Map<string,Robots>();
function parseRobots(text:string):Robots['rules']{
 const groups:{agents:string[];rules:{allow:boolean;path:string}[]}[]=[];let cur:{agents:string[];rules:{allow:boolean;path:string}[]}|null=null,lastWasAgent=false;
 for(const raw of text.split(/\r?\n/)){const line=raw.replace(/#.*/,'').trim();const i=line.indexOf(':');if(i<1)continue;const k=line.slice(0,i).trim().toLowerCase(),v=line.slice(i+1).trim();
  if(k==='user-agent'){if(!cur||!lastWasAgent){cur={agents:[],rules:[]};groups.push(cur);}cur.agents.push(v.toLowerCase());lastWasAgent=true;continue;}
  lastWasAgent=false;if(cur&&(k==='allow'||k==='disallow')&&v)cur.rules.push({allow:k==='allow',path:v});}
 const mine=groups.filter(g=>g.agents.some(a=>a!=='*'&&'autonomous-data-platform'.includes(a)));
 return (mine.length?mine:groups.filter(g=>g.agents.includes('*'))).flatMap(g=>g.rules);
}
const robotsMatch=(rule:string,path:string):boolean=>{const end=rule.endsWith('$');const re=new RegExp('^'+(end?rule.slice(0,-1):rule).split('*').map(s=>s.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('.*')+(end?'$':''));return re.test(path);};
export function robotsAllow(rules:Robots['rules'],path:string):boolean{
 let best:{allow:boolean;path:string}|null=null;for(const r of rules)if(robotsMatch(r.path,path)&&(!best||r.path.length>best.path.length||(r.path.length===best.path.length&&r.allow)))best=r;
 return best?best.allow:true;
}
async function allowedByRobots(u:URL):Promise<boolean>{
 const origin=u.origin;let r=robots.get(origin);
 if(!r||Date.now()-r.at>3600_000){
  let rules:Robots['rules']=[];
  try{const res=await fetch(origin+'/robots.txt',{headers:{'user-agent':AGENT},redirect:'follow',signal:AbortSignal.timeout(15_000)});
   if(res.status>=500)rules=[{allow:false,path:'/'}];            // the site cannot say: nothing is assumed
   else if(res.ok)rules=parseRobots((await res.text()).slice(0,500_000));}
  catch{rules=[];}
  r={at:Date.now(),rules};robots.set(origin,r);}
 return robotsAllow(r.rules,u.pathname+u.search);
}
const lastAsked=new Map<string,number>(),queue=new Map<string,Promise<unknown>>();
const had=new Map<string,{at:number;bytes:Uint8Array;type:string}>();let hadBytes=0;
async function paced<T>(key:string,ms:number,fn:()=>Promise<T>):Promise<T>{
 const prev=queue.get(key)||Promise.resolve();
 const run=prev.catch(()=>{}).then(async()=>{const wait=(lastAsked.get(key)||0)+ms-Date.now();if(wait>0)await new Promise(r=>setTimeout(r,wait));try{return await fn();}finally{lastAsked.set(key,Date.now());}});
 queue.set(key,run);return run;
}
// One request, by the rules above. key: a header or query parameter read from the environment, never logged.
export async function fetchFrom(o:{url:string;paceKey:string;paceMs?:number;freshS?:number;key?:{name:string;where:string}}):Promise<{bytes:Uint8Array;type:string;fetched_at:string;cached:boolean}>{
 let u=new URL(o.url);const shown=u.toString();
 const fresh=had.get(shown);if(fresh&&Date.now()-fresh.at<(o.freshS??300)*1000)return {bytes:fresh.bytes,type:fresh.type,fetched_at:new Date(fresh.at).toISOString(),cached:true};
 return paced(o.paceKey,Math.max(0,o.paceMs??1000),async()=>{
  const headers:Record<string,string>={'user-agent':AGENT,accept:'application/json, text/csv;q=0.9, */*;q=0.5'};
  if(o.key){const value=process.env[o.key.name];if(!value)throw new Error('The key '+o.key.name+' is not set where the platform was started.');
   const [where,name]=o.key.where.split(':');if(where==='query')u.searchParams.set(name,value);else{const [h,bearer]=name.split(' ');headers[h.toLowerCase()]=(bearer?'Bearer ':'')+value;}}
  let res:Response|null=null;
  for(let hop=0;hop<4;hop++){
   await publicHost(u);if(!await allowedByRobots(u))throw new Error('The site\'s robots.txt does not allow fetching '+u.pathname+'.');
   res=await fetch(u,{headers,redirect:'manual',signal:AbortSignal.timeout(60_000)});
   if(res.status>=300&&res.status<400&&res.headers.get('location')){const next=new URL(res.headers.get('location')!,u);if(next.origin!==u.origin)delete headers.authorization;u=next;res=null;continue;}
   break;}
  if(!res)throw new Error('Too many redirections.');
  if(!res.ok)throw new Error('The source answered '+res.status+(res.status===429?' (too many requests)':res.status===401||res.status===403?' (not allowed: a key may be needed)':'')+'.');
  const declared=Number(res.headers.get('content-length')||0);if(declared>MAX())throw new Error('The answer is larger than '+Math.round(MAX()/1048576)+' MB.');
  const parts:Uint8Array[]=[];let n=0;const reader=res.body?.getReader();
  if(reader)for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX()){await reader.cancel();throw new Error('The answer is larger than '+Math.round(MAX()/1048576)+' MB.');}parts.push(value);}
  const bytes=new Uint8Array(n);let at=0;for(const p of parts){bytes.set(p,at);at+=p.byteLength;}
  const type=res.headers.get('content-type')||'';
  had.set(shown,{at:Date.now(),bytes,type});hadBytes+=n;
  for(const [k,v] of had){if(hadBytes<=64*1024*1024)break;had.delete(k);hadBytes-=v.bytes.byteLength;}       // a ceiling on what is remembered
  return {bytes,type,fetched_at:new Date().toISOString(),cached:false};
 });
}
// The rows in an answer: the list named by the operation, or the answer itself when it is a table.
function tableOf(bytes:Uint8Array,op:Operation,type:string):Table{
 const format=op.format||(/csv|tab-separated/.test(type)?'csv':undefined);
 if(op.rows&&format!=='csv'){let v:unknown;try{v=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new Error('The answer is not JSON.');}
  for(const k of op.rows.split('.')){if(!v||typeof v!=='object')throw new Error('The answer has no "'+op.rows+'".');v=(v as Row)[k];}
  if(!Array.isArray(v))throw new Error('"'+op.rows+'" in the answer is not a list.');return readTable(new TextEncoder().encode(JSON.stringify(v)),'rows.json');}
 return readTable(bytes,format==='csv'?'rows.csv':format==='jsonl'?'rows.jsonl':'rows.json');
}
export function addressOf(s:Source,name:string,params:Row):string{
 const op=s.operations?.[name];if(!op)throw new Error('The source "'+s.id+'" has no operation "'+name+'". Its operations: '+(Object.keys(s.operations||{}).sort().join(', ')||'(none yet)')+'.');
 const given={...params};let path=op.path;const u=new URL(s.base.replace(/\/+$/,''));
 for(const p of op.params||[]){const v=given[p.name]??p.default;delete given[p.name];
  if(v===undefined||v===null||v===''){if(p.required||path.includes('{'+p.name+'}'))throw new Error('Operation "'+name+'" needs "'+p.name+'"'+(p.means?' ('+p.means+')':'')+'.');continue;}
  if(typeof v==='object')throw new Error('"'+p.name+'" is a text or a number.');
  if(path.includes('{'+p.name+'}'))path=path.split('{'+p.name+'}').join(encodeURIComponent(String(v)));else u.searchParams.set(p.name,String(v));}
 const extra=Object.keys(given);if(extra.length)throw new Error('Operation "'+name+'" has no parameter '+extra.map(e=>'"'+e+'"').join(', ')+'. Its parameters: '+((op.params||[]).map(p=>p.name).join(', ')||'(none)')+'.');
 u.pathname=u.pathname.replace(/\/+$/,'')+path;return u.toString();
}
// Ask a source: one of its operations, with parameters. What comes back is rows with where they came from and under
// what licence — nothing is stored by asking.
export async function ask(db:Db,c:Caller,a:{id?:unknown;operation?:unknown;params?:unknown;limit?:unknown}):Promise<{source:string;operation:string;licence:string;url:string;fetched_at:string;cached:boolean;columns:unknown[];total:number;rows:Row[]}&{table:Table}>{
 const {get}=await import('./objects');const s=await get(db,c,{class:'source',id:String(a.id||'')}) as unknown as Source;
 if(String(s.status||'trial')==='off')throw new Error('The source "'+s.id+'" is turned off.');
 const name=String(a.operation||'');const params=(a.params&&typeof a.params==='object'&&!Array.isArray(a.params)?a.params:{}) as Row;
 const url=addressOf(s,name,params);const op=s.operations![name];
 const got=await fetchFrom({url,paceKey:'source:'+s.id,paceMs:s.pace_ms,freshS:s.fresh_s,...(s.key_name?{key:{name:s.key_name,where:s.key_in||'header:Authorization Bearer'}}:{})});
 const table=tableOf(got.bytes,op,got.type);const limit=Math.min(500,Math.max(1,Math.floor(Number(a.limit)||50)));
 const out={source:s.id,operation:name,licence:String(s.licence||''),url,fetched_at:got.fetched_at,cached:got.cached,columns:columnsOf(table).map(col=>({key:col.key,type:col.type,filled:col.filled})),total:table.rows.length,rows:table.rows.slice(0,limit)};
 return Object.defineProperty(out,'table',{value:table,enumerable:false}) as typeof out&{table:Table};
}
// Is the source still as it was described: each operation that needs no parameter is asked once.
export async function check(db:Db,c:Caller,a:{id?:unknown}):Promise<{source:string;operations:Row[]}>{
 const {get}=await import('./objects');const s=await get(db,c,{class:'source',id:String(a.id||'')}) as unknown as Source;const out:Row[]=[];
 for(const [name,op] of Object.entries(s.operations||{}).sort((x,y)=>x[0].localeCompare(y[0]))){
  if((op.params||[]).some(p=>(p.required||op.path.includes('{'+p.name+'}'))&&p.default===undefined)){out.push({operation:name,asked:false,why:'it needs parameters'});continue;}
  try{const r=await ask(db,c,{id:s.id,operation:name,limit:1});out.push({operation:name,asked:true,ok:true,rows:r.total,columns:(r.columns as Row[]).map(x=>x.key)});}
  catch(e){out.push({operation:name,asked:true,ok:false,problem:String((e as Error).message)});}}
 return {source:s.id,operations:out};
}
