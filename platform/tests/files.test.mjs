import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,readdirSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {scratch} from './_emit.mjs';import {createServer} from 'node:http';import {createHash,createHmac} from 'node:crypto';
// The file store (files.ts): bytes kept under the hash of their content, in memory or in a folder, behind one interface.
const {at}=scratch('files-test');const files=await at('files');
const bytes=s=>new TextEncoder().encode(s),text=b=>new TextDecoder().decode(b);
const dir=mkdtempSync(join(tmpdir(),'adp-files-'));test.after(()=>rmSync(dir,{recursive:true,force:true}));
const all=async s=>{const out=[];for await(const k of s.keys())out.push(k.key);return out.sort();};

// A stand-in for a cloud's object storage: it keeps objects, lists them two at a time, and refuses any request whose
// signature it cannot work out again from the secret it knows.
const SECRET='stand-in-secret',held=new Map();let refused=0;
const bucket=createServer((req,res)=>{const chunks=[];req.on('data',d=>chunks.push(d));req.on('end',()=>{const body=Buffer.concat(chunks);const u=new URL(req.url,'http://x');
  const hex=b=>createHash('sha256').update(b).digest('hex'),mac=(k,s)=>createHmac('sha256',k).update(s).digest();
  const auth=/Credential=([^/]+)\/(\d{8})\/([^/]+)\/s3\/aws4_request, SignedHeaders=([^,]+), Signature=([0-9a-f]+)/.exec(req.headers.authorization||'');
  const ok=(()=>{if(!auth||auth[1]!=='stand-in-id'||req.headers['x-amz-content-sha256']!==hex(body))return false;
   const qs=[...u.searchParams.keys()].sort().map(k=>encodeURIComponent(k)+'='+encodeURIComponent(u.searchParams.get(k))).join('&');
   const canonical=[req.method,u.pathname,qs,...auth[4].split(';').map(h=>h+':'+req.headers[h]),'',auth[4],hex(body)].join('\n');
   const want=mac(mac(mac(mac(mac('AWS4'+SECRET,auth[2]),auth[3]),'s3'),'aws4_request'),['AWS4-HMAC-SHA256',req.headers['x-amz-date'],auth[2]+'/'+auth[3]+'/s3/aws4_request',hex(canonical)].join('\n')).toString('hex');
   return want===auth[5];})();
  if(!ok){refused++;res.writeHead(403);return res.end();}
  const name=decodeURIComponent(u.pathname).replace(/^\/box\/?/,'');
  if(req.method==='PUT'){held.set(name,body);res.writeHead(200);return res.end();}
  if(req.method==='DELETE'){held.delete(name);res.writeHead(204);return res.end();}
  if(req.method==='HEAD'){const b=held.get(name);res.writeHead(b?200:404,b?{'content-length':String(b.length)}:{});return res.end();}
  if(name){const b=held.get(name);res.writeHead(b?200:404);return res.end(b);}
  const all=[...held.keys()].filter(k=>k.startsWith(u.searchParams.get('prefix')||'')).sort(),from=Number(u.searchParams.get('continuation-token')||0),page=all.slice(from,from+2);
  res.writeHead(200,{'content-type':'application/xml'});res.end('<ListBucketResult>'+page.map(k=>'<Contents><Key>'+k+'</Key><Size>'+held.get(k).length+'</Size></Contents>').join('')+(from+2<all.length?'<NextContinuationToken>'+(from+2)+'</NextContinuationToken>':'')+'</ListBucketResult>');});});
await new Promise(r=>bucket.listen(0,'127.0.0.1',r));test.after(()=>bucket.close());const cloud='http://127.0.0.1:'+bucket.address().port+'/box';
test('object storage: a wrong key is refused, plainly',async()=>{
 const s=files.objectStore({address:cloud+'/kept',keyId:'stand-in-id',secret:'not-the-secret'});await assert.rejects(()=>s.put(bytes('x')),/refused the platform's key \(403\)/);assert.ok(refused>0);
 assert.match(files.objectStore({address:cloud+'/kept',keyId:'stand-in-id',secret:SECRET}).where,/^the bucket box \(folder kept\) at 127\.0\.0\.1/);
});
let nth=0;
for(const [name,make] of [['memory',async()=>files.memoryStore()],['disk',async()=>files.diskStore(join(dir,'a'))],['object storage',async()=>files.objectStore({address:cloud+'/f'+(++nth),region:'eu-west-1',keyId:'stand-in-id',secret:SECRET})]]){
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
