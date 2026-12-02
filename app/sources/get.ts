import type {AgentContext} from '@/app/components-registry/registry';
// The interface between the Raw data layer and the Data layer. A collector asks one thing — source, operation,
// parameters — and gets one shape back, whatever is behind the source (an API, a file, a page, a crawl, a statistics
// standard, an MCP server, a dedicated connector):
//   { datasetId, rowCount, columns:[{name,type,example,unit,meaning}], provenance:{source,adapter,operation,params,url,
//     retrievedAt}, complete, next? }
// The rows stay in the dataset (a handle, as every tool of the framework returns); the Data layer maps its columns to
// a template and writes them. Behind the interface, one adapter per protocol: it lists the source's operations and
// runs one of them. Keys, rate limits, retries, health records and the crawling rules live in the adapters' tools.
type Row=Record<string,unknown>;
export type Column={name:string;type:string;example?:unknown;unit?:string;meaning?:string;schema?:Schema};
// A structure description that can say anything (nested objects and lists), not only flat columns.
export type Schema={type:'string'|'number'|'integer'|'boolean'|'null'|'object'|'array'|'mixed';properties?:Record<string,Schema>;items?:Schema;example?:unknown;unit?:string;meaning?:string};
// The shape of what came back: records (objects, any nesting; a table is flat records), one document, a graph of
// relations, files (raw: PDF, images, spreadsheets, archives, geodata) or text.
export type Shape='records'|'document'|'graph'|'files'|'text';
// One JSON object for every source: the content itself in data when it is small (any JSON: records, a document, a
// text), a reference in ref when it is large or binary (a dataset of records, a stored file) with a sample in data.
export type SourceResult={shape:Shape;data?:unknown;ref?:{dataset?:string;file?:{key:string;mime:string;bytes:number;name?:string}};count?:number;
 schema?:Schema;columns?:Column[];provenance:{source:string;adapter:string;operation:string;params:Row;url?:string;retrievedAt:string};
 paging:{complete:boolean;next?:unknown};note?:string};
// The structure of any JSON value, merged over a sample (types widen to "mixed" when they disagree).
export function inferSchema(v:unknown,depth=0):Schema{
 if(v===null||v===undefined)return {type:'null'};
 if(Array.isArray(v)){const items=v.slice(0,50).map(x=>inferSchema(x,depth+1));return {type:'array',...(items.length?{items:items.reduce(mergeSchema)}:{})};}
 if(typeof v==='object'){if(depth>6)return {type:'object'};const o=v as Row;return {type:'object',properties:Object.fromEntries(Object.keys(o).slice(0,200).map(k=>[k,inferSchema(o[k],depth+1)]))};}
 if(typeof v==='number')return {type:Number.isInteger(v)?'integer':'number',example:v};
 if(typeof v==='boolean')return {type:'boolean',example:v};
 return {type:'string',example:String(v).slice(0,80)};
}
export function mergeSchema(a:Schema,b:Schema):Schema{
 if(a.type==='null')return b;if(b.type==='null')return a;
 if(a.type!==b.type)return (a.type==='integer'&&b.type==='number')||(a.type==='number'&&b.type==='integer')?{type:'number',example:a.example??b.example}:{type:'mixed'};
 if(a.type==='object'){const props={...(a.properties||{})};for(const [k,v] of Object.entries(b.properties||{}))props[k]=props[k]?mergeSchema(props[k],v):v;return {type:'object',properties:props};}
 if(a.type==='array')return {type:'array',...(a.items&&b.items?{items:mergeSchema(a.items,b.items)}:a.items||b.items?{items:(a.items||b.items)!}:{})};
 return a;
}
export type Operation={name:string;description:string;params:Row};
export type Described={source:string;name:string;adapter:string;operations:Operation[];provides?:unknown;native_fields?:unknown;status?:string;note?:string;[more:string]:unknown};

