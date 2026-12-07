// The Presentation layer's question translator: its one smart part. A question in words — from a reader or a program —
// becomes one or more exact reads of the Data layer, combined into one answer (a composite query):
//  1. the classes that may hold the answer: those whose names match the words (schema?q=) and those of the members
//     the words name (search?q=: "China and India" → country);
//  2. what they mean: their templates (fields with kinds, units and meanings) — the Presentation layer must understand
//     what the Data layer holds to translate into it;
//  3. a model writes the reads: up to 4, each a members query (a class, conditions, order, fields), one member, or one
//     member's measure over time — "compare China and India" is two member reads, "largest lakes in Canada and Russia"
//     two members queries;
//  4. each read runs as an exact address (a wrong field is refused by the Data layer, never guessed); the answer lists
//     the parts with their addresses, so a caller can reuse them without the model. Nothing answers → keyword search.
// Internal entry point: ask(); external: /api/question. Answers are cached by the question.
import {dataApi,classPath} from './data-api';
type Row=Record<string,unknown>;
type Read={find?:string;where?:Row;sort?:string;fields?:string[];period?:string;limit?:number;member?:string;class?:string;measure?:string;label?:string};
const OPS:Record<string,string>={'>':'gt','>=':'gte','<':'lt','<=':'lte','!=':'ne','=':'eq'};

// A members query as the parameters of the members API.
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

async function runRead(r:Read,limit:number):Promise<{label:string;address:string;status:number;answer:Row}|null>{
 const {entityDb}=await import('@/app/entity-db/client');const db=await entityDb();
 const cls=String(r.find||r.class||'');if(!cls)return null;
 const path=(await classPath(db,cls)).join('/');
 if(r.member){
  const name=r.member.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const a=r.measure?await dataApi('series',{class:cls,member:r.member,measure:r.measure}):await dataApi('member',{class:cls,member:r.member});
  return {label:r.label||r.member+(r.measure?' · '+r.measure:''),address:'/api/data/v1/'+path+'/'+name+(r.measure?'/'+r.measure:''),status:a.status,answer:a.body as Row};}
 const params=queryParams({...r,limit:Math.min(limit,Number(r.limit)||limit)} as Row);
 const a=await dataApi('members',{...params,class:cls});
 return {label:r.label||cls,address:'/api/data/v1/'+path+'?'+new URLSearchParams(params).toString(),status:a.status,answer:a.body as Row};
}

// What the words are about: the classes they name or whose members they name, each with its fields, and the members named.
export async function understand(text:string):Promise<{classes:Row[];examples:Row[]}>{
 // Classes named by the words ("lakes"), and the classes of members named by them ("China and India" → country).
 const byName=((await dataApi('schema',{q:text,limit:'6'})).body as Row)?.data as Row[]|undefined||[];
 // Any of the words (the keyword search reads "or"): a member is named by its own words, not by the whole question.
 const anyWord=text.split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>2).slice(0,12).join(' or ');
 const named=anyWord?(((await dataApi('search',{q:anyWord,limit:'10'})).body as Row)?.data as Row[]|undefined||[]):[];
 const seen=new Set(byName.map(c=>String(c.type)));const extra:Row[]=[];
 for(const m of named){const t=String(m.type||'');if(t&&!seen.has(t)){seen.add(t);extra.push({type:t,label:t.replace(/_/g,' '),description:'',members:null});}}
 const found=[...byName,...extra].slice(0,8);
 const examples=named.slice(0,10).map(m=>({name:m.name,class:m.type}));
 const classes=await Promise.all(found.map(async c=>{const d=((await dataApi('schema',{class:String(c.type)})).body as Row)?.data as Row|undefined;
  return {class:c.type,label:c.label,means:String(c.description||'').slice(0,200),members:c.members,
   fields:((d?.fields||[]) as Row[]).slice(0,120).map(f=>({key:f.key,kind:f.kind,unit:f.unit||undefined,means:String(f.means||f.label||'').slice(0,80)||undefined}))};}));
 return {classes,examples};
}

async function answer(text:string,limit:number):Promise<{status:number;body:unknown}>{
 if(!text.trim())return {status:400,body:{error:'Ask in words: ?q=…'}};
 const {classes,examples}=await understand(text);
 let reads:Read[]=[];
 if(classes.length){
  const {respond}=await import('@/app/llm');
  const textOf=(o:unknown)=>((o as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(x=>x.content||[]).map(x=>x.type==='output_text'?x.text||'':'').join('');
  const j=await respond({class:'fast',store:false,
   instructions:`Turn the question into reads of the data (1 to 4; more than one only when the question asks for several things, such as a comparison). Use only the listed classes and each class's own fields (their meanings say what they hold). A read is one of:
- members of a class: {"find":"<class>","where":{"<field>":"<value>" or {">":n}},"sort":"<field> desc|asc","fields":["<field>",…],"period":"<year, optional>","limit":n,"label":"<what it shows>"}
- one member: {"class":"<class>","member":"<its name>","label":"…"}
- one member's measure over time: {"class":"<class>","member":"<name>","measure":"<field>","label":"…"}
Conditions on places use the field holding the place (country, continent, region…). JSON only: {"reads":[…]} or {"reads":[]} when no class fits.`,
   input:JSON.stringify({question:text,classes,members_named:examples}),text:{format:{type:'json_object'}},max_output_tokens:900} as never).then(o=>JSON.parse(textOf(o)) as Row).catch(():Row=>({}));
  reads=(Array.isArray(j.reads)?j.reads as Read[]:[]).filter(r=>r&&typeof r==='object').slice(0,4);
 }
 const parts=(await Promise.all(reads.map(r=>runRead(r,limit).catch(()=>null)))).filter((p):p is NonNullable<typeof p>=>!!p);
 const good=parts.filter(p=>p.status===200&&(p.answer.shape==='document'||Number(p.answer.count||0)>0));
 if(good.length){const first=good[0].answer;
  return {status:200,body:{asked:text,parts:good.map(p=>({label:p.label,address:p.address,...p.answer})),
   // The first part's data at the top as well (a single-read answer reads like any data answer).
   shape:first.shape,data:first.data,count:first.count,address:good[0].address,
   ...(parts.length>good.length?{refused:parts.filter(p=>!good.includes(p)).map(p=>({label:p.label,address:p.address,error:p.answer?.error}))}:{})}};}
 const r=await dataApi('search',{q:text,limit:String(limit)});
 return {status:r.status,body:{...(r.body as Row),asked:text,address:'/api/data/v1/search?'+new URLSearchParams({q:text}).toString(),note:'No class answered the question exactly; these are keyword matches.'}};
}
