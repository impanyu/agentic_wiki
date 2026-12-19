import test from 'node:test';import assert from 'node:assert/strict';import {scratch} from './_emit.mjs';
// The object store (objects.ts) on its own, with no application: classes are objects of class "class"; the general
// actions on every class; layers (a layer writes its own classes, the layers meet in the data layer); every write
// leaves a change record and can be undone; methods, approvals, who may read and write, agents, administrators' pages,
// and the language that defines classes and jobs. The examples are a small stock room: items, signs, stickers, crates.
// Three things only an application can bring are installed here, as small as they can be: native operations, one
// native class kept in a table of its own, and two hooks that only note what the platform hands them.
const {at}=scratch('objects-test');
const {openDb}=await at('open'),application=await at('application'),layers=await at('layers');
const queued=[],told=[];
application.install({
 operations:{
  'printer.print':{layer:'io_out',title:'Print what is given',run:async()=>({printed:true})},
  'feed.pull':{layer:'io_in',open:true,title:'Pull from a feed',run:async()=>({pulled:0})},
  'meter.total':{layer:'data',title:'The sum of all readings',run:async db=>Number((await db.query('select coalesce(sum(value),0)::float8 n from meter_readings')).rows[0].n)},
 },
 classes:{meter:{name:'meter',layer:'data',title:'Meter reading',means:'A reading of a meter, kept in a table of its own.',origin:'platform',history:'none',writable:false,
  table:{name:'meter_readings',key:['id']},fields:[{key:'id',type:'text',means:'The reading.'},{key:'value',type:'number',means:'What was read.'},{key:'at',type:'date',means:'When.'}]}},
 hooks:{redirectWork:async(_db,t)=>{queued.push(t);return null;},notifyAdmins:async m=>{told.push(m);}},
});
const db=await openDb({memory:true});
await db.query('create table meter_readings(id text primary key, value float8, at timestamptz not null default now())');
await db.query(`insert into meter_readings(id,value) values ('m1',4),('m2',6)`);
const o=await at('objects'),jobs=await at('jobs');
// The platform's own timed jobs are stored and paused, so that only what a test starts runs.
await jobs.syncBuiltins(db);await db.query(`update jobs set status='paused' where owner in ('platform','project')`);
const data=layers.callerFor('data','data:1'),editor=layers.callerFor('io_out','io_out:1'),keeper=layers.callerFor('io_in','io_in:1');
const refiner=layers.callerFor('refine','refine:1'),audit=layers.callerFor('audit','audit:1'),manager=layers.callerFor('work','work:1');
const item={name:'item',layer:'data',title:'Item',means:'Things kept in the stock room.',fields:[{key:'name',type:'text',required:true,unique:true},{key:'count',type:'number'},{key:'supplier',type:'text'},{key:'fragile',type:'flag'},{key:'tags',type:'list'},{key:'received',type:'date'}]};
const settle=async id=>{for(let i=0;i<300;i++){const j=await jobs.getJob(db,id);if(j.lastStatus&&!j.runningUntil)return j;await new Promise(r=>setTimeout(r,10));}throw new Error('did not finish: '+id);};

test('a class is an object of class "class"; its objects get the general actions at once',async()=>{
 const c=await o.create(db,data,{class:'class',data:item,reason:'items are needed'});assert.equal(c.id,'item');assert.equal(c.version,1);
 const d=await o.describe(db,data,{name:'item'});assert.equal(d.layer,'data');assert.deepEqual(d.general.write,['create','update','delete','restore','import']);assert.equal(d.objects,0);assert.equal(d.fields[0].key,'id');
 const all=await o.describe(db,data,{});assert.ok(all.classes.some(k=>k.class==='item'&&k.by==='agent'));assert.ok(all.classes.some(k=>k.class==='job'&&k.by==='platform'));
 const r=await o.create(db,data,{class:'item',id:'bolt',data:{name:'Bolt',count:2100000,supplier:'Acme',fragile:true,tags:['steel'],received:'0250-01-01'},reason:'first item'});assert.equal(r.version,1);
 const many=await o.create(db,data,{class:'item',items:[{id:'nut',data:{name:'Nut',count:520000,supplier:'Acme'}},{id:'gear',data:{name:'Gear',count:3700000,supplier:'Zenith',fragile:true}},{data:{name:'Bolt'}},{id:'x',data:{count:'many'}}],reason:'more'});
 assert.equal(many.created,2);assert.equal(many.failed.length,2);assert.match(many.failed[0].error,/unique/);assert.match(many.failed[1].error,/number/);
 assert.equal((await o.get(db,data,{class:'item',id:'bolt'})).count,2100000);assert.equal(await o.get(db,data,{class:'item',id:'nope'}),null);
});

test('what is written is checked against the class',async()=>{
 await assert.rejects(o.create(db,data,{class:'item',id:'cog',data:{count:1},reason:'no name'}),/"name" is required/);
 await assert.rejects(o.create(db,data,{class:'item',id:'cog',data:{name:'Cog',shelf:'x'},reason:'unknown field'}),/no field "shelf"/);
 await assert.rejects(o.create(db,data,{class:'item',id:'cog',data:{name:'Cog'}}),/reason/);
 await assert.rejects(o.create(db,data,{class:'class',data:{name:'job',layer:'data',fields:[{key:'label',type:'text'}]},reason:'clash'}),/already has "job"/);
 await assert.rejects(o.create(db,data,{class:'class',data:{name:'thing',layer:'data',fields:[{key:'label',type:'money'}]},reason:'bad type'}),/type is one of/);
 await assert.rejects(o.create(db,data,{class:'class',data:{name:'thing',layer:'data',fields:[{key:'home',type:'ref',ref:'nowhere'}]},reason:'bad ref'}),/no class "nowhere"/);
 await assert.rejects(o.update(db,data,{class:'class',id:'item',data:{fields:item.fields.slice(1)},reason:'drop name'}),/cannot be removed/);
 const more=await o.update(db,data,{class:'class',id:'item',data:{fields:[...item.fields,{key:'shelf',type:'text'}]},reason:'shelves are wanted'});assert.deepEqual(more.changed,['fields']);
 await o.update(db,data,{class:'item',id:'bolt',data:{shelf:'A3'},reason:'new field'});assert.equal((await o.get(db,data,{class:'item',id:'bolt'})).shelf,'A3');
 await assert.rejects(o.remove(db,data,{class:'class',id:'item',reason:'not empty'}),/still has 3 objects/);
});

test('list: conditions, alternatives, words, sort, fields, total, statistics',async()=>{
 const big=await o.list(db,data,{class:'item',where:{count:{gt:1000000}},sort:['-count'],fields:['name']});assert.deepEqual(big.rows.map(r=>r.name),['Gear','Bolt']);assert.equal(big.rows[0].count,undefined);
 assert.deepEqual((await o.list(db,data,{class:'item',where:{supplier:'Acme',fragile:{ne:true}}})).rows.map(r=>r.id),['nut']);
 assert.equal((await o.list(db,data,{class:'item',where:{or:[{id:'nut'},{supplier:{prefix:'zen'}}]},count:true})).total,2);
 assert.deepEqual((await o.list(db,data,{class:'item',where:{tags:{contains:'steel'}}})).rows.map(r=>r.id),['bolt']);
 assert.deepEqual((await o.list(db,data,{class:'item',where:{shelf:{empty:true}},sort:['name']})).rows.map(r=>r.id),['gear','nut']);
 assert.deepEqual((await o.list(db,data,{class:'item',where:{received:{lt:'1000-01-01'}}})).rows.map(r=>r.id),['bolt']);
 assert.deepEqual((await o.list(db,data,{class:'item',where:{count:{lt:1000000},supplier:{in:['Acme','Zenith']}}})).rows.map(r=>r.id),['nut']);
 assert.deepEqual((await o.list(db,data,{class:'item',q:'nut'})).rows.map(r=>r.id),['nut']);
 const g=await o.list(db,data,{class:'item',group:['supplier'],agg:{n:'count',pieces:'sum:count',top:'max:count'}});
 assert.deepEqual(g.rows,[{supplier:'Acme',n:2,pieces:2620000,top:2100000},{supplier:'Zenith',n:1,pieces:3700000,top:3700000}]);
 await assert.rejects(o.list(db,data,{class:'item',where:{nope:1}}),/no field "nope"/);
 await assert.rejects(o.list(db,data,{class:'item',where:{name:{like:'x'}}}),/Unknown operator/);
 await assert.rejects(o.list(db,data,{class:'item',where:{name:"x' or 1=1 --"},sort:['name; drop table objects']}),/no field/);
 assert.equal((await o.list(db,data,{class:'item',where:{name:"x' or 1=1 --"}})).rows.length,0);
});

