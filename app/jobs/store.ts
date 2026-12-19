import {authored,type Db as EntityDb,type Queryable} from '@/platform/db';
import {check,run,type RunResult,type Value} from '@/platform/language/interpreter';
import {callerFor,LAYERS,type Layer} from '@/platform/layers';import {installed,operationsFor} from '@/platform/application';
// Jobs: stored scripts with triggers. One runner and one dispatcher serve the platform's own programs
// (./builtin.ts) and the scripts agents write. Three ways a job starts:
//   {every:"15m"}        a timer (m, h, d)
//   {on:"data.changed"}  a message (its topic, or a prefix ending in ".*"); the run gets args.message
//   by hand              job.run / the admin interface, with any args
// A job has a queue like an agent has: a message it listens to, a timer that came due and a run by hand are each one
// piece of work (a row of work_tasks whose pool is the job's id), waiting, then running, then done or failed with the
// run's report as its result. Every run emits job.done or job.failed, which other jobs may be triggered by.
// A message trigger says how arriving messages merge in the job's queue:
//   merge "topic" (default)   same topic, any object → one message listing the objects, up to `max` (default 200):
//                             however many messages wait, the job runs once
//   merge "object"            same topic and same object → one message per object
//   merge "none"              never: every arrival is its own message
//   settle "30s"              deliver only this long after the last arrival, so a burst merges first
// A "<class>.changed" trigger may narrow what it hears: action (create, update or delete) and field (one that changed).
export type {Trigger} from '@/platform/application';import type {Trigger} from '@/platform/application';
const need=<T,>(v:T|undefined,what:string):T=>{if(!v)throw new Error('No application is installed that can '+what+'.');return v;};

export type Job={id:string;layer:Layer;title:string;description:string;script:string;triggers:Trigger[];status:'active'|'paused';owner:string;
 budget:Record<string,number>;lastRunAt:string|null;lastStatus:string|null;runningUntil:string|null;edited:boolean};
type Row=Record<string,unknown>;
const COLS=`id, layer, title, description, script, triggers, status, owner, budget, last_run_at, last_status, running_until,
 (default_script is not null and (script <> default_script or triggers <> default_triggers)) edited`;
const toJob=(r:Row):Job=>({id:String(r.id),layer:r.layer as Layer,title:String(r.title),description:String(r.description),script:String(r.script),triggers:(r.triggers as Trigger[])||[],
 status:r.status as 'active'|'paused',owner:String(r.owner),budget:(r.budget as Record<string,number>)||{},
 lastRunAt:r.last_run_at?new Date(r.last_run_at as string).toISOString():null,lastStatus:(r.last_status as string)??null,runningUntil:r.running_until?new Date(r.running_until as string).toISOString():null,edited:!!r.edited});

export const jobsOn=()=>process.env.JOBS!=='0';
export function everyMs(s:string|undefined):number{const m=/^(\d+(?:\.\d+)?)\s*(m|h|d)$/.exec(String(s||'').trim());return m?Number(m[1])*{m:60_000,h:3600_000,d:86400_000}[m[2] as 'm'|'h'|'d']:0;}
export function settleMs(v:string|undefined):number{const m=/^(\d+)\s*(s|m|h)$/.exec(String(v||'').trim());return m?Number(m[1])*{s:1000,m:60_000,h:3600_000}[m[2] as 's'|'m'|'h']:0;}
export function triggerProblems(triggers:unknown):string[]{
 if(!Array.isArray(triggers))return ['triggers must be a list, for example [{"every":"1h"}] or [{"on":"data.changed"}]; an empty list means by hand only.'];
 const out:string[]=[];
 for(const t of triggers as Trigger[]){
  if(!t||typeof t!=='object'||(!t.every&&!t.on)){out.push('Each trigger is {"every":"15m"} or {"on":"<a message topic>"}.');continue;}
  if(t.every&&everyMs(t.every)<60_000)out.push('"every" is a number and m, h or d, at least 1m: "'+t.every+'".');
  if(t.on&&!/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*(\.\*)?$/.test(t.on))out.push('"on" is a message topic such as city.changed or job.*: "'+t.on+'".');
  if(t.action!==undefined&&!['create','update','delete'].includes(t.action))out.push('"action" is create, update or delete.');
  if((t.action!==undefined||t.field!==undefined)&&!String(t.on||'').endsWith('.changed'))out.push('"action" and "field" narrow a "<class>.changed" trigger.');
  if(t.field!==undefined&&!/^[a-z][a-z0-9_]*$/.test(String(t.field)))out.push('"field" is the name of one field.');
  if(t.merge!==undefined&&!['object','topic','none'].includes(t.merge))out.push('"merge" is "object" (same topic and object), "topic" (same topic, any object) or "none".');
  if(t.max!==undefined&&!(Number.isInteger(t.max)&&t.max>=1&&t.max<=500))out.push('"max" is how many objects one merged message may list, 1 to 500.');
  if(t.settle!==undefined&&!(settleMs(t.settle)>0&&settleMs(t.settle)<=3600_000))out.push('"settle" is a wait such as "30s" or "5m", at most 1h: "'+t.settle+'".');
 }
 return out;
}