// Files are brought onto our servers: the Raw data layer downloads them into the platform's file store and hands back the
// stored file, never an outside address (the Data layer's next step works on what is here).
const MAX_FILE=200*1024*1024;
export async function downloadToStore(url:string,signal?:AbortSignal):Promise<{key:string;mime:string;bytes:number;name:string}>{
 const {fetchSource}=await import('@/app/url-content/fetch');
 const r=await fetchSource(new URL(url),signal||AbortSignal.timeout(300_000),{maxBytes:MAX_FILE,allowType:()=>true} as never) as unknown as {bytes:Uint8Array;type?:string;url?:string};
 const {env}=await import('@/server/runtime');const files=(env as unknown as {FILES?:{put(k:string,v:Uint8Array,o:unknown):Promise<unknown>}}).FILES;
 if(!files)throw Error('File storage is unavailable.');
 const name=decodeURIComponent(new URL(String(r.url||url)).pathname.split('/').pop()||'file').slice(0,200)||'file';
 const mime=String(r.type||'application/octet-stream');const key='sources/'+crypto.randomUUID()+'/'+name.replace(/[^\w.-]+/g,'_');
 await files.put(key,r.bytes,{httpMetadata:{contentType:mime}});
 // The file's record (system class "file"), with its checksum and origin.
 const sha256=Buffer.from(await crypto.subtle.digest('SHA-256',r.bytes as unknown as ArrayBuffer)).toString('hex');
 void import('@/app/framework/system-classes').then(m=>m.recordFile({key,name,mime,bytes:r.bytes.byteLength,sha256,sourceUrl:String(r.url||url)})).catch(()=>{});
 return {key,mime,bytes:r.bytes.byteLength,name};
}
const BINARY=/\.(pdf|zip|gz|tgz|7z|xlsx?|ods|docx?|pptx?|png|jpe?g|gif|webp|tiff?|geojson|shp|kmz?|parquet|sqlite|db)(\?|$)/i;
const PROTOCOL_TOOLS=new Set(['sdmx_data','ckan_search','socrata_query']);
const ADAPTER_OF:Record<string,string>={sdmx_data:'sdmx',ckan_search:'ckan',socrata_query:'socrata',fetch_data:'http',extract_tables:'page',browse_page:'page',crawl_pages:'crawl',extract_fields:'crawl',llm_extract:'crawl'};

// The source behind a name: a dedicated connector (a built-in source or an MCP server) or a profiled source of the
// catalogue (by its address, catalogue id or site).
async function resolve(source:string){
 // A studied source first: its spec is the whole contract (operations, parameters, returned fields).
 const {studiedSpec}=await import('@/app/raw/interface');const spec=await studiedSpec(source);
 if(spec)return {kind:'studied' as const,spec};
 const {PUBLIC_SOURCES}=await import('@/app/public-data/service');
 const c=PUBLIC_SOURCES.find(x=>x.id===source);
 if(c)return {kind:'connector' as const,connector:c};
 const {entityDb}=await import('@/app/entity-db/client');const db=await entityDb();
 const host=(()=>{try{return new URL(/^https?:/.test(source)?source:'https://'+source).hostname.replace(/^www\./,'');}catch{return '';}})();
 const p=(await db.query<Row>(`select url, name, access, format, method, native_fields, status, coverage, notes from source_profiles
   where url=$1 or catalog_id=$1 or ($2<>'' and host=$2) order by (url=$1) desc, (catalog_id=$1) desc, status='verified' desc, rows_seen desc limit 1`,[source,host])).rows[0];
 return p?{kind:'profile' as const,profile:p}:null;
}

