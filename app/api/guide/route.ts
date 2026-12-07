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
  const {nodes,entities}=await searchPages(db,q).catch(()=>({nodes:[],entities:[]}));
  const ip=request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'local';
  const turn=await (await import('@/app/framework/front')).receive(db,{text:q,locale,nodes,entities,ip,user:actor.signedIn?actor.userId:''});
  // The words of a page that is missing go to the editors' inbox (the search page does so itself when nothing matched).
  if(turn?.led_to==='none'&&nodes.length+entities.length>0)await (await import('@/app/teams/unserved')).recordUnserved(q,locale).catch(()=>'');
  return send(turn?{guide:turn}:{});
 }catch(e){console.warn('guide',(e as Error).message);return send({});}
}
