import test from 'node:test';import assert from 'node:assert/strict';import {scratch} from './_emit.mjs';
// Jobs and messages (jobs.ts, queue.ts) on their own: saving with checks, the three ways a job starts (timer, message,
// by hand), run reports, failures coming back, how messages merge in a queue and how they are routed. With no
// application the queues are those of the layers' own agents (io_in, data, refine, io_out, audit, work).
// What only an application can bring is installed here, as small as it can be: two jobs of its own, two kinds of work,
// and two hooks that only note what the platform hands them.
const {at}=scratch('jobs-test');
const {openDb}=await at('open'),application=await at('application');
const tasks=[],raised=[];
application.install({
 jobs:[{id:'data.tally',layer:'data',title:'Tally the stock',triggers:[{every:'20m'}],script:'return 1'},
  {project:true,id:'data.recount',layer:'data',title:'Recount one shelf',triggers:[],script:'return 2'},
  {id:'audit.sweep',layer:'audit',title:'Sweep',triggers:[{on:'job.failed'}],script:'return 3'}],
 workKinds:{stock_count:{pool:'audit'},shelf_fix:{pool:'io_out'}},
 hooks:{redirectWork:async(_db,t)=>{tasks.push(t);return null;},raiseIssue:async(_db,i)=>{raised.push(i);return {isNew:true};}},
});
const db=await openDb({memory:true});
const m=await at('jobs'),queue=await at('queue');
const settle=async id=>{for(let i=0;i<300;i++){const j=await m.getJob(db,id);if(j.lastStatus&&!j.runningUntil)return j;await new Promise(r=>setTimeout(r,10));}throw new Error('job did not finish: '+id);};
const drained=async id=>{for(let i=0;i<300&&(await m.jobQueue(db,id)).length;i++)await new Promise(r=>setTimeout(r,10));};
const pauseOwn=()=>db.query(`update jobs set status='paused' where owner in ('platform','project')`);

test('the jobs an application brings are stored at start, with the layers and their agents; a change survives the next start and can be restored',async()=>{
 const s=await m.syncBuiltins(db);assert.deepEqual(s.problems,[]);assert.ok(s.jobs>=3);
 assert.equal((await m.getJob(db,'data.recount')).owner,'project');assert.equal((await m.getJob(db,'data.tally')).owner,'platform');
 await pauseOwn();
 const before=await m.getJob(db,'data.tally');assert.deepEqual(before.triggers,[{every:'20m'}]);assert.equal(before.edited,false);
 const r=await m.setJob(db,{id:'data.tally',triggers:[{every:'5m'}],status:'paused',by:'data'});assert.equal(r.ok,true);
 await m.syncBuiltins(db);const kept=await m.getJob(db,'data.tally');assert.deepEqual(kept.triggers,[{every:'5m'}]);assert.equal(kept.edited,true);assert.equal(kept.owner,'platform');assert.equal(kept.status,'paused');
 await m.setJob(db,{id:'data.tally',restore:true,by:'operator'});const back=await m.getJob(db,'data.tally');assert.deepEqual(back.triggers,[{every:'20m'}]);assert.equal(back.edited,false);
 await pauseOwn();
 const board=await m.jobBoard(db,'data');assert.deepEqual(board.map(j=>j.id).filter(id=>['data.recount','data.tally'].includes(id)),['data.recount','data.tally']);assert.ok(board.every(j=>j.layer==='data'));
 {const ids=(await m.listJobs(db)).map(j=>j.id);for(const id of ['audit.sweep','data.recount','data.tally'])assert.ok(ids.includes(id),id);}
 // With no agents installed, each layer has an agent named after it, stored as an object; each layer names its agent.
 assert.deepEqual((await db.query(`select id from objects where kind='agent' order by id`)).rows.map(r=>r.id),['audit','data','io_in','io_out','refine','work']);
 assert.deepEqual((await db.query(`select id, data->>'agent' agent from objects where kind='layer' order by id`)).rows.map(r=>[r.id,r.agent]),[['audit','audit'],['data','data'],['io_in','io_in'],['io_out','io_out'],['refine','refine'],['work','work']]);
});

