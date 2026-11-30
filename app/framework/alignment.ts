import type {Queryable} from '@/app/entity-db/client';
import type {EntityMapping} from '@/app/entity-db/repo';
// Alignment of outside data to a class's template, once per source and fixed. A source column is matched to a
// template field by program (the field's match words with the longest match winning, exclusion words, unit and value
// checks); only columns the program cannot decide go to a model, once; every decision is stored per source, class and
// column and applied mechanically afterwards; a model's decision that passes the value check becomes a match word.
// The write door (alignMapping) lets in only template fields: a column that maps to none is not stored.
type Row=Record<string,unknown>;
const CORE=new Set(['name','label','description','image','ids','aliases','type','id']);
export type Field={key:string;kind:'attribute'|'metric';type?:string;unit?:string;label?:string;means?:string;match?:string[];exclude?:string[]};
export type Decision={field:string;kind:'attribute'|'metric'|'';by:'template'|'program'|'stored'|'model'|'none';score?:number};

export const norm=(s:string)=>String(s||'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[_\-./:]+/g,' ').replace(/[^\p{L}\p{N}% ]+/gu,' ').replace(/\s+/g,' ').trim();
export const FILLER=new Set(['total','number','of','no','num','count','value','the','a','in','km2','km','sq','mi','m','mm','cm','kg','g','t','usd','eur','pct','percent','%','people','persons','name','label','code','current','latest','amount','level','est','estimated','approx','official']);
const sing=(s:string)=>s.split(' ').map(w=>w.length>3&&w.endsWith('s')&&!w.endsWith('ss')?w.slice(0,-1):w).join(' ');
const contains=(hay:string,needle:string)=>!!needle&&(' '+hay+' ').includes(' '+needle+' ');
// Unit hint written in a column name, as a family: money, percent, area, length, mass, count.
function unitFamily(s:string):string{const t=' '+norm(s)+' ';
 if(/ (usd|eur|gbp|dollars?|euros?|\$|currency|price) /.test(t))return 'money';if(/ (%|pct|percent|percentage|share|rate) /.test(t))return 'percent';
 if(/ (km2|sq km|sq mi|square|hectares?|ha|acres?) /.test(t))return 'area';if(/ (kg|kilograms?|tonnes?|tons?|lbs?|pounds?) /.test(t))return 'mass';
 if(/ (km|miles?|metres?|meters?|ft|feet) /.test(t))return 'length';return '';}
const fieldFamily=(u:string)=>{const x=norm(u);return /usd|eur|\$|currency/.test(x)?'money':/%|percent/.test(x)?'percent':/km2|sq|hectare|acre/.test(x)?'area':/^(kg|t|tonnes?|lb)$/.test(x)?'mass':/^(m|km|ft|mi)$/.test(x)?'length':'';};

// Whether sample values look like the field's values.
export function valuesFit(f:Field,samples:unknown[]):boolean{
 const v=samples.filter(x=>x!==null&&x!==undefined&&String(x).trim()!=='').slice(0,30).map(x=>String(x).trim());if(!v.length)return true;
 const share=(p:(s:string)=>boolean)=>v.filter(p).length/v.length;
 const num=(s:string)=>/^[-+]?[\d,. ]*\d(e[-+]?\d+)?\s*(%|[a-z²]{0,6})?$/i.test(s);
 const type=f.kind==='metric'?'number':f.type||'text';
 if(type==='number')return share(num)>=0.8;
 if(type==='date')return share(s=>/\d{4}/.test(s)||!isNaN(Date.parse(s)))>=0.8;
 if(type==='url')return share(s=>/^https?:\/\/|^www\.|\.[a-z]{2,}(\/|$)/i.test(s))>=0.8;
 if(f.key==='country_iso3')return share(s=>/^[A-Z]{3}$/.test(s))>=0.8;
 if(type==='text'||type==='entity')return share(s=>!/^[-+]?\d+([.,]\d+)?$/.test(s))>=0.6;
 return true;
}

// Program matching of one column against the class's fields. Returns the decided field, or the candidates when it
// cannot decide.
export function matchColumn(column:string,samples:unknown[],fields:Field[],learned:Map<string,string[]>=new Map()):{decided:Field|null;candidates:{field:Field;score:number}[]}{
 const c=norm(column);const fam=unitFamily(column);const out:{field:Field;score:number}[]=[];
 for(const f of fields){
  if((f.exclude||[]).some(x=>contains(c,norm(x))))continue;
  if(f.unit&&fam&&fieldFamily(f.unit)&&fieldFamily(f.unit)!==fam)continue;
  const phrases=[f.key,f.label||'',...(f.match||[]),...(learned.get(f.key)||[])].map(norm).filter(Boolean);
  let s=0;
  for(const p of phrases){
   if(c===p||sing(c)===sing(p)){s=1;break;}
   // A phrase inside the column decides only when the other words are units or filler ("area km2", "total population");
   // a qualifier ("beam width", "max depth") makes it another field, left to the model.
   if(contains(c,p)){const extra=c.split(' ').filter(w=>!p.split(' ').includes(w));
    s=Math.max(s,extra.every(w=>FILLER.has(w))?0.9:0.6);}
  }
  if(s>0&&!valuesFit(f,samples))s=0;
  if(s>0)out.push({field:f,score:s});
 }
 out.sort((x,y)=>y.score-x.score);
 const [a,b]=out;const decided=a&&a.score>=0.75&&(!b||a.score-b.score>=0.15)?a.field:null;
 return {decided,candidates:out.slice(0,5)};
}

// The class's fields (its own, its ancestors' and interfaces'), cached for a minute.
const cache=new Map<string,{at:number;fields:Field[]}>();
export async function classFields(db:Queryable,type:string):Promise<Field[]>{
 const hit=cache.get(type);if(hit&&Date.now()-hit.at<60_000)return hit.fields;
 const {effectiveType}=await import('@/app/entity-db/inherit');const s=(await effectiveType(db,type)).schema;
 const list=(k:'attributes'|'metrics')=>(Array.isArray(s[k])?s[k] as Row[]:[]).filter(f=>f&&typeof f.key==='string'&&!f.deprecated)
  .map(f=>({key:String(f.key),kind:k==='metrics'?'metric' as const:'attribute' as const,type:typeof f.type==='string'?f.type:undefined,unit:typeof f.unit==='string'?f.unit:undefined,
   label:typeof f.label==='string'?f.label:undefined,means:typeof f.means==='string'?f.means:typeof f.description==='string'?f.description:undefined,
   match:Array.isArray(f.match)?f.match.map(String):undefined,exclude:Array.isArray(f.exclude)?f.exclude.map(String):undefined}));
 // Core columns (name, description, image, identifiers, aliases) are mapped by the writer, never aligned to. A field the
 // framework defines keeps the framework's definition and match rules, whatever a class's own copy says.
 const {COMMON_CLASSES}=await import('./common-classes');
 const framework=new Map(Object.values(COMMON_CLASSES).flatMap(c=>c.fields).map(f=>[f.key,f]));
 const fields=[...list('metrics'),...list('attributes')].filter(f=>!CORE.has(f.key)).map(f=>{const d=framework.get(f.key);return d?{...f,kind:d.kind,type:d.type,unit:d.unit,means:d.means,match:d.match,exclude:d.exclude}:f;});
 cache.set(type,{at:Date.now(),fields});return fields;
}
async function learnedWords(db:Queryable,keys:string[]):Promise<Map<string,string[]>>{
 const m=new Map<string,string[]>();
 for(const r of (await db.query<{field:string;word:string}>('select field, word from field_words where field = any($1::text[])',[keys]).catch(()=>({rows:[]}))).rows)m.set(r.field,[...(m.get(r.field)||[]),r.word]);
 return m;
}

// The model's decision for the columns the program could not decide: one call per write, with the fields' meanings.
async function askModel(type:string,cols:{column:string;samples:unknown[];candidates:string[]}[],fields:Field[]):Promise<Record<string,string>>{
 if(!cols.length)return {};
 const {respond}=await import('@/app/llm');
 const textOf=(out:unknown)=>((out as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(o=>o.content||[]).map(x=>x.type==='output_text'?x.text||'':'').join('');
 const j=JSON.parse(textOf(await respond({class:'fast',store:false,
  instructions:'You align columns of an outside dataset to the template of a class. For each column, give the key of the template field that means the same thing (same quantity, same unit family), or "" when none does. Never pick a field that is only related (density is not population; a growth rate is not the value). JSON only: {"columns":{"<column>":"<field key or empty>"}}.',
  input:JSON.stringify({class:type,fields:fields.map(f=>({key:f.key,kind:f.kind,unit:f.unit||'',means:(f.means||f.label||'').slice(0,160)})),columns:cols.map(c=>({column:c.column,samples:c.samples.slice(0,5),program_candidates:c.candidates}))}),
  text:{format:{type:'json_object'}},max_output_tokens:1500} as never)));
 return (j.columns||{}) as Record<string,string>;
}

export type AlignReport={aligned:{column:string;from:string;to:string;by:string}[];refused:{column:string;key:string}[]};
// The write door: every attribute and metric column of a mapping must land on a field of the class's template.
// A column that already names a template field passes; others are aligned (stored decision, program, model) or refused.
export async function alignMapping(db:Queryable,mapping:EntityMapping,{source,rows=[],model=true}:{source:string;rows?:Row[];model?:boolean}):Promise<{mapping:EntityMapping;report:AlignReport}>{
 const report:AlignReport={aligned:[],refused:[]};
 const fields=await classFields(db,mapping.type);const byKey=new Map(fields.map(f=>[f.key,f]));
 const {parseMetricRef}=await import('@/app/entity-db/metrics');
 type Col={column:string;key:string;given:'attribute'|'metric';unit?:string;period?:string};
 const cols:Col[]=[
  ...(mapping.attributeColumns||[]).map(a=>typeof a==='string'?{column:a,key:a,given:'attribute' as const}:{column:a.column,key:a.key,given:'attribute' as const}),
  ...Object.entries(mapping.metricColumns||{}).map(([column,m])=>({column,key:parseMetricRef(m.metric).key,given:'metric' as const,unit:m.unit,period:m.period})),
 ];
 // A class with no template at all (not in the class tree) is passed through; the Auditor flags such classes.
 if(!cols.length||!fields.length)return {mapping,report};
 const samples=(c:string)=>rows.slice(0,40).map(r=>r[c]);
 const stored=new Map((await db.query<{column_name:string;field:string}>('select column_name, field from field_mappings where source=$1 and type=$2',[source,mapping.type]).catch(()=>({rows:[]}))).rows.map(r=>[r.column_name,r.field]));
 const learned=await learnedWords(db,fields.map(f=>f.key));
 const decision=new Map<string,{field:Field|null;by:string}>();const ask:{column:string;samples:unknown[];candidates:string[]}[]=[];
 for(const c of cols){
  const own=byKey.get(c.key);if(own){decision.set(c.column,{field:own,by:'template'});continue;}
  const kept=stored.get(c.column);if(kept&&byKey.has(kept)){decision.set(c.column,{field:byKey.get(kept)!,by:'stored'});continue;}
  const s=samples(c.column);const m1=matchColumn(c.column,s,fields,learned),m2=c.key!==c.column?matchColumn(c.key,s,fields,learned):{decided:null,candidates:[]};
  const d=m1.decided||m2.decided;if(d){decision.set(c.column,{field:d,by:'program'});continue;}
  // Already put to the model for this source and refused: only a template change (a program match) lets it in.
  if(stored.has(c.column)){decision.set(c.column,{field:null,by:'stored'});continue;}
  ask.push({column:c.column,samples:s,candidates:[...m1.candidates,...m2.candidates].map(x=>x.field.key)});
 }
 if(ask.length&&model){
  const answer=await askModel(mapping.type,ask,fields).catch(()=>({} as Record<string,string>));
  for(const a of ask){const f=byKey.get(String(answer[a.column]||''))||null;const ok=f&&valuesFit(f,a.samples);decision.set(a.column,{field:ok?f:null,by:'model'});
   if(ok)await db.query('insert into field_words(field,word) values ($1,$2) on conflict do nothing',[f!.key,norm(a.column)]).catch(()=>{});}
 }
 // Store every new decision for this source (refusals too, so the model is asked once).
 for(const c of cols){const d=decision.get(c.column);if(!d||d.by==='template'||d.by==='stored')continue;
  await db.query(`insert into field_mappings(source,type,column_name,field,decided_by) values ($1,$2,$3,$4,$5) on conflict (source,type,column_name) do update set field=excluded.field, decided_by=excluded.decided_by, updated_at=now()`,
   [source,mapping.type,c.column,d.field?.key||'',d.by]).catch(()=>{});}
 const attributeColumns:EntityMapping['attributeColumns']=[];const metricColumns:NonNullable<EntityMapping['metricColumns']>={};
 for(const c of cols){const d=decision.get(c.column);const f=d?.field;
  if(!f){report.refused.push({column:c.column,key:c.key});continue;}
  if(f.key!==c.key)report.aligned.push({column:c.column,from:c.key,to:f.key,by:d!.by});
  if(f.kind==='metric')metricColumns[c.column]={metric:f.key,...(c.unit?{unit:c.unit}:{}),...(c.period?{period:c.period}:{})};
  else attributeColumns.push(f.key===c.column?c.column:{column:c.column,key:f.key});
 }
 return {mapping:{...mapping,attributeColumns,metricColumns},report};
}