test('a layer writes its own classes and reads the data layer',async()=>{
 await assert.rejects(o.create(db,editor,{class:'item',id:'washer',data:{name:'Washer'},reason:'from another layer'}),/belongs to the data layer; you write io_out/);
 assert.equal((await o.get(db,editor,{class:'item',id:'bolt'})).name,'Bolt');
 assert.equal((await o.get(db,keeper,{class:'item',id:'bolt'})).name,'Bolt');
 await assert.rejects(o.create(db,editor,{class:'class',data:{name:'feed_line',layer:'data',fields:[{key:'label',type:'text'}]},reason:'not mine'}),/you write io_out/);
 await o.create(db,editor,{class:'class',data:{name:'sign',layer:'io_out',fields:[{key:'text',type:'text'},{key:'item',type:'ref',ref:'item'}]},reason:'signs'});
 await assert.rejects(o.create(db,editor,{class:'sign',id:'s1',data:{text:'hi',item:'ghost'},reason:'bad ref'}),/no item "ghost"/);
 await o.create(db,editor,{class:'sign',id:'s1',data:{text:'hi',item:'bolt'},reason:'a sign'});
 assert.ok((await o.describe(db,keeper,{})).classes.some(k=>k.class==='item'));
 await assert.rejects(o.update(db,data,{class:'change',id:'1',data:{reason:'x'},reason:'rewrite history'}),/written by the platform/);
});

test('every write leaves a change record; an object goes back to an earlier version, also after deletion',async()=>{
 await o.update(db,data,{class:'item',id:'nut',data:{count:530000},reason:'counted'});
 await o.update(db,data,{class:'item',id:'nut',data:{count:999,supplier:null},reason:'a bad count'});
 assert.deepEqual(await o.update(db,data,{class:'item',id:'nut',data:{count:999},reason:'same'}),{id:'nut',unchanged:true});
 const h=await o.history(db,data,{class:'item',id:'nut'});assert.deepEqual(h.versions.map(v=>v.version),[3,2,1]);
 assert.deepEqual(h.versions[0].changes,{count:{from:530000,to:999},supplier:{from:'Acme',to:null}});assert.equal(h.versions[0].by,'data:1');assert.equal(h.versions[0].reason,'a bad count');
 const back=await o.restore(db,data,{class:'item',id:'nut',version:2,reason:'undo the bad count'});assert.equal(back.version,4);
 const nut=await o.get(db,data,{class:'item',id:'nut'});assert.equal(nut.count,530000);assert.equal(nut.supplier,'Acme');
 await o.remove(db,data,{class:'item',id:'nut',reason:'by mistake'});assert.equal(await o.get(db,data,{class:'item',id:'nut'}),null);
 await o.restore(db,data,{class:'item',id:'nut',version:4,reason:'it was a mistake'});assert.equal((await o.get(db,data,{class:'item',id:'nut'})).name,'Nut');
 const log=await o.list(db,manager,{class:'change',where:{kind:'item',by:'data:1'},count:true});assert.ok(log.total>=8);
 const sent=(await db.query(`select count(*)::int n from messages where topic='item.changed'`)).rows[0].n;assert.ok(sent>=8);
});

test('a method is written in the class and runs at once; called from another layer it only reads; a job is another thing, an object with a history',async()=>{
 const scale={name:'scale',means:'Scale an item\'s count',script:'return item.update({id: args.id, data: {count: args.this.count * args.factor}, reason: "scaled by the method"})'};
 const largest={name:'largest',static:true,means:'The largest stocks',script:'return item.list({sort: "-count", limit: args.n, fields: ["name"]}).rows'};
 const up=await o.update(db,data,{class:'class',id:'item',data:{methods:[scale,largest]},reason:'items need scaling'});assert.deepEqual(up.changed,['methods']);
 const d=await o.describe(db,data,{name:'item'});assert.deepEqual(d.actions.map(a=>[a.action,a.by,a.on]),[['scale','method','one object ({id})'],['largest','method','the whole class']]);
 // Called, it runs at once and returns its value: no queue, no run record.
 const r=await o.act(db,data,{class:'item',action:'scale',id:'gear',args:{factor:2}});assert.deepEqual(r.changed,['count']);
 assert.equal((await o.get(db,data,{class:'item',id:'gear'})).count,7400000);
 assert.equal((await o.history(db,data,{class:'item',id:'gear'})).versions[0].by,'data:1 → item.scale');
 assert.deepEqual((await o.act(db,data,{class:'item',action:'largest',args:{n:1}})).map(c=>c.name),['Gear']);
 await assert.rejects(o.act(db,data,{class:'item',action:'scale',args:{factor:2}}),/name its id/);
 assert.equal((await db.query(`select count(*)::int n from work_tasks where position('.' in pool)>0`)).rows[0].n,0);
 // A script calls everything the same way: <class>.<action>({…}) — a general action, a method, a platform operation.
 const s2=await jobs.setJob(db,{id:'data.use_item',script:'let big = item.list({where: {count: {gt: 5000000}}, fields: ["name"]})\nitem.scale({id: "gear", factor: 0.5})\nlet k = class.get({id: "item"})\nreturn {big: len(big.rows), now: item.get({id: "gear"}).count, actions: len(k.actions)}',by:'data'});assert.equal(s2.ok,true,(s2.problems||[]).join(' '));
 const run=await jobs.runJob(db,s2.job,{trigger:'manual'});assert.equal(run.ok,true,JSON.stringify(run.error));assert.deepEqual(run.returned,{big:1,now:3700000,actions:2});
 // Another layer reads an item and cannot write it — neither directly nor through a method that writes.
 assert.equal((await jobs.setJob(db,{id:'io_out.touch_item',script:'item.update({id: "gear", data: {count: 1}, reason: "from another layer"})',by:'io_out'})).ok,false);
 assert.equal((await jobs.setJob(db,{id:'io_out.read_item',script:'return item.list({})',by:'io_out'})).ok,true);
 assert.equal((await jobs.setJob(db,{id:'io_out.scale_item',script:'return item.scale({id: "gear", factor: 2})',by:'io_out'})).ok,true);
 assert.equal((await jobs.setJob(db,{id:'io_in.read_item',script:'return item.list({})',by:'io_in'})).ok,true);
 await assert.rejects(o.act(db,editor,{class:'item',action:'scale',id:'gear',args:{factor:2}}),/called from the io_out layer, which reads this layer and does not write it/);
 assert.deepEqual((await o.act(db,editor,{class:'item',action:'largest',args:{n:1}})).map(c=>c.name),['Gear']);
 assert.equal((await o.get(db,data,{class:'item',id:'gear'})).count,3700000);
 // The manager writes every layer.
 await o.act(db,manager,{class:'item',action:'scale',id:'gear',args:{factor:1}});
 await assert.rejects(o.act(db,data,{class:'item',action:'fly',id:'gear'}),/no action "fly"/);
 // A method is checked like any script: it calls only what its class's layer may call; it cannot take a platform name.
 await assert.rejects(o.update(db,data,{class:'class',id:'item',data:{methods:[scale,{name:'peek',script:'return printer.print({})'}]},reason:'reach across'}),/Method "peek" of class "item"/);
 await assert.rejects(o.update(db,data,{class:'class',id:'item',data:{methods:[{name:'list',script:'return 1'}]},reason:'clash'}),/already has "list" from the platform/);
 await assert.rejects(o.update(db,editor,{class:'class',id:'item',data:{methods:[]},reason:'not my class'}),/you write io_out/);
 // A job is not a method: it belongs to a layer, not to a class.
 await assert.rejects(o.create(db,data,{class:'job',id:'data.item_scale',data:{script:'return 1',on_kind:'item',action:'scale'},reason:'the old way'}),/no field "on_kind"/);
 await o.create(db,data,{class:'job',id:'data.nightly',data:{title:'Nightly',script:'return item.largest({n: 3})',triggers:[{every:'1d'}]},reason:'a nightly look'});
 await assert.rejects(o.create(db,data,{class:'job',id:'io_out.x',data:{script:'return 1'},reason:'not mine'}),/belongs to the io_out layer; you write data/);
 await assert.rejects(o.update(db,data,{class:'job',id:'data.nightly',data:{script:'printer.print({})'},reason:'reach across'}),/not saved/);
 await o.update(db,data,{class:'job',id:'data.nightly',data:{status:'paused'},reason:'pause it'});
 const h=await o.history(db,data,{class:'job',id:'data.nightly'});assert.deepEqual(h.versions.map(v=>v.action),['update','create']);assert.deepEqual(Object.keys(h.versions[0].changes),['status']);
 await o.restore(db,data,{class:'job',id:'data.nightly',version:1,reason:'active again'});assert.equal((await jobs.getJob(db,'data.nightly')).status,'active');
 await o.remove(db,data,{class:'job',id:'data.nightly',reason:'done'});assert.equal(await jobs.getJob(db,'data.nightly'),null);
});