// ───────────── publishing ─────────────
// Publish a message: it is logged, and the router puts it into the queue of every job subscribed to its topic. All
// merging happens here, on arrival — the consumer only ever takes one finished message:
//   1. the router looks in the queue for a waiting message the new one can join (the subscription's merge rule: the whole
//      topic by default, so a job runs once for whatever waits; same topic and object; or never). If there is one, the new one joins it: its object is
//      added to `objects`, its content to `items`, the priority becomes the higher, `merged` counts the arrivals;
//   2. otherwise it waits as a new message;
//   3. a message being processed is never joined: what arrives meanwhile waits as a new message, so nothing is missed;
//   4. a topic-wide message that reached `max` objects is sealed, and the next arrival starts a new one;
//   5. a message is delivered only `settle` after its last arrival.
// The object of a message is its target (or the class, job or task it names).
const matches=(on:string,name:string)=>on.endsWith('.*')?name.startsWith(on.slice(0,-1)):on===name;
// restore and a yes/no field being set are updates.
const narrow=(t:Trigger,p:Row)=>(!t.action||t.action===(['create','delete'].includes(String(p.action))?String(p.action):'update'))&&(!t.field||(Array.isArray(p.fields)&&(p.fields as unknown[]).includes(t.field)));
// A message is what was sent, recorded once per sending: who sent it, its topic, the object it is about, its content.
// A task is what a recipient has to do about it; each task names the messages that caused it.
export async function record(db:{query:EntityDb['query']},m:{topic:string;about?:string;body?:Row;from?:string;priority?:number}):Promise<number>{
 return Number((await db.query<{id:string}>('insert into messages(topic,about,body,sender,priority) values ($1,$2,$3::jsonb,$4,$5) returning id',[m.topic,m.about||'',JSON.stringify(m.body||{}),m.from||'platform',m.priority??50])).rows[0].id);
}
export async function emit(db:Queryable,name:string,payload:Row={},priority=50,message?:number):Promise<void>{
 try{
  const object=String(payload.target??payload.class??payload.job??payload.task??'');
  const mid=message??await record(db,{topic:name,about:object,body:payload,from:String(payload.from||'platform'),priority});
  const subs=(await db.query<{id:string;triggers:Trigger[]}>(`select id, triggers from jobs where status='active' and triggers::text like '%"on"%'`)).rows;
  for(const j of subs){
   const t=j.triggers.find(t=>t.on&&matches(t.on,name)&&narrow(t,payload));if(!t)continue;
   // A job does not listen to its own results (it would start itself for ever).
   if((name==='job.done'||name==='job.failed')&&payload.job===j.id)continue;
   const merge=t.merge||'topic';const key=merge==='topic'?'*':merge==='none'?'#'+Date.now().toString(36)+Math.random().toString(36).slice(2,8):object;
   const r=(await db.query<{id:string;n:number}>(`insert into work_tasks(kind,pool,target,priority,payload,requested_by,messages)
    values ('message',$1,$2,$5,jsonb_build_object('topic',$7::text,'objects',jsonb_build_object($6::text,1),'merged',1,'last_at',now()),$3,jsonb_build_array($4::bigint))
    on conflict (pool, kind, target) where status='queued' do update set priority=greatest(work_tasks.priority,excluded.priority), messages=work_tasks.messages||excluded.messages,
     payload=work_tasks.payload||jsonb_build_object('merged',coalesce((work_tasks.payload->>'merged')::int,1)+1,'last_at',now(),
      'objects',jsonb_set(coalesce(work_tasks.payload->'objects','{}'::jsonb), array[$6::text], to_jsonb(coalesce((work_tasks.payload->'objects'->>$6::text)::int,0)+1)))
    returning id, (select count(*)::int from jsonb_object_keys(payload->'objects')) n`,[j.id,name+':'+key,String(payload.from||'message'),mid,priority,object,name])).rows[0];
   // Full: sealed under a key of its own (still waiting to be delivered); the next arrival starts a new message.
   if(merge==='topic'&&r&&r.n>=(t.max||200))await db.query(`update work_tasks set target=target||id::text where id=$1::uuid and status='queued'`,[r.id]);
  }
  // The agents that listen to it (objects of class "agent"): the message goes into each one's queue. An agent is not
  // woken by what it sent itself.
  const agents=(await db.query<{id:string}>(`select id from objects where kind='agent' and data->'listens' ? $1 and coalesce(data->>'status','active') <> 'paused'`,[name])).rows;
  if(agents.length){const enqueue=need((await installed()).hooks.enqueue,'queue work');
   for(const a of agents){if(String(payload.from||'').startsWith(a.id+':')||payload.queue===a.id)continue;
    await enqueue(db,{kind:'message',pool:a.id as 'keeper',target:name+(object?':'+object:''),priority,payload:{...payload,topic:name,about:object},requestedBy:String(payload.from||'message'),message:mid});}}
 }catch(e){console.error('[jobs] publish failed',name,(e as Error).message);}
}
type QueueRow={id:string;priority:number;attempts:number;created_at:string;payload:{topic?:string;objects?:Record<string,number>;merged?:number;last_at?:string}};
// The next message of a job's queue: the first settled waiting one (highest priority, oldest). Marked as being processed.
async function takeMessages(db:EntityDb,job:Job):Promise<QueueRow[]>{
 const on=job.triggers.filter(t=>t.on);if(!on.length)return [];
 // Messages a restart cut off go back to waiting (or are covered by what arrived since).
 await db.query(`update work_tasks r set status='cancelled', finished_at=now(), result='{"interrupted":true,"note":"cut off; what arrived since takes over"}'::jsonb
  where r.pool=$1 and r.kind='message' and r.status='running' and exists (select 1 from work_tasks w where w.pool=r.pool and w.kind=r.kind and w.target=r.target and w.status='queued')`,[job.id]);
 await db.query(`update work_tasks set status='queued', started_at=null where pool=$1 and kind='message' and status='running'`,[job.id]);
 const waiting=(await db.query<QueueRow>(`select id, priority, attempts, created_at, payload from work_tasks where pool=$1 and kind='message' and status='queued' order by priority desc, created_at limit 200`,[job.id])).rows;
 const now=Date.now();const first=waiting.find(m=>{const t=on.find(t=>matches(t.on!,String(m.payload?.topic||'')));return !!t&&now-new Date(m.payload?.last_at||m.created_at).getTime()>=settleMs(t.settle);});
 if(!first)return [];
 await db.query(`update work_tasks set status='running', started_at=now(), attempts=attempts+1 where id=$1::uuid`,[first.id]);
 return [first];
}
// The queue's one promise is that a message gets processed: it stays "running" until its run ends, so a run cut off
// by a restart is delivered again. When the run ends the message is done or failed and carries the run's report.
export async function jobQueue(db:EntityDb,id:string){
 return (await db.query(`select payload->>'topic' topic, coalesce(payload->'objects','{}'::jsonb) objects, status, coalesce((payload->>'merged')::int,1) merged, priority, created_at first_at, payload->>'last_at' last_at
  from work_tasks where pool=$1 and kind='message' and status in ('queued','running') order by (status='running') desc, priority desc, created_at limit 100`,[id])).rows;
}
// ───────────── messages ─────────────
// The one way anything asks for anything. A message has a topic; routing decides who gets it, the sender does not:
//   · a layer's agents share one queue (the work queue): a topic that is a kind of agent work goes to the queue of the
//     layer that does it, where exactly one agent takes it (leased, retried, acknowledged with a result);
//   · a job listening to the topic ({on: topic}) gets it in its own queue and runs once for it.
// A timer is the platform sending a message when the time comes; "by hand" is a person or an agent sending one. When
// an agent finishes, the result is a message too (task.done / task.failed), so the sender — or any job — can follow up.
// A message carries the chain that caused it; a chain longer than MAX_CHAIN is refused (a loop).
export const MAX_CHAIN=8;
export type Sent={topic:string;message?:number;queued:{agents?:string;task?:string;created?:boolean};jobs:boolean;refused?:string};
// The layer names and the agent queue of each.
export const QUEUES:Record<string,'keeper'|'collector'|'editor'|'reviewer'|'manager'>={io_in:'keeper',data:'collector',refine:'collector',io_out:'editor',audit:'reviewer',work:'manager',
 keeper:'keeper',collector:'collector',editor:'editor',reviewer:'reviewer',manager:'manager'};
