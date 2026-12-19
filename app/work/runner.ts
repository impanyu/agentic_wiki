import {entityDb,type Queryable} from '@/app/entity-db/client';
import {claim,enqueue,finish,renew,INSTANCE,type Pool,type Task} from '@/platform/queue';
import {send} from '@/platform/jobs';
import {authored} from '@/app/entity-db/client';
import {KINDS,MAY_REQUEST,classInfo,pageInfo,kindOf} from './kinds';
// The pools: each takes the next task of its kind of work, by priority, as long as it has free workers
// (WORK_POOLS="collector:2,editor:1,reviewer:1,manager:1"). A task runs one agent call with the kind's instructions and
// tools; it is done only when the kind's acceptance check passes. What the agent asks of other pools (requests) and
// what the kind says follows (next) become new tasks. A model outage puts the task back in the queue.
type Row=Record<string,unknown>;
const running=new Map<string,Pool>();
const RESULT={type:'object',additionalProperties:false,required:['summary','requests','verdict'],properties:{
 summary:{type:'string'},
 requests:{type:'array',items:{type:'object',additionalProperties:false,required:['kind','target','why','details'],properties:{kind:{type:'string'},target:{type:'string'},why:{type:'string'},details:{type:'string'}}}},
 verdict:{type:'object',additionalProperties:false,required:['approved','issues'],properties:{approved:{type:'boolean'},
  issues:{type:'array',items:{type:'object',additionalProperties:false,required:['owner','target','problem','fix'],properties:{owner:{type:'string',enum:['editor','collector']},target:{type:'string'},problem:{type:'string'},fix:{type:'string'}}}}}}}};
// The agents are objects of class "agent" (kept by the manager): the five the platform starts with, and any other the
// manager adds. Each has its own queue (its id); a paused one takes no work.
const BUILT_IN=['collector','editor','reviewer','manager','keeper'];
type AgentRow={id:string;works_in:string[];does:string;status:string;workers:number};
async function agentsOf(db:Queryable):Promise<AgentRow[]>{
 try{return (await db.query<{id:string;data:Row}>(`select id, data from objects where kind='agent'`)).rows.map(r=>({id:r.id,works_in:((r.data.works_in as unknown[])||[]).map(String),does:String(r.data.does||''),status:String(r.data.status||'active'),workers:Number(r.data.workers)||1}));}
 catch{return [];}
}
const sizes=(agents:AgentRow[]):Record<Pool,number>=>{const out:Record<Pool,number>={collector:2,editor:1,reviewer:1,manager:1,keeper:1};
 for(const a of agents)if(!BUILT_IN.includes(a.id)&&a.id!=='guide')out[a.id]=Math.min(4,Math.max(1,a.workers)); // the guide answers readers directly: no queue
 for(const p of String(process.env.WORK_POOLS||'').split(',')){const [k,v]=p.split(':');if(k in out&&Number.isFinite(Number(v)))out[k as Pool]=Math.max(0,Number(v));}
 // The pools are shared by WORK_INSTANCES worker processes (rankwiki-teams@1..N): each runs its share, so one process
 // failing (out of memory) interrupts a fraction of the running work, not all of it.
 const n=Math.max(1,Number(process.env.WORK_INSTANCES||1));if(n>1)for(const k of Object.keys(out) as Pool[])out[k]=out[k]?Math.max(1,Math.ceil(out[k]/n)):0;
 for(const a of agents)if(a.status==='paused')out[a.id]=0;
 return out;};

