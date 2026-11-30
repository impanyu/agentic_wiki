// The Raw data layer's REST service (app/framework/sources-api.ts), at /api/raw/v1 and /api/sources/v1.
const json=(body:unknown,status=200,maxAge=300)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8',
 'access-control-allow-origin':'*','cache-control':status===200?`public, max-age=${maxAge}`:'no-store'}});
const hits=new Map<string,{at:number;n:number}>();
function limited(ip:string):boolean{const now=Date.now();const h=hits.get(ip);if(!h||now-h.at>60_000){hits.set(ip,{at:now,n:1});if(hits.size>20000)hits.clear();return false;}h.n++;return h.n>60;}
export async function GET(req:Request,{params}:{params:Promise<{path?:string[]}>}){
 const url=new URL(req.url);const ip=req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'local';
 if(limited(ip))return json({error:'Too many requests: at most 60 a minute.'},429);
 try{const {entityDb}=await import('@/app/entity-db/client');const {sourcesApi}=await import('@/app/framework/sources-api');
  const r=await sourcesApi(await entityDb(),(await params).path||[],url.searchParams);return json(r.body,r.status,r.maxAge);}
 catch(e){return json({error:(e as Error).message.slice(0,300)},500);}
}
export function OPTIONS(){return new Response(null,{headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS'}});}