test('messages hold it together: the kinds are fixed; sent on every change, or as a request by hand; a listening job runs once for a burst',async()=>{
 await o.create(db,editor,{class:'class',data:{name:'sticker',layer:'io_out',fields:[{key:'item',type:'ref',ref:'item'},{key:'text',type:'text'}]},reason:'stickers follow items'});
 // Listening is a field of the job object, nothing on the class.
 const q='io_out.sticker_build';
 await o.create(db,editor,{class:'job',id:q,data:{triggers:[{on:'item.changed'}],script:'let out = {}\nfor (id of args.message.targets) {\nlet c = item.get({id: id})\nif (c != null) {\nsticker.create({id: id, data: {item: id, text: c.name}, reason: "from its item"})\nout[id] = "built" }\n}\nreturn out'},reason:'stickers are built from items'});
 const d=await o.describe(db,editor,{name:'item'});assert.deepEqual(d.messages.map(m=>[m.message,m.listened_to_by]),[['item.changed',[q]]]);assert.equal(d.subscribes,undefined);
 assert.deepEqual((await o.describe(db,editor,{name:'sticker'})).messages.map(m=>m.message),['sticker.changed']);
 await assert.rejects(o.update(db,editor,{class:'class',id:'sticker',data:{subscribes:[{on:'item.changed',do:'build'}]},reason:'the old way'}),/no field "subscribes"/);
 // Two items are added: one run, with both.
 await o.create(db,data,{class:'item',id:'washer',data:{name:'Washer',count:700000,supplier:'Nordic'},reason:'a new item'});
 await o.create(db,data,{class:'item',id:'rivet',data:{name:'Rivet',count:290000,supplier:'Nordic'},reason:'a new item'});
 await jobs.dispatch(db);const j=await settle(q);assert.equal(j.lastStatus,'ok',JSON.stringify((await jobs.jobRuns(db,q))[0].report));
 assert.equal((await o.get(db,editor,{class:'sticker',id:'washer'})).text,'Washer');assert.equal((await o.get(db,editor,{class:'sticker',id:'rivet'})).text,'Rivet');
 assert.deepEqual((await jobs.jobRuns(db,q))[0].report.returned,{washer:'built',rivet:'built'});
 // The kinds of message are fixed: nobody defines new ones.
 await assert.rejects(o.create(db,editor,{class:'class',data:{name:'sticker2',layer:'io_out',fields:[{key:'text',type:'text'}],emits:[{name:'x'}]},reason:'the old way'}),/no field "emits"/);
 await assert.rejects(o.create(db,editor,{class:'class',data:{name:'exploded',layer:'io_out',extends:'message',fields:[{key:'sticker',type:'text'}]},reason:'my own message'}),/is not extended\. The kinds of message are fixed/);
 assert.deepEqual((await o.describe(db,data,{})).messages.map(m=>m.message),['changed','done / failed','timer','request']);
 await assert.rejects(o.create(db,editor,{class:'job',id:'io_out.sticker_ghost',data:{triggers:[{on:'vanished'}],script:'return 1'},reason:'nothing sends this'}),/There is no message "vanished"/);
 await assert.rejects(o.create(db,editor,{class:'job',id:'io_out.sticker_ghost',data:{triggers:[{on:'sticker.vanished'}],script:'return 1'},reason:'nothing sends this'}),/There is no message "sticker.vanished".*change a field or create an object/);
 // What listens to changes may narrow them: by action, by a field that changed. Any layer listens to any class.
 await o.create(db,editor,{class:'job',id:'io_out.sticker_text',data:{triggers:[{on:'sticker.changed',action:'update',field:'text'}],script:'return args.message.targets'},reason:'follow the texts of stickers'});
 await o.create(db,data,{class:'job',id:'data.sticker_peek',data:{triggers:[{on:'sticker.changed',action:'create'}],script:'return args.message.targets'},reason:'the data layer listens too'});
 await assert.rejects(o.create(db,editor,{class:'job',id:'io_out.sticker_bad',data:{triggers:[{on:'sticker.changed',action:'explode'}],script:'return 1'},reason:'no such action'}));
 await o.update(db,editor,{class:'sticker',id:'washer',data:{text:'Washer!'},reason:'louder'});
 await o.update(db,editor,{class:'sticker',id:'rivet',data:{item:'washer'},reason:'moved'});
 await o.create(db,editor,{class:'sticker',id:'extra',data:{item:'washer',text:'More'},reason:'one more'});
 await jobs.dispatch(db);await settle('io_out.sticker_text');await settle('data.sticker_peek');
 assert.deepEqual((await jobs.jobRuns(db,'io_out.sticker_text'))[0].report.returned,['washer']);assert.deepEqual((await jobs.jobRuns(db,'data.sticker_peek'))[0].report.returned,['extra']);
 // By hand there is one kind: a request to another layer, which goes to that layer's agent — named after its layer.
 queued.length=0;
 const s3=await jobs.setJob(db,{id:'io_out.ask',script:'emit request({to: "data", about: "washer", body: {please: "check the count"}})\nreturn 1',by:'io_out'});assert.equal(s3.ok,true,(s3.problems||[]).join(' '));
 assert.equal((await jobs.runJob(db,s3.job,{trigger:'manual'})).ok,true);
 assert.deepEqual(queued.map(q=>[q.pool,q.kind,q.target,q.payload.please]),[['data','message','request:washer','check the count']]);
 assert.equal((await db.query(`select count(*)::int n from work_tasks where pool='data' and kind='message' and target='request:washer' and status='queued'`)).rows[0].n,1);
 assert.equal((await jobs.setJob(db,{id:'io_out.shout',script:'emit exploded({sticker: "x"})',by:'io_out'})).ok,false);
 await assert.rejects(o.callTool(db,editor,'exploded.emit',{sticker:'x'}),/emit sends a request to another layer/);
 await assert.rejects(o.callTool(db,editor,'request.emit',{body:{}}),/names the layer it goes to/);
 const send=async(id,topic)=>(await jobs.runJob(db,(await jobs.setJob(db,{id,script:'return message.send({topic: "'+topic+'", target: "x"})',by:'someone'})).job,{trigger:'manual'})).error.message;
 assert.match(await send('io_out.shout2','nothing.happened'),/no class "nothing"/);
 assert.match(await send('io_out.shout3','sticker.changed'),/sent by the platform/);
 // The platform's own classes stay as they are.
 await assert.rejects(o.update(db,editor,{class:'class',id:'admin_page',data:{means:'mine now'},reason:'rewrite'}),/only its methods and the yes\/no fields/);
 // The map: who listens to what, and what does not connect.
 await jobs.setJob(db,{id:'io_out.ghost',script:'return 1',triggers:[{on:'ghost.changed'}],by:'io_out'});
 const map=await o.messageMap(db);const m=Object.fromEntries(map.messages.map(x=>[x.topic,x]));
 assert.equal(m['item.changed'].sent_by,'item (every write)');assert.deepEqual(m['item.changed'].listeners,[q]);
 assert.ok(map.problems.some(p=>/ghost\.changed.*no such kind of message/.test(p)));assert.deepEqual(map.unheard,[]);
 assert.equal(await o.get(db,editor,{class:'class',id:'nope'}).catch(()=>null),null);
});

