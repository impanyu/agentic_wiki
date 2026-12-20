import {createHash,createHmac} from 'node:crypto';
// The file store: where the platform keeps bytes that are not rows — a file someone sent, a raw download kept as
// evidence, a picture. One interface, several places it can be (a folder on a disk, memory for trying things out;
// a cloud's object storage is one more implementation of the same interface).
//
// A file is kept under the hash of its content, so:
//   - the same bytes are stored once, however often they are sent;
//   - a stored file never changes — an object that names a file by its key names those exact bytes for good, which
//     is what lets a change to the object be undone without the file store taking part;
//   - what a store returns can always be checked against its key.
// Nothing is removed when an object stops naming a file: files nobody names are swept by a job, after a delay, so
// an undo within that time still finds them.
export type Stored={key:string;size:number};
export type Usage={files:number;bytes:number};
export interface FileStore{
 kind:string;                       // what it is: "disk", "memory", …
 where:string;                      // where it is, in words an administrator reads — never a secret
 put(bytes:Uint8Array):Promise<Stored>;
 get(key:string):Promise<Uint8Array|null>;
 has(key:string):Promise<boolean>;
 remove(key:string):Promise<boolean>;
 keys():AsyncIterable<Stored>;      // every file it holds (for the sweep and for moving to another store)
 usage():Promise<Usage>;
}
const KEY=/^[0-9a-f]{64}$/;
export const keyOf=(bytes:Uint8Array):string=>createHash('sha256').update(bytes).digest('hex');
const checked=(key:string):string=>{if(!KEY.test(key))throw new Error('A file\'s key is the 64 hexadecimal characters of its hash.');return key;};
// The largest single file, so one upload cannot fill the store (PLATFORM_FILE_MAX_MB, default 64).
export const maxFileBytes=():number=>(Number(process.env.PLATFORM_FILE_MAX_MB)||64)*1024*1024;
const sized=(bytes:Uint8Array):Uint8Array=>{if(bytes.byteLength>maxFileBytes())throw new Error('The file is larger than the '+Math.round(maxFileBytes()/1048576)+' MB a single file may be.');return bytes;};

