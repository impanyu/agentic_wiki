// The Data layer's APIs over REST (versioned). The address is mapped to an API name and parameters and answered by the
// same door pages read through (app/framework/data-api.ts, which documents the address grammar):
//   /api/v1                          the APIs
//   /api/v1/data/{class path}        members (conditions and order in the query string)
//   /api/v1/data/{class path}/{member}[/{measure}]
//   /api/v1/schema[/{class path}]    templates and the class tree
//   /api/v1/search?q=                keyword        /api/v1/ask?q=   a question in words (an agent writes the query)
//   /api/v1/{name}/…                 the project's named queries
const json=(body:unknown,status=200,maxAge=300)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8',
 'access-control-allow-origin':'*','cache-control':status===200?`public, max-age=${maxAge}, s-maxage=${maxAge*6}`:'no-store'}});
const fail=(status:number,message:string)=>json({error:message},status);
// Per-address rate limits: raw APIs 120 a minute; ask (a model call) 10 a minute.
const hits=new Map<string,{at:number;n:number}>();
function limited(key:string,max:number):boolean{const now=Date.now();const h=hits.get(key);if(!h||now-h.at>60_000){hits.set(key,{at:now,n:1});if(hits.size>20000)hits.clear();return false;}h.n++;return h.n>max;}

export async function GET(req:Request,{params}:{params:Promise<{path?:string[]}>}){
 const url=new URL(req.url);const path=(await params).path||[];
 const ip=req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'local';
 if(limited(ip,120))return fail(429,'Too many requests: at most 120 a minute.');
 if(path[0]==='ask'&&limited('ask|'+ip,10))return fail(429,'Too many questions: at most 10 a minute.');
 try{const {routeAddress,dataApi}=await import('@/app/framework/data-api');
  const r=await routeAddress(path,url.searchParams);if('error' in r)return fail(404,r.error);
  const a=await dataApi(r.name,r.params);return json(a.body,a.status,a.maxAge);}
 catch(e){return fail(500,(e as Error).message.slice(0,300));}
}
export function OPTIONS(){return new Response(null,{headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS'}});}
