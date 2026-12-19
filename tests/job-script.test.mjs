import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import ts from 'typescript';import {emitPlatform} from './_platform.mjs';
// Job script (platform/language/interpreter.ts): the language agents program the platform with. Only tool calls have effects;
// control flow is general; runs are bounded by budgets.
const out=new URL('../node_modules/.cache/job-script-test/',import.meta.url);mkdirSync(out,{recursive:true});emitPlatform(out);
writeFileSync(new URL('script.mjs',out),ts.transpileModule(readFileSync(new URL('../platform/language/interpreter.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const {run,check,parse}=await import(new URL('script.mjs',out).href);
const TOOLS=['source.call','data.read','data.write','refine.transform'];
const host=(impl={},jobs={})=>{const calls=[];return {calls,tools:TOOLS,job:async id=>jobs[id]??null,call:async(tool,args)=>{calls.push({tool,args});if(impl[tool])return impl[tool](args);return {ok:true};}};};

test('a script calls tools in order and passes results on',async()=>{
 const h=host({'source.call':a=>({dataset:'ds1',count:217,id:a.id}),'refine.transform':a=>({dataset:'ds2',count:200,from:a.input})});
 const r=await run(`let rows = source.call({id: "worldbank", operation: "population"})
let clean = refine.transform({input: rows.dataset, keep: "countries"})
data.write({class: "country", dataset: clean.dataset, field: "population"})
return clean.count`,h);
 assert.equal(r.ok,true);assert.equal(r.returned,200);assert.equal(r.calls,3);
 assert.deepEqual(h.calls.map(c=>c.tool),['source.call','refine.transform','data.write']);
 assert.equal(h.calls[1].args.input,'ds1');assert.equal(h.calls[2].args.dataset,'ds2');
 assert.deepEqual(r.log.map(l=>l.line),[1,2,3]);
});

test('loops, branches, continue and fallback on failure',async()=>{
 const h=host({'data.read':()=>({rows:[{iso3:'FRA'},{iso3:'XXX'},{iso3:'DEU'},{iso3:'EMP'}]}),
  'source.call':a=>{if(a.id==='main'&&a.country==='XXX')throw Error('HTTP 500');if(a.country==='EMP')return {count:0};return {count:60,dataset:a.id+':'+a.country};}});
 const r=await run(`let countries = data.read({class: "country"})
let written = []
for (c of countries.rows) {
  let rows = null
  try { rows = source.call({id: "main", country: c.iso3}) }
  catch (e) { print("fallback for", c.iso3, e.message); rows = source.call({id: "backup", country: c.iso3}) }
  if (rows.count == 0) { continue }
  data.write({dataset: rows.dataset})
  push(written, rows.dataset)
}
return written`,h);
 assert.equal(r.ok,true,JSON.stringify(r.error));
 assert.deepEqual(r.returned,['main:FRA','backup:XXX','main:DEU']);
 assert.match(r.prints[0],/fallback for XXX .*HTTP 500/);
 assert.equal(r.log.filter(l=>!l.ok).length,1);
});

test('while, functions, arithmetic and built-ins',async()=>{
 const r=await run(`fn fact(n) { if (n <= 1) { return 1 } return n * fact(n - 1) }
let i = 0
let total = 0
while (true) { i = i + 1; if (i > 10) { break } if (i % 2 == 0) { continue } total = total + i }
let o = {a: 1, "b c": [1,2,3]}
o.d = len(o["b c"]) + max([4, 9, 2])
return {fact: fact(5), total, d: o.d, keys: keys(o), s: upper("ab") + "-" + join(range(3), ""), t: 5 > 3 ? "yes" : "no", n: null ?? 7, sorted: sort([{v:3},{v:1}], "v")}`,host());
 assert.equal(r.ok,true,JSON.stringify(r.error));
 assert.deepEqual(r.returned,{fact:120,total:25,d:12,keys:['a','b c','d'],s:'AB-012',t:'yes',n:7,sorted:[{v:1},{v:3}]});
});

test('stop() ends the run without failing silently, and is not caught by try',async()=>{
 const h=host({'source.call':()=>({count:3})});
 const r=await run(`let rows = source.call({id: "x"})
try { if (rows.count < 10) { stop("too few rows", rows) } } catch (e) { print("caught") }
data.write({dataset: "never"})`,h);
 assert.equal(r.ok,false);assert.deepEqual(r.stopped,{reason:'too few rows',evidence:{count:3}});
 assert.equal(h.calls.length,1);assert.equal(r.prints.length,0);
});

test('budgets bound a run: steps, tool calls',async()=>{
 const a=await run('while (true) { }',host(),{budget:{maxSteps:5000}});
 assert.equal(a.ok,false);assert.match(a.error.message,/budget of 5000 steps/);
 const b=await run('for (i of range(100)) { try { data.read({}) } catch (e) { } }',host(),{budget:{maxCalls:10}});
 assert.equal(b.ok,false);assert.match(b.error.message,/budget of 10 tool calls/);assert.equal(b.log.length,10);
});

test('errors name the line; a failed tool fails the run unless caught',async()=>{
 const r=await run('let a = 1\nlet b = a.x\nlet c = 1 / 0',host());
 assert.equal(r.ok,false);assert.equal(r.error.line,2);
 const f=await run('let x = 1\n\nsource.call({id: "down"})',host({'source.call':()=>{throw Error('refused');}}));
 assert.equal(f.ok,false);assert.equal(f.error.line,3);assert.match(f.error.message,/source\.call failed: refused/);
 const s=await run('let x = (1 + ',host());assert.equal(s.ok,false);assert.match(s.error.message,/ends where a value was expected/);
});

test('only the agent\'s tools can be called; nothing of the host is reachable',async()=>{
 const c=check('view.set({id: "x"})\nlet r = data.read({})\nfoo(1)\nprint(y)',TOOLS);
 assert.equal(c.ok,false);
 assert.ok(c.problems.some(p=>/Line 1: "view.set" is not one of your tools/.test(p)));
 assert.ok(c.problems.some(p=>/Line 3: "foo" is not a function/.test(p)));
 assert.ok(c.problems.some(p=>/Line 4: "y" is used before it is set/.test(p)));
 assert.deepEqual(c.tools,['data.read']);
 const r=await run('view.set({})',host());assert.equal(r.ok,false);assert.match(r.error.message,/not one of your tools/);
 for(const src of ['let o = {}\nreturn o.constructor','let o = {}\nreturn o["__proto__"]','let s = "a"\nreturn s.constructor','return process','return globalThis','let o = {}\no.__proto__ = 1','let f = len\nreturn f']){
  const x=await run(src,host());assert.equal(x.ok,false,src);}
 // The methods of texts and lists are the interpreter's own list of names, never the host's.
 const m=await run('let s = "abc"\nreturn s.toUpperCase()',host());assert.equal(m.returned,'ABC');
 for(const src of ['return "a".constructor("return process")()','return [1].constructor','return [1].map.call(1)','return "a".__proto__','let o = {}\nreturn o.hasOwnProperty("a")','return (x => x).constructor("return 1")()','return [1].at(0)']){
  const x=await run(src,host());assert.equal(x.ok,false,src);}
});

test('check accepts a correct script and reports what it uses',()=>{
 const c=check(`fn load(c) { let r = source.call({id: "wb", country: c}); return r }
for (c of args.countries) { let r = load(c); if (r.count > 0) { data.write({dataset: r.dataset}) } }
run("refresh-pages", {class: "country"})`,TOOLS);
 assert.deepEqual(c.problems,[]);assert.equal(c.ok,true);assert.deepEqual(c.tools.sort(),['data.write','source.call']);assert.deepEqual(c.jobs,['refresh-pages']);
 assert.ok(parse('let a = [1, 2,]\nlet b = {x: 1,}').length===2);
});

test('a job runs another job with arguments, sharing the budget',async()=>{
 const h=host({'data.write':a=>({wrote:a.n})},{child:'data.write({n: args.n})\nreturn args.n * 2'});
 const r=await run('let a = run("child", {n: 4})\nlet b = run("child", {n: 5})\nreturn a + b',h);
 assert.equal(r.ok,true,JSON.stringify(r.error));assert.equal(r.returned,18);assert.equal(r.calls,2);
 const missing=await run('run("nope")',h);assert.equal(missing.ok,false);assert.match(missing.error.message,/No job "nope"/);
 const loop=await run('run("self")',host({}, {self:'run("self")'}));assert.equal(loop.ok,false);assert.match(loop.error.message,/more than 5 deep/);
});

// The platform's own programs (app/jobs/builtin.ts) are job scripts over the operations in app/jobs/programs.ts.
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
 assert.deepEqual(Object.keys(OPS).filter(k=>!used.has(k)&&!(k in TOOL_OPS)&&!['message.map','class.define','job.run','task.undo','change.back_to','source.define','source.remove','source.find','source.studied','source.spec','source.describe','source.fetch','entity.query','page.offer','page.define_class','page.define_api'].includes(k)),[]); // these are called on demand, by agents and by the jobs they write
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

test('objects: what get, list, create and new give back are objects — fields by a dot, methods called on them, arguments by position or by name',async()=>{
 const tools=['building.get','building.list','building.create','building.update','building.raise','building.tallest'];const calls=[];
 const store={b1:{id:'b1',height:10},b2:{id:'b2',height:30}};
 const h={tools,params:t=>t==='building.raise'?['by_m','why']:t==='building.tallest'?['n']:null,call:async(tool,a)=>{calls.push([tool,JSON.stringify(a)]);
  if(tool==='building.get')return {...store[a.id]};if(tool==='building.list')return {rows:Object.values(store).map(x=>({...x}))};
  if(tool==='building.create'){store[a.id]={id:a.id,...a.data};return {...store[a.id]};}
  if(tool==='building.raise'){store[a.id].height+=a.by_m;return {...store[a.id]};}
  if(tool==='building.update'){Object.assign(store[a.id],a.data);return {...store[a.id]};}
  if(tool==='building.tallest')return Object.values(store).sort((x,y)=>y.height-x.height).slice(0,a.n).map(x=>x.id);return null;}};
 const r=await run(`let b = building.get("b1")
b.raise(2)
b.raise({by_m: 3, why: "again"})
b.raise(1, "by position")
let t = new building({id: "t1", height: 99}, "a new tower")
t.update({data: {height: 100}, reason: "one more"})
for (x of building.list({}).rows) { if (x.height > 50) { x.raise(1) } }
return {first: b.height, top: building.tallest(1), made: t.id}`,h);
 assert.equal(r.ok,true,JSON.stringify(r.error));
 assert.deepEqual(calls.map(c=>c[0]+' '+c[1]),['building.get {"id":"b1"}','building.raise {"by_m":2,"id":"b1"}','building.raise {"by_m":3,"why":"again","id":"b1"}','building.raise {"by_m":1,"why":"by position","id":"b1"}',
  'building.create {"data":{"height":99},"reason":"a new tower","id":"t1"}','building.update {"data":{"height":100},"reason":"one more","id":"t1"}','building.list {}','building.raise {"by_m":1,"id":"t1"}','building.tallest {"n":1}']);
 assert.deepEqual(r.returned,{first:10,top:['t1'],made:'t1'});
 // What is not an object of a class has no methods; too many arguments are refused; the checks know new and super.
 assert.match((await run('let x = {a: 1}\nx.raise(1)',h)).error.message,/"raise" is called on a object that is not an object of a class/);
 assert.match((await run('building.raise("b1", 2, "w", 9)',h)).error.message,/takes 2 arguments \(by_m, why\)/);
 assert.match((await run('building.get(1, 2)',h)).error.message,/give its arguments as one object/);
 assert.equal(check('let t = new building({id: "x"})\nt.raise(1)',tools).ok,true);
 assert.match(check('let t = new city({id: "x"})',tools).problems[0],/new city\(…\) creates an object of class "city", which is not a class you write/);
 assert.equal(check('return super.raise(1)',tools).ok,true);
 // In a method: this is the object.
 const m=await run('let this = args.this; this.raise(5)\nreturn this.height',h,{args:{class:'building',id:'b2',this:{id:'b2',height:30}}});
 assert.equal(m.returned,30);assert.deepEqual(calls.at(-1),['building.raise','{"by_m":5,"id":"b2"}']);
});

test('the language reads the usual ways of writing the same thing: const, function, arrows, list and text methods, +=, ++, counted loops, template texts, throw and finally',async()=>{
 const h=host({'data.read':()=>({rows:[{id:'a',n:3,tags:['x','y']},{id:'b',n:10,tags:[]},{id:'c',n:7,tags:['y']}]})});
 const r=await run(`const rows = data.read({class: "c"}).rows;
var total = 0;
for (let i = 0; i < rows.length; i++) { total += rows[i].n; }
let count = 0; for (const r of rows) count++;
function double(x) { return x * 2; }
const big = rows.filter(r => r.n > 5).map((r, i) => \`\${i}:\${r.id.toUpperCase()}=\${double(r.n)}\`);
const sum = rows.reduce((a, r) => a + r.n, 0);
const byN = rows.map(r => r.id).sort((a, b) => a < b ? 1 : -1);
const tagged = rows.find(r => r.tags.includes("y") && r.tags.length === 1);
let names = []; for (k in rows[0]) { names.push(k) }
let caught = null, done = false;
try { if (typeof sum === "number") throw new Error("too " + "big"); } catch (e) { caught = e.message } finally { done = true }
const add = function (a, b) { return a + b };
const deep = rows[0]?.missing?.deeper ?? "none";
return {total, count, big, sum, byN, tagged: tagged.id, names, caught, done, added: add(2, 3), deep,
  some: rows.some(r => r.n === 10), every: rows.every(r => r.n > 5), keys: Object.keys({a: 1, b: 2}), round: Math.round(2.6),
  text: " A,b ".trim().toLowerCase().split(","), json: JSON.parse(JSON.stringify({a: [1, 2]})).a[1], undef: undefined, joined: [1, 2, 3].map(x => x * x).join("-")}`,h);
 assert.equal(r.ok,true,JSON.stringify(r.error));
 assert.deepEqual(r.returned,{total:20,count:3,big:['0:B=20','1:C=14'],sum:20,byN:['c','b','a'],tagged:'c',names:['id','n','tags'],caught:'too big',done:true,added:5,deep:'none',
  some:true,every:false,keys:['a','b'],round:3,text:['a','b'],json:2,undef:null,joined:'1-4-9'});
 assert.equal(h.calls.length,1);
 // The checks follow: names set by const, function and arrow parameters are known; a tool not held is still refused.
 assert.equal(check('const f = (a, b) => a + b\nfunction g(x) { return f(x, 1) }\nfor (let i = 0; i < 3; i++) { g(i) }\nreturn [1].map(x => g(x))',TOOLS).ok,true);
 assert.match(check('return [1].map(x => page.rebuild({}))',TOOLS).problems[0],/"page.rebuild" is not one of your tools/);
 assert.match(check('return [1].map(x => y)',TOOLS).problems[0],/"y" is used before it is set/);
 // A loop that does not end is still stopped by the budget; a thrown error not caught fails the run with its line.
 assert.match((await run('for (let i = 0; i >= 0; i++) { }',h,{budget:{maxSteps:5000}})).error.message,/budget of 5000 steps/);
 const t=await run('let a = 1\nthrow "no good"',h);assert.equal(t.ok,false);assert.deepEqual(t.error,{line:2,message:'no good'});
 assert.match((await run('let n = 5\nn.map(x => x)',h)).error.message,/"map" is called on a number/);
 assert.match((await run('let n = 5\nn(1)',h)).error.message,/"n" is a number, not a function/);
 // A function given to a tool does not leave the run as code.
 const g=host();await run('data.write({f: x => x})',g);assert.deepEqual(g.calls[0].args,{f:'[function]'});
});
