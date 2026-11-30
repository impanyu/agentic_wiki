import test from 'node:test';import assert from 'node:assert/strict';import ts from 'typescript';
import {readFileSync,readdirSync,statSync,existsSync} from 'node:fs';import {join,dirname,resolve,relative} from 'node:path';
// The framework's manifest (app/framework/manifest.ts) holds the code: every part it names exists, and framework code
// imports only framework code and the project's configuration files, apart from the listed debt.
const m=await import('data:text/javascript;base64,'+Buffer.from(ts.transpile(readFileSync('app/framework/manifest.ts','utf8'),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
const root=process.cwd();
const walk=d=>readdirSync(d).flatMap(f=>{const p=join(d,f);return statSync(p).isDirectory()?walk(p):/\.(ts|tsx)$/.test(f)?[p]:[]});
const roots=[...m.FRAMEWORK.flatMap(p=>p.code),...m.PROJECT_CONFIG];
const inside=f=>roots.some(d=>f===d||f.startsWith(d+'/'));

test('every part of the manifest exists, in one layer only',()=>{
 for(const p of m.FRAMEWORK)for(const c of p.code)assert.ok(existsSync(c),p.name+': '+c+' does not exist');
 for(const c of m.PROJECT_CONFIG)assert.ok(existsSync(c),c);
 const seen=new Map();for(const p of m.FRAMEWORK)for(const c of p.code){assert.ok(!seen.has(c),c+' is in '+seen.get(c)+' and '+p.name);seen.set(c,p.name);}
});

test('framework code imports framework code and project configuration only (apart from the listed debt)',()=>{
 const files=roots.flatMap(d=>statSync(d).isDirectory()?walk(d):[d]).map(f=>relative(root,f)).filter(f=>/\.(ts|tsx)$/.test(f));
 const target=(from,spec)=>{const p=spec.startsWith('@/')?spec.slice(2):spec.startsWith('.')?relative(root,resolve(dirname(from),spec)):null;if(!p)return null;
  for(const c of [p,p+'.ts',p+'.tsx',p+'/index.ts',p+'/route.ts'])if(existsSync(c)&&statSync(c).isFile())return c;return p;};
 const edges=new Set();
 for(const f of new Set(files))for(const x of readFileSync(f,'utf8').matchAll(/(?:from\s*|import\()\s*['"]([^'"]+)['"]/g)){
  const t=target(f,x[1]);if(t&&t.startsWith('app/')&&!inside(t))edges.add(f+' -> '+t);}
 const debt=new Set(m.BOUNDARY_DEBT.flatMap(d=>d.edges));
 const fresh=[...edges].filter(e=>!debt.has(e)).sort(),gone=[...debt].filter(e=>!edges.has(e)).sort();
 assert.deepEqual(fresh,[],'framework code reaches outside the framework (move the code into the framework, or behind its interface)');
 assert.deepEqual(gone,[],'debt paid: remove these from BOUNDARY_DEBT');
});

test('every file of the framework-only folders has its place in a layer',()=>{
 const files=['app/entity-db','app/framework'].flatMap(walk).map(f=>relative(root,f));
 assert.deepEqual(files.filter(f=>!inside(f)),[],'add these to a part of FRAMEWORK in app/framework/manifest.ts');
});

test('presentation code reads other layers only through their entry points (never their tables)',()=>{
 const files=m.PRESENTATION_CODE.flatMap(d=>statSync(d).isDirectory()?walk(d):[d]).map(f=>relative(root,f));
 const re=new RegExp('\\b(from|join|update|into)\\s+('+m.OTHER_LAYERS_TABLES.join('|')+')\\b','i');
 const debt=new Set(m.LAYER_DEBT.flatMap(d=>d.files));
 const bad=files.filter(f=>!debt.has(f)&&re.test(readFileSync(f,'utf8')));
 assert.deepEqual(bad,[],'move these reads behind the Data layer\'s internal API (app/framework/data-internal.ts)');
 const paid=[...debt].filter(f=>!re.test(readFileSync(f,'utf8')));
 assert.deepEqual(paid,[],'layer debt paid: remove these from LAYER_DEBT');
});
