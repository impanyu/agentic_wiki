import {getActor} from '@/app/actor';
import {getPage,reply} from '@/db/store';
// A saved wiki article, as the reader may see it (public pages; read-only).
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){const actor=await getActor(request);const respond=(data:unknown,status=200)=>actor.finish(reply(data,status));try{
 const page=await getPage((await params).id,actor.userId);
 if(!page||page.kind==='resource')return respond({error:'This page is private or does not exist.'},404);
 return respond({page});
}catch(e){console.error('Page read failed',e instanceof Error?e.message:'unknown');return respond({error:'The answer database is temporarily unavailable.'},503);}}