test('an approval is a yes/no field another layer fills in: cleared when the object changes, and actions that need it are refused without it',async()=>{
 const own=[{key:'text',type:'text'},{key:'live',type:'flag'}];const approved=(needed_for,more={})=>({key:'approved',type:'flag',by:'audit',needed_for,...more});
 await o.create(db,editor,{class:'class',data:{name:'notice',layer:'io_out',fields:own,methods:[{name:'publish',script:'let ids = args.ids\nif (ids == null) { ids = [args.id] }\nlet out = []\nfor (id of ids) { push(out, notice.update({id: id, data: {live: true}, reason: "published"})) }\nreturn out'}]},reason:'notices'});
 await o.create(db,editor,{class:'notice',id:'n1',data:{text:'hello'},reason:'a notice'});
 // The field belongs to the audit layer: the owner of the class cannot set it, remove it or weaken it.
 await o.update(db,editor,{class:'class',id:'notice',data:{fields:[...own,approved(['publish'])]},reason:'ask for a review'});
 await assert.rejects(o.update(db,editor,{class:'notice',id:'n1',data:{approved:true},reason:'I say so'}),/filled in by the audit layer/);
 await assert.rejects(o.update(db,editor,{class:'class',id:'notice',data:{fields:own},reason:'drop the gate'}),/only that layer changes or removes it/);
 await assert.rejects(o.update(db,editor,{class:'class',id:'notice',data:{fields:[...own,approved([])]},reason:'weaken the gate'}),/only that layer/);
 // The audit layer changes its own field on a class of another layer, and nothing else of that class.
 await o.update(db,audit,{class:'class',id:'notice',data:{fields:[...own,approved(['publish','delete'],{means:'read by a reviewer'})]},reason:'deleting needs a look too'});
 await assert.rejects(o.update(db,audit,{class:'class',id:'notice',data:{means:'mine'},reason:'not my class'}),/you write audit/);
 await assert.rejects(o.update(db,audit,{class:'class',id:'notice',data:{fields:[{key:'text',type:'number'},own[1],approved(['publish'])]},reason:'not my fields'}),/you write audit/);
 await assert.rejects(o.update(db,audit,{class:'class',id:'notice',data:{fields:[...own,{key:'score',type:'number',by:'audit'}]},reason:'not a flag'}),/yes\/no field/);
 const d=await o.describe(db,editor,{name:'notice'});assert.deepEqual(d.fields.find(f=>f.key==='approved').needed_for,['publish','delete']);assert.equal(d.marks,undefined);
 // While it is not true the platform refuses the action, however it is called.
 await assert.rejects(o.act(db,editor,{class:'notice',action:'publish',id:'n1'}),/refused: "approved" is not true on notice "n1"/);
 const viaScript=await jobs.setJob(db,{id:'io_out.try_publish',script:'return notice.publish({id: "n1"})',by:'io_out'});
 assert.match((await jobs.runJob(db,viaScript.job,{trigger:'manual'})).error.message,/"approved" is not true/);
 await assert.rejects(o.act(db,editor,{class:'notice',action:'publish'}),/name its id/);
 await assert.rejects(o.remove(db,editor,{class:'notice',id:'n1',reason:'unseen'}),/"approved" is not true/);
 assert.equal((await o.get(db,editor,{class:'notice',id:'n1'})).approved,false);
 // Set with the ordinary update, from a script too; it reads and filters like any field.
 const g=await o.update(db,audit,{class:'notice',id:'n1',data:{approved:true},reason:'reads well'});assert.deepEqual(g.set,['approved']);
 assert.ok((await o.scriptTools(db,'audit')).includes('notice.update'));
 assert.equal((await o.get(db,editor,{class:'notice',id:'n1'})).approved,true);
 assert.deepEqual((await o.list(db,editor,{class:'notice',where:{approved:true}})).rows.map(r=>[r.id,r.approved]),[['n1',true]]);
 // The action runs. The object changed (it went live), so the approval is gone.
 assert.deepEqual((await o.act(db,editor,{class:'notice',action:'publish',id:'n1'}))[0].changed,['live']);
 // With a list (a message's), it gets only the objects it may act on; with none, it is refused.
 await o.create(db,editor,{class:'notice',id:'n2',data:{text:'two'},reason:'another'});await o.update(db,audit,{class:'notice',id:'n2',data:{approved:true},reason:'fine'});
 assert.deepEqual((await o.act(db,editor,{class:'notice',action:'publish',args:{ids:['n1','n2']}})).map(r=>r.id),['n2']);
 await assert.rejects(o.act(db,editor,{class:'notice',action:'publish',args:{ids:['n1','n2']}}),/not true on any of the 2 objects/);
 assert.equal((await o.get(db,editor,{class:'notice',id:'n1'})).approved,false);
 assert.equal((await o.list(db,editor,{class:'notice',where:{approved:true}})).rows.length,0);
 await assert.rejects(o.act(db,editor,{class:'notice',action:'publish',id:'n1'}),/cleared whenever the object changes/);
 await assert.rejects(o.update(db,audit,{class:'notice',id:'n1',data:{blessed:true},reason:'because'}),/you write audit/);
 // It is in the object's history and is announced, so whoever waits for it can listen.
 const h=await o.history(db,editor,{class:'notice',id:'n1'});assert.ok(h.versions.some(v=>v.action==='mark'&&v.by==='audit:1'&&v.reason==='reads well'&&v.changes.approved.to===true));
 assert.deepEqual((await db.query(`select body->'fields' f from messages where topic='notice.changed' and body->>'action'='set' limit 1`)).rows[0].f,['approved']);
 // There is no separate way to give it: the general actions are the whole list.
 assert.deepEqual(o.GENERAL,['get','list','create','update','delete','history','restore','import','related']);
});

test('every version is kept; a class is read as it was at a moment and goes back to it; what one task changed is undone together',async()=>{
 for(let i=0;i<25;i++)await o.update(db,data,{class:'item',id:'bolt',data:{count:3000000+i},reason:'tick '+i});
 const h=await o.history(db,data,{class:'item',id:'bolt',limit:100});assert.ok(h.versions.length>=26);assert.equal(h.kept,'every version');
 assert.deepEqual(h.versions[0].changes.count,{from:3000023,to:3000024});assert.deepEqual(h.versions[1].changes.count,{from:3000022,to:3000023});
 // Only what a field was before is stored.
 assert.equal((await db.query(`select count(*)::int n from object_changes where kind='item' and object_id='bolt' and action<>'mark' and changes::text like '%"to"%'`)).rows[0].n,0);
 // A moment in the past, then three kinds of change: an update, a new object, a deletion.
 await o.create(db,data,{class:'item',id:'old_stock',data:{name:'Old stock',count:10},reason:'seed'});
 await new Promise(r=>setTimeout(r,30));const then=new Date().toISOString();await new Promise(r=>setTimeout(r,30));
 const t1={...data,task:'task-1'};
 await o.update(db,t1,{class:'item',id:'bolt',data:{count:1,supplier:'Nobody'},reason:'a bad run'});
 await o.create(db,t1,{class:'item',id:'phantom',data:{name:'Phantom',count:5},reason:'a bad run'});
 await o.remove(db,data,{class:'item',id:'old_stock',reason:'by mistake'});
 const was=await o.get(db,data,{class:'item',id:'bolt',at:then});assert.equal(was.count,3000024);assert.equal(was.as_at,then);
 assert.equal(await o.get(db,data,{class:'item',id:'phantom',at:then}),null);assert.equal((await o.get(db,data,{class:'item',id:'old_stock',at:then})).name,'Old stock');
 const past=await o.list(db,data,{class:'item',at:then,where:{count:{gt:3000000}},fields:['count']});assert.ok(past.rows.some(r=>r.id==='bolt'&&r.count===3000024));assert.ok(past.rows.every(r=>r.count>3000000));assert.equal(past.as_at,then);
 const ids=(await o.list(db,data,{class:'item',at:then,limit:500})).rows.map(r=>r.id);assert.ok(ids.includes('old_stock'));assert.ok(!ids.includes('phantom'));
 assert.equal((await o.list(db,data,{class:'item',at:then,agg:{n:'count'}})).rows[0].n,ids.length);
 await assert.rejects(o.list(db,data,{class:'job',at:then}),/as it is now/);
 // The changes of a task carry its id; undoing the task puts back what it changed and removes what it made.
 assert.equal((await o.history(db,data,{class:'item',id:'phantom'})).versions[0].task,'task-1');
 const dry=await o.undoTask(db,data,{id:'task-1',reason:'look first',dry:true});assert.equal(dry.undone,2);assert.equal((await o.get(db,data,{class:'item',id:'bolt'})).count,1);
 await o.update(db,data,{class:'item',id:'phantom',data:{count:6},reason:'someone else'});
 const un=await o.undoTask(db,data,{id:'task-1',reason:'the run was wrong'});assert.equal(un.undone,1);assert.deepEqual(un.conflicts.map(x=>x.id),['phantom']);
 const bolt=await o.get(db,data,{class:'item',id:'bolt'});assert.equal(bolt.count,3000024);assert.equal(bolt.supplier,was.supplier);assert.notEqual(bolt.supplier,'Nobody');
 // The whole class back to the moment: the object made since goes, the deleted one returns; it is itself a change.
 const plan=await o.restore(db,data,{class:'item',at:then,reason:'look first',dry:true});assert.equal(plan.removed,1);assert.equal(plan.restored,1);
 const back=await o.restore(db,data,{class:'item',at:then,reason:'back to before the bad run'});assert.equal(back.removed,1);assert.equal(back.restored,1);assert.deepEqual(back.failed,[]);
 assert.equal(await o.get(db,data,{class:'item',id:'phantom'}),null);assert.equal((await o.get(db,data,{class:'item',id:'old_stock'})).count,10);
 assert.equal((await o.history(db,data,{class:'item',id:'old_stock'})).versions[0].action,'restore');
 assert.equal((await o.restore(db,data,{class:'item',at:then,reason:'again'})).restored,0);
 await assert.rejects(o.restore(db,editor,{class:'item',at:then,reason:'not mine'}),/data layer|you write/);
 // The same through the platform's own operation, open to every layer: task.undo.
 const t2={...data,task:'task-2'};await o.update(db,t2,{class:'item',id:'rivet',data:{count:2},reason:'another bad run'});
 assert.equal((await o.callTool(db,data,'task.undo',{id:'task-2',reason:'undo it'})).undone,1);assert.equal((await o.get(db,data,{class:'item',id:'rivet'})).count,290000);
});

