import type {Queryable} from '@/app/entity-db/client';
// Orchestrator, initialization: every class gets its complete template before collection (template first, sources
// second; method in docs/framework/planner/2-template-and-3-sources.md). One model call per class writes the class's
// own field set — everything a definitive expert reference shows about one member, each field with its best sources —
// checked by the program (enough fields with the inherited ones, keys valid, no restated inherited field, every field
// sourced or marked source_needed) and merged through the class-spec importer. Highest reader demand first; classes
// that already meet the standard are left alone. Collectors verify the sources when they collect (source_review).
type Row=Record<string,unknown>;
const SRC={type:'object',additionalProperties:false,required:['name','url','field','access'],properties:{name:{type:'string'},url:{type:'string'},field:{type:'string'},access:{type:'string'}}};
const FIELD={type:'object',additionalProperties:false,required:['key','kind','label','unit','order','aspect','values','sources','source_needed'],properties:{
 key:{type:'string'},kind:{type:'string',enum:['metric','attribute']},label:{type:'string'},unit:{type:'string'},order:{type:'string',enum:['desc','asc','none']},
 aspect:{type:'string'},values:{type:'array',items:{type:'string'}},sources:{type:'array',items:SRC},source_needed:{type:'boolean'}}};
const SCHEMA={type:'object',additionalProperties:false,required:['audience','ranking_criteria','composites','fields'],properties:{
 audience:{type:'string'},ranking_criteria:{type:'array',items:{type:'string'}},
 composites:{type:'array',items:{type:'object',additionalProperties:false,required:['key','label','inputs','why'],properties:{key:{type:'string'},label:{type:'string'},why:{type:'string'},
  inputs:{type:'array',items:{type:'object',additionalProperties:false,required:['metric','weight'],properties:{metric:{type:'string'},weight:{type:'number'}}}}}}},
 fields:{type:'array',items:FIELD}}};
// Compact: the label comes from the key when not given (readers' wording is refined later), enum values only where needed.
const TEMPLATE_FIELD={type:'object',additionalProperties:false,required:['key','kind','unit','order','aspect','values'],properties:{
 key:{type:'string'},kind:{type:'string',enum:['metric','attribute']},unit:{type:'string'},order:{type:'string',enum:['desc','asc','none']},aspect:{type:'string'},values:{type:'array',items:{type:'string'}}}};
// One short line per field ("key|metric or attribute|unit|desc, asc or none|aspect"): a third of the JSON objects'
// length, so a rich class's template fits every model's output limit (cut-off JSON was the main failure).
const TEMPLATE_SCHEMA={...SCHEMA,properties:{...SCHEMA.properties,fields:{type:'array',items:{type:'string'}}}};
export function parseFieldLine(line:string):Row|null{const [key,kind,unit,order,aspect]=String(line).split('|').map(x=>x.trim());
 if(!key||!KEY.test(key))return null;return {key,kind:kind==='attribute'?'attribute':'metric',unit:unit||'',order:order==='asc'||order==='desc'?order:'none',aspect:aspect||'',values:[]};}