test('a job is checked before it is saved',async()=>{
 const up=await m.setJob(db,{id:'data.reach_up',script:'user.issue_key({id: "x"})',by:'data'});assert.equal(up.ok,false);assert.match(up.problems.join(' '),/user\.issue_key/);
 const bad=await m.setJob(db,{id:'data.bad',script:'let x = ',by:'data'});assert.equal(bad.ok,false);
 const trig=await m.setJob(db,{id:'data.t',script:'return 1',triggers:[{every:'10s'}],by:'data'});assert.equal(trig.ok,false);
 const name=await m.setJob(db,{id:'Bad Name',script:'return 1',by:'data'});assert.equal(name.ok,false);
 assert.equal((await m.setJob(db,{id:'nowhere.x',script:'return 1',by:'data'})).ok,false);
 assert.equal((await m.setJob(db,{id:'data.s',script:'return 1',status:'sleeping',by:'data'})).ok,false);
 assert.equal((await m.setJob(db,{id:'data.empty',by:'data'})).ok,false);
 assert.equal(await m.getJob(db,'data.reach_up'),null);
 assert.deepEqual(m.triggerProblems([{every:'1h'},{on:'item.changed',action:'update',field:'count'},{on:'job.*',merge:'none',settle:'30s'}]),[]);
 assert.equal(m.triggerProblems('hourly').length,1);assert.equal(m.triggerProblems([{on:'stock.moved',action:'create'}]).length,1);
});

test('a timer starts a job; the run leaves a report; a timer can wake an agent',async()=>{
 const r=await m.setJob(db,{id:'work.wake_audit',title:'Wake the auditor',script:'let t = message.send({topic: "stock_count", target: "site", body: {why: "weekly"}})\nprint("asked")\nreturn t.queued.created',triggers:[{every:'1m'}],by:'work'});
 assert.equal(r.ok,true,(r.problems||[]).join(' '));
 const d=await m.dispatch(db);assert.deepEqual(d.started,['work.wake_audit']);
 const j=await settle('work.wake_audit');assert.equal(j.lastStatus,'ok');
 assert.equal(tasks.at(-1).pool,'audit');assert.equal(tasks.at(-1).kind,'stock_count');
 const run=(await m.jobRuns(db,'work.wake_audit'))[0];assert.equal(run.status,'ok');assert.equal(run.trigger,'timer');assert.equal(run.report.returned,true);assert.deepEqual(run.report.prints,['asked']);assert.equal(run.report.log[0].tool,'message.send');
 assert.deepEqual((await m.dispatch(db)).started,[]);
 // The work waits in the agent's queue; one agent takes it, and its end is a message too.
 const t=await queue.claim(db,'audit');assert.equal(t.kind,'stock_count');assert.equal(t.target,'site');assert.equal(t.payload.why,'weekly');assert.equal(await queue.claim(db,'audit'),null);
 await queue.finish(db,t.id,'done',{counted:12});
 assert.ok((await db.query(`select 1 from messages where topic='task.done' and body->>'task'=$1`,[t.id])).rows.length);
});

test('a message starts the jobs subscribed to its topic; the same thing merges; nothing sent before subscribing is delivered',async()=>{
 await m.emit(db,'thing.happened',{target:'a',n:0});
 await m.setJob(db,{id:'work.listener',script:'let x = args.message\nreturn x.target + ":" + str(x.merged) + ":" + str(len(x.items))',triggers:[{on:'thing.*',merge:'object'}],by:'work'});
 assert.deepEqual((await m.dispatch(db)).started,[]);
 // Rule 1: the same topic and object, three times, is one waiting message that remembers all three.
 await m.emit(db,'thing.happened',{target:'a',n:1});await m.emit(db,'thing.happened',{target:'a',n:2});await m.emit(db,'thing.happened',{target:'a',n:3},80);
 await m.emit(db,'other.event',{target:'a'});await m.emit(db,'thing.happened',{target:'b',n:4});
 const q=await m.jobQueue(db,'work.listener');assert.equal(q.length,2);assert.deepEqual(q[0].objects,{a:3});assert.equal(q[0].merged,3);assert.equal(q[0].priority,80);
 // A run takes one message; the rest follows at once, without waiting for the next heartbeat.
 assert.deepEqual((await m.dispatch(db)).started,['work.listener']);
 await drained('work.listener');await settle('work.listener');
 const runs=await m.jobRuns(db,'work.listener');assert.equal(runs.length,2);assert.equal(runs[0].trigger,'message');
 assert.deepEqual(runs.map(r=>r.report.returned).reverse(),['a:3:3','b:1:1']);
 assert.deepEqual((await m.dispatch(db)).started,[]);
 const names=(await db.query(`select topic as name, body->>'job' job from messages where topic like 'job.%' order by id`)).rows;
 assert.ok(names.some(e=>e.name==='job.done'&&e.job==='work.listener'));
});

