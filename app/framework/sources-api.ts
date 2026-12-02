import type {EntityDb} from '@/app/entity-db/client';
// The Raw data layer as a product. Internal entry points (functions, for the Data layer's collectors and recipes):
// searchCatalog (source-catalog.ts), describeSource and sourceGet (app/sources/get.ts). External entry point (REST,
// /api/raw/v1): what the layer knows about the world's data — the catalog, each source's description and its
// health — but not fetching: getting data through us is internal only (we are not an open relay to other sites).
//   /api/raw/v1                                   this list
//   /api/raw/v1/catalog?what=unemployment rate&kind=country&country=FR
//   /api/raw/v1/sources/{source}                  a source: operations, parameters, formats, native fields
//   /api/raw/v1/health?host=data.worldbank.org     calls and successes, last 14 days
type Row=Record<string,unknown>;
export type Answer={status:number;body:unknown;maxAge?:number};
const at=()=>new Date().toISOString();
export async function sourcesApi(db:EntityDb,path:string[],q:URLSearchParams):Promise<Answer>{
 const [root,...rest]=path.map(s=>decodeURIComponent(s));
 if(!root)return {status:200,maxAge:3600,body:{version:'v1',layer:'sources',apis:[
  {path:'/api/raw/v1/catalog',means:'Search every ready source: connector operations, verified sources and statistics dataflows, ranked by match and recent health.',params:{what:'the fields wanted, comma-separated',kind:'the kind of thing',country:'a country it must cover',limit:'≤50'}},
  {path:'/api/raw/v1/sources/{source}',means:'One source: its operations with parameters, what it provides, its native fields with meanings and units.'},
  {path:'/api/raw/v1/studied',means:'The studied sources (each one a parameterized interface), with a summary by kind and live-check state.',params:{q:'words in name, publisher or coverage',country:'ISO2 (or EU)',kind:'provider | portal | private',limit:'≤1000'}},
  {path:'/api/raw/v1/studied/{source}',means:'One studied source: publisher, first-hand or copy, terms, access, updates, coverage, each operation\'s parameters (meaning, type, allowed values, required) and returned fields (meaning, unit), examples, pitfalls, its live check and what the database holds from it.'},
  {path:'/api/raw/v1/health',means:'How a site\'s calls went over the last 14 days.',params:{host:'site'}}]}};
 if(root==='catalog'){const {searchCatalog}=await import('./source-catalog');
  const what=q.get('what')||q.get('q')||'';if(!what&&!q.get('kind'))return {status:400,body:{error:'Say what you want: what=…'}};
  const r=await searchCatalog(db,{what,kind:q.get('kind')||'',country:q.get('country')||''},Math.min(50,Number(q.get('limit'))||20));
  return {status:200,body:{shape:'records',data:r,count:r.length,provenance:{source:'catalog',operation:'search',retrievedAt:at()}}};}
 // A studied source: its full spec (operations, parameters, fields, examples, pitfalls) and its live check state.
 if(root==='studied'){const r=await import('@/app/raw/registry');
  if(!rest.length){const l=await r.listStudied(db,{query:q.get('q')||'',country:q.get('country')||'',kind:q.get('kind')||'',limit:Number(q.get('limit'))||1000});
   return {status:200,maxAge:600,body:{shape:'records',summary:l.summary,data:l.sources,count:l.sources.length,provenance:{source:'raw_sources',operation:'list',retrievedAt:at()}}};}
  const d=await r.rawSpec(db,rest.join('/'));if(!d||'error' in d)return {status:404,body:d};
  return {status:200,maxAge:600,body:{shape:'document',data:{...d,notes:undefined},provenance:{source:'raw_sources',operation:'spec',retrievedAt:at()}}};}
 if(root==='sources'&&rest.length){const {describeSource}=await import('@/app/sources/get');const d=await describeSource(rest.join('/'),AbortSignal.timeout(30_000));
  if(!d.adapter&&!(d.operations||[]).length)return {status:404,body:{error:'No source '+rest.join('/')+'. Search the catalog.'}};
  return {status:200,maxAge:3600,body:{shape:'document',data:d,provenance:{source:'catalog',operation:'describe',retrievedAt:at()}}};}
 if(root==='health'){const host=(q.get('host')||'').toLowerCase().replace(/^https?:\/\//,'').replace(/^www\./,'').split('/')[0];if(!host)return {status:400,body:{error:'host=…'}};
  const r=(await db.query<Row>(`select day, calls, ok, denied, limited, failed, last_status, last_ok_at from source_health where host=$1 and day > current_date - 14 order by day desc`,[host])).rows;
  return {status:200,body:{shape:'records',data:r,count:r.length,host,provenance:{source:'health',operation:'health',retrievedAt:at()}}};}
 return {status:404,body:{error:'Unknown address. See /api/raw/v1.'}};
}
