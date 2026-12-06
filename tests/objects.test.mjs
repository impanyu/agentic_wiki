import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import ts from 'typescript';
// The object model (app/objects/store.ts) against in-memory PGlite: classes are objects of class "class"; the general
// actions on every class; layers (own layer writes, layers above read); every write leaves a change record and can be
// restored; a job attached to a class is that class's own action.
const out=new URL('../node_modules/.cache/objects-test/',import.meta.url);mkdirSync(out,{recursive:true});
const map={'@/app/ops/issues':'./stub-issues.mjs','@/app/work/queue':'./stub-queue.mjs','@/app/work/kinds':'./stub-kinds.mjs','@/app/objects/store':'./objects.mjs','@/app/jobs/programs':'./programs.mjs','@/app/jobs/store':'./store.mjs','@/app/framework/system-classes':'./system-classes.mjs'};
const files={script:'app/jobs/script.ts',programs:'app/jobs/programs.ts',project:'app/jobs/project.ts',builtin:'app/jobs/builtin.ts',store:'app/jobs/store.ts',objects:'app/objects/store.ts','system-classes':'app/framework/system-classes.ts'};
for(const [f,path] of Object.entries(files)){
 let js=ts.transpileModule(readFileSync(new URL('../'+path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 js=js.replace(/(from\s*|import\()\s*(['"])([^'"]+)\2/g,(m,pre,q,spec)=>map[spec]?`${pre}'${map[spec]}'`:spec.startsWith('./')?`${pre}'${spec}.mjs'`:m);
 writeFileSync(new URL(f+'.mjs',out),js);
}
writeFileSync(new URL('stub-issues.mjs',out),`export async function raiseIssue(){return {isNew:true};}`);
writeFileSync(new URL('stub-kinds.mjs',out),`export const KINDS={};`);
writeFileSync(new URL('stub-queue.mjs',out),`export async function enqueue(){return {id:'t',created:true};}`);
const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();
{const src=readFileSync(new URL('../app/entity-db/schema.ts',import.meta.url),'utf8');
 for(const name of ['jobs, runs and events','job message queues','objects, classes and change records','class wiring','marks']){const block=new RegExp("name:'"+name+"',statements:\\(\\)=>(\\[[\\s\\S]*?\\n \\])\\},").exec(src)[1];
  for(const s of (0,eval)(block))await db.query(s);}}
const o=await import(new URL('objects.mjs',out).href);const jobs=await import(new URL('store.mjs',out).href);
const data={writes:['data','refine'],sees:['source','data','refine'],by:'collector:1'};
const editor={writes:['present'],sees:['source','data','refine','present'],by:'editor:1'};
const keeper={writes:['source'],sees:['source'],by:'keeper:1'};
const city={name:'city',layer:'data',title:'City',means:'Cities of the world.',fields:[{key:'name',type:'text',required:true,unique:true},{key:'population',type:'number'},{key:'country',type:'text'},{key:'capital',type:'flag'},{key:'tags',type:'list'},{key:'founded',type:'date'}]};

test('a class is an object of class "class"; its objects get the general actions at once',async()=>{
 const c=await o.create(db,data,{class:'class',data:city,reason:'cities are needed'});assert.equal(c.id,'city');assert.equal(c.version,1);
 const d=await o.describe(db,data,{name:'city'});assert.equal(d.layer,'data');assert.deepEqual(d.general.write,['create','update','delete','restore']);assert.equal(d.objects,0);assert.equal(d.fields[0].key,'id');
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
test('a layer writes its own classes and reads those below',async()=>{
 await assert.rejects(o.create(db,editor,{class:'city',id:'oslo',data:{name:'Oslo'},reason:'from above'}),/belongs to the data layer; you write present/);
 assert.equal((await o.get(db,editor,{class:'city',id:'paris'})).name,'Paris');
 await assert.rejects(o.get(db,keeper,{class:'city',id:'paris'}),/above yours/);
 await assert.rejects(o.create(db,editor,{class:'class',data:{name:'feed',layer:'data',fields:[{key:'label',type:'text'}]},reason:'not mine'}),/you write present/);
 await o.create(db,editor,{class:'class',data:{name:'banner',layer:'present',fields:[{key:'text',type:'text'},{key:'city',type:'ref',ref:'city'}]},reason:'banners'});
 await assert.rejects(o.create(db,editor,{class:'banner',id:'b1',data:{text:'hi',city:'atlantis'},reason:'bad ref'}),/no city "atlantis"/);
 await o.create(db,editor,{class:'banner',id:'b1',data:{text:'hi',city:'paris'},reason:'a banner'});
 assert.ok(!(await o.describe(db,keeper,{})).classes.some(k=>k.class==='city'));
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
 const log=await o.list(db,{writes:['work'],sees:['source','data','refine','present','audit','work'],by:'manager'},{class:'change',where:{kind:'city',by:'collector:1'},count:true});assert.ok(log.total>=8);
 const sent=(await db.query(`select count(*)::int n from platform_events where name='city.changed'`)).rows[0].n;assert.ok(sent>=8);
});
test('a job attached to a class is that class\'s own action; a job is an object with a history too',async()=>{
 const script='let o = args.object\nreturn city.update({id: args.id, data: {population: o.population * args.factor}, reason: "scaled by the action"})';
 await o.create(db,data,{class:'job',id:'data.city_scale',data:{title:'Scale a city\'s population',script,on_kind:'city',action:'scale'},reason:'cities need scaling'});
 const d=await o.describe(db,data,{name:'city'});assert.deepEqual(d.actions.map(a=>a.action),['scale']);assert.equal(d.actions[0].by,'job data.city_scale');
 const r=await o.act(db,data,{class:'city',action:'scale',id:'berlin',args:{factor:2}});assert.deepEqual(r.changed,['population']);
 assert.equal((await o.get(db,data,{class:'city',id:'berlin'})).population,7400000);
 assert.equal((await o.history(db,data,{class:'city',id:'berlin'})).versions[0].by,'job:data.city_scale');
 // A script calls everything the same way: <class>.<action>({…}) — a general action, an attached job, a platform operation.
 const s2=await jobs.setJob(db,{id:'data.use_city',script:'let big = city.list({where: {population: {gt: 5000000}}, fields: ["name"]})\ncity.scale({id: "berlin", factor: 0.5})\nlet k = class.get({id: "city"})\nreturn {big: len(big.rows), now: city.get({id: "berlin"}).population, actions: len(k.actions)}',by:'collector'});assert.equal(s2.ok,true,(s2.problems||[]).join(' '));
 const run=await jobs.runJob(db,s2.job,{trigger:'manual'});assert.equal(run.ok,true,JSON.stringify(run.error));assert.deepEqual(run.returned,{big:1,now:3700000,actions:1});
 assert.equal((await jobs.setJob(db,{id:'present.touch_city',script:'city.update({id: "berlin", data: {population: 1}, reason: "from above"})',by:'editor'})).ok,false);
 assert.equal((await jobs.setJob(db,{id:'present.read_city',script:'return city.list({})',by:'editor'})).ok,true);
 assert.equal((await jobs.setJob(db,{id:'source.read_city',script:'return city.list({})',by:'keeper'})).ok,false);
 await assert.rejects(o.act(db,editor,{class:'city',action:'scale',id:'berlin',args:{factor:2}}),/run by the data layer/);
 await assert.rejects(o.act(db,data,{class:'city',action:'fly',id:'berlin'}),/no action "fly"/);
 await assert.rejects(o.create(db,data,{class:'job',id:'data.city_scale2',data:{script:'return 1',on_kind:'city',action:'scale'},reason:'twice'}),/already has an action "scale"/);
 await assert.rejects(o.create(db,data,{class:'job',id:'present.x',data:{script:'return 1'},reason:'not mine'}),/you write data and refine/);
 await assert.rejects(o.update(db,data,{class:'job',id:'data.city_scale',data:{script:'page.rebuild({})'},reason:'reach up'}),/not saved/);
 await o.update(db,data,{class:'job',id:'data.city_scale',data:{status:'paused'},reason:'pause it'});
 const h=await o.history(db,data,{class:'job',id:'data.city_scale'});assert.deepEqual(h.versions.map(v=>v.action),['update','create']);assert.deepEqual(Object.keys(h.versions[0].changes),['status']);
 await o.restore(db,data,{class:'job',id:'data.city_scale',version:1,reason:'active again'});assert.equal((await jobs.getJob(db,'data.city_scale')).status,'active');
 const mine=await o.list(db,data,{class:'job',where:{on_kind:'city'}});assert.deepEqual(mine.rows.map(j=>j.id),['data.city_scale']);
 await o.remove(db,data,{class:'job',id:'data.city_scale',reason:'done'});assert.equal(await jobs.getJob(db,'data.city_scale'),null);
});
test('a class says what it sends and what it listens to; a message runs the class\'s action once, with the objects it names',async()=>{
 const settle=async id=>{for(let i=0;i<300;i++){const j=await jobs.getJob(db,id);if(j.lastStatus&&!j.runningUntil)return j;await new Promise(r=>setTimeout(r,10));}throw new Error('did not finish: '+id);};
 const card={name:'card',layer:'present',fields:[{key:'city',type:'ref',ref:'city'},{key:'text',type:'text'},{key:'built',type:'number'}],emits:[{topic:'card.built',means:'A card was rebuilt.'}]};
 // Listening needs the action to exist; a message must be the class's own.
 await assert.rejects(o.create(db,editor,{class:'class',data:{...card,subscribes:[{on:'city.changed',do:'build'}]},reason:'cards follow cities'}),/card\.build/);
 await assert.rejects(o.create(db,editor,{class:'class',data:{...card,emits:[{topic:'city.grew',means:'x'}]},reason:'not its own'}),/has a topic "card\.<event>"/);
 await o.create(db,editor,{class:'class',data:card,reason:'cards follow cities'});
 await o.create(db,editor,{class:'job',id:'present.card_build',data:{on_kind:'card',action:'build',script:'let out = {}\nfor (id of args.ids) {\nlet c = city.get({id: id})\nif (c == null) { out[id] = "gone" }\nif (c != null) {\ncard.create({id: id, data: {city: id, text: c.name, built: 1}, reason: "from its city"})\nmessage.send({topic: "card.built", target: id})\nout[id] = "built" }\n}\nreturn out'},reason:'cards are built from cities'});
 const up=await o.update(db,editor,{class:'class',id:'card',data:{subscribes:[{on:'city.changed',do:'build'}]},reason:'a card follows its city'});assert.deepEqual(up.changed,['subscribes']);
 await assert.rejects(o.update(db,data,{class:'class',id:'card',data:{subscribes:[]},reason:'not my class'}),/you write data and refine/);
 const d=await o.describe(db,editor,{name:'card'});assert.deepEqual(d.emits.map(e=>e.topic),['card.changed','card.built']);assert.deepEqual(d.subscribes,[{on:'city.changed',do:'build'}]);
 // A city is added: the message waits in the class's queue and the action runs once with both.
 await o.create(db,data,{class:'city',id:'oslo',data:{name:'Oslo',population:700000,country:'Norway'},reason:'a new city'});
 await o.create(db,data,{class:'city',id:'bergen',data:{name:'Bergen',population:290000,country:'Norway'},reason:'a new city'});
 const q='present.on_card_city_changed_build';
 await jobs.dispatch(db);const j=await settle(q);assert.equal(j.lastStatus,'ok',JSON.stringify((await jobs.jobRuns(db,q))[0].report.stopped));
 assert.equal((await o.get(db,editor,{class:'card',id:'oslo'})).text,'Oslo');assert.equal((await o.get(db,editor,{class:'card',id:'bergen'})).text,'Bergen');
 assert.deepEqual((await jobs.jobRuns(db,q))[0].report.returned,{oslo:'built',bergen:'built'});
 assert.ok((await db.query(`select count(*)::int n from platform_events where name='card.built'`)).rows[0].n>=2);
 // A job may not send a message no class declared.
 const s3=await jobs.setJob(db,{id:'present.shout',script:'return message.send({topic: "card.exploded", target: "x"})',by:'editor'});assert.equal(s3.ok,true);
 const r3=await jobs.runJob(db,s3.job,{trigger:'manual'});assert.equal(r3.ok,false);assert.match(r3.error.message,/not a declared message/);
 // One of the platform's own classes listens too: only its wiring can be changed. To the agents instead of an action; paused.
 await assert.rejects(o.update(db,editor,{class:'class',id:'page',data:{means:'mine now'},reason:'rewrite'}),/only what it listens to and sends/);
 await o.update(db,editor,{class:'class',id:'page',data:{subscribes:[{on:'card.built',agent:true,paused:true}]},reason:'a person looks at pages when cards change'});
 assert.equal((await jobs.getJob(db,'present.on_page_card_built_agent')).status,'paused');
 const map=await o.messageMap(db);const m=Object.fromEntries(map.messages.map(x=>[x.topic,x]));
 assert.equal(m['city.changed'].sent_by,'city (automatic)');assert.deepEqual(m['city.changed'].listeners,[{class:'card',do:'build'}]);
 assert.equal(m['card.built'].sent_by,'card');assert.deepEqual(m['card.built'].listeners,[{class:'page',agent:true,paused:true}]);
 await o.update(db,editor,{class:'class',id:'card',data:{subscribes:[{on:'city.changed',do:'build'},{on:'city.vanished',do:'build'}]},reason:'nobody sends this'});
 assert.ok((await o.messageMap(db)).problems.some(p=>/city\.vanished.*no class sends/.test(p)));
 // What it listens to is part of the class: its history shows it, and taking it away takes the queue away.
 await o.update(db,editor,{class:'class',id:'card',data:{subscribes:null},reason:'no longer'});assert.equal(await jobs.getJob(db,q),null);
 const h=await o.history(db,editor,{class:'class',id:'card'});assert.equal(h.versions[0].reason,'no longer');assert.deepEqual(Object.keys(h.versions[0].changes),['subscribes']);
 assert.equal(await o.get(db,editor,{class:'class',id:'nope'}).catch(()=>null),null);
 await o.restore(db,editor,{class:'class',id:'card',version:h.versions.find(v=>v.reason==='a card follows its city').version,reason:'listen again'});assert.equal((await jobs.getJob(db,q)).status,'active');
});
test('an approval is a yes/no field another layer fills in: cleared when the object changes, and actions that need it are refused without it',async()=>{
 const audit={writes:['audit'],sees:['source','data','refine','present','audit'],by:'reviewer:1'};
 const own=[{key:'text',type:'text'},{key:'live',type:'flag'}];const approved=(needed_for,more={})=>({key:'approved',type:'flag',by:'audit',needed_for,...more});
 await o.create(db,editor,{class:'class',data:{name:'note',layer:'present',fields:own},reason:'notes'});
 await o.create(db,editor,{class:'job',id:'present.note_publish',data:{on_kind:'note',action:'publish',script:'let ids = args.ids\nif (ids == null) { ids = [args.id] }\nlet out = []\nfor (id of ids) { push(out, note.update({id: id, data: {live: true}, reason: "published"})) }\nreturn out'},reason:'notes go live'});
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
 const viaScript=await jobs.setJob(db,{id:'present.try_publish',script:'return note.publish({id: "n1"})',by:'editor'});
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
 assert.equal((await db.query(`select payload->>'field' m from platform_events where name='note.marked'`)).rows[0].m,'approved');
 await o.update(db,editor,{class:'class',id:'note',data:{subscribes:[{on:'note.marked',do:'publish'}]},reason:'publish when approved'});
 assert.ok((await o.messageMap(db)).messages.some(x=>x.topic==='note.marked'&&x.sent_by==='note (automatic)'));
 // There is no separate way to give it: the general actions are the whole list.
 assert.deepEqual(o.GENERAL,['get','list','create','update','delete','history','restore']);
});
test('limited history keeps the last versions only',async()=>{
 for(let i=0;i<25;i++)await o.update(db,data,{class:'city',id:'paris',data:{population:3000000+i},reason:'tick '+i});
 const n=await o.pruneHistory(db);assert.ok(n>0);
 const h=await o.history(db,data,{class:'city',id:'paris',limit:100});assert.equal(h.versions.length,20);
 const kept=(await db.query(`select count(*)::int n from object_changes where kind='class' and object_id='city'`)).rows[0].n;assert.equal(kept,2,'class history is kept in full');
});
