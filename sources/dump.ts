import {createWriteStream,createReadStream,existsSync,statSync,mkdirSync,renameSync,rmSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {agentName} from './http';import {door} from './door';
// Bulk files of the Raw data layer. Some publishers give their data as files (CSV/TSV, often gzipped) rather than a
// query API: the file is downloaded once per refresh period to local disk and every call filters it locally, so a
// recipe still asks for exactly the rows it needs (the parameters) and the publisher is asked once a day at most.
// Only fixed publisher URLs written in source providers come here (never an agent-supplied address).
// Kept under DATA_DIR on the server so downloads survive restarts (services run with a private /tmp that is wiped on
// every deploy); files untouched for 120 days are removed once a day.
const DIR=process.env.RAW_CACHE_DIR||(process.env.DATA_DIR?join(process.env.DATA_DIR,'rawcache'):join(tmpdir(),'source-files'));
let prunedAt=0;
const prune=()=>{if(Date.now()-prunedAt<24*3600_000)return;prunedAt=Date.now();
 try{for(const f of readdirSync(DIR)){const p=join(DIR,f);try{const st=statSync(p);if(st.isFile()&&Date.now()-st.mtimeMs>(f.endsWith('.part')?86400_000:120*86400_000))rmSync(p,{force:true});}catch{}}}catch{}};
const inflight=new Map<string,Promise<string>>();
const safeName=(url:string)=>url.replace(/^https:\/\//,'').replace(/[^A-Za-z0-9._-]+/g,'_').slice(-180);

// key: a fixed cache name for files whose URL carries a date (one copy kept, not one per day).
export async function dumpFile(url:string,{maxAgeHours=24,maxMB=1500,headers={},key}:{maxAgeHours?:number;maxMB?:number;headers?:Record<string,string>;key?:string}={}):Promise<string>{
 if(!url.startsWith('https://'))throw Error('Bulk files are read over HTTPS only.');
 mkdirSync(DIR,{recursive:true});prune();
 const path=join(DIR,safeName(key||url));
 if(existsSync(path)&&Date.now()-statSync(path).mtimeMs<maxAgeHours*3600_000)return path;
 const running=inflight.get(path);if(running)return running;
 const job=(async()=>{
  const tmp=path+'.'+process.pid+'.part'; // several services share the folder
  try{
   // Run by the platform, the file comes through its door.
   const through=door();if(through){try{await through.download(url,tmp,{headers,maxMB});renameSync(tmp,path);return path;}catch(e){rmSync(tmp,{force:true});if(existsSync(path))return path;throw e;}}
   const res=await fetch(url,{headers:{'User-Agent':agentName(),...headers},redirect:'follow',signal:AbortSignal.timeout(20*60_000)});
   if(!res.ok||!res.body){
    if(existsSync(path))return path; // the publisher is down: keep serving yesterday's copy
    throw Error('Download of '+new URL(url).hostname+' failed: HTTP '+res.status);
   }
   const len=Number(res.headers.get('content-length')||0);if(len>maxMB*1024*1024)throw Error('The file is larger than '+maxMB+' MB.');
   let size=0;const body=Readable.fromWeb(res.body as never);
   body.on('data',(c:Buffer)=>{size+=c.length;if(size>maxMB*1024*1024)body.destroy(Error('The file is larger than '+maxMB+' MB.'));});
   await pipeline(body,createWriteStream(tmp));
   renameSync(tmp,path);return path;
  }catch(e){rmSync(tmp,{force:true});if(existsSync(path))return path;throw e;}
  finally{inflight.delete(path);}
 })();
 inflight.set(path,job);return job;
}

// One delimited line into fields: quotes ("a, b", "say ""hi""") are honoured; a tab-separated file uses no quoting.
// Some publishers quote with ' (FHWA's bridge inventory): pass quote.
export function splitLine(line:string,sep:string,quote='"'):string[]{
 if(sep==='\t')return line.split('\t');
 const out:string[]=[];let cur='',q=false;
 for(let i=0;i<line.length;i++){const c=line[i];
  if(q){if(c===quote){if(line[i+1]===quote){cur+=quote;i++;}else q=false;}else cur+=c;}
  else if(c===quote&&!cur)q=true;else if(c===sep){out.push(cur);cur='';}else cur+=c;}
 out.push(cur);return out;
}
const openQuote=(s:string,quote:string)=>{let n=0;for(const c of s)if(c===quote)n++;return n%2===1;};

// Every record of a delimited file as an object keyed by its header (or by the given columns). A field that spans
// lines (inside quotes) is joined, up to 64 KB (a stray quote then no longer swallows the rest of the file). null marks "\N" (IMDb) and empty fields.
export async function* records(path:string,{sep=',',gzip=false,columns,skip=0,zipEntry,quote='"'}:{sep?:string;gzip?:boolean;columns?:string[];skip?:number;zipEntry?:string;quote?:string}={}):AsyncGenerator<Record<string,string|null>>{
 const input=zipEntry?await zipEntryStream(path,zipEntry):gzip?createReadStream(path).pipe(createGunzip()):createReadStream(path);
 const lines=createInterface({input,crlfDelay:Infinity});
 let head=columns||null,pending='',n=0;
 for await(const line of lines){
  if(n++<skip)continue;
  const text=pending?pending+'\n'+line:line;
  if(sep!=='\t'&&text.length<65536&&openQuote(text,quote)){pending=text;continue;}
  pending='';
  if(!text)continue;
  const f=splitLine(text,sep,quote);
  if(!head){head=f.map(h=>h.trim().replace(/^\uFEFF/,''));continue;}
  const r:Record<string,string|null>={};
  for(let i=0;i<head.length;i++){const v=f[i];r[head[i]]=v===undefined||v===''||v==='\\N'?null:v;}
  yield r;
 }
}
// One file inside a downloaded .zip, streamed (never unpacked to disk): publishers like FAOSTAT and USDA ship one
// large CSV per zip. An entry ending in * matches by name prefix (dated names); names match ignoring case.
export async function zipEntryStream(path:string,entry:string):Promise<NodeJS.ReadableStream>{
 const yauzl=(await import('yauzl')).default as any;
 return new Promise((ok,fail)=>yauzl.open(path,{lazyEntries:true},(e:Error|null,z:any)=>{if(e)return fail(e);
  const e0=entry.toLowerCase();const hit=(n0:string)=>{const n=n0.toLowerCase();return e0.endsWith('*')?n.replace(/^.*\//,'').startsWith(e0.slice(0,-1)):n===e0||n.endsWith('/'+e0);};
  z.on('entry',(x:any)=>{if(hit(x.fileName))z.openReadStream(x,(e2:Error|null,s:NodeJS.ReadableStream)=>e2?fail(e2):ok(s));else z.readEntry();});
  z.on('end',()=>fail(Error('No '+entry+' in the zip.')));z.on('error',fail);z.readEntry();}));
}

export const num=(v:string|null|undefined)=>{if(v==null||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};

// POST with a JSON body to a fixed publisher endpoint (PxWeb and Statistics Canada answer queries only by POST).
export async function postJson(url:string,body:unknown,{timeoutMs=60_000,maxMB=8}:{timeoutMs?:number;maxMB?:number}={}):Promise<any>{
 if(!url.startsWith('https://'))throw Error('Publisher endpoints are HTTPS only.');
 const through=door();if(through)return through.post(url,body,{timeoutMs,maxMB});
 const res=await fetch(url,{method:'POST',headers:{'User-Agent':agentName(),'Content-Type':'application/json',Accept:'application/json','Accept-Language':'en'},body:JSON.stringify(body),signal:AbortSignal.timeout(timeoutMs)});
 const text=await res.text();if(text.length>maxMB*1024*1024)throw Error('The answer is larger than '+maxMB+' MB; ask for less.');
 if(!res.ok)throw Error(new URL(url).hostname+' answered HTTP '+res.status+': '+text.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').slice(0,300));
 return JSON.parse(text);
}

// A data file's bytes (CSV, TSV, JSON, Excel .xlsx, or a .zip holding one of them) into rows. Excel: the first sheet
// (or the named one), its first non-empty row as the header.
export async function tableFromBytes(bytes:Uint8Array,{name='',sheet,entry}:{name?:string;sheet?:string;entry?:string}={}):Promise<Record<string,unknown>[]>{
 const f=await import('./formats');
 if(bytes[0]===0xd0&&bytes[1]===0xcf&&bytes[2]===0x11)throw Error('Old Excel (.xls) files are not read: look for a CSV or .xlsx of the same data.');
 const isZip=bytes[0]===0x50&&bytes[1]===0x4b;
 if(isZip&&!/\.xlsx$/i.test(name)){
  const JSZip=(await import('jszip')).default;const z=await JSZip.loadAsync(bytes);
  const files=Object.values(z.files).filter(x=>!x.dir);
  // An .xlsx is itself a zip: its parts tell.
  if(files.some(x=>x.name==='[Content_Types].xml'))return xlsxRows(bytes,sheet);
  const pick=entry?files.find(x=>x.name===entry||x.name.endsWith('/'+entry)):files.find(x=>/\.(csv|tsv|txt|json)$/i.test(x.name))||files.find(x=>/\.xlsx$/i.test(x.name));
  if(!pick)throw Error('No CSV, JSON or Excel file in the zip: '+files.slice(0,20).map(x=>x.name).join(', '));
  const inner=await pick.async('uint8array');return tableFromBytes(inner,{name:pick.name,sheet});
 }
 if(isZip)return xlsxRows(bytes,sheet);
 return f.dataFileRows(new TextDecoder().decode(bytes),/\.json$/i.test(name)?'json':undefined);
}
async function xlsxRows(bytes:Uint8Array,sheet?:string):Promise<Record<string,unknown>[]>{
 const ExcelJS=(await import('exceljs')).default;const wb=new ExcelJS.Workbook();await wb.xlsx.load(Buffer.from(bytes) as never);
 const ws=sheet?wb.getWorksheet(sheet):wb.worksheets[0];if(!ws)throw Error('No sheet '+(sheet||''));
 const grid:unknown[][]=[];ws.eachRow({includeEmpty:false},r=>{const v=(r.values as unknown[]).slice(1).map(c=>c&&typeof c==='object'?((c as {result?:unknown;text?:unknown}).result??(c as {text?:unknown}).text??(c instanceof Date?c.toISOString().slice(0,10):JSON.stringify(c))):c);grid.push(v);});
 // The header: the first row with at least half of the widest row's cells filled.
 const width=Math.max(...grid.map(r=>r.length));const hi=grid.findIndex(r=>r.filter(x=>x!=null&&x!=='').length>=Math.max(2,width/2));if(hi<0)return [];
 const head=grid[hi].map((h,i)=>String(h??'col'+(i+1)).trim());
 return grid.slice(hi+1).map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]??null])));
}

// Rows of one sheet of a downloaded .xlsx, from the header row whose first cell matches (publishers put titles and
// notes above their tables).
const cellValue=(c:any)=>c&&typeof c==='object'?(c.result??c.text??(c.richText?c.richText.map((t:any)=>t.text).join(''):null)):c;
export const xlsxSheetRows=async(path:string,sheet:RegExp,firstHeader:RegExp)=>{const ExcelJS=(await import('exceljs')).default;const wb=new ExcelJS.Workbook();await wb.xlsx.readFile(path);
 const ws=wb.worksheets.find(w=>sheet.test(w.name));if(!ws)throw Error('No sheet like '+sheet);let head:string[]|null=null;const out:Record<string,any>[]=[];
 ws.eachRow({includeEmpty:false},r=>{const cells=(r.values as unknown[]).slice(1).map(cellValue);if(!head){if(firstHeader.test(String(cells[0]??'')))head=cells.map(c=>String(c??'').trim());return;}
  if(cells[0]==null||cells[0]==='')return;out.push(Object.fromEntries(head.map((h,i)=>[h,cells[i]??null])));});
 return out;};

