import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';import ts from 'typescript';
// Every studied source of the Raw data layer is described completely (app/raw/spec.ts specProblems).
const load=p=>import('data:text/javascript;base64,'+Buffer.from(ts.transpile(readFileSync(p,'utf8').replace(/^import .*;$/gm,'').replace(/^export (type )?\{[^}]*\} from .*;$/gm,''),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
const spec=await load('sources/spec.ts');
test('every studied source has a complete spec',async()=>{
 const files=readdirSync('sources/specs').filter(f=>f.endsWith('.ts'));assert.ok(files.length>0);
 for(const f of files){const m=await load('sources/specs/'+f);
  for(const s of Object.values(m)){assert.deepEqual(spec.specProblems(s),[],f+': '+s.id);}}
 const reg=readFileSync('sources/registry.ts','utf8');
 for(const f of files)assert.match(reg,new RegExp("from './specs/"+f.replace('.ts','')+"'"),f+' is not in SPECS');
 // Imported is not enough: every exported spec must be in the SPECS list itself.
 const list=reg.match(/export const LIBRARY_SPECS:SourceSpec\[\]=\[([^\]]*)\]/)[1].split(',');
 for(const f of files)for(const name of Object.keys(await load('sources/specs/'+f)))assert.ok(list.includes(name),name+' ('+f+') is imported but not in SPECS');
});

test('every spec matches its implementation: each operation is a tool, each parameter an argument, each required argument described',async()=>{
 globalThis.rawSpecTest={z:(await import('zod')).z};
 const files=['sources/http.ts','sources/paces.ts','app/public-data/fetcher.ts','sources/normalize.ts','sources/base.ts',...readdirSync('sources/providers').filter(f=>f!=='index.ts').map(f=>'sources/providers/'+f),'sources/providers/index.ts'];
 const src=files.map(f=>readFileSync(f,'utf8')).join('\n');
 const m=await import('data:text/javascript;base64,'+Buffer.from('const {z}=globalThis.rawSpecTest;\n'+ts.transpile(src.replace(/^import .*;$/gm,'').replace(/^export (type )?\{[^}]*\} from .*;$/gm,''),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
 const providers=[...m.FIXED_SOURCES,...m.RAW_PROVIDERS];const specced=new Set();
 for(const f of readdirSync('sources/specs').filter(f=>f.endsWith('.ts'))){
  for(const s of Object.values(await load('sources/specs/'+f))){
   const p=providers.find(x=>x.id===s.id);assert.ok(p,s.id+' has no implementation');specced.add(s.id);
   for(const [op,o] of Object.entries(s.operations)){
    const t=p.tools.find(x=>x.name===op);assert.ok(t,s.id+'.'+op+' is not a tool');
    for(const k of Object.keys(o.params))assert.ok(k in t.args,s.id+'.'+op+': spec parameter '+k+' is not an argument');
    for(const [k,a] of Object.entries(t.args)){assert.ok(k in o.params,s.id+'.'+op+': argument '+k+' is not described');
     assert.equal(!!o.params[k].required,!a.optional,s.id+'.'+op+'.'+k+': required in the spec must match the implementation');}
   }
   // Every operation the implementation offers is described (the spec is the whole interface).
   for(const t of p.tools)assert.ok(s.operations[t.name],s.id+': tool '+t.name+' has no operation in the spec');
   const c=p.tools.find(x=>x.name===s.check.operation);for(const k of Object.keys(s.check.args))assert.ok(k in c.args,s.id+' check argument '+k);
  }
 }
 // Every source the platform can call has a spec.
 for(const p of providers)if(p.tools)assert.ok(specced.has(p.id),p.id+' has no spec in app/raw/sources');
});