const SOURCES_SCHEMA={type:'object',additionalProperties:false,required:['items'],properties:{items:{type:'array',items:{type:'object',additionalProperties:false,required:['key','sources','source_needed'],properties:{key:{type:'string'},sources:{type:'array',items:SRC},source_needed:{type:'boolean'}}}}}};
const KEY=/^[a-z][a-z0-9_]{0,63}$/;
export type Spec={audience:string;ranking_criteria:string[];composites:Row[];fields:Row[]};
// The program's acceptance of one class's template.
export function templateProblem(spec:Spec,inherited:Set<string>,need:{fields:number;metrics:number},inheritedCounts:{fields:number;metrics:number}):string|null{
 const own=spec.fields.filter(f=>KEY.test(String(f.key))&&!inherited.has(String(f.key)));
 const metrics=own.filter(f=>f.kind==='metric').length+inheritedCounts.metrics,fields=own.length+inheritedCounts.fields;
 const unsourced=own.filter(f=>!f.source_needed&&!(Array.isArray(f.sources)&&(f.sources as Row[]).some(s=>/^https?:\/\//.test(String(s.url||''))))).length;
 const p:string[]=[];
 if(fields<need.fields)p.push(`${fields} fields with the inherited ones (at least ${need.fields})`);
 if(metrics<need.metrics)p.push(`${metrics} measures with the inherited ones (at least ${need.metrics})`);
 if(unsourced>0)p.push(`${unsourced} field(s) with neither a source URL nor source_needed`);
 return p.length?p.join('; '):null;
}
export async function initTemplates(db:Queryable,{limit=200,concurrency=12,log=(e:Row)=>console.log('[templates]',JSON.stringify(e))}:{limit?:number;concurrency?:number;log?:(e:Row)=>void}={}):Promise<{done:number;failed:number;left:number}>{
 const {specVerdict,RICH_DEMAND,RICH_FIELDS,RICH_METRICS,MIN_FIELDS,MIN_METRICS}=await import('./completeness');
 const {effectiveType}=await import('@/app/entity-db/inherit');const {importClassSpecs}=await import('@/app/entity-db/class-specs');const {respond}=await import('@/app/llm');
 type Cand={type:string;label:string;description:string;parent:string|null;demand:number};
 // Pull: each worker takes the next eligible class (its parent's template done; highest demand first), so a level's
 // subclasses start as soon as their parent is finished; classes already meeting the standard are marked and skipped.
 const inFlight=new Set<string>();let taken=0;
 const next=async():Promise<Cand|null>=>{
  for(let guard=0;guard<50;guard++){
   const rows=(await db.query<Cand>(`select type, coalesce(label,type) label, left(coalesce(description,''),400) description, schema->>'extends' parent,
     coalesce((schema->>'demand')::int,30) demand from entity_types c where schema->>'kind'='class' and coalesce(schema->>'retiredInto','')='' and coalesce(schema->>'templateInitAt','')=''
     and (coalesce(schema->>'extends','thing')='thing' or exists (select 1 from entity_types p where p.type=c.schema->>'extends' and coalesce(p.schema->>'templateInitAt','')<>''))
     and not (type = any($1::text[])) order by coalesce((schema->>'demand')::int,30) desc, type limit 20`,[[...inFlight]])).rows;
   if(!rows.length)return null;
   for(const c of rows){if(inFlight.has(c.type))continue;inFlight.add(c.type);
    const v=await specVerdict(db,c.type).catch(()=>null);
    if(v&&!v.complete)return c;
    await db.query(`update entity_types set schema = schema || jsonb_build_object('templateInitAt',now()) where type=$1`,[c.type]);inFlight.delete(c.type);}
  }
  return null;
 };
 let done=0,failed=0;
 const one=async(c:Cand)=>{
  const eff=await effectiveType(db,c.type).catch(()=>null);const own=(await db.query<{schema:Row}>(`select schema from entity_types where type=$1`,[c.type])).rows[0]?.schema||{};
  const ownKeys=new Set([...((own.metrics||[]) as Row[]),...((own.attributes||[]) as Row[])].map(f=>String(f.key)));
  const allM=((eff?.schema?.metrics||[]) as Row[]),allA=((eff?.schema?.attributes||[]) as Row[]);
  const inherited=new Set([...allM,...allA].map(f=>String(f.key)).filter(k=>!ownKeys.has(k)));
  const inheritedCounts={metrics:allM.filter(f=>!ownKeys.has(String(f.key))).length,fields:[...allM,...allA].filter(f=>!ownKeys.has(String(f.key))).length};
  const rich=c.demand>=RICH_DEMAND;const need={fields:rich?RICH_FIELDS:MIN_FIELDS,metrics:rich?RICH_METRICS:MIN_METRICS};
  const current=[...((own.metrics||[]) as Row[]).map(f=>({key:f.key,kind:'metric',label:f.label,unit:f.unit})),...((own.attributes||[]) as Row[]).map(f=>({key:f.key,kind:'attribute',label:f.label}))];
  const textOf=(out:unknown)=>((out as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(o=>o.content||[]).map(x=>x.type==='output_text'?x.text||'':'').join('');
  // Two short steps instead of one long answer (a single 100-field answer with sources outruns the GPU's time limit):
  // the template first, then the sources of its fields in batches.
  const generate=async(feedback:string):Promise<Spec>=>{
   const t=JSON.parse(textOf(await respond({class:'agent',store:false,instructions:`You write the complete field template of one class of a public reference site of rankings and entity pages (template first, sources second). Step 1, WITHOUT regard to what data is easy to get: as the best domain expert writing the definitive reference on these entities (a statistical yearbook for places, a buyer's guide and spec sheet for products, the field's standard databases for people, organisations and works), list EVERYTHING such a reference shows about one member, every aspect (identity and codes, classification, status, dates; size and scale; specifications; performance, quality, results, awards; economy and price; people and organisation; place; popularity and reach, ratings per platform; reliability, safety, sustainability; the field's standard indices). Every field meaningful for this kind, shared by its members, wanted by readers, no duplicates or trivial variants, no restated inherited field (listed in the input), keep the class's current fields (same key) and add what is missing. Metrics are numeric and comparable (unit; order desc when higher is better, asc when lower is better, none for descriptive numbers such as years); attributes describe and filter (values for enums). snake_case keys. Write each field as ONE line "key|metric or attribute|unit|desc, asc or none|aspect" (e.g. "median_age|metric|years|none|demography"). Also: audience (who looks these up and why), ranking_criteria (keys readers rank by, most wanted first), 1–3 composites (an overall score; inputs with weights, negative when lower is better). The class needs at least ${need.fields} fields and ${need.metrics} measures counting the ${inheritedCounts.fields} inherited ones (${inheritedCounts.metrics} measures).`,
    input:JSON.stringify({class:c.type,label:c.label,definition:c.description,parent:c.parent,inherited:[...inherited].slice(0,400),current,...(feedback?{previous_attempt_rejected_because:feedback}:{})}),
    text:{format:{type:'json_schema',name:'class_template',schema:TEMPLATE_SCHEMA,strict:true}},max_output_tokens:12000} as never))) as Spec;
   const fields=((t.fields||[]) as unknown[]).map(l=>parseFieldLine(String(l))).filter((f):f is Row=>!!f).map(f=>({...f,label:String(f.key).replace(/_/g,' ').replace(/^./,x=>x.toUpperCase())}));
   const parts:Row[][]=[];for(let i=0;i<fields.length;i+=30)parts.push(fields.slice(i,i+30));
   // The sources of each batch in parallel, on the fast chain (the L40S nodes): short lookups, many at once.
   await Promise.all(parts.map(async part=>{
    try{
     const r=JSON.parse(textOf(await respond({class:'fast',store:false,instructions:'For each field of this class, name the best public sources that publish it (primary first, two where they exist): name, url, the exact field/table/column, and access (open | free key | login | paid | scrape-ok | robots-restricted). A field with no known source gets source_needed true and no sources. Keep each key exactly.',
      input:JSON.stringify({class:c.type,label:c.label,definition:c.description,fields:part.map(f=>({key:f.key,label:f.label,unit:f.unit}))}),
      text:{format:{type:'json_schema',name:'field_sources',schema:SOURCES_SCHEMA,strict:true}},max_output_tokens:8000} as never))) as {items:{key:string;sources:Row[];source_needed:boolean}[]};
     const by=new Map((r.items||[]).map(x=>[x.key,x]));
     for(const f of part){const x=by.get(String(f.key));f.sources=x?.sources||[];f.source_needed=x?!!x.source_needed||!(x.sources||[]).length:true;}
    }catch{for(const f of part){f.sources=[];f.source_needed=true;}}
   }));
   return {...t,fields};
  };
  let feedback='';
  for(let attempt=0;attempt<2;attempt++){
   let spec:Spec;
   try{spec=await generate(feedback);}
   catch{feedback='';if(attempt)break;continue;}
   const problem=templateProblem(spec,inherited,need,inheritedCounts);
   if(problem&&attempt===0){feedback=problem;continue;}
   const fields=spec.fields.filter(f=>KEY.test(String(f.key))&&!inherited.has(String(f.key)));
   const clean=(f:Row)=>{const {kind:_k,values,order,source_needed,...rest}=f;return {...rest,...(order&&order!=='none'?{order}:{}),...(Array.isArray(values)&&values.length?{values}:{}),...(source_needed?{source_needed:true}:{}),rankable:spec.ranking_criteria.includes(String(f.key))||undefined};};
   await importClassSpecs(db,{[c.type]:{metrics:fields.filter(f=>f.kind==='metric').map(clean),attributes:fields.filter(f=>f.kind!=='metric').map(clean),
    rankingCriteria:spec.ranking_criteria.filter(k=>KEY.test(k)),composites:spec.composites,notes:`Template written at initialization (audience: ${spec.audience.slice(0,300)}); sources named from the planner's knowledge — confirm each when collecting.`}},{dryRun:false});
   await db.query(`update entity_types set schema = schema || jsonb_build_object('templateInitAt',now(),'audience',$2::text) where type=$1`,[c.type,spec.audience.slice(0,500)]);
   if(problem){log({event:'short',type:c.type,problem});}
   done++;return;
  }
  failed++;log({event:'failed',type:c.type});
 };
 await Promise.all(Array.from({length:concurrency},async()=>{
  for(let idle=0;taken<limit&&idle<30;){
   const c=await next();
   if(!c){if(!inFlight.size)break;idle++;await new Promise(r=>setTimeout(r,20_000));continue;}// parents still in flight: their children follow
   idle=0;taken++;
   await one(c).catch(e=>{failed++;log({event:'error',type:c.type,error:String((e as Error).message).slice(0,200)});});
   // A class that failed both attempts is marked too, so its subclasses are not held back (the class_spec check retries it).
   await db.query(`update entity_types set schema = schema || jsonb_build_object('templateInitAt',now()) where type=$1 and coalesce(schema->>'templateInitAt','')=''`,[c.type]);
   inFlight.delete(c.type);
  }}));
 const left=Number((await db.query<{n:number}>(`select count(*)::int n from entity_types where schema->>'kind'='class' and coalesce(schema->>'retiredInto','')='' and coalesce(schema->>'templateInitAt','')=''`)).rows[0]?.n||0);
 return {done,failed,left};
}
// One run at a time across processes (a lock in platform_state, taken for at most 3 hours).
export async function initTemplatesLocked(db:Queryable,o:{limit?:number;concurrency?:number}={}):Promise<Row>{
 const r=await db.query(`insert into platform_state(key,value,updated_at) values ('templates.lock','{}'::jsonb,now())
   on conflict (key) do update set updated_at=now() where platform_state.updated_at < now()-interval '3 hours' returning key`);
 if(!r.rows.length)return {busy:true};
 try{return await initTemplates(db,o);}finally{await db.query(`delete from platform_state where key='templates.lock'`);}
}