// A deploy does not cut running tasks short (an agent's hours of work would start over): it leaves a drain mark
// (DATA_DIR/drain-teams); this process then takes no new tasks and, once its running ones finish (at most 3 hours
// later), exits so the service restarts it on the new release.
const BOOT=Date.now();
async function drainMark():Promise<number>{
 try{const {stat}=await import('node:fs/promises');const {join}=await import('node:path');
  const m=(await stat(join(process.env.DATA_DIR||'./data','drain-teams'))).mtimeMs;return m>BOOT?m:0;}catch{return 0;}
}
// Kinds whose output is collected data: each is followed by an acceptance audit.
const AUDITED=new Set(['class_members','class_fields','class_attribute','class_index','source_repair','data_verify','class_spec']);
// How an agent with the one tool works, and the language it defines classes and jobs in.
const HOW='You have one tool, call: everything on the platform is an object of a class, and every step you take is a call to a method of a class or of an object (call with method "class.list" shows the classes and what you may write; "class.get" shows one class\'s fields and methods). Do what the task asks; what belongs to another layer, ask of it with request.emit. Layers meet only in the data layer: what comes in from outside (io_in) is stored there, what goes out (io_out) is read from there, and neither reads the other.\n\nTHE LANGUAGE (the source of class.define; one text may hold several classes and jobs, in any order; each stands on its own: what is right is defined, what is wrong is left out and listed in problems with its line — correct those and define again):\nclass building {\n  @means \"A building of the city\"\n  height: number, required \"Metres\"\n  name: text, unique\n  city_id: ref city\n  approved: flag, by audit, needed_for demolish\n  method raise(by_m) \"Make it taller\" {\n    return self.update({id: args.id, data: {height: this.height + by_m}, reason: \"raised\"})\n  }\n  method ask() { emit request({to: \"audit\", about: args.id, body: {please: \"look at it\"}}) }\n  static method tallest(n) { return self.list({sort: \"-height\", limit: n}).rows }\n}\nclass tower extends building { floors: number }\njob data.height_watch on changed where class = building and field = height every 1d \"Watch heights\" {\n  return args.message.targets\n}\nField types: text, number, date, flag, list, json, ref <class>. A field line is \"<name>: <type>[, required][, unique][, by <layer>][, needed_for <method> …] [\"meaning\"]\". @layer, @means, @title, @history say things about the class itself. In a method: the parameters are variables, this is the object (this.height reads a field, this.raise(1) calls its method), self is the class, super.raise(1) is the method of the class it extends, args.id the object\'s id; it returns a value. OBJECTS: what <class>.get, list, create and new give back are objects: let b = building.get("b1"); b.height; b.raise(2) or b.raise({by_m: 2}) (arguments in the method\'s order, or by name); b.update({data: {…}, reason: "…"}); let t = new tower({id: "t1", floors: 9}, "why"); for (x of building.list({}).rows) { x.raise(1) }. Statements: let/const, if/else, for (x of list), for (let i = 0; i < n; i++), while, return, try/catch/finally, throw, function f(x) { }, x => …, +=, ++; values: numbers, \"texts\", `texts with ${values}`, true/false/null, [lists], {objects}; lists have map, filter, find, some, every, reduce, includes, join, sort, push; texts have trim, split, includes, replace, toLowerCase; also len, sum, keys, round, now, Object.keys, Math.round, JSON.parse. Nothing else of any host language exists: no import, no files, no network — only the methods of classes. A job is \"job <layer>.<name> [on changed where class = <class> [and action = create|update|delete] [and field = <field>]] [on job.done] [every <period>] [\"title\"] { script }\"; its script gets args.message.targets (the objects).';
// The built-in agents that work with the one tool, call (WORK_ONE_TOOL="keeper,collector"; the others still hold
// their work as separate tools, until each has been moved).
const ONE_TOOL=new Set(String(process.env.WORK_ONE_TOOL??'keeper').split(',').map(x=>x.trim()).filter(Boolean));
let booted=false;
const pause=new Map<string,{until:number;ms:number}>();
export async function runWork(log:(e:Row)=>void=e=>console.log('[work]',JSON.stringify(e))):Promise<string[]>{
 // This worker's start is recorded once: tasks cut off by its restart are not counted against them.
 if(!booted){booted=true;await (await entityDb()).query(`insert into platform_state(key,value) values ($1,'{}'::jsonb) on conflict (key) do update set updated_at=now()`,['boot:'+INSTANCE]).catch(()=>{});}
 const db=await entityDb();await renew(db,[...running.keys()]);
 const mark=await drainMark();
  if(mark){
   // A drain lasts at most 15 minutes: an unfinished task goes back to the queue (a restart is not counted against it).
  if(!running.size||Date.now()-mark>15*60_000){log({event:"drained",restart:true});setTimeout(()=>process.exit(75),2000);}
  else log({event:'draining',running:running.size});
  return [];
 }
 // Tasks whose holder stopped renewing go back to the queue (a crash or restart); after 3 attempts the manager rules.
 // A restart (a deploy) is not the task's fault: the attempt is given back; a task that dies 6 times is stuck.
 // (One whose work was asked again meanwhile is covered by that waiting task: one waiting task per kind and target.)
 await db.query(`update work_tasks r set status='cancelled', worker=null, lease_until=null, finished_at=now(), result='{"note":"cut off; the request waiting behind it takes over"}'::jsonb
  where r.status='running' and r.lease_until < now() and not (r.id = any($1::uuid[])) and exists (select 1 from work_tasks w where w.pool=r.pool and w.kind=r.kind and w.target=r.target and w.status='queued')`,[[...running.keys()]]);
 const lost=(await db.query<{id:string;kind:string;target:string;attempts:number;interrupted:number}>(`update work_tasks set status='queued', worker=null, attempts=greatest(0,attempts-1),
   payload=jsonb_set(payload,'{interrupted}',to_jsonb(coalesce((payload->>'interrupted')::int,0)+1))
  where status='running' and lease_until < now() and not (id = any($1::uuid[])) returning id, kind, target, attempts, (payload->>'interrupted')::int interrupted`,[[...running.keys()]])).rows;
 // A worker that started within the last 20 minutes means a restart (a deploy), not a stuck task: the count is given back.
 // (Nor is a task failed at that moment: a count it carries from before must not turn a deploy into its failure.)
 const restart=!!lost.length&&(await db.query(`select 1 from platform_state where key like 'boot:%' and updated_at > now() - interval '20 minutes' limit 1`)).rows.length>0;
 if(restart){
  await db.query(`update work_tasks set payload=jsonb_set(payload,'{interrupted}',to_jsonb(greatest(0,coalesce((payload->>'interrupted')::int,1)-1))) where id = any($1::uuid[])`,[lost.map(l=>l.id)]);
  for(const l of lost)l.interrupted=Math.max(0,(l.interrupted||1)-1);
 }
 if(!restart)for(const l of lost)if(l.interrupted>=6){await finish(db,l.id,'failed',{error:'interrupted 6 times'});await send(db,{topic:'arbitrate',target:'task:'+l.id,priority:60,body:{why:'stuck',task:l}});}
 const started:string[]=[];const size=sizes(await agentsOf(db));
 for(const pool of Object.keys(size) as Pool[]){
  // No model available a moment ago for this pool: it waits before claiming again (a task claimed now would fail the same way).
  if((pause.get(pool)?.until||0)>Date.now())continue;
  while([...running.values()].filter(p=>p===pool).length<size[pool]){
   const t=await claim(db,pool);if(!t)break;
   running.set(t.id,pool);started.push(t.kind+':'+t.target);
   void authored({task:t.id,by:t.pool},()=>runTask(db,t,log)).catch(e=>log({event:'task_crashed',id:t.id,error:String((e as Error).message).slice(0,300)})).finally(()=>running.delete(t.id));
  }
 }
 return started;
}

