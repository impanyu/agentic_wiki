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
export type Param={name:string;in?:'path'|'query';type?:string;required?:boolean;default?:string|number;values?:string[];example?:string;means?:string};
// An operation is asked over the web as it is described (path, rows) or, in a source a library brought, answered by
// the library's code (native).
export type Operation={path?:string;native?:boolean;means?:string;params?:Param[];rows?:string;format?:'json'|'csv'|'jsonl';returns?:unknown;examples?:unknown;pitfalls?:unknown};
export type Source={id:string;title?:string;base:string;licence?:string;terms?:string;status?:string;per_user?:boolean;key_name?:string;key_in?:string;pace_ms?:number;fresh_s?:number;operations?:Record<string,Operation>;check?:{operation:string;args?:Row;expect?:{minRows?:number;fields?:string[]}}};
export class FetchError extends Error{
 constructor(public status:number,public host:string,public detail=''){super('The source answered '+status+(status===429?' (too many requests)':status===401||status===403?' (not allowed: a key may be needed)':'')+(detail?': '+detail:'')+'.');this.name='FetchError';}
}
const AGENT='autonomous-data-platform/0.1 (data platform; obeys robots.txt)';
const MAX=()=>(Number(process.env.PLATFORM_FETCH_MAX_MB)||20)*1024*1024;
const local=()=>process.env.PLATFORM_LOCAL_SOURCES==='on';       // for trying things out against this machine
const NAME=/^[a-z][a-z0-9_]{1,40}$/;

