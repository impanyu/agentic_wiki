import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import ts from 'typescript';import {emitPlatform,spec as platformSpec} from './_platform.mjs';
// Jobs (platform/jobs.ts) against in-memory PGlite: saving with checks, the three triggers (timer, event, by hand),
// run reports, failures coming back, and the platform's own jobs keeping an operator's or agent's change.
const out=new URL('../node_modules/.cache/job-store-test/',import.meta.url);mkdirSync(out,{recursive:true});emitPlatform(out);
const stubs={'@/app/entity-db/client':'./stub-client.mjs','@/app/ops/issues':'./stub-issues.mjs','@/app/work/kinds':'./stub-kinds.mjs','@/app/jobs/programs':'./programs.mjs','@/app/framework/system-classes':'./system-classes.mjs'};
for(const [f,path] of Object.entries({programs:'jobs/programs',project:'jobs/project','project-tools':'jobs/project-tools',builtin:'jobs/builtin','system-classes':'framework/system-classes',classes:'classes'})){
 let js=ts.transpileModule(readFileSync(new URL(`../app/${path}.ts`,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 js=js.replace(/(from\s*|import\()\s*(['"])([^'"]+)\2/g,(m,pre,q,spec)=>stubs[spec]?`${pre}'${stubs[spec]}'`:platformSpec(spec)?`${pre}'${platformSpec(spec)}'`:spec.startsWith('./')?`${pre}'${spec}.mjs'`:m);
 writeFileSync(new URL(f+'.mjs',out),js);
}
writeFileSync(new URL('stub-client.mjs',out),`export const authored=(a,fn)=>fn();`);
writeFileSync(new URL('stub-issues.mjs',out),`export const raised=[];export async function raiseIssue(db,i){raised.push(i);return {isNew:true};}`);
writeFileSync(new URL('stub-kinds.mjs',out),`export const KINDS={weekly_review:{pool:'reviewer'},page_fix:{pool:'editor'}};`);
writeFileSync(new URL('stub-queue.mjs',out),`export const tasks=[];export async function redirectWork(db,t){tasks.push(t);return null;}`);
// The application under test is installed into the platform: its operations, and two kinds of work.
(await import(new URL('platform/application.mjs',out).href)).install({messages:{'data.changed':{class:'domain_class',means:'A domain class got new data (target: the class).'}},agents:[{id:'keeper',works_in:['io_in'],does:'Keeps the sources.'},{id:'collector',works_in:['data','refine'],does:'Collects and refines.'},{id:'editor',works_in:['io_out'],does:'Builds what readers see.'},{id:'reviewer',works_in:['audit'],does:'Checks.'},{id:'manager',works_in:['work'],does:'Plans.'},{id:'guide',works_in:['io_out'],does:'Answers readers.'}],operations:(await import(new URL('programs.mjs',out).href)).APP_OPS,classes:(await import(new URL('classes.mjs',out).href)).APP_CLASSES,jobs:(await import(new URL('builtin.mjs',out).href)).BUILTIN,hooks:{redirectWork:(await import(new URL('stub-queue.mjs',out).href)).redirectWork,raiseIssue:(await import(new URL('stub-issues.mjs',out).href)).raiseIssue},workKinds:{weekly_review:{pool:'reviewer'},page_fix:{pool:'editor'}}});
const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();
{const src=readFileSync(new URL('../app/entity-db/schema.ts',import.meta.url),'utf8');
 for(const name of ['work queue','jobs, runs and events','job message queues','one queue for agents and jobs','objects, classes and change records','class wiring','marks','readers and writers','methods','class extends','messages and tasks','changes by task and by time','platform classes are rows of the class table']){const block=new RegExp("name:'"+name+"',statements:\\(\\)=>(\\[[\\s\\S]*?\\n \\])\\},").exec(src)[1];
  for(const s of (0,eval)(block))await db.query(s);}}
const m=await import(new URL('platform/jobs.mjs',out).href);const {raised}=await import(new URL('stub-issues.mjs',out).href);const {tasks}=await import(new URL('stub-queue.mjs',out).href);
const settle=async id=>{for(let i=0;i<200;i++){const j=await m.getJob(db,id);if(j.lastStatus&&!j.runningUntil)return j;await new Promise(r=>setTimeout(r,10));}throw new Error('job did not finish: '+id);};

test('the built-in jobs are stored; a change survives the next start and can be restored',async()=>{
 const s=await m.syncBuiltins(db);assert.deepEqual(s.problems,[]);assert.ok(s.jobs>=30);
 assert.equal((await m.getJob(db,'data.social')).owner,'project');assert.equal((await m.getJob(db,'data.duplicates')).owner,'platform');
 await db.query(`update jobs set status='paused' where owner in ('platform','project')`);
 const before=await m.getJob(db,'data.counts');assert.deepEqual(before.triggers,[{every:'20m'}]);assert.equal(before.edited,false);
 const r=await m.setJob(db,{id:'data.counts',triggers:[{every:'5m'}],status:'paused',by:'collector'});assert.equal(r.ok,true);
 await m.syncBuiltins(db);const kept=await m.getJob(db,'data.counts');assert.deepEqual(kept.triggers,[{every:'5m'}]);assert.equal(kept.edited,true);assert.equal(kept.owner,'platform');
 await m.setJob(db,{id:'data.counts',restore:true,by:'operator'});const back=await m.getJob(db,'data.counts');assert.deepEqual(back.triggers,[{every:'20m'}]);assert.equal(back.edited,false);
 await db.query(`update jobs set status='paused' where owner in ('platform','project')`);
 const board=await m.jobBoard(db,'data');assert.ok(board.length>=10);assert.ok(board.every(j=>j.layer==='data'));
});
test('a job is checked before it is saved',async()=>{
 const up=await m.setJob(db,{id:'data.reach_up',script:'page.rebuild({})',by:'collector'});assert.equal(up.ok,false);assert.match(up.problems.join(' '),/page\.rebuild/);
 const bad=await m.setJob(db,{id:'data.bad',script:'let x = ',by:'collector'});assert.equal(bad.ok,false);
 const trig=await m.setJob(db,{id:'data.t',script:'return 1',triggers:[{every:'10s'}],by:'collector'});assert.equal(trig.ok,false);
 const name=await m.setJob(db,{id:'Bad Name',script:'return 1',by:'collector'});assert.equal(name.ok,false);
 assert.equal(await m.getJob(db,'data.reach_up'),null);
});
test('a timer starts a job; the run leaves a report; a timer can wake an agent',async()=>{
 const r=await m.setJob(db,{id:'work.wake_reviewer',title:'Wake the reviewer',script:'let t = message.send({topic: "weekly_review", target: "site", body: {why: "weekly"}})\nprint("asked")\nreturn t.queued.created',triggers:[{every:'1m'}],by:'manager'});
 assert.equal(r.ok,true);
 const d=await m.dispatch(db);assert.deepEqual(d.started,['work.wake_reviewer']);
 const j=await settle('work.wake_reviewer');assert.equal(j.lastStatus,'ok');
 assert.equal(tasks.at(-1).pool,'reviewer');assert.equal(tasks.at(-1).kind,'weekly_review');
 const run=(await m.jobRuns(db,'work.wake_reviewer'))[0];assert.equal(run.status,'ok');assert.equal(run.trigger,'timer');assert.equal(run.report.returned,true);assert.deepEqual(run.report.prints,['asked']);assert.equal(run.report.log[0].tool,'message.send');
 assert.deepEqual((await m.dispatch(db)).started,[]);
});
test('a message starts the jobs subscribed to its topic; the same thing merges; nothing sent before subscribing is delivered',async()=>{
 await m.emit(db,'thing.happened',{target:'a',n:0});
 await m.setJob(db,{id:'work.listener',script:'let x = args.message\nreturn x.target + ":" + str(x.merged) + ":" + str(len(x.items))',triggers:[{on:'thing.*',merge:'object'}],by:'manager'});
 assert.deepEqual((await m.dispatch(db)).started,[]);
 // Rule 1: the same topic and object, three times, is one waiting message that remembers all three.
 await m.emit(db,'thing.happened',{target:'a',n:1});await m.emit(db,'thing.happened',{target:'a',n:2});await m.emit(db,'thing.happened',{target:'a',n:3},80);
 await m.emit(db,'other.event',{target:'a'});await m.emit(db,'thing.happened',{target:'b',n:4});
 const q=await m.jobQueue(db,'work.listener');assert.equal(q.length,2);assert.deepEqual(q[0].objects,{a:3});assert.equal(q[0].merged,3);assert.equal(q[0].priority,80);
 // A run takes one message; the rest follows at once, without waiting for the next heartbeat.
 assert.deepEqual((await m.dispatch(db)).started,['work.listener']);
 for(let i=0;i<300&&(await m.jobQueue(db,'work.listener')).length;i++)await new Promise(r=>setTimeout(r,10));
 await settle('work.listener');
 const runs=await m.jobRuns(db,'work.listener');assert.equal(runs.length,2);assert.equal(runs[0].trigger,'message');
 assert.deepEqual(runs.map(r=>r.report.returned).reverse(),['a:3:3','b:1:1']);
 assert.deepEqual((await m.dispatch(db)).started,[]);
 const names=(await db.query(`select topic as name, body->>'job' job from messages where topic like 'job.%' order by id`)).rows;
 assert.ok(names.some(e=>e.name==='job.done'&&e.job==='work.listener'));
});
test('a whole topic can merge into one message listing its objects, sealed when full; a settle time lets a burst merge first; a failed run reports itself',async()=>{
 await m.setJob(db,{id:'work.batcher',script:'return args.message.targets',triggers:[{on:'batch.topic',merge:'topic',max:3}],by:'manager'});
 for(const t of ['a','b','a','c','d'])await m.emit(db,'batch.topic',{target:t});
 {const bq=await m.jobQueue(db,'work.batcher');assert.equal(bq.length,2);assert.deepEqual(bq.map(x=>x.objects),[{a:2,b:1,c:1},{d:1}]);}
 await m.dispatch(db);for(let i=0;i<300&&(await m.jobQueue(db,'work.batcher')).length;i++)await new Promise(r=>setTimeout(r,10));await settle('work.batcher');
 assert.deepEqual((await m.jobRuns(db,'work.batcher')).map(r=>r.report.returned).reverse(),[['a','b','c'],['d']]);
 // Settle: not delivered until the burst has been quiet for the set time.
 await m.setJob(db,{id:'work.patient',script:'return args.message.merged',triggers:[{on:'burst.topic',settle:'1h'}],by:'manager'});
 await m.emit(db,'burst.topic',{target:'x'});await m.emit(db,'burst.topic',{target:'x'});
 assert.deepEqual((await m.dispatch(db)).started,[]);
 await db.query(`update work_tasks set payload=jsonb_set(payload,'{last_at}',to_jsonb(now()-interval '2 hours')) where pool='work.patient' and status='queued'`);
 assert.deepEqual((await m.dispatch(db)).started,['work.patient']);await settle('work.patient');assert.equal((await m.jobRuns(db,'work.patient'))[0].report.returned,2);
 // The queue only sees to it that a message is processed; a failed run reports itself and the message is not redelivered.
 await m.setJob(db,{id:'work.fragile',script:'if (args.message.target == "bad") { stop("cannot do this one") }\nreturn "ok"',triggers:[{on:'fragile.topic',merge:'object'}],by:'manager'});
 const before=raised.length;
 await m.emit(db,'fragile.topic',{target:'bad'});await m.emit(db,'fragile.topic',{target:'good'});
 await m.dispatch(db);for(let i=0;i<300&&(await m.jobQueue(db,'work.fragile')).length;i++)await new Promise(r=>setTimeout(r,10));await settle('work.fragile');
 const fr=await m.jobRuns(db,'work.fragile',20);assert.equal(fr.length,2);assert.deepEqual(fr.map(r=>r.status).sort(),['ok','stopped']);
 assert.equal(raised.length,before+1);assert.match(raised.at(-1).detail,/cannot do this one/);
 assert.ok((await db.query(`select 1 from messages where topic='job.failed' and body->>'job'='work.fragile'`)).rows.length);
 // The default for a job: however many messages wait, one run, listing every object.
 await m.setJob(db,{id:'work.once',script:'return args.message.targets',triggers:[{on:'once.topic'}],by:'manager'});
 for(const t of ['p','q','p','r'])await m.emit(db,'once.topic',{target:t});
 assert.equal((await m.jobQueue(db,'work.once')).length,1);await m.dispatch(db);await settle('work.once');
 const once=await m.jobRuns(db,'work.once');assert.equal(once.length,1);assert.deepEqual(once[0].report.returned,['p','q','r']);
 // merge "none": every arrival is its own message.
 await m.setJob(db,{id:'work.each',script:'return args.message.merged',triggers:[{on:'each.topic',merge:'none',settle:'1h'}],by:'manager'});
 await m.emit(db,'each.topic',{target:'x'});await m.emit(db,'each.topic',{target:'x'});assert.equal((await m.jobQueue(db,'work.each')).length,2);
 assert.equal((await m.setJob(db,{id:'work.badtrigger',script:'return 1',triggers:[{on:'x.y',merge:'sometimes'}],by:'manager'})).ok,false);
});
test('by hand: the report comes straight back; a stop or failure returns to its keeper with the evidence',async()=>{
 await m.setJob(db,{id:'work.guarded',script:'let rows = args.rows\nif (rows < 10) { stop("too few rows", {rows: rows, usual: 200}) }\nreturn rows',by:'collector'});
 const job=await m.getJob(db,'work.guarded');
 const ok=await m.runJob(db,job,{trigger:'manual',args:{rows:200}});assert.equal(ok.ok,true);assert.equal(ok.returned,200);
 const n=raised.length;const bad=await m.runJob(db,job,{trigger:'manual',args:{rows:3}});
 assert.equal(bad.ok,false);assert.equal(bad.stopped.reason,'too few rows');assert.equal(raised.length,n+1);
 assert.match(raised.at(-1).title,/work\.guarded/);assert.match(raised.at(-1).detail,/too few rows/);assert.match(raised.at(-1).detail,/"usual":200/);
 assert.equal((await m.getJob(db,'work.guarded')).lastStatus,'stopped');
 assert.equal((await m.jobRuns(db,'work.guarded')).length,2);
});
test('a message is routed by its topic: to the agents of the layer that does the work, and to every job listening; loops are refused',async()=>{
 await m.setJob(db,{id:'work.on_page_fix',script:'return args.message.target',triggers:[{on:'page_fix'}],by:'manager'});
 const n=tasks.length;
 const a=await m.send(db,{topic:'page_fix',target:'cities',body:{issue:'broken link'},from:'collector',priority:70});
 assert.equal(a.queued.agents,'editor');assert.equal(tasks.length,n+1);assert.equal(tasks.at(-1).pool,'editor');assert.equal(tasks.at(-1).payload.issue,'broken link');assert.equal(tasks.at(-1).payload.chain,1);
 assert.deepEqual((await m.dispatch(db)).started,['work.on_page_fix']);await settle('work.on_page_fix');
 assert.equal((await m.jobRuns(db,'work.on_page_fix'))[0].report.returned,'cities');
 // A topic no agent works on reaches only the jobs that listen.
 const b=await m.send(db,{topic:'data.changed',body:{class:'city'}});assert.deepEqual(b.queued,{});assert.equal(tasks.length,n+1);
 const loop=await m.send(db,{topic:'page_fix',target:'cities',chain:m.MAX_CHAIN});assert.match(loop.refused,/chain/);assert.equal(tasks.length,n+1);
 await assert.rejects(()=>m.send(db,{topic:'Bad Topic'}));
 // Addressed to one layer: only that layer's agents get it, whatever the topic; jobs listening to the topic do not.
 const c=await m.send(db,{topic:'class.ready',to:'io_out',target:'city',body:{fields:40},from:'collector'});
 assert.equal(c.queued.agents,'editor');assert.equal(c.jobs,false);assert.equal(tasks.at(-1).kind,'message');assert.equal(tasks.at(-1).target,'class.ready:city');assert.equal(tasks.at(-1).payload.topic,'class.ready');
 const d=await m.send(db,{topic:'page_fix',to:'io_out',target:'cities'});assert.equal(tasks.at(-1).kind,'page_fix');assert.equal(d.jobs,false);
 assert.deepEqual((await m.dispatch(db)).started,[]);
 await assert.rejects(()=>m.send(db,{topic:'x.y',to:'nobody'}));
});
