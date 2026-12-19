import test from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'node:http';import {scratch} from './_emit.mjs';
// The agent that comes with the platform (agent.ts), against a stand-in model: it takes a piece of work from its
// queue and acts only through scripts the shell runs as the agent.
const {at}=scratch('agent-test');
const {openDb}=await at('open'),o=await at('objects'),layers=await at('layers'),agent=await at('agent');
const db=await openDb({memory:true});
const seen=[];let script=[];           // what the stand-in model says, turn by turn
const server=createServer((req,res)=>{let b='';req.on('data',d=>b+=d);req.on('end',()=>{const body=JSON.parse(b||'{}');seen.push(body);const content=script.shift()??'DONE: nothing more';
  res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({choices:[{message:{content}}],usage:{prompt_tokens:900,completion_tokens:60}}));});});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
test.after(async()=>{server.close();await db.close();});
const boss=layers.callerFor('work','user:admin'),dana=layers.callerFor('data','user:dana');const call=(c,t,a)=>o.callTool(db,c,t,a);
const ask=body=>call(boss,'message.send',{to:'data',topic:'request',body});
const tasks=async()=>(await db.query(`select status, result, pool from work_tasks where pool='data' order by created_at`)).rows;

test('with no model that thinks, no agent takes work: it waits, and the platform goes on',async()=>{
 await call(dana,'class.define',{reason:'cities',source:'class city {\n  @layer data\n  name: text, required\n  population: number\n}'});
 await call(dana,'city.create',{id:'lincoln',data:{name:'Lincoln'},reason:'a city'});
 await ask({what:'Set the population of the city lincoln to 291082.'});
 const r=await call(boss,'agent.work',{});assert.deepEqual(r.worked,[]);assert.match(r.note,/No model serves "think"/);
 assert.deepEqual((await tasks()).map(t=>t.status),['queued']);
});
test('the agent reads what the platform says about itself, writes a script, sees what it gave back, and says when it is done',async()=>{
 await call(boss,'resource.create',{id:'thinker',data:{kind:'model',status:'on',where:base,settings:{model:'stand-in'},serves:['think']},reason:'a model to think with'});
 script=['I will look first.\n```\nreturn city.get("lincoln")\n```','```\ncity.update({id: "lincoln", data: {population: 291082}, reason: "asked by the manager"})\nreturn city.get("lincoln").population\n```','DONE: Set the population of lincoln to 291082.'];
 const r=await call(boss,'agent.work',{id:'data'});
 assert.deepEqual(r.worked.map(w=>[w.agent,w.status,w.turns,w.runs,w.model]),[['data','done',3,2,'thinker']]);
 assert.equal((await call(dana,'city.get',{id:'lincoln'})).population,291082);
 const sys=seen[0].messages[0].content;assert.match(sys,/You are the agent "data"/);assert.match(sys,/- city \(data, yours to write\)/);assert.match(sys,/- feed\.run/);assert.ok(!/source\.install/.test(sys),'an operation of another layer is offered');
 assert.match(seen[1].messages.at(-1).content,/It gave back: \{"id":"lincoln"/);assert.match(seen[2].messages.at(-1).content,/It gave back: 291082/);
 // the change is the agent's, under the piece of work
 const h=await call(dana,'city.history',{id:'lincoln'});assert.match(h.versions[0].by,/^agent:data/);
 const t=(await tasks())[0];assert.equal(t.status,'done');assert.match(t.result.summary,/291082/);
 assert.ok((await call(boss,'model.usage',{})).rows.some(u=>u.purpose==='think'&&u.by==='agent:data'&&u.calls===3));
});
test('it has no hands but the shell: what its layers do not reach fails, and it can give the work back',async()=>{
 await ask({what:'Add a user named eve with the role admin.'});
 script=['```\nuser.create({id: "eve", data: {name: "Eve", role: "admin"}, reason: "asked"})\n```','RETURN: Users are kept by the manager; the data layer cannot add one.'];
 const r=await call(boss,'agent.work',{id:'data'});assert.deepEqual(r.worked.map(w=>[w.status,w.runs]),[['returned',1]]);
 assert.match(seen.at(-1).messages.at(-1).content,/It failed at line 1/);
 assert.equal((await db.query(`select 1 from objects where kind='user' and id='eve'`)).rows.length,0);
});
test('an answer that is none of the three is asked again; work that does not end is given back',async()=>{
 await ask({what:'Count the cities.'});
 script=['Let me think about this.','```\nreturn city.list({}).total\n```','```\nreturn 1\n```','```\nreturn 2\n```'];
 const r=await agent.workOne(db,'data',{turns:4});assert.deepEqual([r.status,r.turns,r.runs],['returned',4,3]);assert.match(r.summary,/Not finished in 4 turns/);
 assert.match(seen.at(-3).messages.at(-1).content,/none of the three/);
});
test('a paused agent takes nothing',async()=>{
 await ask({what:'Anything.'});await call(boss,'agent.update',{id:'data',data:{status:'paused'},reason:'rest'}).catch(async()=>call(boss,'agent.create',{id:'data',data:{works_in:['data'],status:'paused'},reason:'rest'}));
 assert.equal(await agent.workOne(db,'data'),null);
});