// What may be said of a source. A source a library brought keeps the library's address and operations (its code
// answers them): only its status, pace and note are changed here.
const canon=(v:unknown):string=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,(x as Row)[k]])):x);
export async function checkSource(id:string,next:Row):Promise<void>{
 const {installed}=await import('./application');const lib=(await installed()).sources[id];
 const per=next.per_user===true;if(!per&&/[{}]/.test(String(next.base||'')))throw new Error('Only a source asked per user (per_user) names a setting of the account in its address.');
 let u:URL;try{u=new URL(String(next.base||'').replace(/\{[a-z][a-z0-9_]*\}/g,'x'));}catch{throw new Error('base is the address its operations start from, for example https://api.example.org/v1.');}
 if(u.protocol!=='https:'&&!(local()&&u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)))throw new Error('A source is reached over https.');
 if(u.username||u.password||u.search||u.hash)throw new Error('base is an address only: no name, password, key or query in it (name the key with key_name).');
 const status=String(next.status||'trial');if(!['trial','on','off'].includes(status))throw new Error('status is trial, on or off.');
 if(status==='on'&&!String(next.licence||'').trim())throw new Error('A source is turned on only with its licence said (licence): under what terms its data may be used.');
 if(next.key_name!==undefined&&next.key_name!==null&&!/^[A-Z][A-Z0-9_]{2,63}$/.test(String(next.key_name)))throw new Error('key_name is the name of an environment variable, in capitals.');
 if(next.key_in!==undefined&&next.key_in!==null&&!/^(header:[A-Za-z][A-Za-z0-9-]{1,40}( Bearer)?|query:[A-Za-z_][A-Za-z0-9_]{0,40})$/.test(String(next.key_in)))throw new Error('key_in says where the key goes: "header:Authorization Bearer", "header:X-Api-Key" or "query:api_key".');
 if(next.sign_in!==undefined&&next.sign_in!==null){const si=next.sign_in as Row;const web=(v:unknown)=>{try{const w=new URL(String(v).replace(/\{[a-z][a-z0-9_]*\}/g,'x'));return w.protocol==='https:'||(local()&&['127.0.0.1','localhost'].includes(w.hostname));}catch{return false;}};
  if(!per)throw new Error('Only a source asked per user is signed in to.');
  if(typeof si!=='object'||Array.isArray(si)||!web(si.authorize)||!web(si.token))throw new Error('sign_in says where a user signs in: {"authorize": "https://…", "token": "https://…", "scopes": ["…"], "client_id": "NAME_OF_THE_KEY"}.');
  for(const k of ['client_id','client_secret'])if((k==='client_id'||si[k]!==undefined)&&!/^[A-Z][A-Z0-9_]{2,63}$/.test(String(si[k])))throw new Error('sign_in.'+k+' is the name of a key kept where the platform is started, in capitals — never the value.');
  if(si.scopes!==undefined&&(!Array.isArray(si.scopes)||si.scopes.some(x=>typeof x!=='string'||/\s/.test(x))))throw new Error('sign_in.scopes is a list of words.');}
 if(lib){for(const k of ['base','operations','licence','key_name','check','per_user','sign_in'])if(canon(next[k]??null)!==canon((lib.describe as Row)[k]??null))throw new Error('"'+id+'" is one of the library\'s sources: its '+k+' is the library\'s (source.install({ids: ["'+id+'"]}) brings it up to date). Its status, pace and note are yours to change.');return;}
 const ops=next.operations;if(ops===undefined||ops===null)return;
 if(typeof ops!=='object'||Array.isArray(ops))throw new Error('operations is an object: {"<name>": {"path": "/things", "params": [{"name": "year"}], "rows": "data.items"}}.');
 for(const [name,raw] of Object.entries(ops as Record<string,Operation>)){
  if(!NAME.test(name))throw new Error('Operation "'+name+'": a name is a lowercase word.');
  if(raw&&raw.native)throw new Error('Operation "'+name+'": only a source a library brought is answered by code. Say how it is asked: {"path": "/things", "rows": "data.items"}.');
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
const had=new Map<string,{at:number;got:Fetched}>();let hadBytes=0;
async function paced<T>(key:string,ms:number,fn:()=>Promise<T>):Promise<T>{
 const prev=queue.get(key)||Promise.resolve();
 const run=prev.catch(()=>{}).then(async()=>{const wait=(lastAsked.get(key)||0)+ms-Date.now();if(wait>0)await new Promise(r=>setTimeout(r,wait));try{return await fn();}finally{lastAsked.set(key,Date.now());}});
 queue.set(key,run);return run;
}
// One request, by the rules above. key: a header or query parameter read from the environment, never logged.
// studied: a source a library brought, whose publisher's terms for programs were read when it was written — the
// rules for crawling pages (robots.txt) are not what governs its documented interface.
export type Fetched={bytes:Uint8Array;type:string;status:number;headers:Record<string,string>;url:string;fetched_at:string;cached:boolean};
export async function fetchFrom(o:{url:string;paceKey?:string;paceMs?:number;freshS?:number;key?:{name:string;where:string;value?:string};own?:boolean;headers?:Record<string,string>;studied?:boolean;timeoutMs?:number;retries?:number;maxBytes?:number;post?:string;toFile?:string}):Promise<Fetched>{
 let u=new URL(o.url);const shown=u.toString()+(o.headers?.Range?' '+o.headers.Range:''),max=o.maxBytes||MAX();
 // post: a question sent as a body (some publishers answer queries only so); toFile: a large file written straight to disk.
 // Both are for a library's code only, and neither is remembered.
 if((o.post!==undefined||o.toFile)&&!o.studied)throw new Error('Only a source a library brought sends a body or takes a file to disk.');
 const plain=o.post===undefined&&!o.toFile;
 const own=o.own===true||o.key?.value!==undefined;                              // a user's own key: the answer is theirs and is not remembered for anyone else
 const fresh=plain&&!own?had.get(shown):undefined;if(fresh&&Date.now()-fresh.at<(o.freshS??300)*1000)return {...fresh.got,cached:true};
 const once=async():Promise<Fetched>=>{
  const headers:Record<string,string>={'user-agent':AGENT,accept:'application/json, text/csv;q=0.9, */*;q=0.5'};
  for(const [k,v] of Object.entries(o.headers||{}))headers[k.toLowerCase()]=String(v);
  if(o.key){const value=o.key.value??process.env[o.key.name];if(!value)throw new Error('The key '+o.key.name+' is not set where the platform was started.');
   const [where,name]=o.key.where.split(':');if(where==='query')u.searchParams.set(name,value);else{const [h,bearer]=name.split(' ');headers[h.toLowerCase()]=(bearer?'Bearer ':'')+value;}}
  let res:Response|null=null;
  for(let hop=0;hop<5;hop++){
   await publicHost(u);if(!o.studied&&!await allowedByRobots(u))throw new Error('The site\'s robots.txt does not allow fetching '+u.pathname+'.');
   if(o.post!==undefined&&!headers['content-type'])headers['content-type']='application/json';
   res=await fetch(u,{headers,redirect:'manual',signal:AbortSignal.timeout(o.timeoutMs||60_000),...(o.post!==undefined?{method:'POST',body:o.post}:{})});
   if(res.status>=300&&res.status<400&&res.headers.get('location')){const next=new URL(res.headers.get('location')!,u);if(next.origin!==u.origin){for(const h of Object.keys(headers))if(!['user-agent','accept','accept-language','range'].includes(h))delete headers[h];}u=next;res=null;continue;}
   break;}
  if(!res)throw new Error('Too many redirections.');
  if(!res.ok){const detail=(await res.text().catch(()=>'')).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().slice(0,300);const e=new FetchError(res.status,u.hostname,o.studied?detail:'');(e as FetchError&{after?:number}).after=Math.min(10_000,(Number(res.headers.get('retry-after'))||0)*1000);throw e;}
  const declared=Number(res.headers.get('content-length')||0);if(declared>max)throw new Error('The answer is larger than '+Math.round(max/1048576)+' MB.');
  const parts:Uint8Array[]=[];let n=0;
  if(o.toFile&&res.body){const {createWriteStream}=await import('node:fs');const {Readable}=await import('node:stream');const {pipeline}=await import('node:stream/promises');
   const body=Readable.fromWeb(res.body as never);body.on('data',(c:Buffer)=>{n+=c.length;if(n>max)body.destroy(new Error('The file is larger than '+Math.round(max/1048576)+' MB.'));});
   await pipeline(body,createWriteStream(o.toFile));}
  const reader=o.toFile?undefined:res.body?.getReader();
  if(reader)for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();throw new Error('The answer is larger than '+Math.round(max/1048576)+' MB.');}parts.push(value);}
  const bytes=new Uint8Array(n);let at=0;for(const p of parts){bytes.set(p,at);at+=p.byteLength;}
  const got:Fetched={bytes,type:res.headers.get('content-type')||'',status:res.status,headers:Object.fromEntries(res.headers.entries()),url:u.toString().replace(/([?&](?:api_?key|key|token)=)[^&]+/gi,'$1…'),fetched_at:new Date().toISOString(),cached:false};
  if(plain&&!own&&n<=16*1024*1024){had.set(shown,{at:Date.now(),got});hadBytes+=n;
   for(const [k,v] of had){if(hadBytes<=64*1024*1024)break;had.delete(k);hadBytes-=v.got.bytes.byteLength;}}       // a ceiling on what is remembered
  return got;
 };
 // A source that is busy or failing is asked again a little later, a few times; any other answer is final.
 let last:unknown;
 for(let attempt=0;attempt<=(o.retries||0);attempt++){
  if(attempt)await new Promise(r=>setTimeout(r,Math.max(1000*3**(attempt-1),(last as {after?:number})?.after||0)));
  try{u=new URL(o.url);return await paced(o.paceKey||'host:'+u.hostname,Math.max(0,o.paceMs??1000),once);}
  catch(e){last=e;const code=causeOf(e);
   // a certificate that cannot be checked is not a busy source: asking again changes nothing
   if(/CERT|SELF_SIGNED|ALTNAME/.test(code))throw new Error('The certificate of '+u.hostname+' could not be checked ('+code+'): the source is not asked over a connection that cannot be trusted.');
   if(e instanceof FetchError?!(e.status===429||e.status>=500):!/fetch failed|timeout|aborted|ECONN|socket/i.test(String((e as Error).message)))throw e;}
 }
 const code=causeOf(last);if(code&&last instanceof Error&&!(last instanceof FetchError)&&/fetch failed/i.test(last.message))throw new Error('No connection to '+u.hostname+' ('+code+').');
 throw last;
}
function causeOf(e:unknown):string{let c=(e as {cause?:unknown})?.cause as {code?:string;cause?:unknown}|undefined;for(let i=0;c&&i<3;i++){if(c.code)return String(c.code);c=c.cause as typeof c;}return '';}
// What a library's code is handed to reach the outside: this door, and the keys its source names.
export function exitsFor(lib:import('./application').NativeSource,keys:string[],own:Record<string,string>={},settings:Record<string,string>={}):import('./application').SourceExits{
 const mine=Object.keys(own).length>0;                             // a user's own key is in play: nothing is remembered
 const get=(url:string,o:import('./application').SourceHttpOptions={})=>fetchFrom({url,studied:true,own:mine,headers:o.headers,timeoutMs:o.timeoutMs,freshS:o.noCache?0:(o.cacheMs??600_000)/1000,retries:o.retries??2,
  paceMs:lib.paces?.[new URL(url).hostname]??100,maxBytes:(Number(process.env.PLATFORM_SOURCE_MAX_MB)||256)*1024*1024});
 const text=async(url:string,o?:import('./application').SourceHttpOptions)=>new TextDecoder().decode((await get(url,o)).bytes);
 return {settings,env:name=>own[name]!==undefined?own[name]:keys.includes(name)?process.env[name]||undefined:undefined,
  http:{text,raw:async(url,o)=>{const g=await get(url,o);return {status:g.status,headers:g.headers,bytes:g.bytes,url:g.url};},
   post:async(url,body,o={})=>{const g=await fetchFrom({url,studied:true,own:mine,post:typeof body==='string'?body:JSON.stringify(body),headers:{accept:'application/json','accept-language':'en',...(o.headers||{})},timeoutMs:o.timeoutMs,retries:o.retries??1,paceMs:lib.paces?.[new URL(url).hostname]??100,maxBytes:(o.maxMB||8)*1024*1024});
    const t=new TextDecoder().decode(g.bytes);try{return JSON.parse(t);}catch{throw new Error('Invalid JSON from '+new URL(url).hostname+'.');}},
   download:async(url,path,o={})=>{await fetchFrom({url,studied:true,own:mine,toFile:path,headers:o.headers,timeoutMs:o.timeoutMs||20*60_000,retries:0,paceMs:lib.paces?.[new URL(url).hostname]??100,maxBytes:(o.maxMB||1500)*1024*1024});},
   json:async(url,o)=>{const t=await text(url,{...o,headers:{accept:'application/json',...(o?.headers||{})}});if(!t.trim())return null;try{return JSON.parse(t);}catch{throw new Error('Invalid JSON from '+new URL(url).hostname+'.');}}}};
}
// The rows in an answer: the list named by the operation, or the answer itself when it is a table.
function tableOf(bytes:Uint8Array,op:Operation,type:string):Table{
 const format=op.format||(/csv|tab-separated/.test(type)?'csv':undefined);
 if(op.rows&&format!=='csv'){let v:unknown;try{v=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new Error('The answer is not JSON.');}
  for(const k of op.rows.split('.')){if(!v||typeof v!=='object')throw new Error('The answer has no "'+op.rows+'".');v=(v as Row)[k];}
  if(!Array.isArray(v))throw new Error('"'+op.rows+'" in the answer is not a list.');return readTable(new TextEncoder().encode(JSON.stringify(v)),'rows.json');}
 return readTable(bytes,format==='csv'?'rows.csv':format==='jsonl'?'rows.jsonl':'rows.json');
}
// What a library's code gave, as a table: its rows, or the one thing it describes as a single row.
function tableFrom(result:unknown):{table:Table;about:Row}{
 const empty:Table={format:'json',columns:[],rows:[]};
 const of=(rows:unknown[])=>rows.length?readTable(new TextEncoder().encode(JSON.stringify(rows.map(r=>r&&typeof r==='object'&&!Array.isArray(r)?r:{value:r}))),'rows.json'):empty;
 if(Array.isArray(result))return {table:of(result),about:{}};
 if(!result||typeof result!=='object')return {table:of(result===undefined||result===null?[]:[result]),about:{}};
 const r=result as Row;const lists=Object.entries(r).filter(([,v])=>Array.isArray(v)&&(v as unknown[]).every(x=>x&&typeof x==='object'&&!Array.isArray(x)));
 const key=Array.isArray(r.rows)?'rows':lists.length===1?lists[0][0]:'';
 if(!key)return {table:of([r]),about:{}};
 const about:Row={};for(const [k,v] of Object.entries(r))if(k!==key&&(typeof v==='string'||typeof v==='number'||typeof v==='boolean'))about[k]=typeof v==='string'?v.slice(0,600):v;
 return {table:of(r[key] as unknown[]),about};
}
// The parameters given, held to what the operation describes: none it does not name, the required ones there,
// numbers as numbers, a value from a closed list among its values.
function given(s:Source,name:string,params:Row):{op:Operation;values:Row}{
 const op=s.operations?.[name];if(!op)throw new Error('The source "'+s.id+'" has no operation "'+name+'". Its operations: '+(Object.keys(s.operations||{}).sort().join(', ')||'(none yet)')+'.');
 const ps=op.params||[];const extra=Object.keys(params).filter(k=>!ps.some(p=>p.name===k));
 if(extra.length)throw new Error('Operation "'+name+'" has no parameter '+extra.map(e=>'"'+e+'"').join(', ')+'. Its parameters: '+(ps.map(p=>p.name).join(', ')||'(none)')+'.');
 const values:Row={};
 for(const p of ps){let v=params[p.name]??p.default;
  // An empty text a library's code was given on purpose is a value ("" for all); anywhere else it is nothing.
  if(v===undefined||v===null||(v===''&&!(op.native&&params[p.name]===''))){if(p.required||String(op.path||'').includes('{'+p.name+'}'))throw new Error('Operation "'+name+'" needs "'+p.name+'"'+(p.means?' ('+p.means+')':'')+'.');continue;}
  if(p.type==='integer'||p.type==='number'){const n=typeof v==='number'?v:typeof v==='string'&&v.trim()!==''?Number(v):NaN;if(!Number.isFinite(n)||(p.type==='integer'&&!Number.isInteger(n)))throw new Error('"'+p.name+'" is a '+(p.type==='integer'?'whole ':'')+'number.');v=n;}
  else if(p.type==='list'){if(!Array.isArray(v))v=[v];}
  else if(p.type==='boolean'){if(typeof v!=='boolean')v=v==='true'||v===1||v==='1';}
  else if(typeof v==='object'&&!op.native)throw new Error('"'+p.name+'" is a text or a number.');
  if(p.values?.length&&typeof v==='string'&&p.values.every(x=>/^[\w.:+-]{1,40}$/.test(x))&&!p.values.includes(v))throw new Error('"'+p.name+'" is one of '+p.values.join(', ')+'.');
  values[p.name]=v;}
 return {op,values};
}
export function addressOf(s:Source,name:string,params:Row):string{
 const {op,values}=given(s,name,params);let path=String(op.path||'');const u=new URL(s.base.replace(/\/+$/,''));
 for(const [k,v] of Object.entries(values)){if(path.includes('{'+k+'}'))path=path.split('{'+k+'}').join(encodeURIComponent(String(v)));else u.searchParams.set(k,Array.isArray(v)?v.join(','):String(v));}
 u.pathname=u.pathname.replace(/\/+$/,'')+path;return u.toString();
}
// Ask a source: one of its operations, with parameters. What comes back is rows with where they came from and under
// what licence — nothing is stored by asking.
export async function ask(db:Db,c:Caller,a:{id?:unknown;operation?:unknown;params?:unknown;limit?:unknown;connection?:unknown}):Promise<Row&{table:Table;total:number;licence:string;url:string;fetched_at:string}>{
 const {get}=await import('./objects');const s=await get(db,c,{class:'source',id:String(a.id||'')}) as unknown as Source;
 if(String(s.status||'trial')==='off')throw new Error('The source "'+s.id+'" is turned off.');
 const name=String(a.operation||'');const params=(a.params&&typeof a.params==='object'&&!Array.isArray(a.params)?a.params:{}) as Row;
 const limit=Math.min(500,Math.max(1,Math.floor(Number(a.limit)||50)));let table:Table,url:string,fetched_at:string,cached=false,about:Row={};
 const {op,values}=given(s,name,params);
 // A source asked per user is asked with the key of a connection; what it answers is that user's alone to read, and
 // whatever the caller writes after having read it is too.
 let mine:{secret:string;user:string;settings:Row}|null=null;
 if(s.per_user){if(!a.connection)throw new Error('The source "'+s.id+'" is asked with a user\'s own account: {connection: "<id>"} (connection.connect({source: "'+s.id+'", secret}) makes one; connection.mine({}) lists them).');
  mine=await (await import('./connections')).keyOf(db,c,s.id,String(a.connection));
  if(c.seen)c.seen.readers=c.seen.readers===null?[mine.user]:c.seen.readers.filter(x=>x===mine!.user);
  s.base=String(s.base).replace(/\{([a-z][a-z0-9_]*)\}/g,(_,k)=>String(mine!.settings[k]??''));}
 else if(a.connection)throw new Error('The source "'+s.id+'" is not asked per user: leave connection out.');
 const keyName=s.key_name||'USER_KEY';
 if(op.native){
  const lib=(await (await import('./application')).installed()).sources[s.id];if(!lib)throw new Error('The source "'+s.id+'" is answered by a library\'s code, and that library is not installed here.');
  const got=tableFrom(await lib.run(name,values,exitsFor(lib,s.key_name?[s.key_name]:[],mine?{[keyName]:mine.secret}:{},mine?Object.fromEntries(Object.entries(mine.settings).map(([k,v])=>[k,String(v)])):{})));table=got.table;about=got.about;url=s.base;fetched_at=new Date().toISOString();
 }else{
  url=addressOf(s,name,params);
  const got=await fetchFrom({url,paceKey:'source:'+s.id,paceMs:s.pace_ms,freshS:mine?0:s.fresh_s,...(mine?{key:{name:keyName,where:s.key_in||'header:Authorization Bearer',value:mine.secret}}:s.key_name?{key:{name:s.key_name,where:s.key_in||'header:Authorization Bearer'}}:{})});
  table=tableOf(got.bytes,op,got.type);fetched_at=got.fetched_at;cached=got.cached;}
 const out:Row={source:s.id,operation:name,licence:String(s.licence||''),...(mine?{connection:String(a.connection),readers:[mine.user]}:{}),url,fetched_at,cached,...(Object.keys(about).length?{about}:{}),columns:columnsOf(table).map(col=>({key:col.key,type:col.type,filled:col.filled})),total:table.rows.length,rows:table.rows.slice(0,limit)};
 return Object.defineProperty(out,'table',{value:table,enumerable:false}) as never;
}
// Is the source still as it was described: its own check when it has one (a small real call and what it must give),
// otherwise each operation that needs no parameter is asked once.
export async function check(db:Db,c:Caller,a:{id?:unknown;connection?:unknown}):Promise<{source:string;ok:boolean;operations:Row[]}>{
 const {get}=await import('./objects');const s=await get(db,c,{class:'source',id:String(a.id||'')}) as unknown as Source;const out:Row[]=[];
 // one asked per user is checked through an account: {connection}
 if(s.per_user&&!a.connection)return {source:s.id,ok:true,operations:[{operation:s.check?.operation||'*',asked:false,why:'it is asked with a user\'s own account: check it through one, {id, connection}'}]};
 const via=a.connection?{connection:a.connection}:{};
 if(s.check?.operation){const k=s.check;
  try{const r=await ask(db,c,{id:s.id,operation:k.operation,params:k.args||{},limit:1,...via});const cols=(r.columns as Row[]).map(x=>String(x.key).toLowerCase());
   const missing=(k.expect?.fields||[]).filter(f=>!cols.some(col=>col===f.toLowerCase()||col===f.replace(/[^A-Za-z0-9]+/g,'_').toLowerCase()));
   const problem=r.total<(k.expect?.minRows||1)?'gave '+r.total+' rows, fewer than '+(k.expect?.minRows||1):missing.length?'no longer gives '+missing.join(', '):'';
   out.push({operation:k.operation,asked:true,ok:!problem,rows:r.total,...(problem?{problem}:{})});}
  catch(e){out.push({operation:k.operation,asked:true,ok:false,problem:String((e as Error).message)});}
  return {source:s.id,ok:out.every(x=>x.ok!==false),operations:out};}
 for(const [name,op] of Object.entries(s.operations||{}).sort((x,y)=>x[0].localeCompare(y[0]))){
  if((op.params||[]).some(p=>(p.required||String(op.path||'').includes('{'+p.name+'}'))&&p.default===undefined)){out.push({operation:name,asked:false,why:'it needs parameters'});continue;}
  try{const r=await ask(db,c,{id:s.id,operation:name,limit:1,...via});out.push({operation:name,asked:true,ok:true,rows:r.total,columns:(r.columns as Row[]).map(x=>x.key)});}
  catch(e){out.push({operation:name,asked:true,ok:false,problem:String((e as Error).message)});}}
 return {source:s.id,ok:out.every(x=>x.ok!==false),operations:out};
}
// The sources a library brought: what it offers, and which are here. Nothing of a library is here until it is
// installed (source.install), so a platform holds only the sources it uses.
export async function library(db:Db,c:Caller,a:{q?:unknown;limit?:unknown}={}):Promise<Row>{
 const lib=(await (await import('./application')).installed()).sources;const here=new Set((await db.query<{id:string}>(`select id from objects where kind='source'`)).rows.map(r=>r.id));
 const words=String(a.q||'').toLowerCase().split(/\s+/).filter(Boolean);const limit=Math.min(2000,Math.max(1,Math.floor(Number(a.limit)||200)));
 const all=Object.entries(lib).map(([id,n])=>({id,title:n.describe.title,publisher:n.describe.publisher,licence:n.describe.licence,coverage:n.describe.coverage,key:n.describe.key_name||'',operations:Object.keys((n.describe.operations||{}) as Row).sort(),installed:here.has(id)}))
  .filter(x=>!words.length||words.every(w=>(x.id+' '+x.title+' '+x.publisher+' '+x.coverage+' '+x.operations.join(' ')).toLowerCase().includes(w))).sort((x,y)=>x.id.localeCompare(y.id));
 return {total:all.length,rows:all.slice(0,limit),...(all.length>limit?{more:true}:{})};
}
export async function install(db:Db,c:Caller,a:{ids?:unknown;all?:unknown;status?:unknown;reason?:unknown}):Promise<Row>{
 const o=await import('./objects');const lib=(await (await import('./application')).installed()).sources;
 const ids=a.all===true?Object.keys(lib):(Array.isArray(a.ids)?a.ids:a.ids?[a.ids]:[]).map(String);if(!ids.length)throw new Error('Name the sources: {ids: ["…"]} — source.library({}) lists what the library offers — or {all: true}.');
 const unknown=ids.filter(i=>!lib[i]);if(unknown.length)throw new Error('The library has no source '+unknown.map(u=>'"'+u+'"').join(', ')+'. source.library({q: "…"}) finds what it has.');
 const reason=String(a.reason||'installed from the library');let created=0,updated=0,same=0;
 for(const id of ids){const d=lib[id].describe;const cur=await o.get(db,c,{class:'source',id}).catch(()=>null) as Row|null;
  if(!cur){await o.create(db,c,{class:'source',id,data:{...d,status:String(a.status||d.status||'on')},reason});created++;continue;}
  const diff:Row={};for(const [k,v] of Object.entries(d))if(k!=='status'&&canon(cur[k]??null)!==canon(v??null))diff[k]=v;
  if(a.status&&cur.status!==a.status)diff.status=String(a.status);
  if(Object.keys(diff).length){await o.update(db,c,{class:'source',id,data:{...Object.fromEntries(['base','operations','licence','key_name','check'].map(k=>[k,d[k]??null])),...diff},reason});updated++;}else same++;}
 return {created,updated,same};
}
