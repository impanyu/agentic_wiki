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
