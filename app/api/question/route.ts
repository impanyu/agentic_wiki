// The Presentation layer's question API: /api/question?q=largest lakes in Canada. The words are turned into an exact
// address of the Data layer's APIs and answered through it (app/framework/ask.ts); the answer carries that address.
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8',
 'access-control-allow-origin':'*','cache-control':status===200?'public, max-age=3600':'no-store'}});
// A model call per new question: at most 10 a minute per address.
const hits=new Map<string,{at:number;n:number}>();
function limited(ip:string):boolean{const now=Date.now();const h=hits.get(ip);if(!h||now-h.at>60_000){hits.set(ip,{at:now,n:1});if(hits.size>20000)hits.clear();return false;}h.n++;return h.n>10;}
export async function GET(req:Request){
 const url=new URL(req.url);const ip=req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'local';
 if(limited(ip))return json({error:'Too many questions: at most 10 a minute.'},429);
 try{const {ask}=await import('@/app/framework/ask');const r=await ask(String(url.searchParams.get('q')||'').slice(0,300),Math.min(100,Number(url.searchParams.get('limit'))||20));return json(r.body,r.status);}
 catch(e){return json({error:(e as Error).message.slice(0,300)},500);}
}
