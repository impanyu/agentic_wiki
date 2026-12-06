import type {EntityDb} from '@/app/entity-db/client';
import {check,run,type RunResult,type Value} from './script';
import {OPS,toolsFor,LAYERS,type Layer} from './programs';
// Jobs: stored scripts with triggers. One runner and one dispatcher serve the platform's own programs
// (./builtin.ts) and the scripts agents write. Three ways a job starts:
//   {every:"15m"}        a timer (m, h, d)
//   {on:"data.changed"}  an event (exact name, or a prefix ending in ".*"); the run gets args.events
//   by hand              job.run / the admin interface, with any args
// Every run leaves a report in job_runs and emits job.done or job.failed, which other jobs may be triggered by.
export type Trigger={every?:string;on?:string};
export type Job={id:string;layer:Layer;title:string;description:string;script:string;triggers:Trigger[];status:'active'|'paused';owner:string;
 budget:Record<string,number>;eventCursor:number;lastRunAt:string|null;lastStatus:string|null;runningUntil:string|null;edited:boolean};
type Row=Record<string,unknown>;
const COLS=`id, layer, title, description, script, triggers, status, owner, budget, event_cursor, last_run_at, last_status, running_until,
 (default_script is not null and (script <> default_script or triggers <> default_triggers)) edited`;
const toJob=(r:Row):Job=>({id:String(r.id),layer:r.layer as Layer,title:String(r.title),description:String(r.description),script:String(r.script),triggers:(r.triggers as Trigger[])||[],
 status:r.status as 'active'|'paused',owner:String(r.owner),budget:(r.budget as Record<string,number>)||{},eventCursor:Number(r.event_cursor)||0,
 lastRunAt:r.last_run_at?new Date(r.last_run_at as string).toISOString():null,lastStatus:(r.last_status as string)??null,runningUntil:r.running_until?new Date(r.running_until as string).toISOString():null,edited:!!r.edited});

export const jobsOn=()=>process.env.JOBS!=='0';
export function everyMs(s:string|undefined):number{const m=/^(\d+(?:\.\d+)?)\s*(m|h|d)$/.exec(String(s||'').trim());return m?Number(m[1])*{m:60_000,h:3600_000,d:86400_000}[m[2] as 'm'|'h'|'d']:0;}
export function triggerProblems(triggers:unknown):string[]{
 if(!Array.isArray(triggers))return ['triggers must be a list, for example [{"every":"1h"}] or [{"on":"data.changed"}]; an empty list means by hand only.'];
 const out:string[]=[];
 for(const t of triggers as Trigger[]){
  if(!t||typeof t!=='object'||(!t.every&&!t.on)){out.push('Each trigger is {"every":"15m"} or {"on":"event.name"}.');continue;}
  if(t.every&&everyMs(t.every)<60_000)out.push('"every" is a number and m, h or d, at least 1m: "'+t.every+'".');
  if(t.on&&!/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*(\.\*)?$/.test(t.on))out.push('"on" is an event name such as data.changed or job.*: "'+t.on+'".');
 }
 return out;
}

