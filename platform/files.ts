import {createHash} from 'node:crypto';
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
// The store this process uses, from how it was started: PLATFORM_FILES_DIR names a folder; without it files are kept
// in memory (for trying the platform out and for tests).
let opened:Promise<FileStore>|null=null;
export function fileStore():Promise<FileStore>{return opened??=(process.env.PLATFORM_FILES_DIR?diskStore(process.env.PLATFORM_FILES_DIR):Promise.resolve(memoryStore()));}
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
