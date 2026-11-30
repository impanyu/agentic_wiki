import type {EntityDb} from '@/app/entity-db/client';
// The Sources layer as a product. Internal entry points (functions, for the Data layer's collectors and recipes):
// searchCatalog (source-catalog.ts), describeSource and sourceGet (app/sources/get.ts). External entry point (REST,
// /api/sources/v1): what the layer knows about the world's data — the catalog, each source's description and its
// health — but not fetching: getting data through us is internal only (we are not an open relay to other sites).
//   /api/sources/v1                                   this list
//   /api/sources/v1/catalog?what=unemployment rate&kind=country&country=FR
//   /api/sources/v1/sources/{source}                  a source: operations, parameters, formats, native fields
//   /api/sources/v1/health?host=data.worldbank.org     calls and successes, last 14 days
type Row=Record<string,unknown>;
export type Answer={status:number;body:unknown;maxAge?:number};
const at=()=>new Date().toISOString();
export async function sourcesApi(db:EntityDb,path:string[],q:URLSearchParams):Promise<Answer>{
 const [root,...rest]=path.map(s=>decodeURIComponent(s));
 if(!root)return {status:200,maxAge:3600,body:{version:'v1',layer:'sources',apis:[
  {path:'/api/sources/v1/catalog',means:'Search every ready source: connector operations, verified sources and statistics dataflows, ranked by match and recent health.',params:{what:'the fields wanted, comma-separated',kind:'the kind of thing',country:'a country it must cover',limit:'≤50'}},
  {path:'/api/sources/v1/sources/{source}',means:'One source: its operations with parameters, what it provides, its native fields with meanings and units.'},
  {path:'/api/sources/v1/health',means:'How a site\'s calls went over the last 14 days.',params:{host:'site'}}]}};
 if(root==='catalog'){const {searchCatalog}=await import('./source-catalog');
  const what=q.get('what')||q.get('q')||'';if(!what&&!q.get('kind'))return {status:400,body:{error:'Say what you want: what=…'}};
  const r=await searchCatalog(db,{what,kind:q.get('kind')||'',country:q.get('country')||''},Math.min(50,Number(q.get('limit'))||20));
  return {status:200,body:{shape:'records',data:r,count:r.length,provenance:{source:'catalog',operation:'search',retrievedAt:at()}}};}
 if(root==='sources'&&rest.length){const {describeSource}=await import('@/app/sources/get');const d=await describeSource(rest.join('/'),AbortSignal.timeout(30_000));
  if(!d.adapter&&!(d.operations||[]).length)return {status:404,body:{error:'No source '+rest.join('/')+'. Search the catalog.'}};
  return {status:200,maxAge:3600,body:{shape:'document',data:d,provenance:{source:'catalog',operation:'describe',retrievedAt:at()}}};}
 if(root==='health'){const host=(q.get('host')||'').toLowerCase().replace(/^https?:\/\//,'').replace(/^www\./,'').split('/')[0];if(!host)return {status:400,body:{error:'host=…'}};
  const r=(await db.query<Row>(`select day, calls, ok, denied, limited, failed, last_status, last_ok_at from source_health where host=$1 and day > current_date - 14 order by day desc`,[host])).rows;
  return {status:200,body:{shape:'records',data:r,count:r.length,host,provenance:{source:'health',operation:'health',retrievedAt:at()}}};}
 return {status:404,body:{error:'Unknown address. See /api/sources/v1.'}};
}
