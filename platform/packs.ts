import type {Db,Row} from './db';import type {Caller} from './layers';
// Classes a library brings ready-made. A platform starts with no data classes of its own; a class library offers
// some — a country, an airport, a volcano — each with the feeds that fill it from the source library. Nothing of
// a library is here until an administrator brings a class in: then its sources are installed, the class is defined
// from its text (as if it had been typed in the shell), and its feeds are written, for the platform's own job to run
// when they are due. From then on the class is the platform's: its fields and feeds are changed like any other.
const canon=(v:unknown):string=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,(x as Row)[k]])):x);
export async function library(db:Db,c:Caller,a:{q?:unknown}={}):Promise<Row>{
 const packs=(await (await import('./application')).installed()).packs;const here=new Set((await db.query<{name:string}>('select name from object_kinds')).rows.map(r=>r.name));
 const words=String(a.q||'').toLowerCase().split(/\s+/).filter(Boolean);
 const rows=Object.values(packs).map(p=>({id:p.id,title:p.title,means:p.means,sources:p.needs||[],with:p.with||[],feeds:(p.feeds||[]).length,installed:here.has(p.id)}))
  .filter(p=>!words.length||words.every(w=>(p.id+' '+p.title+' '+p.means).toLowerCase().includes(w))).sort((x,y)=>x.id.localeCompare(y.id));
 return {total:rows.length,rows};
}
// A class that is already here is left as the platform has it — it may have been changed since — and only what is
// missing is added; {renew: true} brings its definition and feeds back to what the library says.
// A feed of the library from a source asked per user is a pattern: each connected account gets its own
// ("<feed>.<user>"), when the class is brought in and whenever a user connects — so a person who connects their shop
// finds their orders here without anyone writing a feed. Only missing ones are made.
export async function feedsOfAccounts(db:Db,c:Caller,a:{classes?:string[];connection?:string;status?:string}={}):Promise<{created:number;feeds:string[]}>{
 const o=await import('./objects');const packs=(await (await import('./application')).installed()).packs;
 const here=new Set((await db.query<{name:string}>('select name from object_kinds')).rows.map(r=>r.name));
 const conns=(await db.query<{id:string;data:Row}>(`select id, data from objects where kind='connection' and data->>'status'='on'`)).rows.filter(r=>!a.connection||r.id===a.connection);
 const made:string[]=[];
 for(const p of Object.values(packs)){if(!here.has(p.id)||(a.classes&&!a.classes.includes(p.id)))continue;
  for(const f of p.feeds||[])for(const conn of conns.filter(x=>x.data.source===f.source)){
   const {id:fid,...rest}=f as Row&{id:string};const id=fid+'.'+String(conn.data.user);
   if((await db.query(`select 1 from objects where kind='feed' and id=$1`,[id])).rows.length)continue;
   await o.create(db,c,{class:'feed',id,data:{class:p.id,...rest,connection:conn.id,status:a.status||'on'},reason:'the account '+conn.id+' was connected'});made.push(id);}}
 return {created:made.length,feeds:made};
}
export async function install(db:Db,c:Caller,a:{ids?:unknown;all?:unknown;feeds?:unknown;renew?:unknown;reason?:unknown}):Promise<Row>{
 const o=await import('./objects');const packs=(await (await import('./application')).installed()).packs;
 const asked=a.all===true?Object.keys(packs):(Array.isArray(a.ids)?a.ids:a.ids?[a.ids]:[]).map(String);if(!asked.length)throw new Error('Name the classes: {ids: ["…"]} — class.library({}) lists what the library offers — or {all: true}.');
 const unknown=asked.filter(i=>!packs[i]);if(unknown.length)throw new Error('The library has no class '+unknown.map(u=>'"'+u+'"').join(', ')+'. class.library({q: "…"}) finds what it has.');
 // The classes a class points to come first, and come along when they were not asked for.
 const order:string[]=[];const visit=(id:string,trail:string[]=[])=>{if(order.includes(id)||trail.includes(id))return;for(const w of packs[id].with||[])if(packs[w])visit(w,[...trail,id]);order.push(id);};asked.forEach(i=>visit(i));
 const reason=String(a.reason||'brought in from the class library');const status=a.feeds==='off'?'off':'on';const out:Row[]=[];
 for(const id of order){const p=packs[id];
  const sources=p.needs?.length?await (await import('./sources')).install(db,c,{ids:p.needs,reason}):{created:0,updated:0,same:0};
  const here=(await db.query('select 1 from object_kinds where name=$1',[id])).rows.length>0,renew=a.renew===true;
  const perUser=new Set((await db.query<{id:string}>(`select id from objects where kind='source' and data->>'per_user'='true'`)).rows.map(r=>r.id));
  const defined=here&&!renew?{defined:[] as Row[]}:await o.define(db,c,{source:p.definition,reason}) as {defined?:Row[];problems?:string[]};
  if((defined as {problems?:string[]}).problems?.length)throw new Error('The class "'+id+'" of the library could not be defined: '+(defined as {problems:string[]}).problems.join('; '));
  let created=0,updated=0,same=0;
  for(const f of p.feeds||[]){const {id:fid,...rest}=f as Row&{id:string};const data:Row={class:id,...rest};
   if(perUser.has(String(f.source)))continue;                         // one per connected account, below
   const cur=await o.get(db,c,{class:'feed',id:fid}).catch(()=>null) as Row|null;
   if(!cur){await o.create(db,c,{class:'feed',id:fid,data:{...data,status},reason});created++;continue;}
   if(!renew){same++;continue;}
   const diff:Row={};for(const [k,v] of Object.entries(data))if(canon(cur[k]??null)!==canon(v??null))diff[k]=v;
   if(Object.keys(diff).length){await o.update(db,c,{class:'feed',id:fid,data:diff,reason});updated++;}else same++;}
  const accounts=await feedsOfAccounts(db,c,{classes:[id],status});created+=accounts.created;
  out.push({class:id,...(here&&!renew?{kept:true}:{defined:(defined.defined||[]).map(d=>d.class)}),sources,feeds:{created,updated,same}});}
 return {installed:out,next:status==='on'?'The feeds run by themselves when they are due (feed.due({}) runs them now).':'The feeds are off: turn one on with feed.update({id, data: {status: "on"}, reason}).'};
}
