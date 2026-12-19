import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {emitPlatform} from '../platform/tests/_emit.mjs';
// For this application's tests: the platform (platform/, a project of its own) written into a test's scratch folder,
// and where an "@/platform/…" import of the application's files is found there.
export {emitPlatform,transpile} from '../platform/tests/_emit.mjs';
export const spec=s=>s.startsWith('@/platform/')?'./platform/'+s.slice(11)+'.mjs':null;
// For a scratch folder already written by a test: the platform is written beside it and every "@/platform/…" import
// in the folder's own files is pointed at it. Call it after the files are written, before the first import.
export function linkPlatform(out){
 emitPlatform(out);
 for(const n of readdirSync(out)){if(!n.endsWith('.mjs'))continue;const u=new URL(n,out);const s=readFileSync(u,'utf8');
  const t=s.replace(/(from\s*|import\()\s*(['"])@\/platform\/([^'"]+)\2/g,(m,pre,q,p)=>`${pre}'./platform/${p}.mjs'`);if(t!==s)writeFileSync(u,t);}
}