const DOWNLOAD:Operation={name:'download',description:'Download one file of this source (its own site: a PDF, spreadsheet, archive, image, geodata) onto our servers; returns the stored file.',params:{url:{type:'string',description:'the file\'s address on the source\'s site'}}};
export async function describeSource(source:string,signal?:AbortSignal):Promise<Described>{
 const d=await describeSourceRaw(source,signal);return d.adapter&&d.adapter!=='connection'?{...d,operations:[...d.operations,DOWNLOAD]}:d;
}
async function describeSourceRaw(source:string,signal?:AbortSignal):Promise<Described>{
 const r=await resolve(source);
 if(!r)return {source,name:'',adapter:'',operations:[],note:'Unknown source: search the catalogue (source_catalog, raw_spec with query) or give a source address.'};
 if(r.kind==='studied'){const {describeStudied}=await import('@/app/raw/interface');return describeStudied(r.spec) as Described;}
 if(r.kind==='connector'){const c=r.connector as Row&{id:string;name:string;tools?:{name:string;description:string;args:Record<string,{json:unknown;optional?:boolean}>}[];mcp?:string};
  if(c.mcp){const {mcpToolsOf}=await import('@/app/public-data/service');const tools=await mcpToolsOf(c.id,signal).catch(()=>[] as {name:string;description?:string;inputSchema?:unknown}[]);
   return {source:c.id,name:c.name,adapter:'mcp',operations:tools.map(t=>({name:t.name,description:String(t.description||'').slice(0,400),params:(t.inputSchema||{}) as Row}))};}
  return {source:c.id,name:c.name,adapter:'connector',operations:(c.tools||[]).map(t=>({name:t.name,description:t.description.slice(0,400),params:Object.fromEntries(Object.entries(t.args).map(([k,a])=>[k,{...(a.json as Row),...(a.optional?{optional:true}:{})}]))}))};}
 const p=r.profile;const m=(p.method||{}) as Row;const spec=(m.tool_spec||{}) as Row;
 const adapter=ADAPTER_OF[String(m.tool||'fetch_data')]||'http';
 return {source:String(p.url),name:String(p.name||''),adapter,status:String(p.status),provides:spec.provides,native_fields:p.native_fields,
  operations:[{name:'get',description:'The source\'s data'+(spec.url_template?' selected by its parameters':' (its verified address)'),params:Object.fromEntries(((spec.params||[]) as Row[]).map(x=>[String(x.name),{type:'string',description:`${x.meaning}; values: ${x.values}; e.g. ${x.example}`}]))}]};
}