// ───────────── events ─────────────
export async function emit(db:EntityDb,name:string,payload:Row={}):Promise<void>{
 await db.query('insert into platform_events(name,payload) values ($1,$2::jsonb)',[name,JSON.stringify(payload)]).catch(e=>console.error('[jobs] emit failed',name,(e as Error).message));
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
export type Sent={topic:string;queued:{agents?:string;task?:string;created?:boolean};jobs:boolean;refused?:string};
// The layer names and the agent queue of each.
export const QUEUES:Record<string,'keeper'|'collector'|'editor'|'reviewer'|'manager'>={source:'keeper',data:'collector',refine:'collector',present:'editor',audit:'reviewer',work:'manager',
 keeper:'keeper',collector:'collector',editor:'editor',reviewer:'reviewer',manager:'manager'};
// Two ways to send, one message either way:
//   · no receiver: the message is published; the router delivers a copy to every queue subscribed to its topic
//     (the agents of the layer that does that kind of work, every job listening) — one to many, by the subscriptions;
//   · {to: "present"}: the message goes to that layer's agents only.
export async function send(db:EntityDb,m:{topic:string;to?:string;target?:string;body?:Row;priority?:number;from?:string;chain?:number;notWithinDays?:number}):Promise<Sent>{
 const topic=String(m.topic||'').trim();if(!/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/.test(topic))throw new Error('A message topic is lowercase words joined by dots or underscores, for example data.changed or class_fields.');
 const chain=Number(m.chain||0)+1;if(chain>MAX_CHAIN)return {topic,queued:{},jobs:false,refused:'this message is the '+chain+'th in a chain of messages causing each other (a loop?)'};
 const target=String(m.target||'');const body=m.body||{};const out:Sent={topic,queued:{},jobs:true};
 const {KINDS}=await import('@/app/work/kinds');const kind=KINDS[topic];
 if(m.to){
  const pool=QUEUES[String(m.to)];if(!pool)throw new Error('to: one of source, data, refine, present, audit, work.');
  const {enqueue}=await import('@/app/work/queue');const own=kind&&kind.pool===pool;
  const r=await enqueue(db,own?{kind:topic,pool,target,priority:m.priority,payload:{...body,chain},requestedBy:m.from||'message'}
   :{kind:'message',pool,target:topic+(target?':'+target:''),priority:m.priority,payload:{...body,topic,about:target,chain},requestedBy:m.from||'message'});
  return {topic,queued:{agents:pool,task:r.id,created:r.created},jobs:false};
 }
 if(kind){
  if(m.notWithinDays&&(await db.query(`select 1 from work_tasks where kind=$1 and target=$2 and created_at > now() - $3::float8 * interval '1 day' limit 1`,[topic,target,m.notWithinDays])).rows.length)return {topic,queued:{},jobs:false,refused:'already sent within the last '+m.notWithinDays+' days'};
  const {enqueue}=await import('@/app/work/queue');
  const r=await enqueue(db,{kind:topic,pool:kind.pool,target,priority:m.priority,payload:{...body,chain},requestedBy:m.from||'message'});
  out.queued={agents:kind.pool,task:r.id,created:r.created};
 }
 await emit(db,topic,{...body,target,from:m.from||'',chain});
 return out;
}
const matches=(on:string,name:string)=>on.endsWith('.*')?name.startsWith(on.slice(0,-1)):on===name;

// ───────────── reading and writing jobs ─────────────
export async function getJob(db:EntityDb,id:string):Promise<Job|null>{const r=(await db.query(`select ${COLS} from jobs where id=$1`,[id])).rows[0];return r?toJob(r):null;}
export async function listJobs(db:EntityDb,{layer}:{layer?:string}={}):Promise<Job[]>{return (await db.query(`select ${COLS} from jobs where ($1::text is null or layer=$1) order by layer, id`,[layer||null])).rows.map(toJob);}
export async function jobRuns(db:EntityDb,id:string,limit=5){
 return (await db.query(`select id, trigger, trigger_detail, status, report, started_at, finished_at from job_runs where job_id=$1 order by started_at desc limit $2`,[id,Math.min(50,limit)])).rows;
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
 const c=check(script,toolsFor(layer));if(!c.ok)problems.push(...c.problems);
 for(const j of c.jobs)if(!await getJob(db,j))problems.push('run("'+j+'"): no such job.');
 const triggers=input.triggers??cur?.triggers??[];problems.push(...triggerProblems(triggers));
 if(input.status&&!['active','paused'].includes(input.status))problems.push('status is active or paused.');
 if(problems.length)return {ok:false,problems};
 // A job that starts listening to events listens from now on, never to the past.
 const fresh=(triggers as Trigger[]).some(t=>t.on)&&!(cur?.triggers||[]).some(t=>t.on);
 await db.query(`insert into jobs(id,layer,title,description,script,triggers,status,owner,budget,updated_by,event_cursor)
  values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9::jsonb,$8,(select coalesce(max(id),0) from platform_events))
  on conflict (id) do update set title=excluded.title, description=excluded.description, script=excluded.script, triggers=excluded.triggers, status=excluded.status,
   budget=excluded.budget, updated_by=excluded.updated_by, updated_at=now(), event_cursor=case when $10::boolean then excluded.event_cursor else jobs.event_cursor end`,
  [input.id,layer,input.title??cur?.title??'',input.description??cur?.description??'',script,JSON.stringify(triggers),input.status??cur?.status??'active',cur?input.by:input.by,JSON.stringify(input.budget??cur?.budget??{}),fresh]);
 if(cur)await db.query('update jobs set owner=$2 where id=$1',[input.id,cur.owner]);
 return {ok:true,job:(await getJob(db,input.id))!};
}
// The platform's own jobs, written to the table at start. A job someone changed keeps the change (its default is
// stored beside it and can be restored); an untouched one follows the code.
export async function syncBuiltins(db:EntityDb):Promise<{jobs:number;problems:string[]}>{
 const {BUILTIN}=await import('./builtin');const problems:string[]=[];
 for(const b of BUILTIN){
  const c=check(b.script,toolsFor(b.layer));const tp=triggerProblems(b.triggers);
  if(!c.ok||tp.length){problems.push(b.id+': '+[...c.problems,...tp].join(' '));continue;}
  await db.query(`insert into jobs(id,layer,title,description,script,default_script,triggers,default_triggers,owner,budget,event_cursor)
   values ($1,$2,$3,$4,$5,$5,$6::jsonb,$6::jsonb,'platform',$7::jsonb,(select coalesce(max(id),0) from platform_events))
   on conflict (id) do update set layer=excluded.layer, title=excluded.title, description=excluded.description, budget=excluded.budget,
    script=case when jobs.default_script is null or jobs.script=jobs.default_script then excluded.script else jobs.script end,
    triggers=case when jobs.default_triggers is null or jobs.triggers=jobs.default_triggers then excluded.triggers else jobs.triggers end,
    default_script=excluded.default_script, default_triggers=excluded.default_triggers, owner='platform'`,
   [b.id,b.layer,b.title,b.description||'',b.script,JSON.stringify(b.triggers),JSON.stringify(b.budget||{maxMs:2*3600_000})]);
 }
 await db.query(`delete from jobs where owner='platform' and not (id = any($1::text[]))`,[BUILTIN.map(b=>b.id)]);
 if(problems.length)console.error('[jobs] built-in jobs with problems:',problems.join(' | '));
 return {jobs:BUILTIN.length-problems.length,problems};
}

// ───────────── running ─────────────
const active=new Set<string>();
const clean=(v:unknown):Value=>v===undefined?null:JSON.parse(JSON.stringify(v??null)) as Value;
// Run a job now and store its report. Returns the report (and null when the job is already running).
export async function runJob(db:EntityDb,job:Job,o:{trigger:'timer'|'event'|'manual';detail?:Row;args?:Value;by?:string}):Promise<(RunResult&{runId:string})|null>{
 const got=(await db.query(`update jobs set running_until=now()+interval '10 minutes', last_run_at=now() where id=$1 and (running_until is null or running_until < now()) returning id`,[job.id])).rows[0];
 if(!got){active.delete(job.id);return null;}
 active.add(job.id);
 // A run cut off by a restart is closed as interrupted (its lease ran out).
 await db.query(`update job_runs set status='interrupted', finished_at=now() where job_id=$1 and status='running'`,[job.id]);
 const runId=String((await db.query(`insert into job_runs(job_id,trigger,trigger_detail) values ($1,$2,$3::jsonb) returning id`,[job.id,o.trigger,JSON.stringify({...(o.detail||{}),...(o.by?{by:o.by}:{})})])).rows[0].id);
 const lease=setInterval(()=>{void db.query(`update jobs set running_until=now()+interval '10 minutes' where id=$1`,[job.id]).catch(()=>{});},120_000);
 const tools=toolsFor(job.layer);
 let report:RunResult;
 try{
  report=await run(job.script,{tools,
   call:async(tool,args)=>{const op=OPS[tool];if(!op)throw new Error('No such tool: '+tool);return clean(await op.run(db,(args&&typeof args==='object'&&!Array.isArray(args)?args:{}) as Record<string,Value>));},
   job:async id=>(await getJob(db,id))?.script??null},
   {args:o.args??null,budget:job.budget});
 }catch(e){report={ok:false,error:{line:0,message:String((e as Error).message)},calls:0,steps:0,ms:0,log:[],prints:[]};}
 finally{clearInterval(lease);active.delete(job.id);}
 const status=report.ok?'ok':report.stopped?'stopped':'failed';
 const stored={...report,log:report.log.slice(-200),prints:report.prints.slice(-100)};
 await db.query(`update job_runs set status=$2, report=$3::jsonb, finished_at=now() where id=$1::uuid`,[runId,status,JSON.stringify(stored)]);
 await db.query(`update jobs set running_until=null, last_status=$2 where id=$1`,[job.id,status]);
 await emit(db,report.ok?'job.done':'job.failed',{job:job.id,layer:job.layer,status,run:runId});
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
 const {raiseIssue}=await import('@/app/ops/issues');
 await raiseIssue(db,{source:'job',topic:job.layer,severity:'major',title:'Job '+status+': '+job.id+(job.owner==='platform'?'':' (written by '+job.owner+')'),detail,fingerprint:'job:'+job.id});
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
   let trigger:'timer'|'event'|null=null;let detail:Row={};let args:Value=null;
   const on=job.triggers.filter(t=>t.on).map(t=>t.on!);
   if(on.length){
    const ev=(await db.query<{id:string;name:string;payload:Row;at:string}>(`select id, name, payload, at from platform_events where id > $1 order by id limit 500`,[job.eventCursor])).rows;
    const mine=ev.filter(e=>on.some(o=>matches(o,e.name)));
    if(ev.length)await db.query('update jobs set event_cursor=$2 where id=$1',[job.id,ev[ev.length-1].id]);
    if(mine.length){trigger='event';detail={events:mine.length,first:mine[0].name};args=clean({trigger:'event',events:mine.map(e=>({name:e.name,at:e.at,...e.payload}))});}
   }
   if(!trigger){const every=Math.min(...job.triggers.filter(t=>t.every).map(t=>everyMs(t.every)).filter(Boolean),Infinity);
    if(Number.isFinite(every)&&(!job.lastRunAt||now-Date.parse(job.lastRunAt)>=every-5_000)){trigger='timer';args={trigger:'timer'};}}
   if(!trigger)continue;
   started.push(job.id);active.add(job.id);
   void runJob(db,job,{trigger,detail,args}).catch(e=>console.error('[jobs]',job.id,'crashed',(e as Error).message));
  }
  return {started};
 }finally{dispatching=false;}
}
// One view of every job for a layer's board: what it is, when it runs, how its last run ended.
export async function jobBoard(db:EntityDb,layer?:string){
 return (await listJobs(db,{layer})).map(j=>({id:j.id,layer:j.layer,title:j.title,triggers:j.triggers,status:j.status,owner:j.owner,edited:j.edited,lastRunAt:j.lastRunAt,lastStatus:j.lastStatus,running:!!j.runningUntil&&Date.parse(j.runningUntil)>Date.now()}));
}