// Two ways to send, one message either way:
//   · no receiver: the message is published; the router delivers a copy to every queue subscribed to its topic
//     (the agents of the layer that does that kind of work, every job listening) — one to many, by the subscriptions;
//   · {to: "io_out"}: the message goes to that layer's agents only.
// The queue of the site's administrators (people).
export const ADMIN='admin';
// How much may wait in one queue before the platform's own lesser messages are no longer added to it.
export const QUEUE_FULL=Number(process.env.QUEUE_FULL)||400;
// How long a message waits before it is taken out, unread (days): what the platform sent (found again by the next
// check if it is still true), what agents asked each other. What is before people never expires.
export const KEEP_DAYS={platform:7,request:14};
// Old messages nobody got to are taken out of the queues (marked expired, not deleted), and the manager is told
// once a day what expired where: an agent with too much to do, or messages nobody should send.
export async function expireMessages(db:EntityDb):Promise<{expired:number}>{
 const gone=(await db.query<{pool:string;requested_by:string;n:number}>(`with x as (update work_tasks set status='cancelled', finished_at=now(), result='{"expired":true,"note":"waited too long, never read"}'::jsonb
   where status='queued' and kind='message' and pool<>$1 and created_at < now() - (case when requested_by='platform' then $2::int else $3::int end) * interval '1 day' returning pool, requested_by)
  select pool, requested_by, count(*)::int n from x group by 1,2 order by 3 desc`,[ADMIN,KEEP_DAYS.platform,KEEP_DAYS.request])).rows;
 const expired=gone.reduce((a,g)=>a+g.n,0);
 if(expired)await send(db,{topic:'request',to:'work',target:'expired:'+new Date().toISOString().slice(0,10),from:'platform',priority:60,
  body:{what:'Messages waited past their time and were taken out of the queues unread ('+KEEP_DAYS.platform+' days for the platform\'s, '+KEEP_DAYS.request+' for requests between agents). Decide what it means: an agent that has too much to do (give it more workers, or less work), or messages that should not be sent.',expired:gone.slice(0,40)}}).catch(()=>null);
 return {expired};
}
export async function send(db:Queryable,m:{topic:string;to?:string;target?:string;body?:Row;priority?:number;from?:string;chain?:number;notWithinDays?:number;parent?:string|null}):Promise<Sent>{
 const topic=String(m.topic||'').trim();if(!/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/.test(topic))throw new Error('A message topic is lowercase words joined by dots or underscores, for example data.changed or class_fields.');
 const chain=Number(m.chain||0)+1;if(chain>MAX_CHAIN)return {topic,queued:{},jobs:false,refused:'this message is the '+chain+'th in a chain of messages causing each other (a loop?)'};
 const target=String(m.target||'');const body=m.body||{};const out:Sent={topic,queued:{},jobs:true};
 const kind=(await installed()).workKinds[topic];
 if(m.to){
  // to: a layer (its agent), one agent by its id, or the people who administer the site ("admin": a queue no agent
  // takes from; the admin page shows it and an administrator answers there). Only the manager writes to the people.
  const pool:string|undefined=String(m.to)===ADMIN?ADMIN:QUEUES[String(m.to)]||(await db.query<{id:string}>(`select id from objects where kind='agent' and id=$1`,[String(m.to)])).rows[0]?.id;
  if(!pool)throw new Error('to: a layer (io_in, data, refine, io_out, audit, work) or the id of an agent (agent.list({}) lists them).');
  if(pool!==ADMIN&&(await db.query(`select 1 from objects where kind='agent' and id=$1 and data->>'status'='paused'`,[pool])).rows.length)throw new Error('The agent "'+pool+'" is paused and takes no work: nothing was sent. Ask the manager (to: "work").');
  // A queue that is full takes no more of the platform's own lesser messages (the next check finds the problem again).
  if(pool!==ADMIN&&m.from==='platform'&&(m.priority??50)<60&&Number((await db.query<{n:number}>(`select count(*)::int n from work_tasks where pool=$1 and status='queued'`,[pool])).rows[0]?.n||0)>=QUEUE_FULL)
   return {topic,queued:{},jobs:false,refused:'the queue of "'+pool+'" is full ('+QUEUE_FULL+' waiting)'};
  if(pool===ADMIN){const short=['title','tried','cannot','needed'].filter(k=>String(body[k]??'').trim().length<(k==='title'?8:20));
   if(short.length)throw new Error('People are the last resort: settle it yourself or with the layer it belongs to. What does go to the administrators says, in body: title (the matter in one line), tried (what you and the other agents did about it), cannot (why no agent can do the rest), needed (the one thing a person must do: a key, a payment, an account, a legal decision, a fault of the platform itself). Missing or too short: '+short.join(', ')+'.');}
  const enqueue=need((await installed()).hooks.enqueue,'queue work');const own=kind&&kind.pool===pool;
  const message=await record(db,{topic,about:target,body,from:m.from||'message',priority:m.priority});
  const r=await enqueue(db,own?{kind:topic,pool,target,priority:m.priority,payload:{...body,chain},requestedBy:m.from||'message',message}
   :{kind:'message',pool,target:topic+(target?':'+target:''),priority:m.priority,payload:{...body,topic,about:target,chain},requestedBy:m.from||'message',message});
  // The people are told of a new message through the configured channels (they are not watching the page).
  if(pool===ADMIN&&r.created){const {notifyAdmins}=(await installed()).hooks;await notifyAdmins?.({from:m.from||'manager',about:target,title:String(body.title||target||'A message from the manager'),detail:String(body.detail||JSON.stringify(body)).slice(0,4000),severity:String(body.severity||'major')});}
  return {topic,message,queued:{agents:pool,task:r.id,created:r.created},jobs:false};
 }
 if(kind&&m.notWithinDays&&(await db.query(`select 1 from work_tasks where kind=$1 and target=$2 and created_at > now() - $3::float8 * interval '1 day' limit 1`,[topic,target,m.notWithinDays])).rows.length)return {topic,queued:{},jobs:false,refused:'already sent within the last '+m.notWithinDays+' days'};
 const message=await record(db,{topic,about:target,body,from:m.from||'message',priority:m.priority});out.message=message;
 if(kind){
  const enqueue=need((await installed()).hooks.enqueue,'queue work');
  const r=await enqueue(db,{kind:topic,pool:kind.pool,target,priority:m.priority,payload:{...body,chain},requestedBy:m.from||'message',parentId:m.parent,message});
  out.queued={agents:kind.pool,task:r.id,created:r.created};
 }
 await emit(db,topic,{...body,target,from:m.from||'',chain},m.priority??50,message);
 return out;
}

