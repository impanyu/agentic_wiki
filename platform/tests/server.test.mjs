import test from 'node:test';import assert from 'node:assert/strict';import {scratch} from './_emit.mjs';
// The platform as a service of its own: its own database, its own users and keys, and the shell over HTTP — with no
// application and no agent. A person with a key does everything an agent would, in the same language.
const {at}=scratch('server-test');
const {openDb}=await at('open'),{serve}=await at('server'),access=await at('access'),layers=await at('layers');
const db=await openDb({memory:true});const s=await serve(db,{});test.after(async()=>{await s.close();await db.close();});
const ask=async(path,key,body)=>{const r=await fetch('http://127.0.0.1:'+s.port+path,{method:body?'POST':'GET',headers:{...(key?{authorization:'Bearer '+key}:{}),'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,...await r.json()};};
let admin;

test('a new platform has one administrator, whose key is shown once; nothing is answered without a key',async()=>{
 admin=await access.firstAdmin(db);assert.match(admin,/^adp_/);assert.equal(await access.firstAdmin(db),null);
 assert.equal((await ask('/health')).ok,true);
 assert.equal((await ask('/classes')).status,401);assert.equal((await ask('/run','adp_wrong',{source:'return 1'})).status,401);
 assert.ok((await ask('/classes',admin)).classes.some(c=>c.class==='user'));
 // The key itself is nowhere in the database.
 assert.equal((await db.query('select 1 from platform_keys where hash=$1',[admin])).rows.length,0);
});

test('the shell over HTTP: classes, objects and methods are made and used in the platform\'s language',async()=>{
 const made=await ask('/run',admin,{source:'return class.define({reason: "stock keeping", source: args.text})',args:{text:`
class item {
  name: text required
  count: number
  method take(n) { if (n > this.count) { throw "only " + str(this.count) + " left" }
    return self.update({id: args.id, data: {count: this.count - n}, reason: "taken"}) }
  static method low(under) { return self.list({where: {count: {lt: under}}}).rows.map(i => i.name) }
}`}});
 assert.equal(made.ok,true,JSON.stringify(made));
 const fill=await ask('/run',admin,{source:'for (const p of [["bolt", 40], ["nut", 3], ["gear", 1]]) { new item({id: p[0], name: p[0], count: p[1]}, "counted") }\nreturn item.low(5)'});
 assert.deepEqual([fill.ok,fill.result&&[...fill.result].sort()],[true,['gear','nut']],JSON.stringify(fill));
 assert.equal((await ask('/call',admin,{method:'item.take',args:{id:'bolt',n:15}})).ok,true);
 assert.equal((await ask('/call',admin,{method:'item.get',args:{id:'bolt'}})).result.count,25);
 const no=await ask('/call',admin,{method:'item.take',args:{id:'nut',n:9}});assert.equal(no.ok,false);assert.match(no.error,/only 3 left/);
 // What is not the platform's language does not run.
 for(const src of ['return require("fs")','return process.env','import("node:fs")','return globalThis','return (function(){}).constructor("return 1")()','return fetch("http://example.com")']){
  const r=await ask('/run',admin,{source:src});assert.equal(r.ok,false,src+' → '+JSON.stringify(r));}
});

test('what a user may do comes from its role: a layer\'s user works in that layer, a member comes in from outside',async()=>{
 const boss=layers.callerFor('work','user:admin');
 await access.addUser(db,boss,{id:'dana',name:'Dana',role:'data'});await access.addUser(db,boss,{id:'olga',name:'Olga',role:'io_out'});await access.addUser(db,boss,{id:'mo',name:'Mo',role:'member'});
 const dana=await access.issueKey(db,boss,'dana'),olga=await access.issueKey(db,boss,'olga'),mo=await access.issueKey(db,boss,'mo');
 // item was defined by the administrator from the work layer; the data layer's user makes its own class and writes it.
 assert.equal((await ask('/run',dana,{source:'return class.define({reason: "bins", source: "class bin {\\n label: text\\n}"})'})).ok,true);
 const one=await ask('/run',dana,{source:'new bin({id: "b1", label: "A"}, "set up")\nreturn len(bin.list({}).rows)'});assert.equal(one.result,1,JSON.stringify(one));
 const out2=await ask('/run',olga,{source:'new bin({id: "b2", label: "B"}, "mine")'});assert.equal(out2.ok,false);assert.match(out2.error,/"bin.create" is not one of your tools/);
 assert.equal((await ask('/run',olga,{source:'return bin.get({id: "b1"}).label'})).result,'A');
 const m=await ask('/run',mo,{source:'return 1'});assert.equal(m.ok,false);assert.match(m.error,/those who work in a layer/);
 // A key taken back, or a suspended user, is refused.
 assert.equal(await access.revokeKeys(db,boss,'dana'),1);assert.equal((await ask('/classes',dana)).status,401);
 await ask('/call',admin,{method:'user.update',args:{id:'olga',data:{status:'suspended'},reason:'left'}});assert.equal((await ask('/classes',olga)).status,401);
 await assert.rejects(access.issueKey(db,layers.callerFor('data','x'),'mo'),/Only the manager/);
});

test('the console is one page that fetches nothing from elsewhere; a person does through it only what the user may do',async()=>{
 const r=await fetch('http://127.0.0.1:'+s.port+'/');assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/text\/html/);
 assert.match(r.headers.get('content-security-policy'),/default-src 'self'/);
 const html=await r.text();assert.match(html,/Platform console/);
 // nothing loaded from another host, no markup built from data, and the page's script is sound
 assert.equal(/(src|href)\s*=\s*["']?https?:/i.test(html),false);assert.equal(/innerHTML|document\.write|eval\(/.test(html),false);
 const script=html.match(/<script>([\s\S]*)<\/script>/)[1];assert.doesNotThrow(()=>new Function(script));
 // who am I
 const me=await ask('/me',admin);assert.equal(me.admin,true);assert.ok(me.writes.includes('work'));assert.equal((await ask('/me')).status,401);
 // an administrator adds a user and gives it a key through the same calls the page makes
 const call=(key,method,args)=>ask('/call',key,{method,args});
 assert.equal((await call(admin,'user.create',{id:'pat',data:{name:'Pat',role:'data',status:'active'},reason:'user added'})).ok,true);
 const k=await call(admin,'user.issue_key',{id:'pat'});assert.match(k.result.key,/^adp_/);
 const pat=await ask('/me',k.result.key);assert.equal(pat.admin,false);assert.deepEqual(pat.writes,['data']);
 // a layer's user cannot make users or keys; it can do its own layer's work
 assert.equal((await call(k.result.key,'user.issue_key',{id:'pat'})).ok,false);
 assert.equal((await call(k.result.key,'user.create',{id:'eve',data:{name:'Eve',role:'admin'},reason:'let me in'})).ok,false);
 assert.equal((await call(k.result.key,'user.update',{id:'pat',data:{role:'admin'},reason:'promote myself'})).ok,false);
 // the lists the page shows
 for(const [m,a] of [['task.list',{where:{status:{in:['queued','running']}},sort:'-created_at',limit:100}],['message.list',{sort:'-id',limit:100}],['change.list',{sort:'-n',limit:100}],['job.list',{limit:500,sort:'id'}],['user.list',{limit:500,sort:'id'}]]){
  const x=await call(admin,m,a);assert.equal(x.ok,true,m+': '+x.error);assert.ok(Array.isArray(x.result.rows),m);}
 // keys taken back are refused at once
 assert.equal((await call(admin,'user.revoke_keys',{id:'pat'})).ok,true);assert.equal((await ask('/me',k.result.key)).status,401);
});
