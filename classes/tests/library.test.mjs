import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {scratch} from '../../sources/tests/_emit.mjs';
// The class library, installed into a platform beside the source library: every class it offers can be defined, every
// feed names a source and an operation the source library has, parameters that operation takes, and columns it gives.
const {at}=scratch('class-library-test',['platform','sources','classes']);
const cls=await at('classes/index'),lib=await at('sources/index'),app=await at('platform/application'),{openDb}=await at('platform/open'),o=await at('platform/objects'),layers=await at('platform/layers');
const sources=lib.sourceLibrary(),packs=cls.classLibrary();app.install({sources,packs});
const db=await openDb({memory:true});test.after(()=>db.close());
const boss=layers.callerFor('work','user:admin'),dana=layers.callerFor('data','user:dana');const call=(c,t,a)=>o.callTool(db,c,t,a);
const norm=s=>String(s).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'');

test('the class library reaches nothing but the platform\'s types',()=>{
 const src=readFileSync(new URL('../index.ts',import.meta.url),'utf8');const imports=[...src.matchAll(/(?:^|[;\n])\s*import\s[^'"\n;]*?from\s*['"]([^'"]+)['"]/g)].map(m=>m[1]);
 assert.deepEqual(imports,['../platform/application']);
});
test('every class names what it needs, and every feed is one its source can answer',()=>{
 const bad=[];
 for(const p of Object.values(packs)){
  for(const w of p.with||[])if(!packs[w])bad.push(p.id+': points to "'+w+'", which the library does not have');
  for(const f of p.feeds||[]){const s=sources[f.source];
   if(!(p.needs||[]).includes(f.source))bad.push(f.id+': its source "'+f.source+'" is not among the class\'s needs');
   if(!s){bad.push(f.id+': no source "'+f.source+'" in the source library');continue;}
   const op=s.describe.operations[f.operation];if(!op){bad.push(f.id+': '+f.source+' has no operation "'+f.operation+'"');continue;}
   for(const k of Object.keys(f.params||{}))if(!op.params.some(x=>x.name===k))bad.push(f.id+': '+f.source+'.'+f.operation+' takes no "'+k+'"');
   for(const x of op.params)if(x.required&&(f.params||{})[x.name]===undefined)bad.push(f.id+': '+f.source+'.'+f.operation+' needs "'+x.name+'"');
   const refused=lib.argsProblem(f.source,f.operation,f.params||{});if(refused)bad.push(f.id+': '+refused);
   const given=new Set((op.returns?.fields||[]).map(x=>norm(x.name)));
   for(const col of [f.key,...Object.values(f.map||{})].filter(Boolean))if(!given.has(norm(col)))bad.push(f.id+': '+f.source+'.'+f.operation+' gives no "'+col+'" (it gives '+[...given].join(', ')+')');}}
 assert.deepEqual(bad,[]);
});
test('every class of the library is brought in: defined, with its sources and its feeds',async()=>{
 const offered=await call(dana,'class.library',{});assert.equal(offered.total,Object.keys(packs).length);
 const r=await call(boss,'class.install',{all:true,feeds:'off'});assert.deepEqual(r.installed.map(x=>x.class).sort(),Object.keys(packs).sort());
 for(const p of Object.values(packs)){
  const d=await o.describe(db,dana,{name:p.id});assert.equal(d.layer,'data',p.id);
  // every field a feed fills is a field of the class, and every field has its meaning said
  for(const f of d.fields)if(f.key!=='id')assert.ok(String(f.means||'').length>3,p.id+'.'+f.key+' does not say what it means');
  for(const f of p.feeds||[]){if(sources[f.source].describe.per_user)continue;   // one per connected account, made when a user connects
   const feed=await call(dana,'feed.get',{id:f.id});assert.equal(feed.class,p.id);assert.equal(feed.status,'off');}}
 // a class that points to another came with it
 assert.ok((await o.describe(db,dana,{name:'airport'})).fields.some(f=>f.key==='country'&&f.ref==='country'));
});