// ───────────── reading and writing jobs ─────────────
export async function getJob(db:EntityDb,id:string):Promise<Job|null>{const r=(await db.query(`select ${COLS} from jobs where id=$1`,[id])).rows[0];return r?toJob(r):null;}
export async function listJobs(db:EntityDb,{layer}:{layer?:string}={}):Promise<Job[]>{return (await db.query(`select ${COLS} from jobs where ($1::text is null or layer=$1) order by layer, id`,[layer||null])).rows.map(toJob);}
// The runs of a job, newest first: the pieces of work of its queue that were started.
export async function jobRuns(db:EntityDb,id:string,limit=5){
 return (await db.query(`select id, case when kind in ('timer','manual') then kind else 'message' end "trigger", payload - 'items' trigger_detail,
   case status when 'done' then 'ok' when 'cancelled' then 'interrupted' when 'failed' then (case when result->>'stopped' is not null then 'stopped' else 'failed' end) else status end status,
   result report, started_at, finished_at from work_tasks where pool=$1 and started_at is not null and status<>'queued' order by started_at desc limit $2`,[id,Math.min(50,limit)])).rows;
}
// Save a job (new, or a change to an existing one). The script is checked before it is stored: it must parse and may
// call only the tools of its layer and the layers below. {restore:true} puts a built-in job back to its default.
export async function setJob(db:EntityDb,input:{id:string;layer?:string;title?:string;description?:string;script?:string;triggers?:unknown;status?:string;budget?:Record<string,number>;restore?:boolean;by:string}):Promise<{ok:boolean;problems?:string[];job?:Job}>{
 const cur=await getJob(db,input.id);
 if(!/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/.test(input.id))return {ok:false,problems:['A job id is its layer and a name, for example data.population_update.']};
 if(input.restore){
  if(!cur)return {ok:false,problems:['No such job.']};
  await db.query(`update jobs set script=default_script, triggers=default_triggers, status='active', updated_by=$2, updated_at=now() where id=$1 and default_script is not null`,[input.id,input.by]);
  return {ok:true,job:(await getJob(db,input.id))!};
 }
 const layer=(cur?.layer||input.layer||input.id.split('.')[0]) as Layer;
 if(!LAYERS.includes(layer))return {ok:false,problems:['layer is one of '+LAYERS.join(', ')+'.']};
 const script=input.script??cur?.script;if(!script)return {ok:false,problems:['A new job needs a script.']};
 const problems:string[]=[];
 const c=check(script,await (await import('@/app/objects/store')).scriptTools(db,layer));if(!c.ok)problems.push(...c.problems);
 for(const j of c.jobs)if(!await getJob(db,j))problems.push('run("'+j+'"): no such job.');
 const triggers=input.triggers??cur?.triggers??[];problems.push(...triggerProblems(triggers));
 if(input.status&&!['active','paused'].includes(input.status))problems.push('status is active or paused.');
 if(problems.length)return {ok:false,problems};
 await db.query(`insert into jobs(id,layer,title,description,script,triggers,status,owner,budget,updated_by)
  values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9::jsonb,$8)
  on conflict (id) do update set title=excluded.title, description=excluded.description, script=excluded.script, triggers=excluded.triggers, status=excluded.status,
   budget=excluded.budget, updated_by=excluded.updated_by, updated_at=now()`,
  [input.id,layer,input.title??cur?.title??'',input.description??cur?.description??'',script,JSON.stringify(triggers),input.status??cur?.status??'active',cur?input.by:input.by,JSON.stringify(input.budget??cur?.budget??{})]);
 if(cur)await db.query('update jobs set owner=$2 where id=$1',[input.id,cur.owner]);
 return {ok:true,job:(await getJob(db,input.id))!};
}
// The platform's own jobs, written to the table at start. A job someone changed keeps the change (its default is
// stored beside it and can be restored); an untouched one follows the code.
const AGENTS:[string,string[],string][]=[['guide',['io_out'],'Receives what readers type: leads them to the page that answers it (with the parameters its page class declares), asks the editors for a page that is missing, passes a reported problem to the manager. It answers readers while they wait; it has no queue.'],['keeper',['io_in'],'Keeps the sources: studies them, repairs them, watches their health.'],['collector',['data','refine'],'Collects and refines the data of each class.'],
 ['editor',['io_out'],'Builds and maintains what readers see.'],['reviewer',['audit'],'Checks the data and the pages and says what is wrong.'],['manager',['work'],'Plans the work and settles disputes.']];
