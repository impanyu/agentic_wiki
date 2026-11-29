import type {Queryable} from '@/app/entity-db/client';
// Sources layer: source profiles, made once by the platform and reused by every project (decoupled from any project's
// templates). Onboarding takes the sources the classes use most, fetches a real sample (rendering pages built by
// JavaScript), reads what the source holds in its own terms — its native fields with types and an example, the rows it
// returns, the format — and has a model describe it (fields' meaning and units, coverage, update frequency, terms) and
// record the fetching method. A source with no data, a block or a dead address is marked so; the health monitor sends
// changed sources back to onboarding. Collectors read profiles (source_profile) and map native fields to their
// template, instead of researching how to fetch.
type Row=Record<string,unknown>;
const SCHEMA={type:'object',additionalProperties:false,required:['name','coverage','updates','terms','fields'],properties:{
 name:{type:'string'},coverage:{type:'string'},updates:{type:'string'},terms:{type:'string'},
 fields:{type:'array',items:{type:'object',additionalProperties:false,required:['name','meaning','unit','type'],properties:{name:{type:'string'},meaning:{type:'string'},unit:{type:'string'},type:{type:'string'}}}}}};
const hostOf=(u:string)=>{try{return new URL(u).hostname.replace(/^www\./,'').toLowerCase();}catch{return '';}};

// The most used sources without a current profile: field sources named in class templates and the addresses rules
// fetch, by how many classes use them.
export async function onboardingCandidates(db:Queryable,limit:number):Promise<{url:string;classes:string[]}[]>{
 return (await db.query<{url:string;classes:string[]}>(`with s as (
   select s->>'url' url, et.type from entity_types et,
    lateral jsonb_array_elements(case when jsonb_typeof(et.schema->'metrics')='array' then et.schema->'metrics' else '[]'::jsonb end
     || case when jsonb_typeof(et.schema->'attributes')='array' then et.schema->'attributes' else '[]'::jsonb end) f,
    lateral jsonb_array_elements(case when jsonb_typeof(f->'sources')='array' then f->'sources' else '[]'::jsonb end) s
   where et.schema->>'kind'='class' and s->>'url' ~ '^https?://'
   union all
   select st->'args'->>'url', r.type from recipes r, lateral jsonb_array_elements(case when jsonb_typeof(r.steps)='array' then r.steps else '[]'::jsonb end) st
   where st->'args'->>'url' ~ '^https?://')
  select s.url, array_agg(distinct s.type) classes from s left join source_profiles p on p.url=s.url
  -- Each source is profiled once; a verified profile is checked again every 90 days, a failed one retried after 30 days,
  -- and a source the health monitor finds blocked or down is re-profiled at once (status changed).
  where p.url is null or p.status='changed' or (p.status='failed' and p.updated_at < now()-interval '30 days')
   or (p.status='verified' and p.verified_at < now()-interval '90 days')
  group by s.url order by count(distinct s.type) desc limit $1`,[limit])).rows;
}