async function runTask(db:Queryable,t:Task,log:(e:Row)=>void){
 const def=kindOf(t);if(!def){await finish(db,t.id,'failed',{error:'unknown kind'});return;}
 // Asked while the same work was in progress: if that run already left things as this kind requires (its gate passes)
 // and nobody sent anything specific to look at, it is acknowledged without waking an agent.
 {const p=(t.payload||{}) as Row;const specific=(Array.isArray(p.requests)?p.requests as Row[]:[]).some(r=>r&&(r.report||r.issue||r.auditIssues||r.details||r.why));
  if(p.duringRun&&def.gate&&!specific&&!(await def.gate(db,t).catch(()=>'unknown'))){await finish(db,t.id,'done',{note:'covered by the run that was in progress'});log({event:'task_covered',id:t.id,kind:t.kind,target:t.target});return;}}
 const {RULES,COLLECTOR,EDITOR_BUILD,REVIEWER,MANAGER,KEEPER}=await import('@/app/teams/charter');
 // An agent the manager added: it works with the tools of the layer it works in, as itself, for what its object says.
 const me=BUILT_IN.includes(def.pool)?null:(await agentsOf(db)).find(a=>a.id===def.pool)||null;
 if(!BUILT_IN.includes(def.pool)&&!me){await finish(db,t.id,'failed',{error:'no agent "'+def.pool+'"'});return;}
 const {installed,queuesOf}=await import('@/platform/application');
 const role=(me?queuesOf(await installed())[me.works_in[0]]||'manager':def.pool) as 'collector'|'editor'|'reviewer'|'manager'|'keeper';
 const base=me?'You are "'+me.id+'", an agent of this platform. What you are there for: '+(me.does||'(not said)')+' You work in the '+me.works_in.join(' and ')+' layer'+(me.works_in.length>1?'s':'')+': you write only '+(me.works_in.length>1?'those':'that one')+', and read what '+(me.works_in.length>1?'they reach':'it reaches')+' (layers meet only in the data layer: the way in, the way out and the refinery do not read each other). '+HOW
  :{collector:COLLECTOR,editor:EDITOR_BUILD,reviewer:REVIEWER,manager:MANAGER,keeper:KEEPER}[role];
 // The target's context, and the page the tools work on.
 const cls=t.target.startsWith('class:')?t.target.slice(6):def.target==='class'?t.target:'';
 const klass=cls?await classInfo(db,cls):null;
 const pageSlug=t.target.startsWith('inbox:')?t.target.slice(6):def.target==='page'&&!t.target.startsWith('class:')?t.target:'';
 const page=pageSlug?await pageInfo(db,pageSlug):null;
 const general=(await db.query<{id:string}>(`select id from topics where slug='general'`)).rows[0]?.id||'';
 const topicId=page?.topicId||klass?.topicId||general;
 const task={kind:t.kind,title:def.title,target:t.target,payload:t.payload,...(klass?{class:klass}:{}),...(page?{page}:{}),
  mayRequest:MAY_REQUEST[role].map(k=>({kind:k,what:KINDS[k]?.title}))};
 // Curated sources only: this overrides every mention of raw fetching tools (fetch_data, crawl_pages, call_public_source…) above.
 const curatedNote=role!=='keeper'?'\n\nCURATED SOURCES ONLY (overrides anything above): data comes in only through source_get on curated sources — the sources studied one by one with a full spec (raw_spec with an empty id lists them; source_catalog finds them by subject). Raw fetching tools (fetch_data, extract_tables, crawl_pages, browse_page, extract_fields, llm_extract, call_public_source, from_source), open data portals and catalogue leads are not yours, and collection rules may use only source_get, query_data, describe_data, entity_upsert, bulk_import of a curated source\'s own file, define_metric and compute_metric. When no curated source holds what is wanted, leave it and say so in your summary (with the source that would hold it): it waits until that source is curated. Use web_search and site_search only to check, never to collect.':'';
 // Two ways to use the platform's operations: call tools one by one now, or write a job (a script of tool calls with
 // a timer or a message as its trigger) that the platform runs without you.
 const jobsNote=process.env.JOBS==='0'?'':'\n\nPROGRAMS AND MESSAGES: whatever repeats or runs in bulk belongs in a job, not in your own tool calls: job_get lists the platform\'s background programs and their last results; job_set writes or reschedules one of your layer (tool_get lists the tools a script may call); job_run runs one now and returns its report. To ask anything of another layer, msg_send (a topic, optionally the layer to receive it); msg_queue shows what waits for your layer.\n\nOBJECTS: everything the platform holds is an object of a class. obj_class lists the classes (and each one\'s fields and own actions); obj_get and obj_list read the classes of every layer; obj_create, obj_update and obj_delete write the classes of your own layer only (the manager writes every layer; to have another layer change something of its own, send it a message), each with a reason (obj_history shows the versions and restores one); obj_act runs a class\'s own action. You may add a class of your layer (obj_create on class "class") and write its methods in it ("methods": scripts that run at once when called); a job is a separate thing, a background program of your layer started by a timer or a message. Classes and jobs are best written in the platform\'s language, as one text: obj_act on class "class", action "define", argsJson {"source": "class building {\\n  height: number, required \\"Metres\\"\\n  method raise(by_m) { return self.update({id: args.id, data: {height: this.height + by_m}, reason: \\"raised\\"}) }\\n  method ask() { emit request({to: \\"audit\\", about: args.id, body: {please: \\"look at it\\"}}) }\\n}\\njob data.follow on changed where class = building and field = height { return args.message.targets }", "reason": "…"}. The kinds of message are fixed (obj_class with name "" lists them): changed (every write of a class; listen with on changed where class = <class>, optionally and action = create|update|delete, and field = <a field>), done and failed (jobs and agents\' work), the timers, and a request to another layer (emit request({to, about, body})). Nobody defines new kinds: to announce something, change a field or create an object that records it. A method of another layer\'s class can be called when it only reads; one that writes is refused — send a request instead.';
 // An agent the manager added has the framework only: the one tool, and what its object says it is for.
 const oneTool=!me&&ONE_TOOL.has(role);const {inMethods,methodsHelp}=await import('@/app/jobs/project-tools');
 const work=oneTool?(await import('@/app/teams/tools')).roleWork(role):[];
 const said=(x:string)=>oneTool?inMethods(x):x;
 const instructions=said((me?base:RULES+'\n\n'+base+curatedNote+jobsNote)+'\n\n'+def.instructions+'\nReturn: summary (what you did and what remains), requests (work for other pools, each {kind, target, why, details}; only kinds in task.mayRequest; target = a class key or a page slug), verdict (reviewers: your judgement; others: approved true, no issues).')
  +(oneTool?'\n\nHOW YOU WORK: '+HOW+'\n\nYOUR WORK AS METHODS (argsJson holds the arguments; page is the page the call is about and defaults to this task\'s page; an argument you leave out is empty):\n'+methodsHelp(work)+'\nThe sources, the stored data and what pages can show are reached the same way: source.find, source.spec, source.describe, source.fetch, entity.query, page.offer (class.get {"id":"source"} shows each one\'s arguments).':'');
 const {spawnAgent}=await import('@/app/agents/runtime');const {ask,OWNER}=await import('@/app/teams/agent-call');
 const agent=await spawnAgent('work-'+def.pool,OWNER);
 log({event:'task_started',id:t.id,kind:t.kind,target:t.target});
 let result:Row;
 try{
  // A task is judged by its own gate; a collector's task with none (a proposal) or a check's trial is not held to the
  // role's topic-wide default; page reviews keep the reviewer's evidence rule (a broken recipe elsewhere in the topic used to fail unrelated tasks).
  result=await ask(role,agent,topicId,instructions,task,RESULT,e=>log({task:t.id,...e}),def.budget,def.gate?async()=>def.gate!(db,t):me||role==='collector'||t.kind==='check_trial'?async()=>undefined:undefined,me||oneTool?['call']:undefined,{...(me?{actor:me.id,layers:me.works_in}:{}),task:t.id}) as Row;
  pause.delete(def.pool);
 }catch(e){
  const {transientModelError}=await import('@/app/teams/run');
  if(transientModelError(e)){await finish(db,t.id,'queued',{requeued:String((e as Error).message).slice(0,200)});
   // Models unavailable: the pool pauses 2 minutes, doubling while it lasts (at most 20), instead of churning through tasks.
   if(/AI_UNAVAILABLE|AI_LIMIT/.test(String((e as Error).message))){const p=pause.get(def.pool);const ms=Math.min(20*60_000,p?p.ms*2:2*60_000);pause.set(def.pool,{until:Date.now()+ms,ms});log({event:'pool_paused',pool:def.pool,minutes:ms/60_000});}
   return;}
  pause.delete(def.pool);
  // The work's gate (fields covered, members verified) not met at the end of the budget: what the agent loaded stays,
  // the task ends as partial and its continuation is queued with what is still missing (not a failure to escalate).
  if(/AGENT_INVALID_FINAL|AGENT_TOOL_BUDGET/.test((e as Error).message)&&def.gate){
   const missing=await def.gate(db,t).catch(()=>undefined);
   if(missing){const n=Number((t.payload as Row)?.continuation||0);
    await finish(db,t.id,'done',{partial:true,missing:String(missing).slice(0,1000)});
    if(n<5)await enqueue(db,{kind:t.kind,pool:def.pool,target:t.target,priority:Math.max(10,(t.priority||50)-5),payload:{...t.payload,continuation:n+1,stillMissing:String(missing).slice(0,800)},requestedBy:'continuation'});
    log({event:'task_partial',id:t.id,kind:t.kind,target:t.target});return;}
   // The gate passes now (the agent's last steps or a background run finished the work): the task is done.
   await finish(db,t.id,'done',{note:'gate met after the agent\'s budget'});log({event:'task_done_late',id:t.id,kind:t.kind,target:t.target});return;
  }
  // The machinery failed, not the work (no model answered in time, the run was cut): the task waits and is tried
  // again, behind the others; nobody has to rule on it. After ten such failures it is left failed, on the record.
  const msg=String((e as Error).message||'');const infra=Number((t.payload as Row)?.infra||0);
  if(/^aborted$|pool job vanished|AI_LIMIT|rate limit|timed out|ETIMEDOUT|ECONNRESET|fetch failed/i.test(msg)&&infra<10){
   await finish(db,t.id,'failed',{error:msg.slice(0,1000),note:'the machinery failed, not the work: tried again'});
   await enqueue(db,{kind:t.kind,pool:def.pool,target:t.target,priority:Math.max(10,(t.priority||50)-5),payload:{...t.payload,infra:infra+1},requestedBy:'retry'});
   log({event:'task_retry_infra',id:t.id,kind:t.kind,target:t.target,error:msg.slice(0,120)});return;}
  await finish(db,t.id,'failed',{error:String((e as Error).message).slice(0,1000)});
  if(t.attempts>=2)await send(db,{topic:'arbitrate',target:'task:'+t.id,priority:60,body:{why:'failed repeatedly',task:{kind:t.kind,target:t.target},error:String((e as Error).message).slice(0,500)}});
  else await enqueue(db,{kind:t.kind,pool:def.pool,target:t.target,priority:t.priority,payload:{...t.payload,previousError:String((e as Error).message).slice(0,500)},requestedBy:'retry'});
  log({event:'task_failed',id:t.id,kind:t.kind,target:t.target});
  return;
 }
 // Requests to other pools (only what this pool may ask), at most 8.
 for(const r of ((result.requests as Row[])||[]).slice(0,t.kind==='manager_plan'?25:8)){
  const k=String(r.kind),target=String(r.target||'').trim();
  if(!MAY_REQUEST[role].includes(k)||!KINDS[k]||!target)continue;
  await send(db,{topic:k,target:target,priority:t.priority,parent:t.id,from:def.pool+':'+t.kind,body:{why:String(r.why||''),details:String(r.details||''),fromTask:t.id,...(def.pool==='editor'&&page?{page:page.slug}:{})}});
 }
 let status:'done'|'returned'='done';
 // A review: approved pages go to readers; issues go to their owners; a page returned three times goes to the manager.
 if(def.pool==='reviewer'&&page){
  const v=(result.verdict as {approved:boolean;issues:{owner:string;target:string;problem:string;fix:string}[]})||{approved:true,issues:[]};
  if(v.approved){await db.query(`update rankings set status='published', updated_at=now() where topic_id=$1::uuid and status in ('draft','held')`,[page.topicId]);}
  else{
   status='returned';
   const mine=v.issues.filter(i=>i.owner==='editor');if(mine.length)await send(db,{topic:'page_fix',target:page.slug,priority:t.priority,parent:t.id,from:'reviewer',body:{issues:mine}});
   for(const i of v.issues.filter(x=>x.owner==='collector'))await send(db,{topic:'data_verify',target:i.target||String((page.shows as Row|null)?.class||''),priority:t.priority,parent:t.id,from:'reviewer',body:{issue:i,page:page.slug}});
   const returns=Number((await db.query<{n:number}>(`select count(*)::int n from work_tasks where kind='page_review' and target=$1 and status='returned' and finished_at > now() - interval '14 days'`,[page.slug])).rows[0]?.n||0);
   if(returns>=2)await send(db,{topic:'arbitrate',target:'page:'+page.slug,priority:t.priority+10,body:{why:'returned 3 times',issues:v.issues}});
  }
 }
 // The Auditor: accepted data goes on to a reader's review of its page; rejected data goes back to the collectors
 // with the findings (the work that loaded it, again), as many rounds as needed; the third failure goes to the manager.
 // The program's blockers overrule an agent's approval.
 if(t.kind==='data_audit'){
  const v=(result.verdict as {approved:boolean;issues:Row[]})||{approved:false,issues:[]};
  const {auditClass}=await import('@/app/audit/data');const prog=await auditClass(db,t.target).catch(()=>null);
  const blockers=(prog?.findings||[]).filter(f=>f.severity==='blocker');
  const approved=v.approved&&!blockers.length;
  const round=Number((t.payload as Row)?.round||1);
  if(approved){
   const slug=(await db.query<{slug:string}>(`select t.slug from entity_types et join topics t on t.id=et.topic_id where et.type=$1 limit 1`,[t.target])).rows[0]?.slug;
   if(slug)await send(db,{topic:'page_review',target:slug,priority:t.priority,parent:t.id,from:'auditor',body:{why:'data accepted by the audit: review the page readers see'}});
  }else{
   status='returned';
   const issues=[...(v.issues||[]),...blockers.map(b=>({owner:'collector',target:t.target,problem:b.detail+' e.g. '+b.examples.slice(0,3).join('; '),fix:'correct the unit, parsing or matching in the recipe or rule that loaded these values, then retract or replace the wrong ones'}))];
   if(round>=3)await send(db,{topic:'arbitrate',target:'class:'+t.target,priority:t.priority+10,parent:t.id,body:{why:'data failed its audit 3 times',issues:issues.slice(0,20)}});
   else{const after=String((t.payload as Row)?.after||'data_verify');const kind=KINDS[after]&&KINDS[after].pool==='collector'?after:'data_verify';
    // Each issue to its owner: the data back to the collectors (the audit repeats), the pages to the editor.
    const data=issues.filter(i=>i.owner!=='editor'),pages=issues.filter(i=>i.owner==='editor');
    if(data.length)await send(db,{topic:kind,target:t.target,priority:Math.min(99,t.priority+5),parent:t.id,from:'auditor',body:{why:'rework: the data failed its audit',auditIssues:data.slice(0,20),auditRound:round}});
    const slug=pages.length?(await db.query<{slug:string}>(`select t.slug from entity_types et join topics t on t.id=et.topic_id where et.type=$1 limit 1`,[t.target])).rows[0]?.slug:'';
    if(slug)await send(db,{topic:'page_fix',target:slug,priority:t.priority,parent:t.id,from:'auditor',body:{issues:pages.slice(0,20)}});}
  }
  result={...result,programFindings:prog?.findings||[],accepted:approved};
 }
 // A check on trial: confirmed → it runs site-wide; rejected → retired.
 if(t.kind==='check_trial'&&t.target.startsWith('check:')){
  const v=(result.verdict as {approved:boolean;issues:unknown[]})||{approved:false,issues:[]};
  await db.query(`update checks set status=$2 where id=$1 and status='trial'`,[t.target.slice(6),v.approved?'active':'retired']);
  if(!v.approved)status='returned';
 }
 await finish(db,t.id,status,result);
 // Collected data is never accepted on the collector's word: every loading task ends in an audit (rework rounds carry
 // their round number on).
 if(status==='done'&&AUDITED.has(t.kind)&&def.target==='class'&&t.target){
  const round=Number((t.payload as Row)?.auditRound||0)+1;
  await send(db,{topic:'data_audit',target:t.target,priority:t.priority,parent:t.id,from:'audit:'+t.kind,body:{after:t.kind,round}});
 }
 if(status==='done')for(const n of def.next?await def.next(db,t,result):[])await send(db,{topic:n.kind,target:n.target,priority:n.priority??t.priority,body:n.payload||{},parent:t.id,from:'next:'+t.kind});
 log({event:'task_finished',id:t.id,kind:t.kind,target:t.target,status});
}