const LAYER_ROWS:[string,string,string][]=[['io_in','The way in of the I/O layer: what comes from outside — the studied sources and their operations, files, what people and programs send. It is stored in the data layer; nothing goes from here straight to the way out.','its own layer'],['data','The classes and their objects, collected from the sources.','its own layer'],
 ['refine','What is worked out from the data: measures, indexes, cleaned and merged data.','its own layer'],['io_out','The way out of the I/O layer: what people, programs and agents outside are given — pages, APIs, answers, the query service. It shows what the data layer holds.','its own layer'],
 ['audit','Checks the other layers and says what is wrong; fills in its own yes/no fields on their objects.','its own layer, and its yes/no fields on other layers\' objects'],['work','The manager: agents, jobs, classes and the order of work.','every layer']];
export async function syncBuiltins(db:EntityDb):Promise<{jobs:number;problems:string[]}>{
 const problems:string[]=[];const app=await installed(),BUILTIN=app.jobs;
 for(const b of BUILTIN){
  const c=check(b.script,operationsFor(app,b.layer));const tp=triggerProblems(b.triggers); // built-in jobs call the platform's operations only
  if(!c.ok||tp.length){problems.push(b.id+': '+[...c.problems,...tp].join(' '));continue;}
  await db.query(`insert into jobs(id,layer,title,description,script,default_script,triggers,default_triggers,owner,budget)
   values ($1,$2,$3,$4,$5,$5,$6::jsonb,$6::jsonb,$8,$7::jsonb)
   on conflict (id) do update set layer=excluded.layer, title=excluded.title, description=excluded.description, budget=excluded.budget,
    script=case when jobs.default_script is null or jobs.script=jobs.default_script then excluded.script else jobs.script end,
    triggers=case when jobs.default_triggers is null or jobs.triggers=jobs.default_triggers then excluded.triggers else jobs.triggers end,
    default_script=excluded.default_script, default_triggers=excluded.default_triggers, owner=excluded.owner`,
   [b.id,b.layer,b.title,b.description||'',b.script,JSON.stringify(b.triggers),JSON.stringify(b.budget||{maxMs:2*3600_000}),b.project?'project':'platform']);
 }
 await db.query(`delete from jobs where owner in ('platform','project') and not (id = any($1::text[]))`,[BUILTIN.map(b=>b.id)]);
 // The agents the platform runs, as objects of class "agent" (the manager changes what they listen to).
 for(const [id,works_in,does] of AGENTS)await db.query(`insert into objects(kind,id,data,created_by,updated_by) values ('agent',$1,$2::jsonb,'platform','platform') on conflict (kind,id) do nothing`,[id,JSON.stringify({works_in,does,listens:[],status:'active'})]);
 // The layers, as objects of class "layer".
 for(const [id,does,writes] of LAYER_ROWS)await db.query(`insert into objects(kind,id,data,created_by,updated_by) values ('layer',$1,$2::jsonb,'platform','platform') on conflict (kind,id) do update set data=excluded.data`,[id,JSON.stringify({does,writes,agent:QUEUES[id]})]);
 if(problems.length)console.error('[jobs] built-in jobs with problems:',problems.join(' | '));
 return {jobs:BUILTIN.length-problems.length,problems};
}

