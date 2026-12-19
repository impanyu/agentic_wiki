import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import ts from 'typescript';import {emitPlatform,spec as platformSpec} from './_platform.mjs';
// The object model (platform/objects.ts) against in-memory PGlite: classes are objects of class "class"; the general
// actions on every class; layers (own layer writes, layers above read); every write leaves a change record and can be
// restored; a job attached to a class is that class's own action.
const out=new URL('../node_modules/.cache/objects-test/',import.meta.url);mkdirSync(out,{recursive:true});
const map={'@/app/entity-db/client':'./stub-client.mjs','@/app/ops/issues':'./stub-issues.mjs','@/app/work/kinds':'./stub-kinds.mjs','@/app/jobs/programs':'./programs.mjs','@/app/framework/system-classes':'./system-classes.mjs'};
emitPlatform(out);
const files={programs:'app/jobs/programs.ts',project:'app/jobs/project.ts','project-tools':'app/jobs/project-tools.ts',builtin:'app/jobs/builtin.ts','system-classes':'app/framework/system-classes.ts',classes:'app/classes.ts'};
for(const [f,path] of Object.entries(files)){
 let js=ts.transpileModule(readFileSync(new URL('../'+path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 js=js.replace(/(from\s*|import\()\s*(['"])([^'"]+)\2/g,(m,pre,q,spec)=>map[spec]?`${pre}'${map[spec]}'`:platformSpec(spec)?`${pre}'${platformSpec(spec)}'`:spec.startsWith('./')?`${pre}'${spec}.mjs'`:m);
 writeFileSync(new URL(f+'.mjs',out),js);
}
writeFileSync(new URL('stub-client.mjs',out),`export const authored=(a,fn)=>fn();`);
writeFileSync(new URL('stub-issues.mjs',out),`export async function raiseIssue(){return {isNew:true};}`);
writeFileSync(new URL('stub-kinds.mjs',out),`export const KINDS={};`);
writeFileSync(new URL('stub-queue.mjs',out),`export async function redirectWork(_db,t){(globalThis.__queued??=[]).push(t);return null;}`);
// The application under test is installed into the platform: its operations, and no kinds of work.
(await import(new URL('platform/application.mjs',out).href)).install({messages:{'data.changed':{class:'domain_class',means:'A domain class got new data (target: the class).'}},agents:[{id:'keeper',works_in:['io_in'],does:'Keeps the sources.'},{id:'collector',works_in:['data','refine'],does:'Collects and refines.'},{id:'editor',works_in:['io_out'],does:'Builds what readers see.'},{id:'reviewer',works_in:['audit'],does:'Checks.'},{id:'manager',works_in:['work'],does:'Plans.'},{id:'guide',works_in:['io_out'],does:'Answers readers.'}],operations:(await import(new URL('programs.mjs',out).href)).APP_OPS,classes:(await import(new URL('classes.mjs',out).href)).APP_CLASSES,jobs:(await import(new URL('builtin.mjs',out).href)).BUILTIN,hooks:{redirectWork:(await import(new URL('stub-queue.mjs',out).href)).redirectWork,raiseIssue:(await import(new URL('stub-issues.mjs',out).href)).raiseIssue},workKinds:{}});
const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();db.tx=fn=>db.transaction(t=>fn({query:(q,p)=>t.query(q,p)}));
{const src=readFileSync(new URL('../app/entity-db/schema.ts',import.meta.url),'utf8');
 for(const name of ['work queue','jobs, runs and events','job message queues','one queue for agents and jobs','objects, classes and change records','class wiring','marks','readers and writers','methods','class extends','messages and tasks','changes by task and by time','platform classes are rows of the class table']){const block=new RegExp("name:'"+name+"',statements:\\(\\)=>(\\[[\\s\\S]*?\\n \\])\\},").exec(src)[1];
  for(const s of (0,eval)(block))await db.query(s);}}
const o=await import(new URL('platform/objects.mjs',out).href);const jobs=await import(new URL('platform/jobs.mjs',out).href);
const data={writes:['data','refine'],sees:['io_in','data','refine','io_out','audit','work'],by:'collector:1'};
const editor={writes:['io_out'],sees:['data','io_out','audit','work'],by:'editor:1'};
const keeper={writes:['io_in'],sees:['io_in','data','audit','work'],by:'keeper:1'};
const city={name:'city',layer:'data',title:'City',means:'Cities of the world.',fields:[{key:'name',type:'text',required:true,unique:true},{key:'population',type:'number'},{key:'country',type:'text'},{key:'capital',type:'flag'},{key:'tags',type:'list'},{key:'founded',type:'date'}]};

test('a class is an object of class "class"; its objects get the general actions at once',async()=>{
 const c=await o.create(db,data,{class:'class',data:city,reason:'cities are needed'});assert.equal(c.id,'city');assert.equal(c.version,1);
 const d=await o.describe(db,data,{name:'city'});assert.equal(d.layer,'data');assert.deepEqual(d.general.write,['create','update','delete','restore','import']);assert.equal(d.objects,0);assert.equal(d.fields[0].key,'id');
 const all=await o.describe(db,data,{});assert.ok(all.classes.some(k=>k.class==='city'&&k.by==='agent'));assert.ok(all.classes.some(k=>k.class==='job'&&k.by==='platform'));
 const r=await o.create(db,data,{class:'city',id:'paris',data:{name:'Paris',population:2100000,country:'France',capital:true,tags:['seine'],founded:'0250-01-01'},reason:'first city'});assert.equal(r.version,1);
 const many=await o.create(db,data,{class:'city',items:[{id:'lyon',data:{name:'Lyon',population:520000,country:'France'}},{id:'berlin',data:{name:'Berlin',population:3700000,country:'Germany',capital:true}},{data:{name:'Paris'}},{id:'x',data:{population:'many'}}],reason:'more'});
 assert.equal(many.created,2);assert.equal(many.failed.length,2);assert.match(many.failed[0].error,/unique/);assert.match(many.failed[1].error,/number/);
 assert.equal((await o.get(db,data,{class:'city',id:'paris'})).population,2100000);assert.equal(await o.get(db,data,{class:'city',id:'nope'}),null);
});
test('what is written is checked against the class',async()=>{
 await assert.rejects(o.create(db,data,{class:'city',id:'rome',data:{population:1},reason:'no name'}),/"name" is required/);
 await assert.rejects(o.create(db,data,{class:'city',id:'rome',data:{name:'Rome',mayor:'x'},reason:'unknown field'}),/no field "mayor"/);
 await assert.rejects(o.create(db,data,{class:'city',id:'rome',data:{name:'Rome'}}),/reason/);
 await assert.rejects(o.create(db,data,{class:'class',data:{name:'job',layer:'data',fields:[{key:'label',type:'text'}]},reason:'clash'}),/already has "job"/);
 await assert.rejects(o.create(db,data,{class:'class',data:{name:'thing',layer:'data',fields:[{key:'label',type:'money'}]},reason:'bad type'}),/type is one of/);
 await assert.rejects(o.create(db,data,{class:'class',data:{name:'thing',layer:'data',fields:[{key:'home',type:'ref',ref:'nowhere'}]},reason:'bad ref'}),/no class "nowhere"/);
 await assert.rejects(o.update(db,data,{class:'class',id:'city',data:{fields:city.fields.slice(1)},reason:'drop name'}),/cannot be removed/);
 const more=await o.update(db,data,{class:'class',id:'city',data:{fields:[...city.fields,{key:'mayor',type:'text'}]},reason:'mayors are wanted'});assert.deepEqual(more.changed,['fields']);
 await o.update(db,data,{class:'city',id:'paris',data:{mayor:'Anne'},reason:'new field'});assert.equal((await o.get(db,data,{class:'city',id:'paris'})).mayor,'Anne');
 await assert.rejects(o.remove(db,data,{class:'class',id:'city',reason:'not empty'}),/still has 3 objects/);
});
test('list: conditions, alternatives, words, sort, fields, total, statistics',async()=>{
 const big=await o.list(db,data,{class:'city',where:{population:{gt:1000000}},sort:['-population'],fields:['name']});assert.deepEqual(big.rows.map(r=>r.name),['Berlin','Paris']);assert.equal(big.rows[0].population,undefined);
 assert.deepEqual((await o.list(db,data,{class:'city',where:{country:'France',capital:{ne:true}}})).rows.map(r=>r.id),['lyon']);
 assert.equal((await o.list(db,data,{class:'city',where:{or:[{id:'lyon'},{country:{prefix:'ger'}}]},count:true})).total,2);
 assert.deepEqual((await o.list(db,data,{class:'city',where:{tags:{contains:'seine'}}})).rows.map(r=>r.id),['paris']);
 assert.deepEqual((await o.list(db,data,{class:'city',where:{mayor:{empty:true}},sort:['name']})).rows.map(r=>r.id),['berlin','lyon']);
 assert.deepEqual((await o.list(db,data,{class:'city',where:{founded:{lt:'1000-01-01'}}})).rows.map(r=>r.id),['paris']);
 assert.deepEqual((await o.list(db,data,{class:'city',q:'lyo'})).rows.map(r=>r.id),['lyon']);
 const g=await o.list(db,data,{class:'city',group:['country'],agg:{n:'count',people:'sum:population',top:'max:population'}});
 assert.deepEqual(g.rows,[{country:'France',n:2,people:2620000,top:2100000},{country:'Germany',n:1,people:3700000,top:3700000}]);
 await assert.rejects(o.list(db,data,{class:'city',where:{nope:1}}),/no field "nope"/);
 await assert.rejects(o.list(db,data,{class:'city',where:{name:{like:'x'}}}),/Unknown operator/);
 await assert.rejects(o.list(db,data,{class:'city',where:{name:"x' or 1=1 --"},sort:['name; drop table objects']}),/no field/);
 assert.equal((await o.list(db,data,{class:'city',where:{name:"x' or 1=1 --"}})).rows.length,0);
});
test('a layer writes its own classes and reads every layer',async()=>{
 await assert.rejects(o.create(db,editor,{class:'city',id:'oslo',data:{name:'Oslo'},reason:'from above'}),/belongs to the data layer; you write io_out/);
 assert.equal((await o.get(db,editor,{class:'city',id:'paris'})).name,'Paris');
 assert.equal((await o.get(db,keeper,{class:'city',id:'paris'})).name,'Paris');
 await assert.rejects(o.create(db,editor,{class:'class',data:{name:'pamphlet',layer:'data',fields:[{key:'label',type:'text'}]},reason:'not mine'}),/you write io_out/);
 await o.create(db,editor,{class:'class',data:{name:'banner',layer:'io_out',fields:[{key:'text',type:'text'},{key:'city',type:'ref',ref:'city'}]},reason:'banners'});
 await assert.rejects(o.create(db,editor,{class:'banner',id:'b1',data:{text:'hi',city:'atlantis'},reason:'bad ref'}),/no city "atlantis"/);
 await o.create(db,editor,{class:'banner',id:'b1',data:{text:'hi',city:'paris'},reason:'a banner'});
 assert.ok((await o.describe(db,keeper,{})).classes.some(k=>k.class==='city'));
 await assert.rejects(o.update(db,data,{class:'change',id:'1',data:{reason:'x'},reason:'rewrite history'}),/written by the platform/);
});
test('every write leaves a change record; an object goes back to an earlier version, also after deletion',async()=>{
 await o.update(db,data,{class:'city',id:'lyon',data:{population:530000},reason:'census'});
 await o.update(db,data,{class:'city',id:'lyon',data:{population:999,country:null},reason:'a bad source'});
 assert.deepEqual(await o.update(db,data,{class:'city',id:'lyon',data:{population:999},reason:'same'}),{id:'lyon',unchanged:true});
 const h=await o.history(db,data,{class:'city',id:'lyon'});assert.deepEqual(h.versions.map(v=>v.version),[3,2,1]);
 assert.deepEqual(h.versions[0].changes,{population:{from:530000,to:999},country:{from:'France',to:null}});assert.equal(h.versions[0].by,'collector:1');assert.equal(h.versions[0].reason,'a bad source');
 const back=await o.restore(db,data,{class:'city',id:'lyon',version:2,reason:'undo the bad source'});assert.equal(back.version,4);
 const lyon=await o.get(db,data,{class:'city',id:'lyon'});assert.equal(lyon.population,530000);assert.equal(lyon.country,'France');
 await o.remove(db,data,{class:'city',id:'lyon',reason:'by mistake'});assert.equal(await o.get(db,data,{class:'city',id:'lyon'}),null);
 await o.restore(db,data,{class:'city',id:'lyon',version:4,reason:'it was a mistake'});assert.equal((await o.get(db,data,{class:'city',id:'lyon'})).name,'Lyon');
 const log=await o.list(db,{writes:['work'],sees:['io_in','data','refine','io_out','audit','work'],by:'manager'},{class:'change',where:{kind:'city',by:'collector:1'},count:true});assert.ok(log.total>=8);
 const sent=(await db.query(`select count(*)::int n from messages where topic='city.changed'`)).rows[0].n;assert.ok(sent>=8);
});
test('a method is written in the class and runs at once; called from another layer it only reads; a job is another thing, an object with a history',async()=>{
 const scale={name:'scale',means:'Scale a city\'s population',script:'return city.update({id: args.id, data: {population: args.this.population * args.factor}, reason: "scaled by the method"})'};
 const largest={name:'largest',static:true,means:'The largest cities',script:'return city.list({sort: "-population", limit: args.n, fields: ["name"]}).rows'};
 const up=await o.update(db,data,{class:'class',id:'city',data:{methods:[scale,largest]},reason:'cities need scaling'});assert.deepEqual(up.changed,['methods']);
 const d=await o.describe(db,data,{name:'city'});assert.deepEqual(d.actions.map(a=>[a.action,a.by,a.on]),[['scale','method','one object ({id})'],['largest','method','the whole class']]);
 // Called, it runs at once and returns its value: no queue, no run record.
 const r=await o.act(db,data,{class:'city',action:'scale',id:'berlin',args:{factor:2}});assert.deepEqual(r.changed,['population']);
 assert.equal((await o.get(db,data,{class:'city',id:'berlin'})).population,7400000);
 assert.equal((await o.history(db,data,{class:'city',id:'berlin'})).versions[0].by,'collector:1 → city.scale');
 assert.deepEqual((await o.act(db,data,{class:'city',action:'largest',args:{n:1}})).map(c=>c.name),['Berlin']);
 await assert.rejects(o.act(db,data,{class:'city',action:'scale',args:{factor:2}}),/name its id/);
 assert.equal((await db.query(`select count(*)::int n from work_tasks where position('.' in pool)>0`)).rows[0].n,0);
 // A script calls everything the same way: <class>.<action>({…}) — a general action, a method, a platform operation.
 const s2=await jobs.setJob(db,{id:'data.use_city',script:'let big = city.list({where: {population: {gt: 5000000}}, fields: ["name"]})\ncity.scale({id: "berlin", factor: 0.5})\nlet k = class.get({id: "city"})\nreturn {big: len(big.rows), now: city.get({id: "berlin"}).population, actions: len(k.actions)}',by:'collector'});assert.equal(s2.ok,true,(s2.problems||[]).join(' '));
 const run=await jobs.runJob(db,s2.job,{trigger:'manual'});assert.equal(run.ok,true,JSON.stringify(run.error));assert.deepEqual(run.returned,{big:1,now:3700000,actions:2});
 // Another layer reads a city and cannot write it — neither directly nor through a method that writes.
 assert.equal((await jobs.setJob(db,{id:'io_out.touch_city',script:'city.update({id: "berlin", data: {population: 1}, reason: "from above"})',by:'editor'})).ok,false);
 assert.equal((await jobs.setJob(db,{id:'io_out.read_city',script:'return city.list({})',by:'editor'})).ok,true);
 assert.equal((await jobs.setJob(db,{id:'io_out.scale_city',script:'return city.scale({id: "berlin", factor: 2})',by:'editor'})).ok,true);
 assert.equal((await jobs.setJob(db,{id:'io_in.read_city',script:'return city.list({})',by:'keeper'})).ok,true);
 await assert.rejects(o.act(db,editor,{class:'city',action:'scale',id:'berlin',args:{factor:2}}),/called from the io_out layer, which reads this layer and does not write it/);
 assert.deepEqual((await o.act(db,editor,{class:'city',action:'largest',args:{n:1}})).map(c=>c.name),['Berlin']);
 assert.equal((await o.get(db,data,{class:'city',id:'berlin'})).population,3700000);
 // The manager writes every layer.
 await o.act(db,{writes:['io_in','data','refine','io_out','audit','work'],sees:['io_in','data','refine','io_out','audit','work'],by:'manager'},{class:'city',action:'scale',id:'berlin',args:{factor:1}});
 await assert.rejects(o.act(db,data,{class:'city',action:'fly',id:'berlin'}),/no action "fly"/);
 // A method is checked like any script: it calls only what its class's layer may call; it cannot take a platform name.
 await assert.rejects(o.update(db,data,{class:'class',id:'city',data:{methods:[scale,{name:'peek',script:'return page.rebuild({})'}]},reason:'reach up'}),/Method "peek" of class "city"/);
 await assert.rejects(o.update(db,data,{class:'class',id:'city',data:{methods:[{name:'list',script:'return 1'}]},reason:'clash'}),/already has "list" from the platform/);
 await assert.rejects(o.update(db,editor,{class:'class',id:'city',data:{methods:[]},reason:'not my class'}),/you write io_out/);
 // A job is not a method: it belongs to a layer, not to a class.
 await assert.rejects(o.create(db,data,{class:'job',id:'data.city_scale',data:{script:'return 1',on_kind:'city',action:'scale'},reason:'the old way'}),/no field "on_kind"/);
 await o.create(db,data,{class:'job',id:'data.nightly',data:{title:'Nightly',script:'return city.largest({n: 3})',triggers:[{every:'1d'}]},reason:'a nightly look'});
 await assert.rejects(o.create(db,data,{class:'job',id:'io_out.x',data:{script:'return 1'},reason:'not mine'}),/you write data and refine/);
 await assert.rejects(o.update(db,data,{class:'job',id:'data.nightly',data:{script:'page.rebuild({})'},reason:'reach up'}),/not saved/);
 await o.update(db,data,{class:'job',id:'data.nightly',data:{status:'paused'},reason:'pause it'});
 const h=await o.history(db,data,{class:'job',id:'data.nightly'});assert.deepEqual(h.versions.map(v=>v.action),['update','create']);assert.deepEqual(Object.keys(h.versions[0].changes),['status']);
 await o.restore(db,data,{class:'job',id:'data.nightly',version:1,reason:'active again'});assert.equal((await jobs.getJob(db,'data.nightly')).status,'active');
 await o.remove(db,data,{class:'job',id:'data.nightly',reason:'done'});assert.equal(await jobs.getJob(db,'data.nightly'),null);
});
test('messages hold it together: the kinds are fixed; sent on every change, or as a request by hand; a listening job runs once for a burst',async()=>{
 const settle=async id=>{for(let i=0;i<300;i++){const j=await jobs.getJob(db,id);if(j.lastStatus&&!j.runningUntil)return j;await new Promise(r=>setTimeout(r,10));}throw new Error('did not finish: '+id);};
 await o.create(db,editor,{class:'class',data:{name:'card',layer:'io_out',fields:[{key:'city',type:'ref',ref:'city'},{key:'text',type:'text'}]},reason:'cards follow cities'});
 // Listening is a field of the job object, nothing on the class.
 const q='io_out.card_build';
 await o.create(db,editor,{class:'job',id:q,data:{triggers:[{on:'city.changed'}],script:'let out = {}\nfor (id of args.message.targets) {\nlet c = city.get({id: id})\nif (c != null) {\ncard.create({id: id, data: {city: id, text: c.name}, reason: "from its city"})\nout[id] = "built" }\n}\nreturn out'},reason:'cards are built from cities'});
 const d=await o.describe(db,editor,{name:'city'});assert.deepEqual(d.messages.map(m=>[m.message,m.listened_to_by]),[['city.changed',[q]]]);assert.equal(d.subscribes,undefined);
 assert.deepEqual((await o.describe(db,editor,{name:'card'})).messages.map(m=>m.message),['card.changed']);
 await assert.rejects(o.update(db,editor,{class:'class',id:'card',data:{subscribes:[{on:'city.changed',do:'build'}]},reason:'the old way'}),/no field "subscribes"/);
 // Two cities are added: one run, with both.
 await o.create(db,data,{class:'city',id:'oslo',data:{name:'Oslo',population:700000,country:'Norway'},reason:'a new city'});
 await o.create(db,data,{class:'city',id:'bergen',data:{name:'Bergen',population:290000,country:'Norway'},reason:'a new city'});
 await jobs.dispatch(db);const j=await settle(q);assert.equal(j.lastStatus,'ok',JSON.stringify((await jobs.jobRuns(db,q))[0].report));
 assert.equal((await o.get(db,editor,{class:'card',id:'oslo'})).text,'Oslo');assert.equal((await o.get(db,editor,{class:'card',id:'bergen'})).text,'Bergen');
 assert.deepEqual((await jobs.jobRuns(db,q))[0].report.returned,{oslo:'built',bergen:'built'});
 // The kinds of message are fixed: nobody defines new ones.
 await assert.rejects(o.create(db,editor,{class:'class',data:{name:'card2',layer:'io_out',fields:[{key:'text',type:'text'}],emits:[{name:'x'}]},reason:'the old way'}),/no field "emits"/);
 await assert.rejects(o.create(db,editor,{class:'class',data:{name:'exploded',layer:'io_out',extends:'message',fields:[{key:'card',type:'text'}]},reason:'my own message'}),/is not extended\. The kinds of message are fixed/);
 assert.deepEqual((await o.describe(db,data,{})).messages.map(m=>m.message),['changed','done / failed','timer','request']);
 await assert.rejects(o.create(db,editor,{class:'job',id:'io_out.card_ghost',data:{triggers:[{on:'vanished'}],script:'return 1'},reason:'nothing sends this'}),/There is no message "vanished"/);
 await assert.rejects(o.create(db,editor,{class:'job',id:'io_out.card_ghost',data:{triggers:[{on:'card.vanished'}],script:'return 1'},reason:'nothing sends this'}),/There is no message "card.vanished".*change a field or create an object/);
 // What listens to changes may narrow them: by action, by a field that changed. Any layer listens to any class.
 await o.create(db,editor,{class:'job',id:'io_out.card_text',data:{triggers:[{on:'card.changed',action:'update',field:'text'}],script:'return args.message.targets'},reason:'follow the texts of cards'});
 await o.create(db,data,{class:'job',id:'data.card_peek',data:{triggers:[{on:'card.changed',action:'create'}],script:'return args.message.targets'},reason:'the data layer listens too'});
 await assert.rejects(o.create(db,editor,{class:'job',id:'io_out.card_bad',data:{triggers:[{on:'card.changed',action:'explode'}],script:'return 1'},reason:'no such action'}));
 await o.update(db,editor,{class:'card',id:'oslo',data:{text:'Oslo!'},reason:'louder'});
 await o.update(db,editor,{class:'card',id:'bergen',data:{city:'oslo'},reason:'moved'});
 await o.create(db,editor,{class:'card',id:'extra',data:{city:'oslo',text:'More'},reason:'one more'});
 await jobs.dispatch(db);await settle('io_out.card_text');await settle('data.card_peek');
 assert.deepEqual((await jobs.jobRuns(db,'io_out.card_text'))[0].report.returned,['oslo']);assert.deepEqual((await jobs.jobRuns(db,'data.card_peek'))[0].report.returned,['extra']);
 // By hand there is one kind: a request to another layer, which goes to that layer's agents.
 globalThis.__queued=[];
 const s3=await jobs.setJob(db,{id:'io_out.ask',script:'emit request({to: "data", about: "oslo", body: {please: "check the population"}})\nreturn 1',by:'editor'});assert.equal(s3.ok,true,(s3.problems||[]).join(' '));
 assert.equal((await jobs.runJob(db,s3.job,{trigger:'manual'})).ok,true);
 assert.deepEqual(globalThis.__queued.map(q=>[q.pool,q.kind,q.target,q.payload.please]),[['collector','message','request:oslo','check the population']]);
 assert.equal((await jobs.setJob(db,{id:'io_out.shout',script:'emit exploded({card: "x"})',by:'editor'})).ok,false);
 await assert.rejects(o.callTool(db,editor,'exploded.emit',{card:'x'}),/emit sends a request to another layer/);
 await assert.rejects(o.callTool(db,editor,'request.emit',{body:{}}),/names the layer it goes to/);
 const send=async(id,topic)=>(await jobs.runJob(db,(await jobs.setJob(db,{id,script:'return message.send({topic: "'+topic+'", target: "x"})',by:'someone'})).job,{trigger:'manual'})).error.message;
 assert.match(await send('io_out.shout2','nothing.happened'),/no class "nothing"/);
 assert.match(await send('io_out.shout3','card.changed'),/sent by the platform/);
 // The platform's own classes stay as they are.
 await assert.rejects(o.update(db,editor,{class:'class',id:'page',data:{means:'mine now'},reason:'rewrite'}),/only its methods and the yes\/no fields/);
 // The map: who listens to what, and what does not connect.
 await jobs.setJob(db,{id:'io_out.ghost',script:'return 1',triggers:[{on:'ghost.changed'}],by:'editor'});
 const map=await o.messageMap(db);const m=Object.fromEntries(map.messages.map(x=>[x.topic,x]));
 assert.equal(m['city.changed'].sent_by,'city (every write)');assert.deepEqual(m['city.changed'].listeners,[q]);
 assert.ok(map.problems.some(p=>/ghost\.changed.*no such kind of message/.test(p)));assert.deepEqual(map.unheard,[]);
 assert.equal(await o.get(db,editor,{class:'class',id:'nope'}).catch(()=>null),null);
});
test('an approval is a yes/no field another layer fills in: cleared when the object changes, and actions that need it are refused without it',async()=>{
 const audit={writes:['audit'],sees:['io_in','data','refine','io_out','audit'],by:'reviewer:1'};
 const own=[{key:'text',type:'text'},{key:'live',type:'flag'}];const approved=(needed_for,more={})=>({key:'approved',type:'flag',by:'audit',needed_for,...more});
 await o.create(db,editor,{class:'class',data:{name:'note',layer:'io_out',fields:own,methods:[{name:'publish',script:'let ids = args.ids\nif (ids == null) { ids = [args.id] }\nlet out = []\nfor (id of ids) { push(out, note.update({id: id, data: {live: true}, reason: "published"})) }\nreturn out'}]},reason:'notes'});
 await o.create(db,editor,{class:'note',id:'n1',data:{text:'hello'},reason:'a note'});
 // The field belongs to the audit layer: the owner of the class cannot set it, remove it or weaken it.
 await o.update(db,editor,{class:'class',id:'note',data:{fields:[...own,approved(['publish'])]},reason:'ask for a review'});
 await assert.rejects(o.update(db,editor,{class:'note',id:'n1',data:{approved:true},reason:'I say so'}),/filled in by the audit layer/);
 await assert.rejects(o.update(db,editor,{class:'class',id:'note',data:{fields:own},reason:'drop the gate'}),/only that layer changes or removes it/);
 await assert.rejects(o.update(db,editor,{class:'class',id:'note',data:{fields:[...own,approved([])]},reason:'weaken the gate'}),/only that layer/);
 // The audit layer changes its own field on a class of another layer, and nothing else of that class.
 await o.update(db,audit,{class:'class',id:'note',data:{fields:[...own,approved(['publish','delete'],{means:'read by a reviewer'})]},reason:'deleting needs a look too'});
 await assert.rejects(o.update(db,audit,{class:'class',id:'note',data:{means:'mine'},reason:'not my class'}),/you write audit/);
 await assert.rejects(o.update(db,audit,{class:'class',id:'note',data:{fields:[{key:'text',type:'number'},own[1],approved(['publish'])]},reason:'not my fields'}),/you write audit/);
 await assert.rejects(o.update(db,audit,{class:'class',id:'note',data:{fields:[...own,{key:'score',type:'number',by:'audit'}]},reason:'not a flag'}),/yes\/no field/);
 const d=await o.describe(db,editor,{name:'note'});assert.deepEqual(d.fields.find(f=>f.key==='approved').needed_for,['publish','delete']);assert.equal(d.marks,undefined);
 // While it is not true the platform refuses the action, however it is called.
 await assert.rejects(o.act(db,editor,{class:'note',action:'publish',id:'n1'}),/refused: "approved" is not true on note "n1"/);
 const viaScript=await jobs.setJob(db,{id:'io_out.try_publish',script:'return note.publish({id: "n1"})',by:'editor'});
 assert.match((await jobs.runJob(db,viaScript.job,{trigger:'manual'})).error.message,/"approved" is not true/);
 await assert.rejects(o.act(db,editor,{class:'note',action:'publish'}),/name its id/);
 await assert.rejects(o.remove(db,editor,{class:'note',id:'n1',reason:'unseen'}),/"approved" is not true/);
 assert.equal((await o.get(db,editor,{class:'note',id:'n1'})).approved,false);
 // Set with the ordinary update, from a script too; it reads and filters like any field.
 const g=await o.update(db,audit,{class:'note',id:'n1',data:{approved:true},reason:'reads well'});assert.deepEqual(g.set,['approved']);
 assert.ok((await o.scriptTools(db,'audit')).includes('note.update'));
 assert.equal((await o.get(db,editor,{class:'note',id:'n1'})).approved,true);
 assert.deepEqual((await o.list(db,editor,{class:'note',where:{approved:true}})).rows.map(r=>[r.id,r.approved]),[['n1',true]]);
 // The action runs. The object changed (it went live), so the approval is gone.
 assert.deepEqual((await o.act(db,editor,{class:'note',action:'publish',id:'n1'}))[0].changed,['live']);
 // With a list (a message's), it gets only the objects it may act on; with none, it is refused.
 await o.create(db,editor,{class:'note',id:'n2',data:{text:'two'},reason:'another'});await o.update(db,audit,{class:'note',id:'n2',data:{approved:true},reason:'fine'});
 assert.deepEqual((await o.act(db,editor,{class:'note',action:'publish',args:{ids:['n1','n2']}})).map(r=>r.id),['n2']);
 await assert.rejects(o.act(db,editor,{class:'note',action:'publish',args:{ids:['n1','n2']}}),/not true on any of the 2 objects/);
 assert.equal((await o.get(db,editor,{class:'note',id:'n1'})).approved,false);
 assert.equal((await o.list(db,editor,{class:'note',where:{approved:true}})).rows.length,0);
 await assert.rejects(o.act(db,editor,{class:'note',action:'publish',id:'n1'}),/cleared whenever the object changes/);
 await assert.rejects(o.update(db,audit,{class:'note',id:'n1',data:{blessed:true},reason:'because'}),/you write audit/);
 // It is in the object's history and is announced, so whoever waits for it can listen.
 const h=await o.history(db,editor,{class:'note',id:'n1'});assert.ok(h.versions.some(v=>v.action==='mark'&&v.by==='reviewer:1'&&v.reason==='reads well'&&v.changes.approved.to===true));
 assert.deepEqual((await db.query(`select body->'fields' f from messages where topic='note.changed' and body->>'action'='set' limit 1`)).rows[0].f,['approved']);
 // There is no separate way to give it: the general actions are the whole list.
 assert.deepEqual(o.GENERAL,['get','list','create','update','delete','history','restore','import','related']);
});
test('every version is kept; a class is read as it was at a moment and goes back to it; what one task changed is undone together',async()=>{
 for(let i=0;i<25;i++)await o.update(db,data,{class:'city',id:'paris',data:{population:3000000+i},reason:'tick '+i});
 const h=await o.history(db,data,{class:'city',id:'paris',limit:100});assert.ok(h.versions.length>=26);assert.equal(h.kept,'every version');
 assert.deepEqual(h.versions[0].changes.population,{from:3000023,to:3000024});assert.deepEqual(h.versions[1].changes.population,{from:3000022,to:3000023});
 // Only what a field was before is stored.
 assert.equal((await db.query(`select count(*)::int n from object_changes where kind='city' and object_id='paris' and action<>'mark' and changes::text like '%"to"%'`)).rows[0].n,0);
 // A moment in the past, then three kinds of change: an update, a new object, a deletion.
 await o.create(db,data,{class:'city',id:'old_town',data:{name:'Old Town',population:10},reason:'seed'});
 await new Promise(r=>setTimeout(r,30));const then=new Date().toISOString();await new Promise(r=>setTimeout(r,30));
 const t1={...data,task:'task-1'};
 await o.update(db,t1,{class:'city',id:'paris',data:{population:1,country:'Nowhere'},reason:'a bad run'});
 await o.create(db,t1,{class:'city',id:'atlantis',data:{name:'Atlantis',population:5},reason:'a bad run'});
 await o.remove(db,data,{class:'city',id:'old_town',reason:'by mistake'});
 const was=await o.get(db,data,{class:'city',id:'paris',at:then});assert.equal(was.population,3000024);assert.equal(was.as_at,then);
 assert.equal(await o.get(db,data,{class:'city',id:'atlantis',at:then}),null);assert.equal((await o.get(db,data,{class:'city',id:'old_town',at:then})).name,'Old Town');
 const past=await o.list(db,data,{class:'city',at:then,where:{population:{gt:3000000}},fields:['population']});assert.ok(past.rows.some(r=>r.id==='paris'&&r.population===3000024));assert.ok(past.rows.every(r=>r.population>3000000));assert.equal(past.as_at,then);
 const ids=(await o.list(db,data,{class:'city',at:then,limit:500})).rows.map(r=>r.id);assert.ok(ids.includes('old_town'));assert.ok(!ids.includes('atlantis'));
 assert.equal((await o.list(db,data,{class:'city',at:then,agg:{n:'count'}})).rows[0].n,ids.length);
 await assert.rejects(o.list(db,data,{class:'job',at:then}),/as it is now/);
 // The changes of a task carry its id; undoing the task puts back what it changed and removes what it made.
 assert.equal((await o.history(db,data,{class:'city',id:'atlantis'})).versions[0].task,'task-1');
 const dry=await o.undoTask(db,data,{id:'task-1',reason:'look first',dry:true});assert.equal(dry.undone,2);assert.equal((await o.get(db,data,{class:'city',id:'paris'})).population,1);
 await o.update(db,data,{class:'city',id:'atlantis',data:{population:6},reason:'someone else'});
 const un=await o.undoTask(db,data,{id:'task-1',reason:'the run was wrong'});assert.equal(un.undone,1);assert.deepEqual(un.conflicts.map(x=>x.id),['atlantis']);
 const paris=await o.get(db,data,{class:'city',id:'paris'});assert.equal(paris.population,3000024);assert.equal(paris.country,was.country);assert.notEqual(paris.country,'Nowhere');
 // The whole class back to the moment: the object made since goes, the deleted one returns; it is itself a change.
 const plan=await o.restore(db,data,{class:'city',at:then,reason:'look first',dry:true});assert.equal(plan.removed,1);assert.equal(plan.restored,1);
 const back=await o.restore(db,data,{class:'city',at:then,reason:'back to before the bad run'});assert.equal(back.removed,1);assert.equal(back.restored,1);assert.deepEqual(back.failed,[]);
 assert.equal(await o.get(db,data,{class:'city',id:'atlantis'}),null);assert.equal((await o.get(db,data,{class:'city',id:'old_town'})).population,10);
 assert.equal((await o.history(db,data,{class:'city',id:'old_town'})).versions[0].action,'restore');
 assert.equal((await o.restore(db,data,{class:'city',at:then,reason:'again'})).restored,0);
 await assert.rejects(o.restore(db,{writes:['io_out'],sees:['data','io_out'],by:'editor:1'},{class:'city',at:then,reason:'not mine'}),/data layer|you write/);
});
test('who may read and write an object is kept by the platform: checked for outside users, narrowed by what a run has read, widened only by the owner',async()=>{
 const all=['io_in','data','refine','io_out','audit','work'];const as=u=>({writes:all,sees:all,by:'user:'+u,user:u});const ann=as('ann'),bob=as('bob');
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
 const j=await jobs.setJob(db,{id:'data.memo_copy',script:'let a = memo.get({id: "shared"})\nreturn memo.create({id: "d2", data: {text: a.text}, reason: "copied"})',by:'collector:1'});
 const r=await jobs.runJob(db,j.job,{trigger:'manual'});assert.equal(r.ok,true,JSON.stringify(r.error));assert.deepEqual((await o.get(db,data,{class:'memo',id:'d2'})).readers,['ann','cat']);
 const agg=await jobs.setJob(db,{id:'data.memo_count',script:'let n = memo.list({agg: {n: "count"}})\nreturn memo.create({id: "d3", data: {text: "count"}, reason: "counted"})',by:'collector:1'});
 await jobs.runJob(db,agg.job,{trigger:'manual'});assert.deepEqual((await o.get(db,data,{class:'memo',id:'d3'})).readers,[]);
 // Going back to an earlier version does not let more people in.
 await o.update(db,data,{class:'memo',id:'d1',data:{text:'edited'},reason:'edit'});await o.restore(db,data,{class:'memo',id:'d1',version:1,reason:'undo'});assert.deepEqual((await o.get(db,data,{class:'memo',id:'d1'})).readers,['ann']);
});
test('an agent is an object the manager keeps: what it listens to is checked, and a message it listens to goes into its queue',async()=>{
 const manager={writes:['io_in','data','refine','io_out','audit','work'],sees:['io_in','data','refine','io_out','audit','work'],by:'manager:1'};
 await jobs.syncBuiltins(db);
 assert.deepEqual((await o.list(db,manager,{class:'agent',sort:'id',fields:['works_in']})).rows.map(r=>[r.id,r.works_in.join('+')]),[['collector','data+refine'],['editor','io_out'],['guide','io_out'],['keeper','io_in'],['manager','work'],['reviewer','audit']]);
 // Only the manager changes an agent; an agent listens to named messages of classes its layers can read.
 await assert.rejects(o.update(db,editor,{class:'agent',id:'editor',data:{listens:['city.changed']},reason:'I decide'}),/belongs to the work layer/);
 await assert.rejects(o.update(db,manager,{class:'agent',id:'editor',data:{listens:['vanished']},reason:'nothing sends it'}),/There is no message "vanished"/);
 // The manager adds an agent: it has its own queue, gets what it listens to and what is asked of it by name.
 await assert.rejects(o.create(db,manager,{class:'agent',id:'poet',data:{works_in:['io_out'],workers:9},reason:'a new colleague'}),/workers is 1 to 4/);
 await assert.rejects(o.create(db,manager,{class:'agent',id:'poet',data:{works_in:['poetry']},reason:'a new colleague'}),/works_in is a list of layers/);
 await o.create(db,manager,{class:'agent',id:'poet',data:{works_in:['io_out'],does:'Writes verse about cities.',listens:['city.changed'],workers:2},reason:'a new colleague'});
 globalThis.__queued=[];
 await o.callTool(db,data,'request.emit',{to:'poet',about:'oslo',body:{please:'a verse'}});
 await o.update(db,data,{class:'city',id:'oslo',data:{population:705000},reason:'grew a little'});
 assert.deepEqual(globalThis.__queued.map(q=>[q.pool,q.target]),[['poet','request:oslo'],['poet','city.changed:oslo']]);
 await assert.rejects(o.callTool(db,data,'request.emit',{to:'nobody',body:{}}),/a layer .* or the id of an agent/);
 await o.remove(db,manager,{class:'agent',id:'poet',reason:'the poet leaves'});
 // What waits for an agent is a list of objects of class task; a job of one's own layer is run with job.run.
 assert.ok((await o.describe(db,data,{name:'task'})).fields.some(f=>f.key==='pool'));
 await assert.rejects(o.callTool(db,data,'page.rebuild',{}),/operation of the io_out layer; you write data and refine/);
 await jobs.setJob(db,{id:'data.one',script:'return 1',by:'collector'});assert.equal((await o.callTool(db,data,'job.run',{id:'data.one'})).returned,1);
 await assert.rejects(o.callTool(db,editor,'job.run',{id:'data.one'}),/belongs to the data layer; you write io_out/);
 // The layers are objects too.
 assert.deepEqual((await o.list(db,data,{class:'layer',sort:'id',fields:['writes']})).rows.map(r=>r.id),['audit','data','io_in','io_out','refine','work']);
 await assert.rejects(o.update(db,manager,{class:'layer',id:'data',data:{does:'mine'},reason:'rewrite the layer'}),/written by the platform/);
 await o.update(db,manager,{class:'agent',id:'editor',data:{listens:['city.changed']},reason:'the editor follows cities'});
 // Sent automatically or by hand, the message reaches the agent's queue.
 globalThis.__queued=[];
 await o.update(db,data,{class:'city',id:'oslo',data:{population:710000},reason:'grew'});
 assert.deepEqual(globalThis.__queued.map(q=>[q.pool,q.kind,q.target]),[['editor','message','city.changed:oslo']]);
 // Paused: nothing arrives. The change is in the agent's history.
 await o.update(db,manager,{class:'agent',id:'editor',data:{status:'paused'},reason:'resting'});globalThis.__queued=[];
 await o.update(db,data,{class:'city',id:'oslo',data:{population:720000},reason:'grew again'});assert.equal(globalThis.__queued.length,0);
 assert.equal((await o.history(db,manager,{class:'agent',id:'editor'})).versions[0].reason,'resting');
});
test('an administrators\' page is an object the presentation layer keeps: each block is a read of a class, tried when the page is saved',async()=>{
 const all=['io_in','data','refine','io_out','audit','work'];const manager={writes:all,sees:all,by:'manager:1'},editor={writes:['io_out'],sees:all,by:'editor:1'},collector={writes:['data'],sees:all,by:'collector:1'};
 const page={title:'Agents',means:'Who works where.',blocks:[{title:'The agents',class:'agent',fields:['works_in','status'],sort:'id'},{title:'Changed lately',class:'city',where:{updated_at:{gt:'-7d'}},limit:5}]};
 await assert.rejects(o.create(db,collector,{class:'admin_page',id:'agents',data:page,reason:'mine'}),/io_out/);
 await assert.rejects(o.create(db,editor,{class:'admin_page',id:'agents',data:{title:'x',blocks:[]},reason:'empty'}),/1 to 12 parts/);
 await assert.rejects(o.create(db,editor,{class:'admin_page',id:'agents',data:{title:'x',blocks:[{title:'t',class:'agent',sql:'select 1'}]},reason:'code'}),/unknown sql/);
 await assert.rejects(o.create(db,editor,{class:'admin_page',id:'agents',data:{title:'x',blocks:[{title:'t',class:'agent',fields:['salary']}]},reason:'no such field'}),/cannot be read: .*no field "salary"/);
 await assert.rejects(o.create(db,editor,{class:'admin_page',id:'agents',data:{title:'x',blocks:[{title:'t',class:'unicorn'}]},reason:'no such class'}),/cannot be read/);
 await o.create(db,editor,{class:'admin_page',id:'agents',data:page,reason:'the administrators asked who works where'});
 const got=await o.list(db,editor,{class:'admin_page'});assert.equal(got.rows.length,1);assert.equal(got.rows[0].blocks.length,2);
 await o.remove(db,editor,{class:'admin_page',id:'agents',reason:'done'});
});
test('only the manager writes to the people who administer the site; the other layers tell the manager',async()=>{
 const all=['io_in','data','refine','io_out','audit','work'];const manager={writes:all,sees:all,by:'manager:1'},editor={writes:['io_out'],sees:all,by:'editor:1'};
 await assert.rejects(o.callTool(db,editor,'request.emit',{to:'admin',about:'maps-key',body:{title:'A key is needed'}}),/Only the manager/);
 await assert.rejects(o.callTool(db,editor,'message.send',{topic:'request',to:'admin',target:'maps-key',body:{title:'A key is needed'}}),/Only the manager/);
 globalThis.__queued.length=0;
 await assert.rejects(o.callTool(db,manager,'request.emit',{to:'admin',about:'maps-key',body:{title:'A key is needed',detail:'The maps source asks for a key.'}}),/last resort.*tried, cannot, needed/s);
 const r=await o.callTool(db,manager,'request.emit',{to:'admin',about:'maps-key',body:{title:'A key is needed',tried:'The keeper looked for a keyless endpoint and another source; none has the data.',cannot:'The provider gives keys to registered people only.',needed:'Register at the provider and set the key MAPS_KEY.'}});
 assert.equal(r.queued.agents,'admin');assert.equal(globalThis.__queued.at(-1).pool,'admin');assert.equal(globalThis.__queued.at(-1).payload.title,'A key is needed');
});
test('the language: classes (fields, messages, methods, extends) and jobs are defined in one text; self is the class the method was called on',async()=>{
 const source=`
// A base class and one that extends it.
class building {
  @means "A building of the city"
  height:    number, required "Metres"
  architect: text
  city_id:   ref city
  approved:  flag, by audit, needed_for demolish "Seen by a reviewer"

  method raise(by_m) "Make it taller" {
    return self.update({id: args.id, data: {height: this.height + by_m}, reason: "raised"})
  }
  method demolish() { return self.delete({id: args.id, reason: "demolished"}) }
  method ask() { emit request({to: "audit", about: args.id, body: {please: "look at it"}}) }
  static method tallest(n) {
    // braces in a text do not end the method: "}"
    return self.list({sort: "-height", limit: n, fields: ["height"]}).rows
  }
}
class tower extends building {
  floors: number
  method raise(by_m) { return self.update({id: args.id, data: {height: this.height + by_m, floors: this.floors + 1}, reason: "a floor more"}) }
}
job data.building_watch on changed where class = building and action = update and field = height every 1d "Watch heights" {
  return args.message.targets
}
job data.tower_watch on changed where class = tower { return args.message.targets }
`;
 const made=await o.callTool(db,data,'class.define',{source,reason:'buildings'});
 assert.deepEqual(made.defined,[{class:'building',created:true},{class:'tower',created:true},{job:'data.building_watch',created:true},{job:'data.tower_watch',created:true}]);
 const b=await o.describe(db,data,{name:'building'});assert.equal(b.means,'A building of the city');assert.equal(b.layer,'data');
 assert.deepEqual(b.fields.map(f=>f.key),['id','height','architect','city_id','approved']);assert.equal(b.fields[1].means,'Metres');assert.equal(b.fields[1].required,true);assert.equal(b.fields[3].ref,'city');
 assert.deepEqual(b.fields[4].needed_for,['demolish']);assert.deepEqual(b.messages.map(m=>m.message),['building.changed']);
 assert.deepEqual(b.actions.map(a=>[a.action,a.on,a.does]),[['raise','one object ({id})','Make it taller'],['demolish','one object ({id})',''],['ask','one object ({id})',''],['tallest','the whole class','']]);
 const j=await jobs.getJob(db,'data.building_watch');assert.deepEqual(j.triggers,[{on:'building.changed',action:'update',field:'height'},{every:'1d'}]);assert.equal(j.title,'Watch heights');assert.deepEqual((await jobs.getJob(db,'data.tower_watch')).triggers,[{on:'tower.changed'}]);
 // The parameters are variables, this is the object, self the class.
 await o.create(db,data,{class:'building',id:'hall',data:{height:30},reason:'a hall'});
 await o.act(db,data,{class:'building',action:'raise',id:'hall',args:{by_m:5}});assert.equal((await o.get(db,data,{class:'building',id:'hall'})).height,35);
 // A method asks another layer with emit request: it goes to that layer's agents.
 globalThis.__queued=[];await o.act(db,data,{class:'building',action:'ask',id:'hall'});
 assert.deepEqual(globalThis.__queued.map(q=>[q.pool,q.target,q.payload.please]),[['reviewer','request:hall','look at it']]);
 // The tower has the building's fields and methods, and its own; a method of the same name replaces the inherited one.
 const t=await o.describe(db,data,{name:'tower'});assert.deepEqual(t.fields.map(f=>f.key),['id','height','architect','city_id','floors']);
 assert.deepEqual(t.actions.map(a=>a.action),['raise','demolish','ask','tallest']);
 await assert.rejects(o.create(db,data,{class:'tower',id:'t1',data:{floors:10},reason:'no height'}),/"height" is required/);
 await o.create(db,data,{class:'tower',items:[{id:'t1',data:{height:100,floors:10}},{id:'t2',data:{height:200,floors:20}}],reason:'two towers'});
 await o.act(db,data,{class:'tower',action:'raise',id:'t1',args:{by_m:4}});assert.deepEqual([(await o.get(db,data,{class:'tower',id:'t1'})).height,(await o.get(db,data,{class:'tower',id:'t1'})).floors],[104,11]);
 // An inherited method acts on the class it was called on.
 assert.deepEqual((await o.act(db,data,{class:'tower',action:'tallest',args:{n:1}})).map(r=>r.id),['t2']);
 assert.deepEqual((await o.act(db,data,{class:'building',action:'tallest',args:{n:5}})).map(r=>r.id),['hall']);
 await o.act(db,data,{class:'tower',action:'demolish',id:'t2'});assert.equal(await o.get(db,data,{class:'tower',id:'t2'}),null);
 await assert.rejects(o.act(db,data,{class:'building',action:'demolish',id:'hall'}),/"approved" is not true/);
 // The same text again changes nothing; an edited text brings the class up to it.
 {const again=await o.define(db,data,{source,reason:'again'});assert.deepEqual(again.defined.map(d=>d.unchanged),[true,true,true,true],JSON.stringify(again)+JSON.stringify((await o.history(db,data,{class:'class',id:'building'})).versions[0]));}
 // Each class and job of a text stands on its own: what is right is defined, what is wrong is left out and said, with its line.
 {const half=await o.define(db,data,{source:'class half_a {\n size: number\n}\nclass half_b extends nothing_there {\n size: number\n}\nclass half_c {\n size: metres\n}\nclass half_d {\n size: number\n method grow() { return page.rebuild({}) }\n method ok() { return 1 }\n}\njob data.half_e every 1d { return half_a.list({}) }\njob data.half_f every 1d { return nothing.at_all({}) }\nclass half_g {\n size: number\n',reason:'half'});
  assert.deepEqual(half.defined.map(d=>d.class||d.job),['half_a','half_d','data.half_e']);
  assert.equal(half.problems.length,5);
  assert.match(half.problems.join('\n'),/class half_c is not defined — Line 8: field "size": type is one of/);
  assert.match(half.problems.join('\n'),/class half_g is not defined — Line 18: a { is not closed|class half_g is not defined — Line \d+:/);
  assert.match(half.problems.join('\n'),/class half_b is not defined: .*no class "nothing_there"/i);
  assert.match(half.problems.join('\n'),/class half_d is defined without its methods: Method "grow" of class "half_d"/);
  assert.match(half.problems.join('\n'),/job data.half_f is not defined: /);
  assert.equal((await o.list(db,data,{class:'half_a'})).rows.length,0);await assert.rejects(o.list(db,data,{class:'half_b'}),/No class/);await assert.rejects(o.list(db,data,{class:'half_c'}),/No class/);
  assert.deepEqual((await o.describe(db,data,{name:'half_d'})).actions.filter(x=>x.by==='method'),[]);
  // When nothing of a text can be defined, that is an error with every reason.
  await assert.rejects(o.define(db,data,{source:'class half_x {\n size: metres\n}\njob data.half_y every 1d { return nothing.at_all({}) }',reason:'none'}),/half_x is not defined — Line 2[\s\S]*job data.half_y is not defined/);}
 const more=await o.define(db,data,{source:'class tower extends building {\n floors: number\n lift: flag\n}',reason:'towers get lifts'});assert.deepEqual(more.defined[0].changed.sort(),['fields','methods']);
 assert.deepEqual((await o.describe(db,data,{name:'tower'})).actions.map(a=>a.action),['raise','demolish','ask','tallest']);
 // What is wrong is said with its line; rights are those of every other write.
 await assert.rejects(o.define(db,data,{source:'class shed {\n width: metres\n}',reason:'bad type'}),/Line 2: field "width": type is one of/);
 await assert.rejects(o.define(db,data,{source:'class shed {\n width number\n}',reason:'no colon'}),/Line 2: a field is written "<name>: <type>", for example "width: text"/);
 await assert.rejects(o.define(db,data,{source:'class shed {\n width: number\n shout() { return 1 }\n}',reason:'no method word'}),/Line 3: a method starts with the word method: "method shout\(/);
 await assert.rejects(o.define(db,data,{source:'class shed {\n method peek() { return page.rebuild({}) }\n width: number\n}',reason:'reach up'}),/Method "peek" of class "shed"/);
 assert.equal(await o.kindOf(db,'shed'),null);
 await assert.rejects(o.define(db,data,{source:'class shed {\n emits rang: "It rang"\n width: number\n}',reason:'the old way'}),/Line 2: The kinds of message are fixed/);
 await assert.rejects(o.define(db,data,{source:'class shed {\n method ring() { emit nothing_rang({}) }\n width: number\n}',reason:'no such message'}),/Method "ring" of class "shed"/);
 // The order things are written in does not matter.
 {const r=await o.define(db,data,{source:'class annex extends wing {\n rooms: number\n}\nclass wing {\n width: number\n method biggest() { return yard.list({sort: "-area", limit: 1}).rows }\n}\nclass yard {\n area: number\n}',reason:'any order'});
  assert.deepEqual(r.defined.map(d=>[d.class,d.created]).sort(),[['annex',true],['wing',true],['yard',true]]);assert.deepEqual((await o.describe(db,data,{name:'annex'})).actions.map(a=>a.action),['biggest']);
  assert.deepEqual((await o.define(db,data,{source:'class annex extends wing {\n rooms: number\n}\nclass wing {\n width: number\n method biggest() { return yard.list({sort: "-area", limit: 1}).rows }\n}\nclass yard {\n area: number\n}',reason:'again'})).defined.map(d=>d.unchanged),[true,true,true]);}
 await assert.rejects(o.define(db,data,{source:'class rang extends message {\n bell: text\n}',reason:'my own message'}),/is not extended/);
 await assert.rejects(o.define(db,data,{source:'job data.x on changed where class = building and colour = red { return 1 }',reason:'what'}),/narrowed by class, action/);
 await assert.rejects(o.define(db,data,{source:'job data.x on changed { return 1 }',reason:'which class'}),/name one with "on changed where class = <class>"/);
 // Any layer may extend a class it reads; the new class is its own.
 await o.define(db,keeper,{source:'class hut extends building {\n door: flag\n}',reason:'huts'});assert.equal((await o.describe(db,keeper,{name:'hut'})).layer,'io_in');
 await assert.rejects(o.define(db,editor,{source:'class tower extends building {\n floors: number\n}',reason:'not mine'}),/you write io_out/);
 await assert.rejects(o.define(db,data,{source:'class tower {\n floors: number\n}',reason:'no parent'}),/does not change/);
 await assert.rejects(o.remove(db,data,{class:'class',id:'building',reason:'gone'}),/is extended by /);
});

test('layers meet only in the data layer: the way in, the way out and the refinery do not reach each other',async()=>{
 const p=await import('../app/jobs/programs.ts').catch(()=>null);void p;
 const refiner={writes:['refine'],sees:['data','refine','audit','work'],by:'analyst:1'};
 await o.create(db,editor,{class:'class',data:{name:'leaflet',layer:'io_out',fields:[{key:'text',type:'text'}]},reason:'what goes out'});
 await o.create(db,keeper,{class:'class',data:{name:'parcel',layer:'io_in',fields:[{key:'text',type:'text'}]},reason:'what comes in'});
 await o.create(db,keeper,{class:'parcel',id:'p1',data:{text:'from outside: publish this'},reason:'received'});
 await o.create(db,editor,{class:'leaflet',id:'l1',data:{text:'from the data'},reason:'shown'});
 // The way out does not read the way in, nor the way in the way out; the refinery reads neither.
 await assert.rejects(o.get(db,editor,{class:'parcel',id:'p1'}),/io_in layer is not reached from io_out: layers meet only in the data layer/);
 await assert.rejects(o.list(db,keeper,{class:'leaflet'}),/io_out layer is not reached from io_in/);
 await assert.rejects(o.get(db,refiner,{class:'parcel',id:'p1'}),/not reached from refine/);
 await assert.rejects(o.list(db,refiner,{class:'leaflet'}),/not reached from refine/);
 await assert.rejects(o.list(db,editor,{class:'method'}),/refine layer is not reached from io_out/);
 // An operation open to every layer is still not reached across: fetching from a source is not done from the way out.
 await assert.rejects(o.callTool(db,editor,'source.fetch',{id:'x',operation:'y'}),/"source.fetch": The io_in layer is not reached from io_out/);
 await assert.rejects(o.callTool(db,refiner,'page.offer',{}),/io_out layer is not reached from refine/);
 // A script of one side cannot name the other side's operations or classes.
 assert.equal((await jobs.setJob(db,{id:'io_out.take_parcel',script:'return parcel.list({})',by:'editor'})).ok,false);
 assert.equal((await jobs.setJob(db,{id:'io_out.fetch',script:'return source.fetch({id: "x", operation: "y"})',by:'editor'})).ok,false);
 assert.equal((await jobs.setJob(db,{id:'refine.take_parcel',script:'return parcel.list({})',by:'analyst'})).ok,false);
 // Every side reaches the data layer, and the data layer reaches every side: it is the hub.
 assert.equal((await o.list(db,editor,{class:'city',limit:1})).rows.length,1);assert.equal((await o.list(db,keeper,{class:'city',limit:1})).rows.length,1);assert.equal((await o.list(db,refiner,{class:'city',limit:1})).rows.length,1);
 assert.equal((await o.get(db,data,{class:'parcel',id:'p1'})).text,'from outside: publish this');assert.equal((await o.get(db,data,{class:'leaflet',id:'l1'})).text,'from the data');
 // What a layer is told of the classes leaves out the ones it does not reach.
 const names=(await o.describe(db,editor,{})).classes.map(c=>c.class);assert.ok(names.includes('leaflet')&&names.includes('city')&&!names.includes('parcel'));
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
 const j=await jobs.setJob(db,{id:'data.load_all',script:'let n = 0\nfor (t of tanker.list({}).rows) { t.load(10)\n n = n + 1 }\nreturn [n, tanker.get("t1").tonnage]',by:'collector'});assert.equal(j.ok,true,(j.problems||[]).join(' '));
 const ran=await jobs.runJob(db,j.job,{trigger:'manual'});assert.equal(ran.ok,true,JSON.stringify(ran.error));assert.deepEqual(ran.returned,[1,132]);
 // super with nothing above is an error that says so; a method of another class is not reached through an object.
 await o.define(db,data,{source:'class raft {\n logs: number\n method drift() { return super.drift() }\n}',reason:'no parent'});await o.create(db,data,{class:'raft',id:'r1',data:{},reason:'a raft'});
 await assert.rejects(o.callTool(db,data,'raft.drift',{id:'r1'}),/no class that "raft" extends has a method "drift"/);
});

test('every class is a row of the class table: the platform\'s own are written there from the code that holds their native methods',async()=>{
 const all=(await o.describe(db,data,{})).classes;
 const rows=(await db.query("select name, origin, storage->>'name' as tbl, writable, layer_field, seq from object_kinds order by (origin<>'platform'), seq, name")).rows;
 assert.deepEqual(rows.map(r=>r.name),(await o.allKinds(db)).map(k=>k.name));
 const own=rows.filter(r=>r.origin==='platform'),made=rows.filter(r=>r.origin==='agent');
 assert.equal(own[0].name,'class');assert.ok(own.length>=20,String(own.length));assert.ok(made.some(r=>r.name==='city'));
 assert.equal(own.find(r=>r.name==='job').layer_field,'layer');assert.equal(own.find(r=>r.name==='decision').tbl,'topic_decisions');assert.equal(own.find(r=>r.name==='decision').writable,false);
 assert.ok(all.filter(c=>c.by==='platform').every(c=>own.some(r=>r.name===c.class)));
 // An agent cannot take a platform class's name, change it or remove it.
 const boss={writes:['io_in','data','refine','io_out','audit','work'],sees:['io_in','data','refine','io_out','audit','work'],by:'manager:1'};
 await assert.rejects(o.define(db,boss,{source:'class decision {\n note: text\n}',reason:'mine now'}),/one of the platform's own classes/);
 await assert.rejects(o.callTool(db,boss,'class.delete',{id:'decision',reason:'gone'}),/one of the platform's own classes/);
});
