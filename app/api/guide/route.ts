// The guide's answer to what a reader typed: /api/guide?q=…&locale=…. The search page shows its matches at once and
// asks here for the guide's answer (a model may take its time): the page that answers with its parameters, no page
// yet (the editors are asked), or a problem passed to the manager. The reader is the signed-in user or a guest: what
// they may read is decided by the platform, not here and not by the guide (app/framework/front.ts).
import {getActor} from '@/app/actor';
export async function GET(request:Request){
 const actor=await getActor(request);
 const send=(body:unknown,status=200)=>actor.finish(new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store'}}));
 try{
  const url=new URL(request.url);const q=String(url.searchParams.get('q')||'').trim().slice(0,200);const locale=String(url.searchParams.get('locale')||'en').slice(0,12);
  if(!q)return send({});
  const {entityDb}=await import('@/app/entity-db/client');const {searchPages}=await import('@/app/entity-db/pages');const db=await entityDb();
  // The candidates: pages matching by name and by meaning (a question in words rarely matches a name), and the pages
  // of what the words are about (the classes they name, the members they name).
  const {getEmbedder,setEmbedder}=await import('@/app/entity-db/embeddings');const {embedderLocal}=await import('@/app/llm');if(!getEmbedder())setEmbedder(t=>embedderLocal()(t));
  const e=getEmbedder();const embed=e?(t:string[])=>Promise.race([e(t),new Promise<number[][]>((_,no)=>setTimeout(()=>no(Error('embedding timed out')),10_000))]):null;
  const found=await searchPages(db,q,{embed}).catch(()=>({nodes:[],entities:[]}));
  const nodes=[...found.nodes],entities=found.entities;
  const {understand}=await import('@/app/framework/ask');const about=await understand(q).catch(()=>({classes:[],examples:[]}));
  for(const c of about.classes.slice(0,4)){const more=await searchPages(db,String(c.label||c.class||'')).catch(()=>({nodes:[],entities:[]}));
   for(const h of more.nodes.slice(0,4))if(!nodes.some(x=>x.href===h.href))nodes.push({...h,score:Math.max(1,h.score)});}
  const ip=request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'local';
  const turn=await (await import('@/app/framework/front')).receive(db,{text:q,locale,nodes,entities,ip,about,user:actor.signedIn?actor.userId:''});
  // The words of a page that is missing go to the editors' inbox (the search page does so itself when nothing matched).
  if(turn?.led_to==='none'&&nodes.length+entities.length>0)await (await import('@/app/teams/unserved')).recordUnserved(q,locale).catch(()=>'');
  return send(turn?{guide:turn}:{});
 }catch(e){console.warn('guide',(e as Error).message);return send({});}
}
