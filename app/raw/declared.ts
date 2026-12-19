// Sources the source layer's agent defines itself (the layer writes its own objects like every other layer).
// A source written in code is one of the platform's native methods: nobody on the platform changes that code. A
// declared source is a spec like any other (who publishes it, terms, operations with their parameters and returned
// fields, a live check) whose operations say HOW they are called instead of having code:
//   call: {url: "https://api.example.org/v1/items?country={country}&year={year}", format, select, pages, nextPage}
// {name} is replaced by the parameter's value; the platform's one fetcher makes the request (a site's rules for
// automated access, rate limits and keys apply as for every request). No code is written: the call is data.
// A declared source can be used by the other layers only once its spec is complete and its live check passes.
import type {Queryable} from '@/app/entity-db/client';
import {specProblems,type SourceSpec} from '@/sources/spec';
type Row=Record<string,unknown>;
export type Call={url:string;format?:string;select?:string;pages?:number;nextPage?:string};
const FORMATS=['auto','json','csv','tsv','xml','html_table','jsonl'];
const calls=(s:SourceSpec)=>Object.entries(s.operations||{}).map(([n,o])=>[n,(o as unknown as {call?:Call}).call] as const);

export function declaredProblems(s:SourceSpec,codeIds:Set<string>):string[]{
 const p:string[]=[];
 if(!/^[a-z][a-z0-9_-]{2,40}$/.test(String(s.id||'')))p.push('id: lower case letters, digits, - and _ (3 to 41 characters)');
 else if(codeIds.has(s.id))p.push('id: "'+s.id+'" is a source written in code; choose another id (its code is not changed from the platform: record what you found with source.note)');
 if(!s.name)p.push('name');if(!/^https:\/\//.test(String(s.homepage||'')))p.push('homepage: its https address');
 p.push(...specProblems(s));
 if((s as {via?:unknown}).via)p.push('via: a declared source calls its own addresses (call), not another provider');
 for(const [n,c] of calls(s)){
  if(!c||typeof c!=='object'){p.push(n+': call ({url, format, select}) — how the operation is called');continue;}
  if(!/^https:\/\/[^\s]+$/.test(String(c.url||'')))p.push(n+'.call.url: an https address, parameters as {name}');
  const used=[...String(c.url||'').matchAll(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g)].map(m=>m[1]).filter(k=>!k.startsWith('secret'));
  const names=Object.keys(s.operations[n].params||{});
  for(const k of used)if(!names.includes(k))p.push(n+'.call.url uses {'+k+'}, which is not one of the operation\'s parameters');
  for(const k of names)if(!used.includes(k))p.push(n+': the parameter '+k+' is not used in call.url');
  if(c.format&&!FORMATS.includes(String(c.format)))p.push(n+'.call.format: one of '+FORMATS.join(', '));
  if(c.pages&&Number(c.pages)>1&&!c.nextPage)p.push(n+'.call: several pages need nextPage (an expression giving the next address)');
 }
 return p;
}

// The address of one call: parameters put in (encoded); a query parameter left without a value is dropped.
export function fillUrl(template:string,params:Row):string{
 const filled=template.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g,(m,k)=>{const v=params[k];return v===undefined||v===null||v===''?'\u0000':encodeURIComponent(Array.isArray(v)?v.join(','):String(v));});
 const [base,query]=filled.split('?');if(base.includes('\u0000'))throw Error('A parameter in the path of the address has no value.');
 const kept=(query||'').split('&').filter(x=>x&&!x.includes('\u0000'));
 return base+(kept.length?'?'+kept.join('&'):'');
}
export const callOf=(s:SourceSpec,operation:string):Call|null=>((s.operations[operation] as unknown as {call?:Call})?.call)||null;
export async function runDeclared(s:SourceSpec,operation:string,args:Row,scope:string,signal?:AbortSignal):Promise<unknown>{
 const c=callOf(s,operation);if(!c)throw Error(s.id+'.'+operation+' has no call.');
 const {fetchData}=await import('@/app/data-tools/fetch-data');
 return fetchData({url:fillUrl(c.url,args),format:(FORMATS.includes(String(c.format))?c.format:'auto') as never,select:String(c.select||''),tableIndex:0,pages:Math.min(50,Math.max(1,Number(c.pages)||1)),nextPage:String(c.nextPage||''),title:s.name+' '+operation},scope,signal||AbortSignal.timeout(300_000));
}

