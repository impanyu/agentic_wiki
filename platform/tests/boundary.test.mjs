import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync,statSync} from 'node:fs';
// The platform stands alone: every file of it imports only other files of the platform, Node's own modules and the
// database driver — never an application built on it, and no path alias that only some host project resolves.
const root=new URL('../',import.meta.url);
const SKIP=new Set(['node_modules','dist']);
const walk=d=>readdirSync(d).flatMap(n=>{if(SKIP.has(n))return [];const u=new URL(n+(statSync(new URL(n,d)).isDirectory()?'/':''),d);return u.href.endsWith('/')?walk(u):[u];});
const ALLOWED=/^(\.\.?\/|node:|pg$|@electric-sql\/pglite$|typescript$)/;
test('the platform imports nothing of an application',()=>{
 const files=walk(root).filter(u=>/\.tsx?$/.test(u.pathname));assert.ok(files.length>=3);
 const bad=[];
 for(const u of files){const src=readFileSync(u,'utf8');
  for(const m of src.matchAll(/(?:^\s*(?:import|export)\b[^'"\n;]*?\bfrom\s*|^\s*import\s*|(?<![.\w])import\(\s*|(?<![.\w])require\(\s*)(['"])([^'"\n]+)\1/gm)){const spec=m[2];
   if(!ALLOWED.test(spec))bad.push(u.pathname.slice(root.pathname.length)+' imports '+spec);
   if(spec.startsWith('.')&&!new URL(spec,u).pathname.startsWith(root.pathname))bad.push(u.pathname.slice(root.pathname.length)+' leaves the platform: '+spec);}
  for(const m of src.matchAll(/['"`](@\/[^'"`\n]+)['"`]/g))bad.push(u.pathname.slice(root.pathname.length)+' names '+m[1]);}
 assert.deepEqual(bad,[]);
});