test('who may read and write an object is kept by the platform: checked for outside users, narrowed by what a run has read, widened only by the owner',async()=>{
 const as=u=>({writes:[...layers.LAYERS],sees:[...layers.LAYERS],by:'user:'+u,user:u});const ann=as('ann'),bob=as('bob');
 await o.create(db,data,{class:'class',data:{name:'memo',layer:'data',fields:[{key:'text',type:'text'}]},reason:'memos'});
 await o.create(db,data,{class:'memo',id:'open',data:{text:'for all'},reason:'public'});
 // Data that comes in for a user is theirs; a program may say so, and may only ever narrow.
 const mine=await o.create(db,data,{class:'memo',id:'anns',data:{text:'private'},readers:['ann'],writers:['ann'],reason:'uploaded by ann'});assert.deepEqual(mine.readers,['ann']);
 await o.create(db,data,{class:'memo',id:'shared',data:{text:'two people'},readers:['ann','cat'],reason:'shared'});
 await assert.rejects(o.update(db,data,{class:'memo',id:'anns',readers:'everyone',reason:'leak'}),/Only the owner/);
 await assert.rejects(o.update(db,data,{class:'memo',id:'anns',readers:['ann','bob'],reason:'leak'}),/Only the owner/);
 await assert.rejects(o.update(db,data,{class:'memo',id:'anns',writers:['bob'],reason:'take over'}),/Only the owner/);
 // Inside, every agent sees everything. At the exit, a user gets what they may read.
 assert.equal((await o.get(db,data,{class:'memo',id:'anns'})).text,'private');
 assert.equal(await o.get(db,bob,{class:'memo',id:'anns'}),null);assert.equal((await o.get(db,ann,{class:'memo',id:'anns'})).text,'private');
 assert.deepEqual((await o.list(db,bob,{class:'memo',sort:'id'})).rows.map(r=>r.id),['open']);
 assert.deepEqual((await o.list(db,ann,{class:'memo',sort:'id'})).rows.map(r=>r.id),['anns','open','shared']);
 // Only those who may write it change it; the owner lets more people read.
 await assert.rejects(o.update(db,bob,{class:'memo',id:'anns',data:{text:'mine now'},reason:'grab'}),/not yours to change/);
 await assert.rejects(o.remove(db,bob,{class:'memo',id:'anns',reason:'grab'}),/not yours to delete/);
 await assert.rejects(o.update(db,ann,{class:'memo',id:'shared',data:{text:'x'},reason:'reader only'}),/not yours to change/);
 await o.update(db,ann,{class:'memo',id:'anns',readers:['ann','bob'],reason:'show bob'});assert.equal((await o.get(db,bob,{class:'memo',id:'anns'})).text,'private');
 const h=await o.history(db,data,{class:'memo',id:'anns'});assert.deepEqual(h.versions[0].changes['(readers)'],{from:['ann'],to:['ann','bob']});
 // What a user makes is theirs; a user writes data, not the platform's classes or jobs.
 const own=await o.create(db,bob,{class:'memo',id:'bobs',data:{text:'hi'},reason:'a note'});assert.deepEqual(own.readers,['bob']);assert.deepEqual((await o.get(db,data,{class:'memo',id:'bobs'})).writers,['bob']);
 await assert.rejects(o.update(db,bob,{class:'class',id:'memo',data:{means:'mine'},reason:'not a user thing'}),/data objects only/);
 // The least of its sources: whatever a run writes is readable by no more than those who may read all it has read.
 const run={...data,seen:{readers:null}};
 await o.get(db,run,{class:'memo',id:'open'});assert.equal((await o.create(db,run,{class:'memo',id:'d0',data:{text:'from public'},reason:'derived'})).readers,undefined);
 await o.get(db,run,{class:'memo',id:'anns'});await o.list(db,run,{class:'memo',where:{id:'shared'}});
 assert.deepEqual((await o.create(db,run,{class:'memo',id:'d1',data:{text:'from both'},reason:'derived'})).readers,['ann']);
 await o.update(db,run,{class:'memo',id:'open',data:{text:'touched'},reason:'rewritten from private data'});assert.deepEqual((await o.get(db,data,{class:'memo',id:'open'})).readers,['ann']);
 // The same in a job: one run, one memory of what it read.
 const j=await jobs.setJob(db,{id:'data.memo_copy',script:'let a = memo.get({id: "shared"})\nreturn memo.create({id: "d2", data: {text: a.text}, reason: "copied"})',by:'data:1'});
 const r=await jobs.runJob(db,j.job,{trigger:'manual'});assert.equal(r.ok,true,JSON.stringify(r.error));assert.deepEqual((await o.get(db,data,{class:'memo',id:'d2'})).readers,['ann','cat']);
 const agg=await jobs.setJob(db,{id:'data.memo_count',script:'let n = memo.list({agg: {n: "count"}})\nreturn memo.create({id: "d3", data: {text: "count"}, reason: "counted"})',by:'data:1'});
 await jobs.runJob(db,agg.job,{trigger:'manual'});assert.deepEqual((await o.get(db,data,{class:'memo',id:'d3'})).readers,[]);
 // Going back to an earlier version does not let more people in.
 await o.update(db,data,{class:'memo',id:'d1',data:{text:'edited'},reason:'edit'});await o.restore(db,data,{class:'memo',id:'d1',version:1,reason:'undo'});assert.deepEqual((await o.get(db,data,{class:'memo',id:'d1'})).readers,['ann']);
});

