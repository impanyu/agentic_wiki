import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import ts from 'typescript';
// The memory with a ceiling (app/framework/memory.ts; the sources' instance is app/raw/memory.ts): one load per key, age limits, and a ceiling that drops what was used longest ago.
const out=new URL('../node_modules/.cache/raw-memory-test/',import.meta.url);mkdirSync(out,{recursive:true});
writeFileSync(new URL('memory.mjs',out),ts.transpileModule(readFileSync(new URL('../app/framework/memory.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const mem=(await import(new URL('memory.mjs',out).href)).createMemory(1e6);const m={remembered:mem.remembered,forget:mem.forget,memoryUse:mem.use};
const rows=n=>Array.from({length:n},(_,i)=>({id:'row-'+i,name:'A name of some length '+i,value:i}));

test('a value is loaded once per key, shared by concurrent callers, and loaded again past its age',async()=>{
 m.forget();let loads=0;const load=async()=>{loads++;await new Promise(r=>setTimeout(r,5));return rows(10);};
 const [a,b]=await Promise.all([m.remembered('k',60_000,load),m.remembered('k',60_000,load)]);
 assert.equal(loads,1);assert.equal(a,b);
 assert.equal(await m.remembered('k',60_000,load),a);assert.equal(loads,1);
 await new Promise(r=>setTimeout(r,15));
 assert.notEqual(await m.remembered('k',10,load),a);assert.equal(loads,2);
});
test('past the ceiling the copies used longest ago go; a value larger than the ceiling is returned and not kept',async()=>{
 m.forget();
 for(const k of ['a','b','c'])await m.remembered(k,60_000,async()=>rows(2500)); // about 0.4 MB each against 1 MB
 assert.ok(m.memoryUse().bytes<=m.memoryUse().budget);assert.ok(m.memoryUse().entries<3);
 let loads=0;await m.remembered('c',60_000,async()=>{loads++;return [];});assert.equal(loads,0,'the newest stays');
 await m.remembered('a',60_000,async()=>{loads++;return rows(10);});assert.equal(loads,1,'the oldest went');
 const big=await m.remembered('big',60_000,async()=>rows(20000));assert.equal(big.length,20000);
 loads=0;await m.remembered('big',60_000,async()=>{loads++;return rows(1);});assert.equal(loads,1);
});
test('a failed load is not remembered',async()=>{
 m.forget();await assert.rejects(m.remembered('x',60_000,async()=>{throw Error('down');}),/down/);
 assert.deepEqual(await m.remembered('x',60_000,async()=>[1]),[1]);
});
test('fresh makes the value again; a value the caller will not keep is returned and not remembered',async()=>{
 m.forget();let n=0;const load=async()=>({status:++n===2?500:200,n});
 assert.equal((await m.remembered('q',60_000,load)).n,1);
 assert.equal((await m.remembered('q',60_000,load,{fresh:true,keep:r=>r.status===200})).status,500);
 assert.equal((await m.remembered('q',60_000,load,{keep:r=>r.status===200})).n,3,'the refused value replaced nothing and was not kept');
 assert.equal((await m.remembered('q',60_000,load)).n,3);
});
test('a named memory is one per process, however many times the module is loaded',async()=>{
 const again=await import(new URL('memory.mjs?copy=2',out).href);const first=await import(new URL('memory.mjs',out).href);
 assert.notEqual(again,first);assert.equal(again.sharedMemory('t',1e6),first.sharedMemory('t',5e6));
 await first.sharedMemory('t',1e6).remembered('k',60_000,async()=>7);assert.equal(await again.sharedMemory('t',1e6).remembered('k',60_000,async()=>8),7);
});