// ───────────── running ─────────────
const active=new Set<string>();
const clean=(v:unknown):Value=>v===undefined?null:JSON.parse(JSON.stringify(v??null)) as Value;
// Run a job now and store its report. Returns the report (and null when the job is already running).
export async function runJob(db:EntityDb,job:Job,o:{trigger:'timer'|'message'|'manual';detail?:Row;args?:Value;by?:string;task?:string}):Promise<(RunResult&{runId:string})|null>{
 const got=(await db.query(`update jobs set running_until=now()+interval '10 minutes', last_run_at=now() where id=$1 and (running_until is null or running_until < now()) returning id`,[job.id])).rows[0];
 if(!got){active.delete(job.id);return null;}
 active.add(job.id);
 // A run cut off by a restart is closed as interrupted (its lease ran out).
 await db.query(`update work_tasks set status='cancelled', finished_at=now(), result='{"interrupted":true}'::jsonb where pool=$1 and kind in ('timer','manual') and status='running'`,[job.id]);
 // The run is a piece of work of the job's queue: the message that was taken, or one made now for a timer or a run by hand.
 const runId=o.task||String((await db.query(`insert into work_tasks(kind,pool,target,status,payload,requested_by,started_at,attempts,messages) values ($2,$1,'','running',$3::jsonb,$4,now(),1,jsonb_build_array($5::bigint)) returning id`,
  [job.id,o.trigger,JSON.stringify({...(o.detail||{}),...(o.by?{by:o.by}:{})}),o.by||o.trigger,await record(db,{topic:o.trigger,about:job.id,body:(o.detail||{}) as Row,from:o.by||'platform'})])).rows[0].id);
 const lease=setInterval(()=>{void db.query(`update jobs set running_until=now()+interval '10 minutes' where id=$1`,[job.id]).catch(()=>{});},120_000);
 const {callTool,scriptTools,methodParams}=await import('@/app/objects/store');const tools=await scriptTools(db,job.layer);
 // One caller for the whole run: it remembers what the run has read, which bounds who may read what it writes.
 const caller={...callerFor(job.layer,'job:'+job.id),seen:{readers:null},task:runId};
 let report:RunResult;
 try{
  report=await authored({task:runId,by:'job:'+job.id},()=>run(job.script,{tools,
   call:async(tool,args)=>clean(await callTool(db,caller,tool,(args&&typeof args==='object'&&!Array.isArray(args)?args:{}) as Record<string,unknown>)),
   job:async id=>(await getJob(db,id))?.script??null,params:tool=>methodParams(db,tool)},
   {args:o.args??null,budget:job.budget}));
 }catch(e){report={ok:false,error:{line:0,message:String((e as Error).message)},calls:0,steps:0,ms:0,log:[],prints:[]};}
 finally{clearInterval(lease);active.delete(job.id);}
 const status=report.ok?'ok':report.stopped?'stopped':'failed';
 const stored={...report,log:report.log.slice(-200),prints:report.prints.slice(-100)};
 await db.query(`update work_tasks set status=$2, result=$3::jsonb, finished_at=now() where id=$1::uuid`,[runId,report.ok?'done':'failed',JSON.stringify(stored)]);
 await db.query(`update jobs set running_until=null, last_status=$2 where id=$1`,[job.id,status]);
 await emit(db,report.ok?'job.done':'job.failed',{job:job.id,layer:job.layer,status,run:runId});
 // What is still waiting in its queue does not wait for the next heartbeat.
 if(o.task)setTimeout(()=>{void dispatch(db).catch(()=>{});},0);
 if(!report.ok)await reportFailure(db,job,status,report,runId).catch(e=>console.error('[jobs] report failed',(e as Error).message));
 else if(job.lastStatus&&job.lastStatus!=='ok')console.log('[jobs]',job.id,'ok again');
 return {...report,runId};
}
// A job that failed, or stopped itself, comes back to whoever keeps it, with the report: the platform's own jobs to
// the operators (one open issue per job); a job an agent wrote to that agent's layer, as a task.
async function reportFailure(db:EntityDb,job:Job,status:string,r:RunResult,runId:string){
 const why=r.stopped?'Stopped: '+r.stopped.reason:'Line '+(r.error?.line??'?')+': '+(r.error?.message??'failed');
 console.error('[jobs]',job.id,status,why.slice(0,400));
 const failedCalls=r.log.filter(l=>!l.ok).slice(-5).map(l=>'line '+l.line+' '+l.tool+': '+(l.error||'')).join('\n');
 const detail=why+'\n'+(r.stopped?.evidence!==undefined?'Evidence: '+JSON.stringify(r.stopped.evidence).slice(0,1500)+'\n':'')+(failedCalls?'Failed calls:\n'+failedCalls+'\n':'')+'Run '+runId+' ('+r.calls+' tool calls, '+Math.round(r.ms/1000)+' s).';
 await (await installed()).hooks.raiseIssue?.(db,{handled:true,source:'job',topic:job.layer,severity:'major',title:'Job '+status+': '+job.id+(job.owner==='platform'?'':job.owner==='project'?' (project job)':' (written by '+job.owner+')'),detail,fingerprint:'job:'+job.id});
 // A job that keeps failing (three runs in a row) goes to whoever looks after its layer's jobs: the layer's agent (the manager's own
 // jobs, the manager). At most once a day per job: the agent reads the runs
 // (task.list, pool = the job), then corrects the script, reschedules or pauses the job.
 const last=(await db.query<{status:string}>(`select status from work_tasks where pool=$1 and status in ('done','failed') order by started_at desc limit 3`,[job.id])).rows;
 if(last.length<3||last.some(x=>x.status==='done'))return;
 const target='job.failed:'+job.id;
 if((await db.query(`select 1 from work_tasks where kind='message' and target=$1 and created_at > now() - interval '1 day' limit 1`,[target])).rows.length)return;
 const enqueue=need((await installed()).hooks.enqueue,'queue work');
 // What the layer's agent cannot fix goes up to the manager (a request); what the manager cannot, to the operators (an issue).
 const pool=QUEUES[job.layer]||'manager';
 await enqueue(db,{kind:'message',pool,target,priority:60,requestedBy:'platform',
  payload:{topic:'job.failed',about:job.id,layer:job.layer,what:'The job '+job.id+' failed three runs in a row. Read its last runs (task.list {"where":{"pool":"'+job.id+'"},"sort":"-started_at","limit":3}) and the job (job.get {"id":"'+job.id+'"}); then correct its script or schedule (class.define) or pause it (job.update). '+(pool==='manager'?'What only people can fix (a source that changed for good, a key, the platform itself), put before the administrators: request.emit {"to":"admin","about":"'+job.id+'","body":{"title":…,"tried":…,"cannot":…,"needed":…}}.':'What you cannot fix, pass to the manager: request.emit {"to":"work","about":"'+job.id+'","body":{…what you found…}}.'),last:detail.slice(0,1200)}});
}