// The declared sources, read from the registry (kept a minute).
let cache:{at:number;by:Map<string,{spec:SourceSpec;status:string}>}|null=null;
export async function declared(db?:Queryable):Promise<Map<string,{spec:SourceSpec;status:string}>>{
 if(cache&&Date.now()-cache.at<60_000)return cache.by;
 const q=db||await (await import('@/app/entity-db/client')).entityDb();
 const rows=(await q.query<{id:string;spec:SourceSpec;status:string}>(`select id, spec, status from raw_sources where origin='agent'`).catch(()=>({rows:[]}))).rows;
 cache={at:Date.now(),by:new Map(rows.map(r=>[r.id,{spec:r.spec,status:r.status}]))};return cache.by;
}
export const forget=()=>{cache=null;};

// One live check of a declared source: its own small call, which must return the rows and fields its spec promises.
export async function checkDeclared(db:Queryable,s:SourceSpec):Promise<string>{
 let error='';let rows=0;
 try{
  const {checkArgs}=await import('./interface');
  const r=await runDeclared(s,s.check.operation,checkArgs(s,s.check.operation,s.check.args||{}),'system') as {rowCount?:number;preview?:Row[];dataset?:{preview?:Row[];rowCount?:number}};
  const list=Array.isArray(r?.preview)?r.preview:Array.isArray(r?.dataset?.preview)?r.dataset!.preview!:[];
  rows=Number(r?.rowCount??r?.dataset?.rowCount??list.length);
  if(rows<s.check.expect.minRows)error=`returned ${rows} rows (at least ${s.check.expect.minRows} expected)`;
  else{const missing=s.check.expect.fields.filter(f=>!list.some(x=>x&&x[f]!=null&&x[f]!==''));if(missing.length)error='fields missing from the rows: '+missing.join(', ');}
 }catch(e){error=(e as Error).message.slice(0,500);}
 await db.query(`update raw_sources set checked_at=now(), status=$2::text, error=$3::text, rows_seen=$4::int, ok_at=case when $2::text='ok' then now() else ok_at end where id=$1::text`,[s.id,error?'failing':'ok',error,rows]);
 forget();return error;
}

// Define (or change) a declared source: refused unless its spec is complete; saved, then checked live at once.
export async function defineSource(db:Queryable,spec:SourceSpec,by:string):Promise<Row>{
 if(!spec||typeof spec!=='object')throw Error('spec: the source\'s specification (source.spec {"id":"worldbank"} shows one; add call to each operation).');
 const {SPECS}=await import('./registry');
 const p=declaredProblems(spec,new Set(SPECS.map(s=>s.id)));if(p.length)throw Error('The specification is not complete: '+p.slice(0,12).join('; ')+'.');
 await db.query(`insert into raw_sources(id, spec, problems, origin, made_by, status, updated_at) values ($1::text,$2::jsonb,'{}','agent',$3::text,'unchecked',now())
  on conflict (id) do update set spec=excluded.spec, made_by=excluded.made_by, status='unchecked', updated_at=now() where raw_sources.origin='agent'`,[spec.id,JSON.stringify(spec),by]);
 const error=await checkDeclared(db,spec);
 return {saved:spec.id,check:error?'failing':'ok',...(error?{error,note:'Saved as a draft: the other layers can use it once its live check passes. Correct the call or the check and define it again.'}:{note:'Its live check passes: the other layers can use it (source.fetch {"id":"'+spec.id+'", …}).'})};
}
export async function removeSource(db:Queryable,id:string):Promise<Row>{
 const r=await db.query(`delete from raw_sources where id=$1::text and origin='agent' returning id`,[id]);forget();
 if(!r.rows.length)throw Error('"'+id+'" is not a declared source (a source written in code is not removed from the platform).');
 return {removed:id};
}