export async function sourceGet(a:{source:string;operation?:string;params?:Row;select?:string},ctx:AgentContext,signal?:AbortSignal):Promise<SourceResult>{
 const r=await resolve(a.source);if(!r)throw Error('Unknown source '+a.source+': search the catalogue (source_profile with q) or give a source address.');
 const params=a.params&&typeof a.params==='object'?a.params:{};const at=new Date().toISOString();
 // Every source offers "download": a file of that source (its site only) stored on our servers.
 const fileUrl=a.operation==='download'?String(params.url||''):(r.kind==='profile'&&BINARY.test(String(((r.profile.method||{}) as Row).url||r.profile.url))&&!a.operation?String(((r.profile.method||{}) as Row).url||r.profile.url):'');
 if(fileUrl){
  const home=r.kind==='profile'?String(r.profile.url):r.kind==='studied'?r.spec.homepage:'';
  if(r.kind==='studied'&&r.spec.via?.provider==='connector')throw Error('A private platform\'s files are read with its own operations.');const hostOf=(u:string)=>{try{return new URL(u).hostname.replace(/^www\./,'');}catch{return '';}};
  if(a.operation==='download'&&home&&hostOf(fileUrl).split('.').slice(-2).join('.')!==hostOf(home).split('.').slice(-2).join('.'))throw Error('download takes files of this source\'s own site ('+hostOf(home)+').');
  const f=await downloadToStore(fileUrl,signal);
  return {shape:'files',data:[f],ref:{file:f},count:1,provenance:{source:a.source,adapter:'file',operation:'download',params,url:fileUrl,retrievedAt:at},paging:{complete:true}};
 }
 let datasetId:string|null=null,rowCount=0,columns:Column[]=[],url:string|undefined,adapter='',data:unknown,note:string|undefined;
 const fromSummary=(d:Row)=>{const ds=(d.dataset||d) as Row;datasetId=(ds.datasetId as string)||null;rowCount=Number(ds.rowCount??d.rowCount??0);
  columns=((ds.columns||[]) as Row[]).map(c=>typeof c==='string'?{name:c,type:''}:{name:String(c.name),type:String(c.type||''),...(c.example!==undefined?{example:c.example}:{})});};
 if(r.kind==='studied'){
  const {callStudied,isPrivate}=await import('@/app/raw/interface');adapter=isPrivate(r.spec)?'connection':'studied';
  if(!a.operation)throw Error('Give the operation: '+r.spec.id+' offers '+Object.keys(r.spec.operations).join(', ')+' (source_describe or raw_spec for their parameters).');
  const {saveDataset,datasetScope}=await import('@/app/data-tools/datasets');
  const out=await callStudied(r.spec,a.operation,params,ctx,signal) as Row;
  if(out&&typeof out==='object'&&(out.dataset||out.datasetId))fromSummary(out);
  else{const rows=Array.isArray(out)?out:Array.isArray(out?.rows)?out.rows as unknown[]:null;
   if(rows&&rows.length){const d=await saveDataset(datasetScope(ctx),{title:r.spec.name+' '+a.operation,source:String(out?.source||r.spec.name),rows});fromSummary(d as unknown as Row);}
   else data=out;}
  // Columns described with what the spec says each returned field means (and its unit).
  const fields=new Map((r.spec.operations[a.operation]?.returns.fields||[]).map(f=>[f.name,f]));
  columns=columns.map(c=>{const f=fields.get(c.name);return f?{...c,meaning:f.means,...(f.unit?{unit:f.unit}:{})}:c;});
 }else if(r.kind==='connector'){
  const c=r.connector as Row&{id:string;mcp?:string};adapter=c.mcp?'mcp':'connector';
  if(!a.operation)throw Error('Give the operation: describe the source (source_describe) for its operations and their parameters.');
  // Parameters the operation does not take are an error, not silently dropped (they would widen the request).
  const op=(await describeSource(c.id,signal)).operations.find(o=>o.name===a.operation);
  if(!op)throw Error('Unknown operation '+a.operation+' of '+c.id+'; its operations: '+(await describeSource(c.id,signal)).operations.map(o=>o.name).join(', ')+'.');
  const allowed=Object.keys(((op.params as Row).properties as Row)||op.params||{});
  const unknown=Object.keys(params).filter(k=>allowed.length&&!allowed.includes(k));
  if(unknown.length)throw Error('Operation '+a.operation+' of '+c.id+' takes no parameter '+unknown.join(', ')+'; its parameters: '+allowed.join(', ')+'.');
  const {callPublicSource}=await import('@/app/public-data/service');const {saveDataset,datasetScope}=await import('@/app/data-tools/datasets');
  const out=await callPublicSource(c.id,a.operation,params,ctx,signal) as Row;
  if(out&&typeof out==='object'&&(out.dataset||out.datasetId))fromSummary(out);
  else{const rows=Array.isArray(out)?out:Array.isArray(out?.rows)?out.rows as unknown[]:null;
   if(rows&&rows.length){const d=await saveDataset(datasetScope(ctx),{title:String(c.id)+' '+a.operation,source:String(out?.source||c.id),rows});fromSummary(d as unknown as Row);}
   else data=out;}// a single document, a text or a message
 }else{
  const p=r.profile;const m={...((p.method||{}) as Row)};const tool=String(m.tool||'fetch_data');adapter=ADAPTER_OF[tool]||'http';
  if(p.status!=='verified')throw Error('The source '+a.source+' is not verified yet ('+p.status+'): the platform onboards it; meanwhile fetch it with fetch_data or extract_tables.');
  const spec=(m.tool_spec||{}) as {url_template?:string};
  if(Object.keys(params).length&&spec.url_template){const {fillTemplate}=await import('./profiles');m.url=fillTemplate(spec.url_template,params);}
  url=String(m.url||p.url);
  const {runDataTool}=await import('@/app/data-tools');
  // A protocol tool: the site is in the profile's arguments, the request's parameters choose the data.
  const args:Row=PROTOCOL_TOOLS.has(tool)?{...((m.args||{}) as Row),...params}:tool==='extract_tables'?{url,render:!!m.render}:{url,format:m.format||'auto',select:a.select||'',tableIndex:0,pages:1,nextPage:'',title:String(p.name||'')};
  const out=(await runDataTool(tool,Object.fromEntries(Object.entries(args).map(([k,v])=>[k,v&&typeof v==='object'?JSON.stringify(v):v])),ctx,signal)).data as Row;
  if(Array.isArray(out?.tables)&&!out.datasetId){const first=(out.tables as Row[]).find(t=>t.datasetId)||(out.tables as Row[])[0];if(first)fromSummary(first);note='The page has '+(out.tables as unknown[]).length+' tables; the first is returned (pick another with select).';}
  else fromSummary(out);
  // Meanings the adapter's tidy-up gave (a statistics flow's value column named after what it measures).
  if(Array.isArray(out?.columnMeanings)){const cm=new Map((out.columnMeanings as Row[]).map(c=>[String(c.name),c]));
   columns=columns.map(c=>{const k=cm.get(c.name);return k?{...c,meaning:String(k.meaning||''),...(k.unit?{unit:String(k.unit)}:{})}:c;});}
  // Columns described with what the profile knows (meaning, unit).
  const known=new Map(((p.native_fields||[]) as Row[]).map(f=>[String(f.name),f]));
  columns=columns.map(c=>{const k=known.get(c.name);return k?{...c,unit:String(k.unit||'')||c.unit,meaning:String(k.meaning||'')||c.meaning}:c;});
 }
 // The shape and structure of what came back.
 let shape:Shape='records';let schema:Schema|undefined;let document:unknown,text:string|undefined;
 if(datasetId){try{const {loadDataset,datasetScope}=await import('@/app/data-tools/datasets');const d=await loadDataset(datasetScope(ctx),datasetId);
   const rows=(d.rows as unknown[]).slice(0,200);schema=rows.map(r=>inferSchema(r)).reduce(mergeSchema,{type:'null'} as Schema);
   columns=columns.map(c=>{const sc=schema?.properties?.[c.name];return sc&&(sc.type==='object'||sc.type==='array')?{...c,type:sc.type,schema:sc}:c;});}catch{}}
 else if(typeof data==='string'){shape='text';text=data.slice(0,20000);}
 else if(data&&typeof data==='object'){
  const o=data as Row;const content=Array.isArray(o.content)?o.content as Row[]:null;// MCP results: content parts
  const txt=content?content.filter(x=>x.type==='text').map(x=>String(x.text||'')).join('\n'):'';
  if(content&&txt){try{document=JSON.parse(txt);shape='document';schema=inferSchema(document);}catch{shape='text';text=txt.slice(0,20000);}}
  else{shape='document';document=data;schema=inferSchema(data);}
 }
 const INLINE=25;let content:unknown=document!==undefined?document:text;
 if(datasetId){try{const {loadDataset,datasetScope}=await import('@/app/data-tools/datasets');const d=await loadDataset(datasetScope(ctx),datasetId);content=(d.rows as unknown[]).slice(0,INLINE);}catch{}}
 return {shape,...(content!==undefined?{data:content}:{}),...(datasetId?{ref:{dataset:datasetId}}:{}),...(datasetId?{count:rowCount}:{}),
  ...(schema?{schema}:{}),...(columns.length?{columns}:{}),
  provenance:{source:a.source,adapter,operation:a.operation||'get',params,...(url?{url}:{}),retrievedAt:at},paging:{complete:true},...(note?{note}:{})};
}
