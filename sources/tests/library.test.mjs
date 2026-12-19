import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';import {scratch} from './_emit.mjs';
// The source library, installed into a platform with nothing else: what it offers, that every source has both its
// specification and its code, that it reaches nothing but the platform and its own files, and that a platform can
// bring every one of its sources in.
const {at}=scratch('library-test');
const lib=await at('sources/index'),app=await at('platform/application'),{openDb}=await at('platform/open'),o=await at('platform/objects'),layers=await at('platform/layers');
const all=lib.sourceLibrary();app.install({sources:all});
const db=await openDb({memory:true});test.after(()=>db.close());
const ina=layers.callerFor('io_in','user:ina'),dana=layers.callerFor('data','user:dana');const call=(c,t,a)=>o.callTool(db,c,t,a);

test('every specification has its code and every code its specification',()=>{
 assert.deepEqual(lib.unmatched(),{specs:[],providers:[]});assert.ok(Object.keys(all).length>300,'the library holds '+Object.keys(all).length+' sources');
});
test('the library reaches only its own files, the platform, and what it names as needed',()=>{
 const root=new URL('../',import.meta.url);const files=[...readdirSync(root).filter(f=>f.endsWith('.ts')),...readdirSync(new URL('specs/',root)).map(f=>'specs/'+f),...readdirSync(new URL('providers/',root)).map(f=>'providers/'+f)];
 const ALLOWED=/^(\.\.?\/|node:|zod$|exceljs$|jszip$|yauzl$|fs\/promises$|fs$|zlib$|readline$|stream$|path$|os$|crypto$)/;const bad=[];
 for(const f of files){const src=readFileSync(new URL(f,root),'utf8');
  for(const m of src.matchAll(/(?:^|[;\n])\s*(?:import|export)\s[^'"\n;]*?from\s*['"]([^'"]+)['"]|(?<![.\w])import\(\s*['"]([^'"]+)['"]\s*\)/g)){const spec=m[1]||m[2];
   if(!ALLOWED.test(spec))bad.push(f+' → '+spec);
   else if(spec.startsWith('..')&&f.split('/').length===1&&!spec.startsWith('../platform/'))bad.push(f+' → '+spec);
   else if(spec.startsWith('../..'))bad.push(f+' → '+spec);}
  // no request of its own: the code is handed its Http (the file helper falls back to its own only outside a platform)
  if(f!=='dump.ts'&&f!=='door.ts'&&/(?<![.\w])fetch\(/.test(src))bad.push(f+' calls fetch itself');}
 assert.deepEqual(bad,[]);
});
test('a platform lists what the library offers and brings its sources in; each says its licence, operations and check',async()=>{
 const offered=await call(dana,'source.library',{limit:2000});assert.equal(offered.total,Object.keys(all).length);assert.ok(offered.rows.every(r=>r.installed===false));
 const found=await call(dana,'source.library',{q:'world bank'});assert.ok(found.rows.some(r=>r.id==='worldbank'),JSON.stringify(found.rows.map(r=>r.id)));
 const r=await call(ina,'source.install',{all:true});assert.deepEqual(r,{created:Object.keys(all).length,updated:0,same:0});
 assert.deepEqual(await call(ina,'source.install',{ids:['worldbank','deezer']}),{created:0,updated:0,same:2});
 const s=await call(dana,'source.get',{id:'deezer'});assert.equal(s.publisher,'Deezer S.A.');assert.equal(s.status,'on');assert.ok(s.licence);assert.equal(s.operations.chart.native,true);
 assert.deepEqual(s.operations.chart.params.find(p=>p.name==='of').values,['tracks','albums','artists','podcasts']);assert.equal(s.check.operation,'chart');
 // parameters are held to the description before any code runs
 await assert.rejects(()=>call(dana,'source.ask',{id:'deezer',operation:'chart',params:{of:'films'}}),/"of" is one of tracks, albums, artists, podcasts/);
 await assert.rejects(()=>call(dana,'source.ask',{id:'deezer',operation:'chart'}),/needs "of"/);
 // found by words like any object
 assert.ok((await call(dana,'source.list',{q:'radio stations'})).rows.some(x=>x.id==='radio_browser'));
});
