import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import ts from 'typescript';
// Jobs (app/jobs/store.ts) against in-memory PGlite: saving with checks, the three triggers (timer, event, by hand),
// run reports, failures coming back, and the platform's own jobs keeping an operator's or agent's change.
const out=new URL('../node_modules/.cache/job-store-test/',import.meta.url);mkdirSync(out,{recursive:true});
const stubs={'@/app/ops/issues':'./stub-issues.mjs','@/app/work/queue':'./stub-queue.mjs','@/app/work/kinds':'./stub-kinds.mjs'};
for(const f of ['script','programs','builtin','store']){
 let js=ts.transpileModule(readFileSync(new URL(`../app/jobs/${f}.ts`,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 js=js.replace(/(from\s*|import\()\s*(['"])([^'"]+)\2/g,(m,pre,q,spec)=>stubs[spec]?`${pre}'${stubs[spec]}'`:spec.startsWith('./')?`${pre}'${spec}.mjs'`:m);
 writeFileSync(new URL(f+'.mjs',out),js);
}
writeFileSync(new URL('stub-issues.mjs',out),`export const raised=[];export async function raiseIssue(db,i){raised.push(i);return {isNew:true};}`);
writeFileSync(new URL('stub-kinds.mjs',out),`export const KINDS={weekly_review:{pool:'reviewer'},page_fix:{pool:'editor'}};`);
writeFileSync(new URL('stub-queue.mjs',out),`export const tasks=[];export async function enqueue(db,t){tasks.push(t);return {id:'t'+tasks.length,created:true};}`);
const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();
{const src=readFileSync(new URL('../app/entity-db/schema.ts',import.meta.url),'utf8');const block=/\{version:54,name:'jobs, runs and events',statements:\(\)=>(\[[\s\S]*?\n \])\},/.exec(src)[1];
 for(const s of (0,eval)(block))await db.query(s);}
const m=await import(new URL('store.mjs',out).href);const {raised}=await import(new URL('stub-issues.mjs',out).href);const {tasks}=await import(new URL('stub-queue.mjs',out).href);
const settle=async id=>{for(let i=0;i<200;i++){const j=await m.getJob(db,id);if(j.lastStatus&&!j.runningUntil)return j;await new Promise(r=>setTimeout(r,10));}throw new Error('job did not finish: '+id);};

test('the built-in jobs are stored; a change survives the next start and can be restored',async()=>{
 const s=await m.syncBuiltins(db);assert.deepEqual(s.problems,[]);assert.ok(s.jobs>=30);
 await db.query(`update jobs set status='paused' where owner='platform'`);
 const before=await m.getJob(db,'data.counts');assert.deepEqual(before.triggers,[{every:'20m'}]);assert.equal(before.edited,false);
 const r=await m.setJob(db,{id:'data.counts',triggers:[{every:'5m'}],status:'paused',by:'collector'});assert.equal(r.ok,true);
 await m.syncBuiltins(db);const kept=await m.getJob(db,'data.counts');assert.deepEqual(kept.triggers,[{every:'5m'}]);assert.equal(kept.edited,true);assert.equal(kept.owner,'platform');
 await m.setJob(db,{id:'data.counts',restore:true,by:'operator'});const back=await m.getJob(db,'data.counts');assert.deepEqual(back.triggers,[{every:'20m'}]);assert.equal(back.edited,false);
 await db.query(`update jobs set status='paused' where owner='platform'`);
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
 const r=await m.setJob(db,{id:'work.wake_reviewer',title:'Wake the reviewer',script:'let t = msg.send({topic: "weekly_review", target: "site", body: {why: "weekly"}})\nprint("asked")\nreturn t.queued.created',triggers:[{every:'1m'}],by:'manager'});
 assert.equal(r.ok,true);
 const d=await m.dispatch(db);assert.deepEqual(d.started,['work.wake_reviewer']);
 const j=await settle('work.wake_reviewer');assert.equal(j.lastStatus,'ok');
 assert.equal(tasks.at(-1).pool,'reviewer');assert.equal(tasks.at(-1).kind,'weekly_review');
 const run=(await m.jobRuns(db,'work.wake_reviewer'))[0];assert.equal(run.status,'ok');assert.equal(run.trigger,'timer');assert.equal(run.report.returned,true);assert.deepEqual(run.report.prints,['asked']);assert.equal(run.report.log[0].tool,'msg.send');
 assert.deepEqual((await m.dispatch(db)).started,[]);
});
test('an event starts a job with the events as its arguments; past events are not replayed',async()=>{
 await m.emit(db,'thing.happened',{n:0});
 await m.setJob(db,{id:'work.listener',script:'let ns = []\nfor (e of args.events) { push(ns, e.n) }\nreturn ns',triggers:[{on:'thing.*'}],by:'manager'});
 assert.deepEqual((await m.dispatch(db)).started,[]);
 await m.emit(db,'thing.happened',{n:1});await m.emit(db,'other.event',{n:9});await m.emit(db,'thing.changed',{n:2});
 assert.deepEqual((await m.dispatch(db)).started,['work.listener']);await settle('work.listener');
 const run=(await m.jobRuns(db,'work.listener'))[0];assert.equal(run.trigger,'event');assert.deepEqual(run.report.returned,[1,2]);
 assert.deepEqual((await m.dispatch(db)).started,[]);
 // Every run emits its own event, which another job can listen to.
 const names=(await db.query(`select name, payload->>'job' job from platform_events where name like 'job.%' order by id`)).rows;
 assert.ok(names.some(e=>e.name==='job.done'&&e.job==='work.listener'));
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
 await m.setJob(db,{id:'work.on_page_fix',script:'return args.events[0].target',triggers:[{on:'page_fix'}],by:'manager'});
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
 const c=await m.send(db,{topic:'class.ready',to:'present',target:'city',body:{fields:40},from:'collector'});
 assert.equal(c.queued.agents,'editor');assert.equal(c.jobs,false);assert.equal(tasks.at(-1).kind,'message');assert.equal(tasks.at(-1).target,'class.ready:city');assert.equal(tasks.at(-1).payload.topic,'class.ready');
 const d=await m.send(db,{topic:'page_fix',to:'present',target:'cities'});assert.equal(tasks.at(-1).kind,'page_fix');assert.equal(d.jobs,false);
 assert.deepEqual((await m.dispatch(db)).started,[]);
 await assert.rejects(()=>m.send(db,{topic:'x.y',to:'nobody'}));
});
