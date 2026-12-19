import {readFileSync,writeFileSync,mkdirSync,readdirSync,statSync} from 'node:fs';import ts from 'typescript';
// For tests that run the sources from a scratch folder: every file of platform/ is written to <out>/platform/ as
// JavaScript, and spec() gives where an "@/platform/…" import is found from a file written directly in <out>.
const root=new URL('../platform/',import.meta.url);
const walk=(d,pre='')=>readdirSync(d).flatMap(n=>statSync(new URL(n,d)).isDirectory()?walk(new URL(n+'/',d),pre+n+'/'):[pre+n]);
export const transpile=src=>ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
export function emitPlatform(out){
 for(const f of walk(root).filter(f=>f.endsWith('.ts'))){
  const depth=f.split('/').length-1,up=depth?'../'.repeat(depth):'./';
  const js=transpile(readFileSync(new URL(f,root),'utf8')).replace(/(from\s*|import\()\s*(['"])([^'"]+)\2/g,(m,pre,q,spec)=>
   spec.startsWith('@/platform/')?`${pre}'${up}${spec.slice(11)}.mjs'`:spec.startsWith('.')?`${pre}'${spec}.mjs'`:m);
  const to=new URL('platform/'+f.replace(/\.ts$/,'.mjs'),out);mkdirSync(new URL('.',to),{recursive:true});writeFileSync(to,js);}
}
export const spec=s=>s.startsWith('@/platform/')?'./platform/'+s.slice(11)+'.mjs':null;
// For a scratch folder already written by a test: the platform is written beside it and every "@/platform/…" import
// in the folder's own files is pointed at it. Call it after the files are written, before the first import.
export function linkPlatform(out){
 emitPlatform(out);
 for(const n of readdirSync(out)){if(!n.endsWith('.mjs'))continue;const u=new URL(n,out);const s=readFileSync(u,'utf8');
  const t=s.replace(/(from\s*|import\()\s*(['"])@\/platform\/([^'"]+)\2/g,(m,pre,q,p)=>`${pre}'./platform/${p}.mjs'`);if(t!==s)writeFileSync(u,t);}
}
