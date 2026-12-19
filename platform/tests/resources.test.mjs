import test from 'node:test';import assert from 'node:assert/strict';import {scratch} from './_emit.mjs';
// The resources (resources.ts): what the platform runs on, as objects an administrator sees and decides about.
const {at}=scratch('resources-test');
const {openDb}=await at('open'),o=await at('objects'),layers=await at('layers'),res=await at('resources'),files=await at('files'),{installed}=await at('application');
const db=await openDb({memory:true});test.after(()=>db.close());
const boss=layers.callerFor('work','user:admin'),dana=layers.callerFor('data','user:dana');
const call=(c,tool,args)=>o.callTool(db,c,tool,args);

test('the platform writes down what it actually runs on; reading it again changes nothing that did not change',async()=>{
 const first=await res.check(db);assert.equal(first.checked,2);assert.deepEqual(first.changed.sort(),['database','files']);assert.deepEqual(first.unreachable,[]);
 const d=await call(boss,'resource.get',{id:'database'});
 assert.equal(d.kind,'database');assert.match(d.provider,/PostgreSQL/);assert.equal(d.status,'on');assert.ok(d.can.includes('relational'));assert.equal(d.reading.reachable,true);assert.equal(typeof d.reading.used.objects,'number');
 const f=await call(boss,'resource.get',{id:'files'});assert.equal(f.kind,'files');assert.match(f.where,/in memory/);assert.deepEqual(f.reading.used,{files:0,bytes:0});
 const again=await res.check(db);assert.deepEqual(again.changed.filter(x=>x==='files'),[]);            // the same reading is not a new version
 assert.equal((await call(boss,'resource.get',{id:'files'})).version,f.version);
 // a file arrives: the next reading says so
 await (await files.fileStore()).put(new TextEncoder().encode('id,name\n1,Bolt\n'));
 assert.deepEqual((await call(boss,'resource.check',{id:'files'})).changed,['files']);assert.equal((await call(boss,'resource.get',{id:'files'})).reading.used.files,1);
});
test('an address is written down without the name and password in it',()=>{
 assert.equal(res.placeOf('postgres://someone:hidden@db.example.org:5432/main'),'db.example.org:5432/main');assert.equal(res.placeOf(undefined),'given by the application');
});
test('an administrator decides; what is decided is kept, checked, and never a secret',async()=>{
 await call(boss,'resource.update',{id:'files',data:{limit:{bytes:5e10},note:'the attached disk'},reason:'set a ceiling'});
 await res.check(db);const f=await call(boss,'resource.get',{id:'files'});assert.deepEqual(f.limit,{bytes:5e10});assert.equal(f.note,'the attached disk');
 // every layer reads it, only the manager writes it
 assert.equal((await call(dana,'resource.get',{id:'database'})).kind,'database');
 await assert.rejects(()=>call(dana,'resource.update',{id:'files',data:{note:'mine'},reason:'let me'}),/not one of your tools|only|layer/i);
 // what cannot be decided
 await assert.rejects(()=>call(boss,'resource.update',{id:'database',data:{status:'off'},reason:'turn it off'}),/cannot be turned off from inside/);
 await assert.rejects(()=>call(boss,'resource.update',{id:'files',data:{status:'off'},reason:'turn it off'}),/holds 1 file in use: move them/);
 await assert.rejects(()=>call(boss,'resource.update',{id:'files',data:{status:'maybe'},reason:'try this'}),/status is on or off/);
 await assert.rejects(()=>call(boss,'resource.create',{id:'archive',data:{kind:'files',where:'s3://someone:hidden@bucket'},reason:'a second store'}),/must not carry a name and password/);
 await assert.rejects(()=>call(boss,'resource.create',{id:'thing',data:{kind:'spaceship'},reason:'a new kind'}),/kind is one of/);
 // one the administrator adds
 await call(boss,'resource.create',{id:'archive',data:{kind:'files',provider:'object storage',where:'bucket archive, region us-central1',key_name:'ARCHIVE_KEY',status:'off'},reason:'a second store'});
 assert.equal((await call(boss,'resource.list',{where:{kind:'files'}})).rows.length,2);
});
test('the platform brings the job that reads its resources every hour; an application cannot replace it',async()=>{
 const app=await installed();const j=app.jobs.find(x=>x.id==='work.resources');assert.ok(j);assert.deepEqual(j.triggers,[{every:'1h'}]);
 const {install}=await at('application');assert.throws(()=>install({jobs:[{id:'work.resources',layer:'work',title:'mine',triggers:[],script:'return 1'}]}),/one of the platform's own jobs/);
 const jobs=await at('jobs');await jobs.syncBuiltins(db);
 const r=await call(boss,'job.run',{id:'work.resources'});assert.equal(r.ok,true,JSON.stringify(r).slice(0,300));assert.equal(r.returned.checked,2);
});