// In memory: nothing is kept after the process ends.
export function memoryStore():FileStore{
 const held=new Map<string,Uint8Array>();
 return {kind:'memory',where:'in memory: nothing is kept',
  put:async bytes=>{const key=keyOf(sized(bytes));if(!held.has(key))held.set(key,bytes.slice());return {key,size:bytes.byteLength};},
  get:async key=>held.get(checked(key))?.slice()??null,has:async key=>held.has(checked(key)),remove:async key=>held.delete(checked(key)),
  keys:async function*(){for(const [key,b] of held)yield {key,size:b.byteLength};},
  usage:async()=>{let bytes=0;for(const b of held.values())bytes+=b.byteLength;return {files:held.size,bytes};}};
}
// A folder on a disk (a local disk, or one a cloud attaches). Files are spread over 256 folders by the first two
// characters of their key; a file is written beside its place and moved in, so a reader never sees half of one.
export async function diskStore(dir:string):Promise<FileStore>{
 const fs=await import('node:fs/promises'),path=await import('node:path');const root=path.resolve(dir);await fs.mkdir(root,{recursive:true});
 const at=(key:string)=>path.join(root,key.slice(0,2),checked(key));
 const stat=async(key:string)=>fs.stat(at(key)).catch(()=>null);
 async function* keys():AsyncIterable<Stored>{
  for(const d of await fs.readdir(root).catch(()=>[] as string[])){if(!/^[0-9a-f]{2}$/.test(d))continue;
   for(const f of await fs.readdir(path.join(root,d)).catch(()=>[] as string[])){if(!KEY.test(f))continue;const s=await stat(f);if(s)yield {key:f,size:s.size};}}
 }
 return {kind:'disk',where:'the folder '+root,
  put:async bytes=>{const key=keyOf(sized(bytes)),to=at(key);
   if(!await stat(key)){await fs.mkdir(path.dirname(to),{recursive:true});const tmp=to+'.'+process.pid+'.'+Date.now()+'.part';await fs.writeFile(tmp,bytes);await fs.rename(tmp,to);}
   return {key,size:bytes.byteLength};},
  get:async key=>{const b=await fs.readFile(at(key)).catch(()=>null);if(!b)return null;
   if(keyOf(b)!==key)throw new Error('The stored file '+key.slice(0,12)+'… does not match its key: the store is damaged there.');return new Uint8Array(b);},
  has:async key=>!!(await stat(key)),remove:async key=>fs.unlink(at(key)).then(()=>true,()=>false),keys,
  usage:async()=>{let files=0,bytes=0;for await(const k of keys()){files++;bytes+=k.size;}return {files,bytes};}};
}
// A cloud's object storage, spoken to in the way most of them share (the S3 interface: Amazon S3, Google Cloud Storage,
// Cloudflare R2, Backblaze B2, MinIO …). A bucket is named by its address, https://<endpoint>/<bucket>[/<folder>]; the
// two halves of the key are kept where the platform is started and sign each request (AWS Signature Version 4), so
// neither is ever sent.
export function objectStore(o:{address:string;region?:string;keyId:string;secret:string}):FileStore{
 const base=new URL(o.address.replace(/\/+$/,''));const region=o.region||'us-east-1';
 const [bucket,...folder]=base.pathname.split('/').filter(Boolean);if(!bucket)throw new Error('The address of the object storage names the bucket: https://<endpoint>/<bucket>.');
 const prefix=folder.length?folder.join('/')+'/':'';
 const hex=(b:Uint8Array|string)=>createHash('sha256').update(b).digest('hex'),mac=(k:Uint8Array|string,s:string)=>createHmac('sha256',k).update(s).digest();
 const enc=(s:string)=>encodeURIComponent(s).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
 async function send(method:string,path:string,query:Record<string,string>={},body?:Uint8Array):Promise<Response>{
  const now=new Date().toISOString().replace(/[-:]|\.\d{3}/g,''),day=now.slice(0,8),payload=hex(body||'');
  const uri='/'+[bucket,...path.split('/').filter(Boolean)].map(enc).join('/');
  const qs=Object.keys(query).sort().map(k=>enc(k)+'='+enc(query[k])).join('&');
  const headers:Record<string,string>={host:base.host,'x-amz-content-sha256':payload,'x-amz-date':now};const signed=Object.keys(headers).sort().join(';');
  const canonical=[method,uri,qs,...Object.keys(headers).sort().map(k=>k+':'+headers[k]),'',signed,payload].join('\n');
  const scope=day+'/'+region+'/s3/aws4_request';
  const signature=mac(mac(mac(mac(mac('AWS4'+o.secret,day),region),'s3'),'aws4_request'),['AWS4-HMAC-SHA256',now,scope,hex(canonical)].join('\n')).toString('hex');
  const r=await fetch(base.origin+uri+(qs?'?'+qs:''),{method,body:body as never,signal:AbortSignal.timeout(120_000),
   headers:{...headers,authorization:'AWS4-HMAC-SHA256 Credential='+o.keyId+'/'+scope+', SignedHeaders='+signed+', Signature='+signature}});
  if(r.status===403||r.status===401)throw new Error('The object storage refused the platform\'s key ('+r.status+').');
  return r;
 }
 const at=(key:string)=>prefix+key.slice(0,2)+'/'+checked(key);
 const head=async(key:string)=>{const r=await send('HEAD',at(key));return r.status===200?Number(r.headers.get('content-length')||0):r.status===404?-1:fail(r);};
 const fail=(r:Response):never=>{throw new Error('The object storage answered '+r.status+'.');};
 async function* keys():AsyncIterable<Stored>{let token='';
  do{const r=await send('GET','',{'list-type':'2',...(prefix?{prefix}:{}),...(token?{'continuation-token':token}:{})});if(r.status!==200)fail(r);const xml=await r.text();
   for(const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)){const key=/<Key>([^<]+)<\/Key>/.exec(m[1])?.[1].split('/').pop()||'';if(KEY.test(key))yield {key,size:Number(/<Size>(\d+)<\/Size>/.exec(m[1])?.[1]||0)};}
   token=/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1]||'';}while(token);
 }
 return {kind:'object storage',where:'the bucket '+bucket+(prefix?' (folder '+prefix.slice(0,-1)+')':'')+' at '+base.host,
  put:async bytes=>{const key=keyOf(sized(bytes));if(await head(key)<0){const r=await send('PUT',at(key),{},bytes);if(r.status!==200)fail(r);}return {key,size:bytes.byteLength};},
  get:async key=>{const r=await send('GET',at(key));if(r.status===404)return null;if(r.status!==200)fail(r);const b=new Uint8Array(await r.arrayBuffer());
   if(keyOf(b)!==key)throw new Error('The stored file '+key.slice(0,12)+'… does not match its key: the store is damaged there.');return b;},
  has:async key=>await head(key)>=0,
  remove:async key=>{if(await head(key)<0)return false;const r=await send('DELETE',at(key));if(r.status!==204&&r.status!==200)fail(r);return true;},keys,
  usage:async()=>{let files=0,bytes=0;for await(const k of keys()){files++;bytes+=k.size;}return {files,bytes};}};
}
// The store this process uses, from how it was started: PLATFORM_FILES_BUCKET names a bucket of object storage (with
// PLATFORM_FILES_KEY_ID and PLATFORM_FILES_KEY_SECRET, and PLATFORM_FILES_REGION where the storage has regions);
// PLATFORM_FILES_DIR names a folder; without either files are kept in memory (for trying the platform out and tests).
let opened:Promise<FileStore>|null=null;
export function fileStore():Promise<FileStore>{return opened??=(process.env.PLATFORM_FILES_BUCKET?Promise.resolve().then(()=>{const keyId=process.env.PLATFORM_FILES_KEY_ID,secret=process.env.PLATFORM_FILES_KEY_SECRET;
  if(!keyId||!secret)throw new Error('PLATFORM_FILES_BUCKET is set: the object storage also needs PLATFORM_FILES_KEY_ID and PLATFORM_FILES_KEY_SECRET.');
  return objectStore({address:process.env.PLATFORM_FILES_BUCKET!,region:process.env.PLATFORM_FILES_REGION,keyId,secret});}):process.env.PLATFORM_FILES_DIR?diskStore(process.env.PLATFORM_FILES_DIR):Promise.resolve(memoryStore()));}
export function useFileStore(s:FileStore):void{opened=Promise.resolve(s);}
// Moving everything from one store to another (changing where files are kept is a move, checked file by file, not
// a switch): what is already there is not sent again, so a move that stopped can be run again.
export async function moveFiles(from:FileStore,to:FileStore):Promise<{moved:number;already:number;bytes:number}>{
 let moved=0,already=0,bytes=0;
 for await(const {key} of from.keys()){
  if(await to.has(key)){already++;continue;}
  const b=await from.get(key);if(!b)continue;const put=await to.put(b);
  if(put.key!==key)throw new Error('The file '+key.slice(0,12)+'… arrived changed.');moved++;bytes+=put.size;}
 return {moved,already,bytes};
}
