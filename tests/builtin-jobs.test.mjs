import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import ts from 'typescript';import {emitPlatform} from './_platform.mjs';
// This application's own jobs (app/jobs/builtin.ts) are scripts in the platform's language over its operations.
const out=new URL('../node_modules/.cache/builtin-jobs-test/',import.meta.url);mkdirSync(out,{recursive:true});emitPlatform(out);
const {run,check,parse}=await import(new URL('platform/language/interpreter.mjs',out).href);
const TOOLS=['source.call','data.read','data.write','refine.transform'];
const host=(impl={},jobs={})=>{const calls=[];return {calls,tools:TOOLS,job:async id=>jobs[id]??null,call:async(tool,args)=>{calls.push({tool,args});if(impl[tool])return impl[tool](args);return {ok:true};}};};

test('every built-in job parses, calls only operations of its own layer, and has valid triggers',async()=>{
 const tr=f=>ts.transpileModule(readFileSync(new URL('../app/jobs/'+f+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace(/from '\.\/([\w-]+)'/g,"from './$1.mjs'").replace(/(from\s*|import\()\s*'@\/platform\/([^']+)'/g,"$1'./platform/$2.mjs'");
 for(const f of ['programs','project','project-tools','builtin'])writeFileSync(new URL(f+'.mjs',out),tr(f));
 const {BUILTIN}=await import(new URL('builtin.mjs',out).href);const {toolsFor,OPS}=await import(new URL('programs.mjs',out).href);
 assert.ok(BUILTIN.length>=30);assert.equal(new Set(BUILTIN.map(b=>b.id)).size,BUILTIN.length);
 const used=new Set();
 for(const b of BUILTIN){const c=check(b.script,toolsFor(b.layer));assert.equal(c.ok,true,b.id+': '+c.problems.join(' '));c.tools.forEach(t=>used.add(t));
  for(const t of b.triggers)assert.ok(/^\d+(m|h|d)$/.test(t.every||'')||/^[a-z._]+$/.test(t.on||''),b.id);}
 // No operation is left outside a job, so nothing runs in the background that cannot be seen.
 const {TOOL_OPS,METHOD_OF,inMethods}=await import(new URL('project-tools.mjs',out).href); // the agents' working operations: called on demand
 assert.ok(Object.keys(TOOL_OPS).length>=40);assert.equal(new Set(Object.values(METHOD_OF)).size>=45,true);assert.equal(inMethods('call save_recipe, then run_recipe and data_query'),'call recipe.save, then recipe.run and entity.query');
 assert.deepEqual(Object.keys(OPS).filter(k=>!used.has(k)&&!(k in TOOL_OPS)&&!['message.map','agent.work','class.define','job.run','task.undo','change.back_to','user.issue_key','user.revoke_keys','resource.check','file.inspect','class.embed','source.ask','source.check','source.library','source.install','class.library','class.install','connection.begin','connection.connect','connection.disconnect','connection.mine','feed.run','feed.due','feed.state','model.extract','model.embed','model.served','model.usage','source.define','source.remove','source.find','source.studied','source.spec','source.describe','source.fetch','entity.query','page.offer','page.define_class','page.define_api'].includes(k)),[]); // these are called on demand, by agents and by the jobs they write
 // Every operation is an action of a class, named "<class>.<action>": no layer names as prefixes.
 for(const k of Object.keys(OPS)){assert.match(k,/^[a-z][a-z_]*\.[a-z][a-z_]*$/);assert.ok(!['data','refine','audit','work','msg','obj'].includes(k.split('.')[0]),k);}
 // A layer runs its own operations; the manager runs every one.
 assert.equal(check('page.rebuild({})',toolsFor('data')).ok,false);assert.equal(check('source.check({})',toolsFor('data')).ok,false);assert.equal(check('source.check({})',toolsFor('io_in')).ok,true);assert.equal(check('page.rebuild({})\nsource.check({})',toolsFor('work')).ok,true);
 assert.equal(check('message.send({pool:"manager",kind:"x"})',toolsFor('io_in')).ok,true);
});
test('a built-in pipeline goes on after a failing step and stops with the failures; an event job reads its events',async()=>{
 const {BUILTIN}=await import(new URL('builtin.mjs',out).href);const by=id=>BUILTIN.find(b=>b.id===id).script;
 const calls=[];const h={tools:['entity.merge_duplicates','entity.find_duplicates','entity.judge_duplicates','measure.recompute'],call:async(t,a)=>{calls.push([t,a]);if(t==='entity.find_duplicates')throw new Error('database busy');return t==='measure.recompute'?{recomputed:[a.class+'_index']}:{merged:3};}};
 const r=await run(by('data.duplicates'),h);
 assert.equal(r.ok,false);assert.equal(r.stopped.reason,'some steps failed');assert.equal(calls.length,3);
 assert.equal(r.stopped.evidence.failed[0].step,'found');assert.deepEqual(r.stopped.evidence.done.merged,{merged:3});
 const e=await run(by('refine.on_new_data'),h,{args:{trigger:'message',message:{topic:'data.changed',target:'country',targets:['country','city'],merged:3,items:[]}}});
 assert.equal(e.ok,true);assert.deepEqual(e.returned,{country:['country_index'],city:['city_index']});
});

