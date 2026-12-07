// What the manager puts before the people who administer the site: requests sent to "admin" (the same messages the
// layers send each other; this queue has no agent, the admin page shows it). Only the manager may write to it (the
// platform checks the sender's layer); every other agent tells the manager, who decides what people must see.
// An administrator answers on the page: the message is closed, and the answer goes back to the manager as a request.
import type {EntityDb} from '@/app/entity-db/client';
import {ADMIN,send} from '@/app/jobs/store';
type Row=Record<string,unknown>;
export type Letter={id:string;about:string;from:string;title:string;detail:string;body:Row;at:string;answered?:{reply:string;by:string;at:string}};
const iso=(d:unknown)=>d instanceof Date?d.toISOString():String(d??'');
const letter=(r:Row):Letter=>{const p=(r.payload||{}) as Row;const {topic,about,chain,title,detail,...rest}=p;void topic;void chain;const res=(r.result||{}) as Row;
 return {id:String(r.id),about:String(about||''),from:String(r.requested_by||''),title:String(title||about||'A message from the manager'),detail:String(detail||''),body:rest,at:iso(r.created_at),
  ...(r.status==='done'?{answered:{reply:String(res.reply||''),by:String(res.by||''),at:iso(r.finished_at)}}:{})};};
export async function adminInbox(db:EntityDb):Promise<{open:Letter[];answered:Letter[]}>{
 const q=(status:string,order:string,limit:number)=>db.query<Row>(`select id, payload, result, status, requested_by, created_at, finished_at from work_tasks where pool=$1 and status=$2 order by ${order} limit ${limit}`,[ADMIN,status]);
 return {open:(await q('queued','priority desc, created_at',200)).rows.map(letter),answered:(await q('done','finished_at desc',30)).rows.map(letter)};
}
export async function adminInboxCount(db:EntityDb):Promise<number>{return Number((await db.query<{n:number}>(`select count(*)::int n from work_tasks where pool=$1 and status='queued'`,[ADMIN])).rows[0]?.n||0);}
// An administrator's answer: closes the message; what was said goes to the manager (a request in its queue).
export async function answerAdmin(db:EntityDb,id:string,a:{reply:string;by:string}):Promise<void>{
 const reply=a.reply.trim().slice(0,4000);
 const r=(await db.query<Row>(`update work_tasks set status='done', finished_at=now(), result=$3::jsonb where id=$1::uuid and pool=$2 and status='queued' returning id, payload`,[id,ADMIN,JSON.stringify({reply,by:a.by})])).rows[0];
 if(!r)throw new Error('This message is not waiting any more.');
 const p=(r.payload||{}) as Row;
 if(reply)await send(db,{topic:'request',to:'work',target:'admin-answer:'+id,from:'admin',priority:70,
  body:{what:'An administrator answered what you put before them. Act on the answer (or pass it to the layer it concerns).',you_wrote:{about:p.about||'',title:p.title||'',detail:String(p.detail||'').slice(0,1500)},answer:reply}});
}
