import {readFileSync,writeFileSync,mkdirSync,readdirSync,statSync} from 'node:fs';import ts from 'typescript';
// The platform's sources written as JavaScript into a scratch folder, so the tests run them as they are, with no
// build step: every .ts file of the platform goes to <out>/platform/ with its imports pointed at the written files.
const root=new URL('../',import.meta.url);const SKIP=new Set(['node_modules','dist','tests']);
const walk=(d,pre='')=>readdirSync(d).flatMap(n=>SKIP.has(n)?[]:statSync(new URL(n,d)).isDirectory()?walk(new URL(n+'/',d),pre+n+'/'):[pre+n]);
export const transpile=src=>ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
export const sources=()=>walk(root).filter(f=>/\.tsx?$/.test(f));
export function emitPlatform(out){
 for(const f of sources()){
  const js=transpile(readFileSync(new URL(f,root),'utf8')).replace(/(from\s*|import\()\s*(['"])(\.[^'"]+)\2/g,(m,pre,q,spec)=>`${pre}'${spec}.mjs'`);
  const to=new URL('platform/'+f.replace(/\.ts$/,'.mjs'),out);mkdirSync(new URL('.',to),{recursive:true});writeFileSync(to,js);}
}
export const scratch=name=>{const out=new URL('../node_modules/.cache/'+name+'/',import.meta.url);mkdirSync(out,{recursive:true});emitPlatform(out);return {out,at:f=>import(new URL('platform/'+f+'.mjs',out).href)};};