test('an agent is an object the manager keeps: with no application there is one per layer; what it listens to is checked, and a message it listens to goes into its queue',async()=>{
 await jobs.syncBuiltins(db);
 assert.deepEqual((await o.list(db,manager,{class:'agent',sort:'id',fields:['works_in']})).rows.map(r=>[r.id,r.works_in.join('+')]),[['audit','audit'],['data','data'],['io_in','io_in'],['io_out','io_out'],['refine','refine'],['work','work']]);
 // Only the manager changes an agent; an agent listens to named messages of classes that exist.
 await assert.rejects(o.update(db,editor,{class:'agent',id:'io_out',data:{listens:['item.changed']},reason:'I decide'}),/belongs to the work layer/);
 await assert.rejects(o.update(db,manager,{class:'agent',id:'io_out',data:{listens:['vanished']},reason:'nothing sends it'}),/There is no message "vanished"/);
 // The manager adds an agent: it has its own queue, gets what it listens to and what is asked of it by name.
 await assert.rejects(o.create(db,manager,{class:'agent',id:'packer',data:{works_in:['io_out'],workers:9},reason:'a new colleague'}),/workers is 1 to 4/);
 await assert.rejects(o.create(db,manager,{class:'agent',id:'packer',data:{works_in:['packing']},reason:'a new colleague'}),/works_in is a list of layers/);
 await o.create(db,manager,{class:'agent',id:'packer',data:{works_in:['io_out'],does:'Packs what is ordered.',listens:['item.changed'],workers:2},reason:'a new colleague'});
 queued.length=0;
 await o.callTool(db,data,'request.emit',{to:'packer',about:'washer',body:{please:'a parcel'}});
 await o.update(db,data,{class:'item',id:'washer',data:{count:705000},reason:'grew a little'});
 assert.deepEqual(queued.map(q=>[q.pool,q.target]),[['packer','request:washer'],['packer','item.changed:washer']]);
 await assert.rejects(o.callTool(db,data,'request.emit',{to:'nobody',body:{}}),/a layer .* or the id of an agent/);
 await o.remove(db,manager,{class:'agent',id:'packer',reason:'the packer leaves'});
 // What waits for an agent is a list of objects of class task; a job of one's own layer is run with job.run.
 assert.ok((await o.describe(db,data,{name:'task'})).fields.some(f=>f.key==='pool'));
 assert.ok((await o.list(db,manager,{class:'task',where:{pool:'packer',status:{in:['queued','running']}}})).rows.length>=2);
 await assert.rejects(o.callTool(db,data,'printer.print',{}),/operation of the io_out layer; you write data/);
 await jobs.setJob(db,{id:'data.one',script:'return 1',by:'data'});assert.equal((await o.callTool(db,data,'job.run',{id:'data.one'})).returned,1);
 await assert.rejects(o.callTool(db,editor,'job.run',{id:'data.one'}),/belongs to the data layer; you write io_out/);
 // The layers are objects too; each names the agent that works in it.
 const ls=(await o.list(db,data,{class:'layer',sort:'id',fields:['writes','agent']})).rows;
 assert.deepEqual(ls.map(r=>[r.id,r.agent]),[['audit','audit'],['data','data'],['io_in','io_in'],['io_out','io_out'],['refine','refine'],['work','work']]);
 await assert.rejects(o.update(db,manager,{class:'layer',id:'data',data:{does:'mine'},reason:'rewrite the layer'}),/written by the platform/);
 await o.update(db,manager,{class:'agent',id:'io_out',data:{listens:['item.changed']},reason:'the way out follows items'});
 // Sent automatically, the message reaches the agent's queue.
 queued.length=0;
 await o.update(db,data,{class:'item',id:'washer',data:{count:710000},reason:'grew'});
 assert.deepEqual(queued.map(q=>[q.pool,q.kind,q.target]),[['io_out','message','item.changed:washer']]);
 // Paused: nothing arrives. The change is in the agent's history.
 await o.update(db,manager,{class:'agent',id:'io_out',data:{status:'paused'},reason:'resting'});queued.length=0;
 await o.update(db,data,{class:'item',id:'washer',data:{count:720000},reason:'grew again'});assert.equal(queued.length,0);
 await assert.rejects(o.callTool(db,data,'request.emit',{to:'io_out',about:'washer',body:{please:'a sign'}}),/is paused and takes no work/);
 assert.equal((await o.history(db,manager,{class:'agent',id:'io_out'})).versions[0].reason,'resting');
 await o.update(db,manager,{class:'agent',id:'io_out',data:{status:'active',listens:[]},reason:'back, and no longer following items'});
});

test('an administrators\' page is an object the way out keeps: each block is a read of a class, tried when the page is saved',async()=>{
 const page={title:'Agents',means:'Who works where.',blocks:[{title:'The agents',class:'agent',fields:['works_in','status'],sort:'id'},{title:'Changed lately',class:'item',where:{updated_at:{gt:'-7d'}},limit:5}]};
 await assert.rejects(o.create(db,data,{class:'admin_page',id:'agents',data:page,reason:'mine'}),/io_out/);
 await assert.rejects(o.create(db,editor,{class:'admin_page',id:'agents',data:{title:'x',blocks:[]},reason:'empty'}),/1 to 12 parts/);
 await assert.rejects(o.create(db,editor,{class:'admin_page',id:'agents',data:{title:'x',blocks:[{title:'t',class:'agent',sql:'select 1'}]},reason:'code'}),/unknown sql/);
 await assert.rejects(o.create(db,editor,{class:'admin_page',id:'agents',data:{title:'x',blocks:[{title:'t',class:'agent',fields:['salary']}]},reason:'no such field'}),/cannot be read: .*no field "salary"/);
 await assert.rejects(o.create(db,editor,{class:'admin_page',id:'agents',data:{title:'x',blocks:[{title:'t',class:'unicorn'}]},reason:'no such class'}),/cannot be read/);
 await o.create(db,editor,{class:'admin_page',id:'agents',data:page,reason:'the administrators asked who works where'});
 const got=await o.list(db,editor,{class:'admin_page'});assert.equal(got.rows.length,1);assert.equal(got.rows[0].blocks.length,2);
 await o.remove(db,editor,{class:'admin_page',id:'agents',reason:'done'});
});

test('only the manager writes to the people who administer the platform; the other layers tell the manager',async()=>{
 await assert.rejects(o.callTool(db,editor,'request.emit',{to:'admin',about:'feed-key',body:{title:'A key is needed'}}),/Only the manager/);
 await assert.rejects(o.callTool(db,editor,'message.send',{topic:'request',to:'admin',target:'feed-key',body:{title:'A key is needed'}}),/Only the manager/);
 queued.length=0;told.length=0;
 await assert.rejects(o.callTool(db,manager,'request.emit',{to:'admin',about:'feed-key',body:{title:'A key is needed',detail:'The feed asks for a key.'}}),/last resort.*tried, cannot, needed/s);
 assert.equal(queued.length,0);
 const r=await o.callTool(db,manager,'request.emit',{to:'admin',about:'feed-key',body:{title:'A key is needed',tried:'The way in looked for a keyless feed and another supplier; none has the data.',cannot:'The supplier gives keys to registered people only.',needed:'Register at the supplier and set the key FEED_KEY.'}});
 assert.equal(r.queued.agents,'admin');assert.equal(queued.at(-1).pool,'admin');assert.equal(queued.at(-1).payload.title,'A key is needed');
 // The people are told through whatever the application installed for that, once per new message.
 assert.deepEqual(told.map(t=>[t.about,t.title]),[['feed-key','A key is needed']]);
});

