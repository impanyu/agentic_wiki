import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync,statSync} from 'node:fs';
// The platform (platform/) is the general framework; an application (app/) is built on it. The platform never reads
// an application: a file under platform/ imports only other platform files, Node's own modules and the database driver.
const root=new URL('../platform/',import.meta.url);
const walk=d=>readdirSync(d).flatMap(n=>{const u=new URL(n+(statSync(new URL(n,d)).isDirectory()?'/':''),d);return u.href.endsWith('/')?walk(u):[u];});
const ALLOWED=/^(\.\.?\/|@\/platform\/|node:|pg$|@electric-sql\/pglite)/;
test('the platform imports nothing of an application',()=>{
 const files=walk(root).filter(u=>/\.tsx?$/.test(u.pathname));assert.ok(files.length>=3);
 const bad=[];
 for(const u of files){const src=readFileSync(u,'utf8');
  for(const m of src.matchAll(/(?:^\s*(?:import|export)\b[^'"\n;]*?\bfrom\s*|^\s*import\s*|\bimport\(\s*|\brequire\(\s*)(['"])([^'"\n]+)\1/gm)){const spec=m[2];
   if(!ALLOWED.test(spec))bad.push(u.pathname.split('/platform/')[1]+' imports '+spec);
   if(spec.startsWith('.')&&new URL(spec,u).pathname.indexOf('/platform/')<0)bad.push(u.pathname.split('/platform/')[1]+' leaves the platform: '+spec);}
  for(const m of src.matchAll(/['"`](@\/app\/[^'"`\n]+)['"`]/g))bad.push(u.pathname.split('/platform/')[1]+' names '+m[1]);}
 assert.deepEqual(bad,[]);
});
