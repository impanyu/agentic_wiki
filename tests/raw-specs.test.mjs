import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';import ts from 'typescript';
// Every studied source of the Raw data layer is described completely (app/raw/spec.ts specProblems).
const load=p=>import('data:text/javascript;base64,'+Buffer.from(ts.transpile(readFileSync(p,'utf8').replace(/^import .*;$/gm,''),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
const spec=await load('app/raw/spec.ts');
test('every studied source has a complete spec',async()=>{
 const files=readdirSync('app/raw/sources').filter(f=>f.endsWith('.ts'));assert.ok(files.length>0);
 for(const f of files){const m=await load('app/raw/sources/'+f);
  for(const s of Object.values(m)){assert.deepEqual(spec.specProblems(s),[],f+': '+s.id);}}
 const reg=readFileSync('app/raw/registry.ts','utf8');
 for(const f of files)assert.match(reg,new RegExp("from './sources/"+f.replace('.ts','')+"'"),f+' is not in SPECS');
});

test('every spec matches its implementation: each operation is a tool, each parameter an argument, each required argument described',async()=>{
 globalThis.rawSpecTest={z:(await import('zod')).z};
 const files=['public-data/fetcher.ts','public-data/normalize.ts','public-data/sources.ts',...readdirSync('app/raw/providers').filter(f=>f!=='index.ts').map(f=>'raw/providers/'+f),'raw/providers/index.ts'];
 const src=files.map(f=>readFileSync('app/'+f,'utf8')).join('\n');
 const m=await import('data:text/javascript;base64,'+Buffer.from('const {z}=globalThis.rawSpecTest;\n'+ts.transpile(src.replace(/^import .*;$/gm,''),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
 const providers=[...m.FIXED_SOURCES,...m.RAW_PROVIDERS];
 for(const f of readdirSync('app/raw/sources').filter(f=>f.endsWith('.ts'))){
  for(const s of Object.values(await load('app/raw/sources/'+f))){
   const p=providers.find(x=>x.id===s.id);assert.ok(p,s.id+' has no implementation');
   for(const [op,o] of Object.entries(s.operations)){
    const t=p.tools.find(x=>x.name===op);assert.ok(t,s.id+'.'+op+' is not a tool');
    for(const k of Object.keys(o.params))assert.ok(k in t.args,s.id+'.'+op+': spec parameter '+k+' is not an argument');
    for(const [k,a] of Object.entries(t.args))if(!a.optional)assert.ok(k in o.params,s.id+'.'+op+': required argument '+k+' is not described');
   }
   const c=p.tools.find(x=>x.name===s.check.operation);for(const k of Object.keys(s.check.args))assert.ok(k in c.args,s.id+' check argument '+k);
  }
 }
});
