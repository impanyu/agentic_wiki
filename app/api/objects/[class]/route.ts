// The exit for objects: what an outside user may read of the classes the presentation layer offers.
//   /api/objects/{class}            the objects the caller may read (where = JSON conditions, sort, limit, fields)
//   /api/objects/{class}?id=…       one object
// The caller is the signed-in user, or a guest. An object with no readers list is public; one with a list is given
// only to the users on it (app/objects/store.ts keeps the lists: derived data carries the narrowest of its sources).
// Only classes of the presentation layer are served here: the other layers are the platform's inside.
import {getActor} from '@/app/actor';
const LAYERS=['source','data','refine','present','audit','work'];
export async function GET(request:Request,{params}:{params:Promise<{class:string}>}){
 const actor=await getActor(request);
 const send=(body:unknown,status=200)=>actor.finish(new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store'}}));
 try{
  const name=(await params).class;const url=new URL(request.url);
  const o=await import('@/app/objects/store');const {entityDb}=await import('@/app/entity-db/client');const db=await entityDb();
  const k=await o.kindOf(db,name);
  if(!k||k.layer!=='present'||k.table||k.layerField)return send({error:'No such class.'},404);
  // A guest has an identity of its own that is on nobody's list: it reads what is public.
  const c={writes:[],sees:LAYERS,by:'user:'+actor.userId,user:actor.userId};
  const id=url.searchParams.get('id');
  if(id){const one=await o.get(db,c,{class:name,id});return one?send(one):send({error:'Not found.'},404);}
  let where:unknown;const w=url.searchParams.get('where');if(w){try{where=JSON.parse(w);}catch{return send({error:'where is a JSON object of conditions.'},400);}}
  const fields=url.searchParams.get('fields');
  return send(await o.list(db,c,{class:name,...(where?{where}:{}),...(url.searchParams.get('sort')?{sort:url.searchParams.get('sort')!}:{}),limit:Math.min(100,Math.max(1,Number(url.searchParams.get('limit'))||50)),...(fields?{fields:fields.split(',').map(s=>s.trim()).filter(Boolean)}:{})} as never));
 }catch(e){return send({error:String((e as Error).message)},400);}
}