// ───────────── the dispatcher (every heartbeat) ─────────────
let synced=false,dispatching=false;
export async function dispatch(db:EntityDb,limit=Math.max(1,Number(process.env.JOB_CONCURRENCY||16))):Promise<{started:string[]}>{
 if(dispatching)return {started:[]};dispatching=true;const started:string[]=[];
 try{
  if(!synced){await syncBuiltins(db);synced=true;}
  const jobs=(await db.query(`select ${COLS} from jobs where status='active' and (running_until is null or running_until < now()) order by last_run_at nulls first`)).rows.map(toJob);
  const now=Date.now();
  for(const job of jobs){
   if(active.size>=limit)break;if(active.has(job.id))continue;
   let trigger:'timer'|'message'|null=null;let detail:Row={};let args:Value=null;let task:string|undefined;
   const taken=await takeMessages(db,job);
   if(taken.length){trigger='message';task=taken[0].id;
    // The consumer gets one message, already merged: `targets` are the objects it covers, `items` what each arrival said.
    const m=taken[0].payload,targets=Object.keys(m.objects||{});
    const items=(await db.query<{about:string;body:Row;at:string}>(`select m.about, m.body, m.at from messages m where m.id in (select (jsonb_array_elements_text(w.messages))::bigint from work_tasks w where w.id=$1::uuid) order by m.id limit 200`,[taken[0].id])).rows
     .map(r=>({target:r.about,...r.body,at:new Date(r.at).toISOString()}));
    args=clean({trigger:'message',message:{topic:m.topic||'',target:targets[0]??'',targets,merged:m.merged||1,items,first_at:new Date(taken[0].created_at).toISOString(),last_at:m.last_at||null}});}
   if(!trigger){const every=Math.min(...job.triggers.filter(t=>t.every).map(t=>everyMs(t.every)).filter(Boolean),Infinity);
    if(Number.isFinite(every)&&(!job.lastRunAt||now-Date.parse(job.lastRunAt)>=every-5_000)){trigger='timer';args={trigger:'timer',message:null};}}
   if(!trigger)continue;
   started.push(job.id);active.add(job.id);
   void runJob(db,job,{trigger,detail,args,task}).catch(e=>console.error('[jobs]',job.id,'crashed',(e as Error).message));
  }
  return {started};
 }finally{dispatching=false;}
}
// One view of every job for a layer's board: what it is, when it runs, how its last run ended.
export async function jobBoard(db:EntityDb,layer?:string){
 return (await listJobs(db,{layer})).map(j=>({id:j.id,layer:j.layer,title:j.title,triggers:j.triggers,status:j.status,owner:j.owner,edited:j.edited,lastRunAt:j.lastRunAt,lastStatus:j.lastStatus,running:!!j.runningUntil&&Date.parse(j.runningUntil)>Date.now()}));
}
