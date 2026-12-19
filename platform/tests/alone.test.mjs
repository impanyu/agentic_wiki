import test from 'node:test';import assert from 'node:assert/strict';import {scratch} from './_emit.mjs';
// The platform on its own: a database with nothing in it, the platform's own schema, and no application installed.
// Everything here is done in the platform's language — a class with fields and methods, a class that extends it,
// objects, a job started by a message — which is what makes the platform general: an application is what is
// written on it, not what it is made of.
const {at}=scratch('alone-test');
const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();db.kind='pglite';db.tx=fn=>db.transaction(t=>fn({query:(q,p)=>t.query(q,p)}));db.close=async()=>{};
const schema=await at('schema'),o=await at('objects'),jobs=await at('jobs'),app=await at('application'),layers=await at('layers');
const data=layers.callerFor('data','tester:1'),manager=layers.callerFor('work','tester:2');

test('the platform starts on an empty database, with no application',async()=>{
 const m=await schema.migratePlatform(db);assert.deepEqual(m.applied,[1,2,3,4,5,6]);assert.deepEqual((await schema.migratePlatform(db)).applied,[]);
 const a=await app.installed();assert.deepEqual([Object.keys(a.classes),a.jobs.map(j=>j.id)],[[],['data.feeds','data.vectors','work.resources']]);
 // The native methods the platform itself brings: what its language cannot do for itself.
 assert.deepEqual(Object.keys(a.operations).sort(),['agent.work','change.back_to','class.define','class.embed','class.install','class.library','connection.begin','connection.connect','connection.disconnect','connection.mine','feed.due','feed.run','feed.state','file.inspect','job.run','message.map','message.send','model.embed','model.extract','model.served','model.usage','resource.check','source.ask','source.check','source.install','source.library','task.cleanup','task.undo','user.issue_key','user.revoke_keys']);
 // Only the classes the platform is made of exist.
 const names=(await o.describe(db,manager,{})).classes.map(c=>c.class);
 assert.deepEqual(names.sort(),['admin_page','agent','change','class','connection','feed','file','job','layer','link','message','resource','source','task','user']);
});

test('classes, objects, methods and inheritance are written in the platform\'s language alone',async()=>{
 const r=await o.define(db,data,{reason:'a first class',source:`
class account {
  owner: text required
  balance: number
  method deposit(amount) "Add money" {
    if (amount <= 0) { throw "amount must be positive" }
    return self.update({id: args.id, data: {balance: this.balance + amount}, reason: "deposit"})
  }
  method describe() { return this.owner + " has " + str(this.balance) }
  static method total() { return sum(self.list({}).rows.map(a => a.balance)) }
}
class savings extends account {
  rate: number
  method describe() { return super.describe() + " at " + str(this.rate) + "%" }
}`});
 assert.deepEqual(r.defined.map(d=>d.class),['account','savings']);assert.deepEqual(r.problems||[],[]);
 await o.callTool(db,data,'account.create',{id:'a1',data:{owner:'Ada',balance:10},reason:'opened'});
 await o.callTool(db,data,'savings.create',{id:'s1',data:{owner:'Bo',balance:100,rate:2},reason:'opened'});
 await o.callTool(db,data,'account.deposit',{id:'a1',amount:5});
 assert.equal((await o.callTool(db,data,'account.get',{id:'a1'})).balance,15);
 assert.equal(await o.callTool(db,data,'savings.describe',{id:'s1'}),'Bo has 100 at 2%');
 await assert.rejects(o.callTool(db,data,'account.deposit',{id:'a1',amount:-1}),/amount must be positive/);
 // Every write left a change record; the object goes back to what it was.
 const h=await o.history(db,data,{class:'account',id:'a1'});assert.equal(h.versions.length,2);
 // The layer rule holds with no application: the way out does not write the data layer, and the way in does not read the way out.
 await assert.rejects(o.callTool(db,layers.callerFor('io_out','x:1'),'account.create',{id:'a2',data:{owner:'Cy'},reason:'not mine'}),/belongs to the data layer/);
});

test('a job written in the language is started by a message about an object',async()=>{
 const made=await o.define(db,data,{reason:'a ledger and a job',source:`
class ledger_line {
  account: text
  note: text
}
job data.note_change on account.changed {
  let a = account.get({id: args.message.target})
  new ledger_line({id: args.message.target + "-n", account: args.message.target, note: a.describe()}, "noted")
  return a.balance
}`});
 assert.deepEqual(made.problems||[],[]);
 await o.callTool(db,data,'account.deposit',{id:'a1',amount:1});
 // The message waits in the job's queue; the dispatcher starts the job, which runs on its own.
 let lines=[];
 for(let i=0;i<40&&!lines.length;i++){await jobs.dispatch(db);await new Promise(r=>setTimeout(r,100));lines=(await o.callTool(db,data,'ledger_line.list',{})).rows;}
 if(!lines.length)console.log(JSON.stringify((await db.query('select kind,pool,target,status,result from work_tasks')).rows).slice(0,1200));
 assert.ok(lines.some(l=>l.account==='a1'&&l.note==='Ada has 16'),JSON.stringify(lines));
});

test('with no application the platform has one agent per layer, named after its layer, and each layer\'s work goes to it',async()=>{
 const {installed,agentsOf,queuesOf}=await at('application');const app=await installed();
 assert.deepEqual(agentsOf(app).map(a=>a.id),['io_in','data','refine','io_out','audit','work']);
 assert.deepEqual(queuesOf(app),{io_in:'io_in',data:'data',refine:'refine',io_out:'io_out',audit:'audit',work:'work'});
});
