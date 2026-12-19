import type {Queryable} from '@/platform/db';
type Work={kind:string;pool:string;target:string;priority?:number;payload?:Record<string,unknown>;parentId?:string|null;requestedBy?:string;message?:number};
// This application's rules for where a piece of work goes first (installed into the platform's queue: app/application.ts).
// Returns the work to queue instead, or null to queue it as asked.
export async function redirectWork(db:Queryable,t:Work):Promise<Work|null>{
 const payload=t.payload||{};
 // Template first: a class is collected only once its template is complete; until then its collection becomes the
 // template work, and the collection follows it (class_spec → payload.then).
 if((t.kind==='class_members'||t.kind==='class_fields')&&!payload.auditIssues){
  const v=await import('./completeness').then(m=>m.specVerdict(db,t.target)).catch(()=>null);
  if(v&&!v.complete)return ({...t,kind:'class_spec',pool:'collector',payload:{...payload,then:t.kind,why:'template first: '+(v.problem||'').slice(0,300)}});
 }
 // Top down: a class's template builds on its parent's (it inherits those fields and adds its own), so the parent's
 // template is completed first; the child's work waits in the parent's task (payload.children) and follows it.
 if(t.kind==='class_spec'){
  const parent=(await db.query<{p:string|null;done:string|null}>(`select c.schema->>'extends' p, p.schema->>'templateInitAt' done from entity_types c left join entity_types p on p.type=c.schema->>'extends' where c.type=$1`,[t.target]).catch(()=>({rows:[]}))).rows[0];
  if(parent?.p&&parent.p!=='thing'&&!parent.done){
   const pv=await import('./completeness').then(m=>m.specVerdict(db,parent.p!)).catch(()=>null);
   if(pv&&!pv.complete)return ({...t,target:parent.p,payload:{why:'parent first: its subclass '+t.target+' waits for this template',children:[t.target]}});
  }
 }
 return null;
}