test('a whole topic can merge into one message listing its objects, sealed when full; a settle time lets a burst merge first; a failed run reports itself',async()=>{
 await m.setJob(db,{id:'work.batcher',script:'return args.message.targets',triggers:[{on:'batch.topic',merge:'topic',max:3}],by:'work'});
 for(const t of ['a','b','a','c','d'])await m.emit(db,'batch.topic',{target:t});
 {const bq=await m.jobQueue(db,'work.batcher');assert.equal(bq.length,2);assert.deepEqual(bq.map(x=>x.objects),[{a:2,b:1,c:1},{d:1}]);}
 await m.dispatch(db);await drained('work.batcher');await settle('work.batcher');
 assert.deepEqual((await m.jobRuns(db,'work.batcher')).map(r=>r.report.returned).reverse(),[['a','b','c'],['d']]);
 // Settle: not delivered until the burst has been quiet for the set time.
 await m.setJob(db,{id:'work.patient',script:'return args.message.merged',triggers:[{on:'burst.topic',settle:'1h'}],by:'work'});
 await m.emit(db,'burst.topic',{target:'x'});await m.emit(db,'burst.topic',{target:'x'});
 assert.deepEqual((await m.dispatch(db)).started,[]);
 await db.query(`update work_tasks set payload=jsonb_set(payload,'{last_at}',to_jsonb(now()-interval '2 hours')) where pool='work.patient' and status='queued'`);
 assert.deepEqual((await m.dispatch(db)).started,['work.patient']);await settle('work.patient');assert.equal((await m.jobRuns(db,'work.patient'))[0].report.returned,2);
 // The queue only sees to it that a message is processed; a failed run reports itself and the message is not redelivered.
 await m.setJob(db,{id:'work.fragile',script:'if (args.message.target == "bad") { stop("cannot do this one") }\nreturn "ok"',triggers:[{on:'fragile.topic',merge:'object'}],by:'work'});
 const before=raised.length;
 await m.emit(db,'fragile.topic',{target:'bad'});await m.emit(db,'fragile.topic',{target:'good'});
 await m.dispatch(db);await drained('work.fragile');await settle('work.fragile');
 const fr=await m.jobRuns(db,'work.fragile',20);assert.equal(fr.length,2);assert.deepEqual(fr.map(r=>r.status).sort(),['ok','stopped']);
 assert.equal(raised.length,before+1);assert.match(raised.at(-1).detail,/cannot do this one/);
 assert.ok((await db.query(`select 1 from messages where topic='job.failed' and body->>'job'='work.fragile'`)).rows.length);
 // The default for a job: however many messages wait, one run, listing every object.
 await m.setJob(db,{id:'work.once',script:'return args.message.targets',triggers:[{on:'once.topic'}],by:'work'});
 for(const t of ['p','q','p','r'])await m.emit(db,'once.topic',{target:t});
 assert.equal((await m.jobQueue(db,'work.once')).length,1);await m.dispatch(db);await settle('work.once');
 const once=await m.jobRuns(db,'work.once');assert.equal(once.length,1);assert.deepEqual(once[0].report.returned,['p','q','r']);
 // merge "none": every arrival is its own message.
 await m.setJob(db,{id:'work.each',script:'return args.message.merged',triggers:[{on:'each.topic',merge:'none',settle:'1h'}],by:'work'});
 await m.emit(db,'each.topic',{target:'x'});await m.emit(db,'each.topic',{target:'x'});assert.equal((await m.jobQueue(db,'work.each')).length,2);
 assert.equal((await m.setJob(db,{id:'work.badtrigger',script:'return 1',triggers:[{on:'x.y',merge:'sometimes'}],by:'work'})).ok,false);
});

