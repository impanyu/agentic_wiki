import {readFileSync,writeFileSync,mkdirSync,readdirSync,statSync} from 'node:fs';import ts from 'typescript';
// The library and the platform it is installed into, written as JavaScript into a scratch folder so the tests run
// them as they are: <out>/sources/… and <out>/platform/…, imports pointed at the written files.
const repo=new URL('../../',import.meta.url);const SKIP=new Set(['node_modules','dist','tests']);
const walk=(d,pre='')=>readdirSync(d).flatMap(n=>SKIP.has(n)?[]:statSync(new URL(n,d)).isDirectory()?walk(new URL(n+'/',d),pre+n+'/'):[pre+n]);
const transpile=src=>ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
export function scratch(name,parts=['platform','sources']){
 const out=new URL('../node_modules/.cache/'+name+'/',import.meta.url);
 for(const part of parts){const root=new URL(part+'/',repo);
  for(const f of walk(root)){const to=new URL(part+'/'+f.replace(/\.tsx?$/,'.mjs'),out);
   if(f.endsWith('.json')){const j=new URL(part+'/'+f+'.mjs',out);mkdirSync(new URL('.',j),{recursive:true});writeFileSync(j,'export default '+readFileSync(new URL(f,root),'utf8'));continue;}
   if(!/\.tsx?$/.test(f))continue;
   const js=transpile(readFileSync(new URL(f,root),'utf8')).replace(/(from\s*|import\()\s*(['"])(\.[^'"]+)\2/g,(m,pre,q,spec)=>`${pre}'${spec}.mjs'`);
   mkdirSync(new URL('.',to),{recursive:true});writeFileSync(to,js);}}
 return {out,at:f=>import(new URL(f+'.mjs',out).href)};
}
