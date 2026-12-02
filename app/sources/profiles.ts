import type {Queryable} from '@/app/entity-db/client';
// Raw data layer: source profiles, made once by the platform and reused by every project (decoupled from any project's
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

// The platform's catalog: every source of the world directory (statistics offices, registries, datasets, catalogues,
// retailers, regulators), loaded once as pending profiles with what the directory knows (kind, topics, countries,
// notes); onboarding then profiles each from a real sample. Projects choose from the catalog; they do not build it.
export async function seedCatalog(db:Queryable):Promise<number>{
 const {default:dir}=await import('@/app/public-data/directory.json') as unknown as {default:Row[]};
 // Plus the systematic databases of every field: Wikidata's databases, the re3data registry of research data repositories
 // and the public-apis list, merged and deduplicated (directory-databases.json; rebuilt by the harvest scripts).
 const {default:dbs}=await import('@/app/public-data/directory-databases.json') as unknown as {default:Row[]};
 const all=[...(Array.isArray(dir)?dir:[]),...(Array.isArray(dbs)?dbs:[])];
 // Loaded once: the hourly run only seeds again when the directory grew.
 const have=Number((await db.query<{n:string}>(`select count(*) n from source_profiles where catalog_id is not null`)).rows[0]?.n||0);
 if(have>=all.length*0.98)return 0;
 let n=0;
 for(const e of all){const url=String(e.api||e.url||'');if(!/^https?:\/\//.test(url))continue;
  const r=await db.query(`insert into source_profiles(url,host,name,access,format,status,catalog_id,kind,topics,countries,notes) values ($1,$2,$3,$4,$5,'pending',$6,$7,$8,$9,$10)
    on conflict (url) do update set catalog_id=excluded.catalog_id, kind=excluded.kind, topics=excluded.topics, countries=excluded.countries, notes=excluded.notes,
     name=case when source_profiles.name='' then excluded.name else source_profiles.name end returning (xmax=0) inserted`,
   [url,hostOf(url),String(e.name||''),String(e.access||'page'),String(e.format||''),String(e.id||''),String(e.kind||''),
    (Array.isArray(e.topics)?e.topics:[]).map(String),(Array.isArray(e.countries)?e.countries:[]).map(String),String(e.notes||'').slice(0,2000)]);
  if((r.rows[0] as Row|undefined)?.inserted)n++;}
 return n;
}
// The most used sources without a current profile: field sources named in class templates and the addresses rules
// fetch, by how many classes use them.
export async function onboardingCandidates(db:Queryable,limit:number):Promise<{url:string;classes:string[]}[]>{
 // The catalog's own sources first (the platform's offer), then the sources the classes name.
 const cat=(await db.query<{url:string;classes:string[]}>(`select url, classes from source_profiles where catalog_id is not null and (status in ('pending','changed')
   or (status='failed' and updated_at < now()-interval '30 days') or (status='verified' and verified_at < now()-interval '90 days'))
   order by case kind when 'statistics' then 0 when 'registry' then 1 when 'dataset' then 2 when 'retail' then 3 else 4 end, url limit $1`,[limit])).rows;
 if(cat.length>=limit)return cat;
 return [...cat,...(await db.query<{url:string;classes:string[]}>(`with s as (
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
  group by s.url order by count(distinct s.type) desc limit $1`,[limit-cat.length])).rows];
}

export async function profileSource(db:Queryable,url:string,classes:string[]=[],depth=0,parent=''):Promise<Row>{
 const host=hostOf(url);const signal=AbortSignal.timeout(90_000);
 // A site the directory says speaks a data protocol is profiled as that protocol first (its listing, e.g. an SDMX
 // agency's dataflows, would otherwise be read as ordinary rows and lose its parameters).
 if(depth===0){const hint=(await db.query<{notes:string;format:string}>(`select notes, format from source_profiles where url=$1`,[url])).rows[0];
  const {knownSdmx}=await import('./protocols');
  if(knownSdmx(url)||hint&&/sdmx|ckan|socrata/i.test(hint.notes+' '+hint.format+' '+url)){const r=await profileProtocol(db,url,url,host,classes,signal).catch(()=>null);if(r)return r;}}
 let text='',type='',finalUrl=url,access='page';
 try{const {fetchText}=await import('@/app/data-tools/net');const r=await fetchText(url,signal,{anyType:true,maxBytes:8*1024*1024});text=r.text;type=r.type||'';finalUrl=String(r.url||url);}
 catch(e){if(depth===0)await save(db,{url,host,status:'failed',error:String((e as Error).message).slice(0,500),classes});return {url,status:'failed'};}
 // Pages built by JavaScript are rendered (the same automatic rule as the data tools).
 if(/html/.test(type)){const {renderIfShell}=await import('@/app/data-tools/page-load');const r=await renderIfShell(finalUrl,text,signal).catch(()=>null);if(r){text=r.html;access='render';}}
 const {parseResponse}=await import('@/app/data-tools/fetch-data');
 let rows:Row[]=[],format='',tables:unknown[]=[];
 try{const p=await parseResponse(text,type,finalUrl,'auto','',0);rows=p.rows as Row[];format=p.format;tables=(p.tables||[]) as unknown[];
  if(format!=='html_table')access=/\.(csv|tsv|zip|gz|xlsx?|jsonl)(\?|$)/i.test(finalUrl)?'bulk':'api';}
 catch(e){
  // A page with no data table (a portal, a documentation page) is explored for its data below; other errors fail.
  const msg=String((e as Error).message);
  if(!/No data tables were found|no data|not valid JSON/i.test(msg)||depth>0){if(depth===0)await save(db,{url,host,status:'failed',error:msg.slice(0,500),classes,format:format||(/html/.test(type)?'html':'')});return {url,status:'failed'};}
  rows=[];format=format||'html';}
 // An API's root or a portal's front page holds no data rows: find its data. The model reads the directory's notes and
 // the page's links and proposes concrete data addresses (an endpoint with its parameters, a download); each is fetched
 // and the first that returns rows becomes the profile's method.
 if(!rows.length&&depth<1){const r=await profileProtocol(db,finalUrl,url,host,classes,signal).catch(()=>null);if(r)return r;}
 if(!rows.length&&depth<1){
  const notes=(await db.query<{notes:string}>(`select notes from source_profiles where url=$1`,[url])).rows[0]?.notes||'';
  const links=[...new Set([...text.matchAll(/href="([^"#]+)"/g)].map(m=>{try{return new URL(m[1],finalUrl).href;}catch{return '';}}).filter(h=>/^https?:/.test(h)))].slice(0,120);
  let tries:string[]=[];
  try{const {respond}=await import('@/app/llm');
   const out=await respond({class:'fast',store:false,instructions:'This address of a public data source returned no data rows (an API root, a documentation or portal page). Propose up to 4 concrete public addresses that return actual data from this source with no login: a JSON/CSV/XML API endpoint with real parameters filled in (e.g. one indicator, one country, all items), or a bulk download, or a page with a data table. Prefer the directory notes and the page\'s own links. Only addresses of this source.',
    input:JSON.stringify({url:finalUrl,notes,links}).slice(0,20000),text:{format:{type:'json_schema',name:'data_addresses',schema:{type:'object',additionalProperties:false,required:['urls'],properties:{urls:{type:'array',items:{type:'string'}}}},strict:true}},max_output_tokens:1500} as never);
   const t=((out as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(o=>o.content||[]).map(x=>x.type==='output_text'?x.text||'':'').join('');
   tries=((JSON.parse(t) as {urls:string[]}).urls||[]).filter(u=>/^https?:\/\//.test(u)).slice(0,4);}catch{tries=[];}
  for(const u of tries){const r=await profileSource(db,u,classes,1,url).catch(()=>null);if(r?.status==='verified'){
    await save(db,{url,host,status:'verified',classes,format:String(r.format||''),access:String(r.access||'api'),name:String(r.name||host),native_fields:r.native_fields as Row[],rows_seen:Number(r.rows||0),
     sample:r.sample as Row[],coverage:String(r.coverage||''),updates:String(r.updates||''),terms:String(r.terms||''),method:{...(r.method as Row),entry:url,explored:true}});
    return {url,status:'verified',via:u};}}
 }
 if(!rows.length){if(depth===0)await save(db,{url,host,status:'failed',error:'no data rows found (no data address found from the page or the notes either)',classes,format,access});return {url,status:'failed'};}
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
 const profile={url,host,status:'verified',classes,format,access,name:String(desc.name||host),coverage:String(desc.coverage||''),updates:String(desc.updates||''),terms:String(desc.terms||''),
  native_fields:fields,rows_seen:rows.length,sample:rows.slice(0,5),method:{tool:access==='render'?'extract_tables':format==='html_table'?'extract_tables':'fetch_data',url:finalUrl,format,...(access==='render'?{render:true}:{}),...(tables.length>1?{tables:tables.slice(0,10)}:{})}};
 // The source as a tool: what it provides (datasets, indicators, entity kinds, main fields) and its address as a template
 // whose parameters (country, indicator, year, page …) select the data — checked: the example values must rebuild the
 // address that was just verified.
 const tool=await toolOf(finalUrl,url,rows,native,desc).catch(()=>null);
 if(tool)(profile.method as Row).tool_spec=tool;
 if(depth>0)return {...profile,rows:rows.length};// an explored address: its parent's profile takes it
 await save(db,profile);
 return {url,status:'verified',rows:rows.length,fields:fields.length};
}
export function fillTemplate(template:string,params:Record<string,unknown>):string{
 return template.replace(/\{([a-z_][a-z0-9_]*)\}/gi,(_,k:string)=>encodeURIComponent(String(params[k]??'')));
}
const TOOL_SCHEMA={type:'object',additionalProperties:false,required:['provides','url_template','params'],properties:{
 provides:{type:'array',items:{type:'string'}},url_template:{type:'string'},
 params:{type:'array',items:{type:'object',additionalProperties:false,required:['name','meaning','values','example'],properties:{name:{type:'string'},meaning:{type:'string'},values:{type:'string'},example:{type:'string'}}}}}};
async function toolOf(verified:string,entry:string,rows:Row[],native:Row[],desc:Row):Promise<Row|null>{
 const {respond}=await import('@/app/llm');
 const out=await respond({class:'fast',store:false,instructions:'Turn this verified data address into a reusable tool. (1) provides: what this source can provide — its datasets, indicators or tables, the kinds of entities it covers and its main fields (short items). (2) url_template: the verified address with each part that selects data (country or region code, indicator or dataset id, year or date, category, page, page size) replaced by {name}; keep everything else exactly. (3) params: each {name} with its meaning, the values it takes (codes, ranges, where to list them) and the example value used in the verified address. If nothing in the address selects data, return it unchanged with no params.',
  input:JSON.stringify({verified,entry,source:desc.name,coverage:desc.coverage,columns:native.slice(0,40),sample:rows.slice(0,3)}).slice(0,16000),
  text:{format:{type:'json_schema',name:'source_tool',schema:TOOL_SCHEMA,strict:true}},max_output_tokens:2500} as never);
 const t=((out as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(o=>o.content||[]).map(x=>x.type==='output_text'?x.text||'':'').join('');
 const spec=JSON.parse(t) as {provides:string[];url_template:string;params:{name:string;meaning:string;values:string;example:string}[]};
 // The example values must rebuild the verified address (else the template is not trusted; provides is kept).
 const rebuilt=fillTemplate(spec.url_template,Object.fromEntries(spec.params.map(p=>[p.name,p.example])));
 const norm=(u:string)=>{try{return decodeURIComponent(new URL(u).href);}catch{return u;}};
 const ok=norm(rebuilt)===norm(verified);
 return {provides:spec.provides.slice(0,40),...(ok?{url_template:spec.url_template,params:spec.params}:{params:[],note:'the address takes no checked parameters; use it as it is'})};
}
// A site that speaks a data protocol (SDMX, CKAN, Socrata) is profiled as that protocol: its offer is listed (for a
 // statistics agency, every dataflow) and the protocol tool fetches it with parameters.
async function profileProtocol(db:Queryable,finalUrl:string,url:string,host:string,classes:string[],signal:AbortSignal):Promise<Row|null>{
 {const {detectProtocol,sdmxFlows}=await import('./protocols');const pr=await detectProtocol(finalUrl,signal).catch(()=>null)||(finalUrl!==url?await detectProtocol(url,signal).catch(()=>null):null);
  if(pr){let provides:string[]=[],params:Row[]=[];const tool=pr.protocol==='sdmx'?'sdmx_data':pr.protocol==='ckan'?'ckan_search':'socrata_query';
   const args:Row=pr.protocol==='sdmx'?{endpoint:pr.endpoint}:pr.protocol==='ckan'?{portal:pr.endpoint}:{domain:pr.endpoint};
   if(pr.protocol==='sdmx'){const f=await sdmxFlows(pr.endpoint,signal).catch(()=>[]);provides=f.slice(0,300).map(x=>x.id+': '+x.name);
    params=[{name:'flow',meaning:'the dataflow (dataset) id',values:'one of provides (sdmx_flows lists them all)',example:f[0]?.id||''},{name:'key',meaning:'dimension filter',values:'"all" or dimension codes joined by "." (several with "+")',example:'all'},{name:'start',meaning:'first period',values:'a year or date',example:''},{name:'end',meaning:'last period',values:'a year or date',example:''}];}
   else if(pr.protocol==='ckan')params=[{name:'q',meaning:'words to search the portal\'s datasets',values:'any words',example:'population'},{name:'rows',meaning:'how many datasets',values:'1–100',example:'20'}];
   else params=[{name:'dataset',meaning:'the dataset id (4x4 code)',values:'from the portal\'s catalogue',example:''},{name:'where',meaning:'SoQL condition',values:'SoQL',example:''}];
   await save(db,{url,host,status:'verified',classes,format:pr.protocol,access:'api',name:host,rows_seen:pr.offers,coverage:pr.protocol==='sdmx'?pr.offers+' dataflows':pr.protocol==='ckan'?pr.offers+' datasets':'',
    method:{tool,args,protocol:pr.protocol,tool_spec:{provides,params}},native_fields:[],sample:[]});
   return {url,status:'verified',protocol:pr.protocol,offers:pr.offers};}
 }
 return null;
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
export async function onboardSources(db:Queryable,{limit=Number(process.env.SOURCE_ONBOARD_PER_RUN||200),concurrency=10}:{limit?:number;concurrency?:number}={}):Promise<Row>{
 const seeded=await seedCatalog(db).catch(()=>0);
 const cand=await onboardingCandidates(db,limit);let verified=0,failed=0,i=0;const busy=new Set<string>();
 await Promise.all(Array.from({length:concurrency},async()=>{
  while(i<cand.length){const c=cand[i++];const h=hostOf(c.url);if(busy.has(h)){if(cand.length>limit*3)break;cand.push(c);await new Promise(r=>setTimeout(r,500));continue;}busy.add(h);
   try{const r=await profileSource(db,c.url,c.classes);if(r.status==='verified')verified++;else failed++;}catch{failed++;}finally{busy.delete(h);}}
 }));
 return {seeded,candidates:cand.length,verified,failed};
}
// For collectors: the profiles of a source (by address or host) or of every source a class uses.
export async function sourceProfiles(db:Queryable,{source='',type='',q=''}:{source?:string;type?:string;q?:string}){
 // Search the catalog by subject, country or kind ("population China", "retail electronics", "registry companies").
 if(q.trim()&&!source&&!type){const words=q.toLowerCase().split(/\s+/).filter(w=>w.length>1).slice(0,6);
  const rows=(await db.query<Row>(`select url, name, kind, topics, countries, access, format, status, rows_seen, coverage, left(notes,300) notes from source_profiles
    where (select bool_and(lower(name||' '||coverage||' '||notes||' '||array_to_string(topics,' ')||' '||array_to_string(countries,' ')||' '||kind) like '%'||w||'%') from unnest($1::text[]) w)
    order by status='verified' desc, rows_seen desc limit 30`,[words])).rows;
  return {profiles:rows,note:'Catalog search: open a profile (source = its url) for its method and native fields.'};}
 const host=source?hostOf(/^https?:/i.test(source)?source:'https://'+source):'';
 const rows=(await db.query<Row>(`select url, name, access, format, method, native_fields, rows_seen, coverage, updates, terms, sample, status, error, verified_at from source_profiles
   where ($1::text<>'' and (url=$2 or host=$1)) or ($3::text<>'' and $3 = any(classes)) order by status='verified' desc, rows_seen desc limit 20`,[host,source,type])).rows;
 return {profiles:rows,note:rows.length?'A verified profile tells how to fetch the source (method) and what it holds in its own terms (native_fields with meaning and unit, a sample). Use the method as it is and map native fields to the class template (with unit conversion); do not research fetching again. A failed profile says why (blocked, no data, moved).':'No profile yet: the platform onboards the sources classes use most every hour; for a new source, fetch it once with the data tools and it will be profiled.'};
}
