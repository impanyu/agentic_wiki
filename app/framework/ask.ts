// The Presentation layer's question translator: the only smart part of reading data. A reader's (or program's)
// question in words is turned into an exact address of the Data layer's APIs and answered through it:
//  1. classes that may hold the answer: /api/v1/schema?q=words (exact keyword search over class names);
//  2. their templates: /api/v1/schema/{class};
//  3. a model writes one query from those templates (a class and its own fields only);
//  4. the query, written as an exact address, is read: /api/v1/data/{class path}?conditions. A wrong field is refused
//     by the Data layer, never guessed. Nothing answers → /api/v1/search?q=words.
// The answer carries the address, so the caller can reuse it without the model. Answers are cached by the question.
import {dataApi,classPath} from './data-api';
type Row=Record<string,unknown>;
const OPS:Record<string,string>={'>':'gt','>=':'gte','<':'lt','<=':'lte','!=':'ne','=':'eq'};

// A query as the parameters of the members API.
export function queryParams(q:Row):Record<string,string>{
 const p:Record<string,string>={};
 for(const [k,v] of Object.entries((q.where||{}) as Row)){
  if(v&&typeof v==='object'&&!Array.isArray(v)){for(const [op,x] of Object.entries(v as Row))p[k+'['+(OPS[op]||op)+']']=String(x);}
  else p[k]=Array.isArray(v)?v.join(','):String(v);}
 if(q.sort){const [f,d]=String(q.sort).split(/\s+/);p.sort=(d==='desc'?'-':'')+f;}
 if(Array.isArray(q.fields)&&q.fields.length)p.fields=(q.fields as string[]).join(',');
 if(q.period)p.period=String(q.period);if(q.limit)p.limit=String(q.limit);
 return p;
}

const cache=new Map<string,{at:number;v:Promise<{status:number;body:unknown}>}>();
export async function ask(text:string,limit=20):Promise<{status:number;body:unknown}>{
 const key=text.trim().toLowerCase()+'|'+limit;const hit=cache.get(key);if(hit&&Date.now()-hit.at<3600_000)return hit.v;
 const v=answer(text,limit);cache.set(key,{at:Date.now(),v});if(cache.size>3000)cache.delete(cache.keys().next().value!);
 v.then(r=>{if(r.status!==200)cache.delete(key);},()=>cache.delete(key));return v;
}
async function answer(text:string,limit:number):Promise<{status:number;body:unknown}>{
 if(!text.trim())return {status:400,body:{error:'Ask in words: ?q=…'}};
 const found=((await dataApi('schema',{q:text,limit:'6'})).body as Row)?.data as Row[]|undefined||[];
 const classes=await Promise.all(found.map(async c=>{const d=((await dataApi('schema',{class:String(c.type)})).body as Row)?.data as Row|undefined;
  return {class:c.type,label:c.label,means:String(c.description||'').slice(0,160),members:c.members,
   fields:((d?.fields||[]) as Row[]).slice(0,120).map(f=>String(f.key)+(f.unit?' ('+f.unit+')':''))};}));
 let q:Row|null=null;
 if(classes.length){
  const {respond}=await import('@/app/llm');
  const textOf=(o:unknown)=>((o as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(x=>x.content||[]).map(x=>x.type==='output_text'?x.text||'':'').join('');
  const j=await respond({class:'fast',store:false,
   instructions:'Turn the question into one query over the data. Choose the class that holds the answer and use only its listed fields. Query: {"find":"<class>","where":{"<field>":"<value>" or {">":n}},"sort":"<field> desc|asc","fields":["<field>",…],"period":"<year, optional>","limit":n}. Conditions on places use the field holding the place (country, continent, region…). JSON only: {"query":{…}} or {"query":null} when no class fits.',
   input:JSON.stringify({question:text,classes}),text:{format:{type:'json_object'}},max_output_tokens:600} as never).then(o=>JSON.parse(textOf(o)) as Row).catch(():Row=>({}));
  q=j.query&&typeof j.query==='object'?j.query as Row:null;
 }
 if(q&&typeof q.find==='string'){
  const params={...queryParams({...q,limit:Math.min(limit,Number(q.limit)||limit)}),class:q.find};
  const r=await dataApi('members',params);
  if(r.status===200&&Number((r.body as Row).count||0)>0){
   const {class:_c,...rest}=params;void _c;const path=(await import('@/app/entity-db/client').then(m=>m.entityDb()).then(db=>classPath(db,String(q!.find)))).join('/');
   return {status:200,body:{...(r.body as Row),asked:text,address:'/api/v1/data/'+path+'?'+new URLSearchParams(rest).toString()}};}
 }
 const r=await dataApi('search',{q:text,limit:String(limit)});
 return {status:r.status,body:{...(r.body as Row),asked:text,address:'/api/v1/search?'+new URLSearchParams({q:text}).toString(),note:'No class answered the question exactly; these are keyword matches.'}};
}
