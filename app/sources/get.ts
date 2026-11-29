import type {AgentContext} from '@/app/components-registry/registry';
// The interface between the Sources layer and the Data layer. A collector asks one thing — source, operation,
// parameters — and gets one shape back, whatever is behind the source (an API, a file, a page, a crawl, a statistics
// standard, an MCP server, a dedicated connector):
//   { datasetId, rowCount, columns:[{name,type,example,unit,meaning}], provenance:{source,adapter,operation,params,url,
//     retrievedAt}, complete, next? }
// The rows stay in the dataset (a handle, as every tool of the framework returns); the Data layer maps its columns to
// a template and writes them. Behind the interface, one adapter per protocol: it lists the source's operations and
// runs one of them. Keys, rate limits, retries, health records and the crawling rules live in the adapters' tools.
type Row=Record<string,unknown>;
export type Column={name:string;type:string;example?:unknown;unit?:string;meaning?:string};
export type SourceResult={datasetId:string|null;rowCount:number;columns:Column[];provenance:{source:string;adapter:string;operation:string;params:Row;url?:string;retrievedAt:string};complete:boolean;next?:unknown;note?:string;data?:unknown};
export type Operation={name:string;description:string;params:Row};
export type Described={source:string;name:string;adapter:string;operations:Operation[];provides?:unknown;native_fields?:unknown;status?:string;note?:string};

const ADAPTER_OF:Record<string,string>={fetch_data:'http',extract_tables:'page',browse_page:'page',crawl_pages:'crawl',extract_fields:'crawl',llm_extract:'crawl'};

// The source behind a name: a dedicated connector (a built-in source or an MCP server) or a profiled source of the
// catalogue (by its address, catalogue id or site).
async function resolve(source:string){
 const {PUBLIC_SOURCES}=await import('@/app/public-data/service');
 const c=PUBLIC_SOURCES.find(x=>x.id===source);
 if(c)return {kind:'connector' as const,connector:c};
 const {entityDb}=await import('@/app/entity-db/client');const db=await entityDb();
 const host=(()=>{try{return new URL(/^https?:/.test(source)?source:'https://'+source).hostname.replace(/^www\./,'');}catch{return '';}})();
 const p=(await db.query<Row>(`select url, name, access, format, method, native_fields, status, coverage, notes from source_profiles
   where url=$1 or catalog_id=$1 or ($2<>'' and host=$2) order by (url=$1) desc, (catalog_id=$1) desc, status='verified' desc, rows_seen desc limit 1`,[source,host])).rows[0];
 return p?{kind:'profile' as const,profile:p}:null;
}

export async function describeSource(source:string,signal?:AbortSignal):Promise<Described>{
 const r=await resolve(source);
 if(!r)return {source,name:'',adapter:'',operations:[],note:'Unknown source: search the catalogue (source_profile with q) or give a source address.'};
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
 let datasetId:string|null=null,rowCount=0,columns:Column[]=[],url:string|undefined,adapter='',data:unknown,note:string|undefined;
 const fromSummary=(d:Row)=>{const ds=(d.dataset||d) as Row;datasetId=(ds.datasetId as string)||null;rowCount=Number(ds.rowCount??d.rowCount??0);
  columns=((ds.columns||[]) as Row[]).map(c=>typeof c==='string'?{name:c,type:''}:{name:String(c.name),type:String(c.type||''),...(c.example!==undefined?{example:c.example}:{})});};
 if(r.kind==='connector'){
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
   else data=out;}// a single record or a message: returned as it is
 }else{
  const p=r.profile;const m={...((p.method||{}) as Row)};const tool=String(m.tool||'fetch_data');adapter=ADAPTER_OF[tool]||'http';
  if(p.status!=='verified')throw Error('The source '+a.source+' is not verified yet ('+p.status+'): the platform onboards it; meanwhile fetch it with fetch_data or extract_tables.');
  const spec=(m.tool_spec||{}) as {url_template?:string};
  if(Object.keys(params).length&&spec.url_template){const {fillTemplate}=await import('./profiles');m.url=fillTemplate(spec.url_template,params);}
  url=String(m.url||p.url);
  const {runDataTool}=await import('@/app/data-tools');
  const args:Row=tool==='extract_tables'?{url,render:!!m.render}:{url,format:m.format||'auto',select:a.select||'',tableIndex:0,pages:1,nextPage:'',title:String(p.name||'')};
  const out=(await runDataTool(tool,Object.fromEntries(Object.entries(args).map(([k,v])=>[k,v&&typeof v==='object'?JSON.stringify(v):v])),ctx,signal)).data as Row;
  if(Array.isArray(out?.tables)&&!out.datasetId){const first=(out.tables as Row[]).find(t=>t.datasetId)||(out.tables as Row[])[0];if(first)fromSummary(first);note='The page has '+(out.tables as unknown[]).length+' tables; the first is returned (pick another with select).';}
  else fromSummary(out);
  // Columns described with what the profile knows (meaning, unit).
  const known=new Map(((p.native_fields||[]) as Row[]).map(f=>[String(f.name),f]));
  columns=columns.map(c=>{const k=known.get(c.name);return k?{...c,unit:String(k.unit||'')||undefined,meaning:String(k.meaning||'')||undefined}:c;});
 }
 return {datasetId,rowCount,columns,provenance:{source:a.source,adapter,operation:a.operation||'get',params,...(url?{url}:{}),retrievedAt:at},complete:true,...(note?{note}:{}),...(data!==undefined?{data}:{})};
}
