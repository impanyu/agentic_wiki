import {getChatGPTUser} from '@/app/chatgpt-auth';
import {sameOrigin} from '@/db/store';
import {isAdmin} from '@/app/ops/admin';
import {answerAdmin} from '@/app/framework/admin-inbox';
import {entityDb} from '@/app/entity-db/client';
// An administrator answers (or closes) a message the manager put before them; the answer goes back to the manager.
export const dynamic='force-dynamic';
export async function POST(request:Request){
 if(!sameOrigin(request))return Response.json({error:'Invalid origin.'},{status:403});
 const user=await getChatGPTUser();if(!isAdmin(user))return Response.json({error:'Not allowed.'},{status:403});
 const b=await request.json().catch(()=>({})) as {id?:unknown;reply?:unknown};
 const id=String(b.id||'');if(!/^[0-9a-f-]{36}$/.test(id))return Response.json({error:'Give the message.'},{status:400});
 try{await answerAdmin(await entityDb(),id,{reply:String(b.reply||''),by:user!.displayName||'administrator'});}catch(e){return Response.json({error:(e as Error).message},{status:409});}
 return Response.json({ok:true});
}