test('by hand: the report comes straight back; a stop or failure returns to its keeper with the evidence',async()=>{
 await m.setJob(db,{id:'work.guarded',script:'let rows = args.rows\nif (rows < 10) { stop("too few rows", {rows: rows, usual: 200}) }\nreturn rows',by:'data'});
 const job=await m.getJob(db,'work.guarded');
 const ok=await m.runJob(db,job,{trigger:'manual',args:{rows:200}});assert.equal(ok.ok,true);assert.equal(ok.returned,200);
 const n=raised.length;const bad=await m.runJob(db,job,{trigger:'manual',args:{rows:3}});
 assert.equal(bad.ok,false);assert.equal(bad.stopped.reason,'too few rows');assert.equal(raised.length,n+1);
 assert.match(raised.at(-1).title,/work\.guarded/);assert.match(raised.at(-1).title,/written by data/);assert.match(raised.at(-1).detail,/too few rows/);assert.match(raised.at(-1).detail,/"usual":200/);
 assert.equal((await m.getJob(db,'work.guarded')).lastStatus,'stopped');
 const runs=await m.jobRuns(db,'work.guarded');assert.equal(runs.length,2);assert.deepEqual(runs.map(r=>[r.trigger,r.status]),[['manual','stopped'],['manual','ok']]);
});

test('a message is routed by its topic: to the agent of the layer that does the work, and to every job listening; loops are refused',async()=>{
 await m.setJob(db,{id:'work.on_shelf_fix',script:'return args.message.target',triggers:[{on:'shelf_fix'}],by:'work'});
 const n=tasks.length;
 const a=await m.send(db,{topic:'shelf_fix',target:'bolts',body:{issue:'broken shelf'},from:'data',priority:70});
 assert.equal(a.queued.agents,'io_out');assert.equal(tasks.length,n+1);assert.equal(tasks.at(-1).pool,'io_out');assert.equal(tasks.at(-1).payload.issue,'broken shelf');assert.equal(tasks.at(-1).payload.chain,1);
 assert.deepEqual((await m.dispatch(db)).started,['work.on_shelf_fix']);await settle('work.on_shelf_fix');
 assert.equal((await m.jobRuns(db,'work.on_shelf_fix'))[0].report.returned,'bolts');
 // A topic no agent works on reaches only the jobs that listen.
 const b=await m.send(db,{topic:'stock.moved',body:{class:'item'}});assert.deepEqual(b.queued,{});assert.equal(tasks.length,n+1);
 const loop=await m.send(db,{topic:'shelf_fix',target:'bolts',chain:m.MAX_CHAIN});assert.match(loop.refused,/chain/);assert.equal(tasks.length,n+1);
 await assert.rejects(()=>m.send(db,{topic:'Bad Topic'}));
 // Addressed to one layer: only that layer's agent gets it, whatever the topic; jobs listening to the topic do not.
 const c=await m.send(db,{topic:'class.ready',to:'io_out',target:'item',body:{fields:40},from:'data'});
 assert.equal(c.queued.agents,'io_out');assert.equal(c.jobs,false);assert.equal(tasks.at(-1).kind,'message');assert.equal(tasks.at(-1).target,'class.ready:item');assert.equal(tasks.at(-1).payload.topic,'class.ready');
 const d=await m.send(db,{topic:'shelf_fix',to:'io_out',target:'bolts'});assert.equal(tasks.at(-1).kind,'shelf_fix');assert.equal(d.jobs,false);
 assert.deepEqual((await m.dispatch(db)).started,[]);
 await assert.rejects(()=>m.send(db,{topic:'x.y',to:'nobody'}));
 // The same work asked again while it waits is one piece of work that remembers every request (here three: a, d and this one).
 const e=await m.send(db,{topic:'shelf_fix',to:'io_out',target:'bolts',priority:90});assert.equal(e.queued.created,false);assert.equal(d.queued.created,false);assert.equal(e.queued.task,a.queued.task);
 const w=(await db.query(`select priority, jsonb_array_length(payload->'requests')::int n, jsonb_array_length(messages)::int msgs from work_tasks where id=$1::uuid`,[d.queued.task])).rows[0];assert.deepEqual(w,{priority:90,n:3,msgs:3});
});
