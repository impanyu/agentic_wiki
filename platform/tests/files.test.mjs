import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,readdirSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {scratch} from './_emit.mjs';
// The file store (files.ts): bytes kept under the hash of their content, in memory or in a folder, behind one interface.
const {at}=scratch('files-test');const files=await at('files');
const bytes=s=>new TextEncoder().encode(s),text=b=>new TextDecoder().decode(b);
const dir=mkdtempSync(join(tmpdir(),'adp-files-'));test.after(()=>rmSync(dir,{recursive:true,force:true}));
const all=async s=>{const out=[];for await(const k of s.keys())out.push(k.key);return out.sort();};

for(const [name,make] of [['memory',async()=>files.memoryStore()],['disk',async()=>files.diskStore(join(dir,'a'))]]){
 test(name+': a file is kept under the hash of its content, once, and comes back as it went in',async()=>{
  const s=await make();const a=await s.put(bytes('id,name\n1,Bolt\n'));
  assert.match(a.key,/^[0-9a-f]{64}$/);assert.equal(a.size,15);assert.equal(a.key,files.keyOf(bytes('id,name\n1,Bolt\n')));
  assert.deepEqual(await s.put(bytes('id,name\n1,Bolt\n')),a);                      // the same bytes: the same file
  const b=await s.put(bytes('other'));assert.notEqual(b.key,a.key);
  assert.equal(text(await s.get(a.key)),'id,name\n1,Bolt\n');assert.equal(await s.has(a.key),true);
  assert.deepEqual(await s.usage(),{files:2,bytes:20});assert.deepEqual(await all(s),[a.key,b.key].sort());
  assert.equal(await s.remove(b.key),true);assert.equal(await s.remove(b.key),false);assert.equal(await s.get(b.key),null);assert.equal(await s.has(b.key),false);
  assert.deepEqual(await s.usage(),{files:1,bytes:15});
  // a key is a hash and nothing else: no path can be asked for
  for(const bad of ['../../etc/passwd','abc',a.key+'/..',a.key.toUpperCase()])await assert.rejects(()=>s.get(bad),/64 hexadecimal/);
 });
}
test('disk: what is returned is checked against its key; a half-written file is never seen',async()=>{
 const s=await files.diskStore(join(dir,'b'));const a=await s.put(bytes('the true content'));
 const folder=join(dir,'b',a.key.slice(0,2));assert.deepEqual(readdirSync(folder),[a.key]);            // nothing left beside it
 writeFileSync(join(folder,a.key),'tampered');await assert.rejects(()=>s.get(a.key),/does not match its key/);
 assert.match(s.where,/the folder /);assert.equal(s.kind,'disk');
});
test('a single file has a largest size',async()=>{
 process.env.PLATFORM_FILE_MAX_MB='1';try{await assert.rejects(()=>files.memoryStore().put(new Uint8Array(1024*1024+1)),/larger than the 1 MB/);assert.ok((await files.memoryStore().put(new Uint8Array(1024))).key);}
 finally{delete process.env.PLATFORM_FILE_MAX_MB;}
});
test('changing where files are kept is a move that can be run again',async()=>{
 const from=files.memoryStore(),to=await files.diskStore(join(dir,'c'));
 const keys=[];for(const t of ['one','two','three'])keys.push((await from.put(bytes(t))).key);await to.put(bytes('two'));
 assert.deepEqual(await files.moveFiles(from,to),{moved:2,already:1,bytes:8});
 assert.deepEqual(await files.moveFiles(from,to),{moved:0,already:3,bytes:0});
 assert.deepEqual(await all(to),keys.sort());assert.equal(text(await to.get(keys[2])),'three');
});
