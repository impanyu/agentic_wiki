// The Presentation layer's data APIs (REST, versioned): an address is mapped to an API name and parameters and answered
// by the same door pages use inside the server (app/framework/api-call.ts). Every answer is the framework's envelope.
// Parameters, shared by the list endpoints:
//   fields=a,b   sort=-gdp (minus: descending)   limit=50   offset=0   period=2023
//   where[continent]=Asia   where[population][gt]=1000000   where[region]=Asia,Europe (any of)
//   q=words (keyword)   like=text or an entity name (meaning)   related=FC Barcelona&by=member_of
// Endpoints: /api/v1 (the list), classes, classes/{class}, classes/{class}/members, classes/{class}/subclasses,
// entities/{id}, entities/{id}/series/{measure}, rankings/{slug}, search?q=, and the project's own /api/v1/{name}/….
const json=(body:unknown,status=200,maxAge=300)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8',
 'access-control-allow-origin':'*','cache-control':status===200?`public, max-age=${maxAge}, s-maxage=${maxAge*6}`:'no-store'}});
const fail=(status:number,message:string)=>json({error:message},status);
// A per-address rate limit.
const hits=new Map<string,{at:number;n:number}>();
function limited(ip:string):boolean{const now=Date.now();const h=hits.get(ip);if(!h||now-h.at>60_000){hits.set(ip,{at:now,n:1});if(hits.size>20000)hits.clear();return false;}h.n++;return h.n>120;}

export async function GET(req:Request,{params}:{params:Promise<{path?:string[]}>}){
 const url=new URL(req.url);const path=(await params).path||[];
 const ip=req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'local';
 if(limited(ip))return fail(429,'Too many requests: at most 120 a minute.');
 try{const {publicRoute,callApi}=await import('@/app/framework/api-call');
  const r=await publicRoute(path,url.searchParams);if(!r)return fail(404,'Unknown endpoint. See /api/v1.');
  const a=await callApi(r.name,r.params);return json(a.body,a.status,a.maxAge);}
 catch(e){return fail(500,(e as Error).message.slice(0,300));}
}
export function OPTIONS(){return new Response(null,{headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS'}});}