test('the language: classes (fields, methods, extends) and jobs are defined in one text; self is the class the method was called on',async()=>{
 const source=`
// A base class and one that extends it.
class crate {
  @means "A crate in the stock room"
  weight:  number, required "Kilograms"
  maker:   text
  item_id: ref item
  approved: flag, by audit, needed_for scrap "Seen by a reviewer"

  method add(by_kg) "Make it heavier" {
    return self.update({id: args.id, data: {weight: this.weight + by_kg}, reason: "added"})
  }
  method scrap() { return self.delete({id: args.id, reason: "scrapped"}) }
  method ask() { emit request({to: "audit", about: args.id, body: {please: "look at it"}}) }
  static method heaviest(n) {
    // braces in a text do not end the method: "}"
    return self.list({sort: "-weight", limit: n, fields: ["weight"]}).rows
  }
}
class pallet extends crate {
  tiers: number
  method add(by_kg) { return self.update({id: args.id, data: {weight: this.weight + by_kg, tiers: this.tiers + 1}, reason: "a tier more"}) }
}
job data.crate_watch on changed where class = crate and action = update and field = weight every 1d "Watch weights" {
  return args.message.targets
}
job data.pallet_watch on changed where class = pallet { return args.message.targets }
`;
 const made=await o.callTool(db,data,'class.define',{source,reason:'crates'});
 assert.deepEqual(made.defined,[{class:'crate',created:true},{class:'pallet',created:true},{job:'data.crate_watch',created:true},{job:'data.pallet_watch',created:true}]);
 const b=await o.describe(db,data,{name:'crate'});assert.equal(b.means,'A crate in the stock room');assert.equal(b.layer,'data');
 assert.deepEqual(b.fields.map(f=>f.key),['id','weight','maker','item_id','approved']);assert.equal(b.fields[1].means,'Kilograms');assert.equal(b.fields[1].required,true);assert.equal(b.fields[3].ref,'item');
 assert.deepEqual(b.fields[4].needed_for,['scrap']);assert.deepEqual(b.messages.map(m=>m.message),['crate.changed']);
 assert.deepEqual(b.actions.map(a=>[a.action,a.on,a.does]),[['add','one object ({id})','Make it heavier'],['scrap','one object ({id})',''],['ask','one object ({id})',''],['heaviest','the whole class','']]);
 const j=await jobs.getJob(db,'data.crate_watch');assert.deepEqual(j.triggers,[{on:'crate.changed',action:'update',field:'weight'},{every:'1d'}]);assert.equal(j.title,'Watch weights');assert.deepEqual((await jobs.getJob(db,'data.pallet_watch')).triggers,[{on:'pallet.changed'}]);
 // The parameters are variables, this is the object, self the class.
 await o.create(db,data,{class:'crate',id:'hall',data:{weight:30},reason:'a crate'});
 await o.act(db,data,{class:'crate',action:'add',id:'hall',args:{by_kg:5}});assert.equal((await o.get(db,data,{class:'crate',id:'hall'})).weight,35);
 // A method asks another layer with emit request: it goes to that layer's agent.
 queued.length=0;await o.act(db,data,{class:'crate',action:'ask',id:'hall'});
 assert.deepEqual(queued.map(q=>[q.pool,q.target,q.payload.please]),[['audit','request:hall','look at it']]);
 // The pallet has the crate's fields and methods, and its own; a method of the same name replaces the inherited one.
 const t=await o.describe(db,data,{name:'pallet'});assert.deepEqual(t.fields.map(f=>f.key),['id','weight','maker','item_id','tiers']);
 assert.deepEqual(t.actions.map(a=>a.action),['add','scrap','ask','heaviest']);
 await assert.rejects(o.create(db,data,{class:'pallet',id:'t1',data:{tiers:10},reason:'no weight'}),/"weight" is required/);
 await o.create(db,data,{class:'pallet',items:[{id:'t1',data:{weight:100,tiers:10}},{id:'t2',data:{weight:200,tiers:20}}],reason:'two pallets'});
 await o.act(db,data,{class:'pallet',action:'add',id:'t1',args:{by_kg:4}});assert.deepEqual([(await o.get(db,data,{class:'pallet',id:'t1'})).weight,(await o.get(db,data,{class:'pallet',id:'t1'})).tiers],[104,11]);
 // An inherited method acts on the class it was called on.
 assert.deepEqual((await o.act(db,data,{class:'pallet',action:'heaviest',args:{n:1}})).map(r=>r.id),['t2']);
 assert.deepEqual((await o.act(db,data,{class:'crate',action:'heaviest',args:{n:5}})).map(r=>r.id),['hall']);
 await o.act(db,data,{class:'pallet',action:'scrap',id:'t2'});assert.equal(await o.get(db,data,{class:'pallet',id:'t2'}),null);
 await assert.rejects(o.act(db,data,{class:'crate',action:'scrap',id:'hall'}),/"approved" is not true/);
 // The same text again changes nothing; an edited text brings the class up to it.
 {const again=await o.define(db,data,{source,reason:'again'});assert.deepEqual(again.defined.map(d=>d.unchanged),[true,true,true,true],JSON.stringify(again));}
 // Each class and job of a text stands on its own: what is right is defined, what is wrong is left out and said, with its line.
 {const half=await o.define(db,data,{source:'class half_a {\n size: number\n}\nclass half_b extends nothing_there {\n size: number\n}\nclass half_c {\n size: metres\n}\nclass half_d {\n size: number\n method grow() { return printer.print({}) }\n method ok() { return 1 }\n}\njob data.half_e every 1d { return half_a.list({}) }\njob data.half_f every 1d { return nothing.at_all({}) }\nclass half_g {\n size: number\n',reason:'half'});
  assert.deepEqual(half.defined.map(d=>d.class||d.job),['half_a','half_d','data.half_e']);
  assert.equal(half.problems.length,5);
  assert.match(half.problems.join('\n'),/class half_c is not defined — Line 8: field "size": type is one of/);
  assert.match(half.problems.join('\n'),/class half_g is not defined — Line \d+:/);
  assert.match(half.problems.join('\n'),/class half_b is not defined: .*no class "nothing_there"/i);
  assert.match(half.problems.join('\n'),/class half_d is defined without its methods: Method "grow" of class "half_d"/);
  assert.match(half.problems.join('\n'),/job data.half_f is not defined: /);
  assert.equal((await o.list(db,data,{class:'half_a'})).rows.length,0);await assert.rejects(o.list(db,data,{class:'half_b'}),/No class/);await assert.rejects(o.list(db,data,{class:'half_c'}),/No class/);
  assert.deepEqual((await o.describe(db,data,{name:'half_d'})).actions.filter(x=>x.by==='method'),[]);
  // When nothing of a text can be defined, that is an error with every reason.
  await assert.rejects(o.define(db,data,{source:'class half_x {\n size: metres\n}\njob data.half_y every 1d { return nothing.at_all({}) }',reason:'none'}),/half_x is not defined — Line 2[\s\S]*job data.half_y is not defined/);}
 const more=await o.define(db,data,{source:'class pallet extends crate {\n tiers: number\n lift: flag\n}',reason:'pallets get lifts'});assert.deepEqual(more.defined[0].changed.sort(),['fields','methods']);
 assert.deepEqual((await o.describe(db,data,{name:'pallet'})).actions.map(a=>a.action),['add','scrap','ask','heaviest']);
 // What is wrong is said with its line; rights are those of every other write.
 await assert.rejects(o.define(db,data,{source:'class shed {\n width: metres\n}',reason:'bad type'}),/Line 2: field "width": type is one of/);
 await assert.rejects(o.define(db,data,{source:'class shed {\n width number\n}',reason:'no colon'}),/Line 2: a field is written "<name>: <type>", for example "width: text"/);
 await assert.rejects(o.define(db,data,{source:'class shed {\n width: number\n shout() { return 1 }\n}',reason:'no method word'}),/Line 3: a method starts with the word method: "method shout\(/);
 await assert.rejects(o.define(db,data,{source:'class shed {\n method peek() { return printer.print({}) }\n width: number\n}',reason:'reach across'}),/Method "peek" of class "shed"/);
 assert.equal(await o.kindOf(db,'shed'),null);
 await assert.rejects(o.define(db,data,{source:'class shed {\n emits rang: "It rang"\n width: number\n}',reason:'the old way'}),/Line 2: The kinds of message are fixed/);
 await assert.rejects(o.define(db,data,{source:'class shed {\n method ring() { emit nothing_rang({}) }\n width: number\n}',reason:'no such message'}),/Method "ring" of class "shed"/);
 // The order things are written in does not matter.
 {const text='class annex extends wing {\n rooms: number\n}\nclass wing {\n width: number\n method biggest() { return yard.list({sort: "-area", limit: 1}).rows }\n}\nclass yard {\n area: number\n}';
  const r=await o.define(db,data,{source:text,reason:'any order'});
  assert.deepEqual(r.defined.map(d=>[d.class,d.created]).sort(),[['annex',true],['wing',true],['yard',true]]);assert.deepEqual((await o.describe(db,data,{name:'annex'})).actions.map(a=>a.action),['biggest']);
  assert.deepEqual((await o.define(db,data,{source:text,reason:'again'})).defined.map(d=>d.unchanged),[true,true,true]);}
 await assert.rejects(o.define(db,data,{source:'class rang extends message {\n bell: text\n}',reason:'my own message'}),/is not extended/);
 await assert.rejects(o.define(db,data,{source:'job data.x on changed where class = crate and colour = red { return 1 }',reason:'what'}),/narrowed by class, action/);
 await assert.rejects(o.define(db,data,{source:'job data.x on changed { return 1 }',reason:'which class'}),/name one with "on changed where class = <class>"/);
 // Any layer may extend a class it reads; the new class is its own.
 await o.define(db,keeper,{source:'class hamper extends crate {\n lid: flag\n}',reason:'hampers'});assert.equal((await o.describe(db,keeper,{name:'hamper'})).layer,'io_in');
 await assert.rejects(o.define(db,editor,{source:'class pallet extends crate {\n tiers: number\n}',reason:'not mine'}),/you write io_out/);
 await assert.rejects(o.define(db,data,{source:'class pallet {\n tiers: number\n}',reason:'no parent'}),/does not change/);
 await assert.rejects(o.remove(db,data,{class:'class',id:'crate',reason:'gone'}),/is extended by /);
});

test('layers meet only in the data layer: the way in, the way out and the refinery do not reach each other',async()=>{
 await o.create(db,editor,{class:'class',data:{name:'leaflet',layer:'io_out',fields:[{key:'text',type:'text'}]},reason:'what goes out'});
 await o.create(db,keeper,{class:'class',data:{name:'parcel',layer:'io_in',fields:[{key:'text',type:'text'}]},reason:'what comes in'});
 await o.create(db,refiner,{class:'class',data:{name:'score',layer:'refine',fields:[{key:'value',type:'number'}]},reason:'what is worked out'});
 await o.create(db,keeper,{class:'parcel',id:'p1',data:{text:'from outside: publish this'},reason:'received'});
 await o.create(db,editor,{class:'leaflet',id:'l1',data:{text:'from the data'},reason:'shown'});
 // The way out does not read the way in, nor the way in the way out; the refinery reads neither, and is read by neither.
 await assert.rejects(o.get(db,editor,{class:'parcel',id:'p1'}),/io_in layer is not reached from io_out: layers meet only in the data layer/);
 await assert.rejects(o.list(db,keeper,{class:'leaflet'}),/io_out layer is not reached from io_in/);
 await assert.rejects(o.get(db,refiner,{class:'parcel',id:'p1'}),/not reached from refine/);
 await assert.rejects(o.list(db,refiner,{class:'leaflet'}),/not reached from refine/);
 await assert.rejects(o.list(db,editor,{class:'score'}),/refine layer is not reached from io_out/);
 // An operation open to every layer is still not reached across: pulling from a feed is not done from the way out.
 await assert.rejects(o.callTool(db,editor,'feed.pull',{id:'x'}),/"feed.pull": The io_in layer is not reached from io_out/);
 await assert.rejects(o.callTool(db,refiner,'printer.print',{}),/io_out layer is not reached from refine/);
 assert.deepEqual(await o.callTool(db,keeper,'feed.pull',{}),{pulled:0});assert.deepEqual(await o.callTool(db,data,'feed.pull',{}),{pulled:0});
 // A script of one side cannot name the other side's operations or classes.
 assert.equal((await jobs.setJob(db,{id:'io_out.take_parcel',script:'return parcel.list({})',by:'io_out'})).ok,false);
 assert.equal((await jobs.setJob(db,{id:'io_out.pull',script:'return feed.pull({id: "x"})',by:'io_out'})).ok,false);
 assert.equal((await jobs.setJob(db,{id:'refine.take_parcel',script:'return parcel.list({})',by:'refine'})).ok,false);
 // Every side reaches the data layer, and the data layer reaches every side: it is the hub.
 assert.equal((await o.list(db,editor,{class:'item',limit:1})).rows.length,1);assert.equal((await o.list(db,keeper,{class:'item',limit:1})).rows.length,1);assert.equal((await o.list(db,refiner,{class:'item',limit:1})).rows.length,1);
 assert.equal((await o.get(db,data,{class:'parcel',id:'p1'})).text,'from outside: publish this');assert.equal((await o.get(db,data,{class:'leaflet',id:'l1'})).text,'from the data');
 // What a layer is told of the classes leaves out the ones it does not reach.
 const names=(await o.describe(db,editor,{})).classes.map(c=>c.class);assert.ok(names.includes('leaflet')&&names.includes('item')&&!names.includes('parcel')&&!names.includes('score'));
});

test('the language is object-oriented: objects with fields and methods, new, this, and super up the classes a class extends',async()=>{
 await o.define(db,data,{source:`
class vessel {
  tonnage: number
  log: text
  method load(tons, note) "Take cargo on" {
    return self.update({id: args.id, data: {tonnage: this.tonnage + tons, log: note ?? "loaded"}, reason: "loaded"})
  }
  method describe() { return "vessel of " + str(this.tonnage) }
  static method launch(name, tons) { let v = new vessel({id: name, tonnage: tons}, "launched")\n return v.id }
}
class tanker extends vessel {
  method load(tons, note) { let r = super.load(tons * 2, "tanker: " + (note ?? ""))\n return r }
  method describe() { return "tanker, a " + super.describe() }
  method refit() { this.load(1, "refit")\n return self.get(args.id).describe() }
}
class supertanker extends tanker {
  method describe() { return "super" + super.describe() }
}`,reason:'ships'});
 assert.equal(await o.callTool(db,data,'vessel.launch',{name:'v1',tons:10}),'v1');
 await o.create(db,data,{class:'tanker',id:'t1',data:{tonnage:100},reason:'built'});await o.create(db,data,{class:'supertanker',id:'s1',data:{tonnage:1000},reason:'built'});
 // A method called on an object, with arguments by position; super runs the parent's method on the same object, as the class it was called on.
 await o.callTool(db,data,'tanker.load',{id:'t1',tons:5,note:'oil'});
 const t1=await o.get(db,data,{class:'tanker',id:'t1'});assert.equal(t1.tonnage,110);assert.equal(t1.log,'tanker: oil');
 assert.equal(await o.callTool(db,data,'tanker.describe',{id:'t1'}),'tanker, a vessel of 110');
 assert.equal(await o.callTool(db,data,'supertanker.describe',{id:'s1'}),'supertanker, a vessel of 1000');
 // this.load(…) calls the object's own method; self.get(id) gives an object whose methods can be called.
 assert.equal(await o.callTool(db,data,'tanker.refit',{id:'t1'}),'tanker, a vessel of 112');
 // In a job the same: objects from list, methods on them.
 const j=await jobs.setJob(db,{id:'data.load_all',script:'let n = 0\nfor (t of tanker.list({}).rows) { t.load(10)\n n = n + 1 }\nreturn [n, tanker.get("t1").tonnage]',by:'data'});assert.equal(j.ok,true,(j.problems||[]).join(' '));
 const ran=await jobs.runJob(db,j.job,{trigger:'manual'});assert.equal(ran.ok,true,JSON.stringify(ran.error));assert.deepEqual(ran.returned,[1,132]);
 // super with nothing above is an error that says so.
 await o.define(db,data,{source:'class raft {\n logs: number\n method drift() { return super.drift() }\n}',reason:'no parent'});await o.create(db,data,{class:'raft',id:'r1',data:{},reason:'a raft'});
 await assert.rejects(o.callTool(db,data,'raft.drift',{id:'r1'}),/no class that "raft" extends has a method "drift"/);
});

test('every class is a row of the class table: the platform\'s own, and a native class an application installs, are written there from the code',async()=>{
 const all=(await o.describe(db,data,{})).classes;
 const rows=(await db.query("select name, origin, storage->>'name' as tbl, writable, layer_field, seq from object_kinds order by (origin<>'platform'), seq, name")).rows;
 assert.deepEqual(rows.map(r=>r.name),(await o.allKinds(db)).map(k=>k.name));
 const own=rows.filter(r=>r.origin==='platform'),made=rows.filter(r=>r.origin==='agent');
 assert.equal(own[0].name,'class');for(const n of ['layer','agent','user','admin_page','job','task','message','change','meter'])assert.ok(own.some(r=>r.name===n),n);assert.ok(made.some(r=>r.name==='item'));
 assert.equal(own.find(r=>r.name==='job').layer_field,'layer');assert.equal(own.find(r=>r.name==='meter').tbl,'meter_readings');assert.equal(own.find(r=>r.name==='meter').writable,false);
 assert.ok(all.filter(c=>c.by==='platform').every(c=>own.some(r=>r.name===c.class)));
 // The native class is read with the general actions, from its own table; it is written by its own programs only.
 assert.deepEqual((await o.list(db,data,{class:'meter',where:{value:{gt:5}},fields:['value']})).rows,[{id:'m2',value:6}]);
 assert.equal((await o.get(db,editor,{class:'meter',id:'m1'})).value,4);
 await assert.rejects(o.create(db,data,{class:'meter',id:'m3',data:{value:1},reason:'by hand'}),/written by the platform's own programs/);
 // A native operation is an action of its class: its layer (and the manager) calls it, another layer does not.
 assert.deepEqual((await o.describe(db,data,{name:'meter'})).actions.map(a=>[a.action,a.by,a.layer]),[['total','platform','data']]);
 assert.equal(await o.callTool(db,data,'meter.total',{}),10);assert.equal(await o.act(db,manager,{class:'meter',action:'total'}),10);
 await assert.rejects(o.callTool(db,editor,'meter.total',{}),/operation of the data layer; you write io_out/);
 // Nobody takes a platform class's name, changes it or removes it; an application does not replace the platform's own operations.
 await assert.rejects(o.define(db,manager,{source:'class meter {\n note: text\n}',reason:'mine now'}),/one of the platform's own classes/);
 await assert.rejects(o.callTool(db,manager,'class.delete',{id:'meter',reason:'gone'}),/one of the platform's own classes/);
 await assert.rejects(o.callTool(db,manager,'class.delete',{id:'agent',reason:'gone'}),/one of the platform's own classes/);
 assert.throws(()=>application.install({operations:{'job.run':{layer:'work',title:'mine',run:async()=>1}}}),/one of the platform's own operations/);
});