export async function profileSource(db:Queryable,url:string,classes:string[]=[]):Promise<Row>{
 const host=hostOf(url);const signal=AbortSignal.timeout(90_000);
 let text='',type='',finalUrl=url,access='page';
 try{const {fetchText}=await import('@/app/data-tools/net');const r=await fetchText(url,signal,{anyType:true,maxBytes:8*1024*1024});text=r.text;type=r.type||'';finalUrl=String(r.url||url);}
 catch(e){await save(db,{url,host,status:'failed',error:String((e as Error).message).slice(0,500),classes});return {url,status:'failed'};}
 // Pages built by JavaScript are rendered (the same automatic rule as the data tools).
 if(/html/.test(type)){const {renderIfShell}=await import('@/app/data-tools/page-load');const r=await renderIfShell(finalUrl,text,signal).catch(()=>null);if(r){text=r.html;access='render';}}
 const {parseResponse}=await import('@/app/data-tools/fetch-data');
 let rows:Row[]=[],format='',tables:unknown[]=[];
 try{const p=await parseResponse(text,type,finalUrl,'auto','',0);rows=p.rows as Row[];format=p.format;tables=(p.tables||[]) as unknown[];
  if(format!=='html_table')access=/\.(csv|tsv|zip|gz|xlsx?|jsonl)(\?|$)/i.test(finalUrl)?'bulk':'api';}
 catch(e){await save(db,{url,host,status:'failed',error:String((e as Error).message).slice(0,500),classes,format:format||(/html/.test(type)?'html':'')});return {url,status:'failed'};}
 if(!rows.length){await save(db,{url,host,status:'failed',error:'no data rows found',classes,format,access});return {url,status:'failed'};}
 // Native fields: each column with its type and an example, from the rows actually returned.
 const cols=[...new Set(rows.slice(0,200).flatMap(r=>Object.keys(r)))].slice(0,120);
 const native=cols.map(c=>{const vals=rows.slice(0,200).map(r=>r[c]).filter(v=>v!==null&&v!==undefined&&v!=='');const num=vals.filter(v=>typeof v==='number'||/^-?[\d,.]+%?$/.test(String(v))).length;
  return {name:c,type:vals.length&&num>=0.8*vals.length?'number':'text',example:String(vals[0]??'').slice(0,80),filled:vals.length};});
 let desc:Row={};
 try{const {respond}=await import('@/app/llm');
  const out=await respond({class:'fast',store:false,instructions:'Describe this data source for a catalogue of sources: its name (publisher and dataset), what each column means and its unit (from the column names, examples and the page), what it covers (which entities, how many, which countries or years), how often it is updated, and its terms of use if visible. Keep each field\'s name exactly.',
   input:JSON.stringify({url:finalUrl,format,rows:rows.length,columns:native,sample:rows.slice(0,5),tables:tables.slice(0,6)}).slice(0,24000),
   text:{format:{type:'json_schema',name:'source_profile',schema:SCHEMA,strict:true}},max_output_tokens:4000} as never);
  const t=((out as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(o=>o.content||[]).map(x=>x.type==='output_text'?x.text||'':'').join('');
  desc=JSON.parse(t) as Row;}catch{desc={};}
 const meaning=new Map(((desc.fields||[]) as Row[]).map(f=>[String(f.name),f]));
 const fields=native.map(f=>({...f,meaning:String(meaning.get(f.name)?.meaning||''),unit:String(meaning.get(f.name)?.unit||'')}));
 await save(db,{url,host,status:'verified',classes,format,access,name:String(desc.name||host),coverage:String(desc.coverage||''),updates:String(desc.updates||''),terms:String(desc.terms||''),
  native_fields:fields,rows_seen:rows.length,sample:rows.slice(0,5),method:{tool:access==='render'?'extract_tables':format==='html_table'?'extract_tables':'fetch_data',url:finalUrl,format,...(access==='render'?{render:true}:{}),...(tables.length>1?{tables:tables.slice(0,10)}:{})}});
 return {url,status:'verified',rows:rows.length,fields:fields.length};
}
async function save(db:Queryable,p:Row){
 await db.query(`insert into source_profiles(url,host,name,access,format,method,native_fields,rows_seen,coverage,updates,terms,sample,classes,status,error,verified_at,updated_at)
   values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,case when $14='verified' then now() end,now())
   on conflict (url) do update set host=excluded.host, name=case when excluded.name<>'' then excluded.name else source_profiles.name end, access=excluded.access, format=excluded.format,
    method=excluded.method, native_fields=excluded.native_fields, rows_seen=excluded.rows_seen, coverage=excluded.coverage, updates=excluded.updates, terms=excluded.terms,
    sample=excluded.sample, classes=excluded.classes, status=excluded.status, error=excluded.error, verified_at=coalesce(excluded.verified_at,source_profiles.verified_at), updated_at=now()`,
  [p.url,p.host,p.name||'',p.access||'page',p.format||'',JSON.stringify(p.method||{}),JSON.stringify(p.native_fields||[]),Number(p.rows_seen||0),p.coverage||'',p.updates||'',p.terms||'',JSON.stringify(p.sample||[]),p.classes||[],p.status,p.error||'']);
}
// Hourly tick: only sources without a current profile (new ones, changed ones, the 90-day check), most used first,
// one request per site at a time.
export async function onboardSources(db:Queryable,{limit=Number(process.env.SOURCE_ONBOARD_PER_RUN||120),concurrency=8}:{limit?:number;concurrency?:number}={}):Promise<Row>{
 const cand=await onboardingCandidates(db,limit);let verified=0,failed=0,i=0;const busy=new Set<string>();
 await Promise.all(Array.from({length:concurrency},async()=>{
  while(i<cand.length){const c=cand[i++];const h=hostOf(c.url);if(busy.has(h)){if(cand.length>limit*3)break;cand.push(c);await new Promise(r=>setTimeout(r,500));continue;}busy.add(h);
   try{const r=await profileSource(db,c.url,c.classes);if(r.status==='verified')verified++;else failed++;}catch{failed++;}finally{busy.delete(h);}}
 }));
 return {candidates:cand.length,verified,failed};
}
// For collectors: the profiles of a source (by address or host) or of every source a class uses.
export async function sourceProfiles(db:Queryable,{source='',type=''}:{source?:string;type?:string}){
 const host=source?hostOf(/^https?:/i.test(source)?source:'https://'+source):'';
 const rows=(await db.query<Row>(`select url, name, access, format, method, native_fields, rows_seen, coverage, updates, terms, sample, status, error, verified_at from source_profiles
   where ($1::text<>'' and (url=$2 or host=$1)) or ($3::text<>'' and $3 = any(classes)) order by status='verified' desc, rows_seen desc limit 20`,[host,source,type])).rows;
 return {profiles:rows,note:rows.length?'A verified profile tells how to fetch the source (method) and what it holds in its own terms (native_fields with meaning and unit, a sample). Use the method as it is and map native fields to the class template (with unit conversion); do not research fetching again. A failed profile says why (blocked, no data, moved).':'No profile yet: the platform onboards the sources classes use most every hour; for a new source, fetch it once with the data tools and it will be profiled.'};
}
