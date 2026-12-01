import {createWriteStream,createReadStream,existsSync,statSync,mkdirSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {USER_AGENT} from '@/app/public-data/fetcher';
// Bulk files of the Raw data layer. Some publishers give their data as files (CSV/TSV, often gzipped) rather than a
// query API: the file is downloaded once per refresh period to local disk and every call filters it locally, so a
// recipe still asks for exactly the rows it needs (the parameters) and the publisher is asked once a day at most.
// Only fixed publisher URLs written in source providers come here (never an agent-supplied address).
const DIR=process.env.RAW_CACHE_DIR||join(tmpdir(),'rankwiki-raw');
const inflight=new Map<string,Promise<string>>();
const safeName=(url:string)=>url.replace(/^https:\/\//,'').replace(/[^A-Za-z0-9._-]+/g,'_').slice(-180);

export async function dumpFile(url:string,{maxAgeHours=24,maxMB=1500,headers={}}:{maxAgeHours?:number;maxMB?:number;headers?:Record<string,string>}={}):Promise<string>{
 if(!url.startsWith('https://'))throw Error('Bulk files are read over HTTPS only.');
 mkdirSync(DIR,{recursive:true});
 const path=join(DIR,safeName(url));
 if(existsSync(path)&&Date.now()-statSync(path).mtimeMs<maxAgeHours*3600_000)return path;
 const running=inflight.get(path);if(running)return running;
 const job=(async()=>{
  const tmp=path+'.part';
  try{
   const res=await fetch(url,{headers:{'User-Agent':USER_AGENT,...headers},redirect:'follow',signal:AbortSignal.timeout(20*60_000)});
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
export function splitLine(line:string,sep:string):string[]{
 if(sep==='\t')return line.split('\t');
 const out:string[]=[];let cur='',q=false;
 for(let i=0;i<line.length;i++){const c=line[i];
  if(q){if(c==='"'){if(line[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=c;}
  else if(c==='"')q=true;else if(c===sep){out.push(cur);cur='';}else cur+=c;}
 out.push(cur);return out;
}
const openQuote=(s:string)=>{let n=0;for(const c of s)if(c==='"')n++;return n%2===1;};

// Every record of a delimited file as an object keyed by its header (or by the given columns). A field that spans
// lines (inside quotes) is joined. null marks "\N" (IMDb) and empty fields.
export async function* records(path:string,{sep=',',gzip=false,columns,skip=0}:{sep?:string;gzip?:boolean;columns?:string[];skip?:number}={}):AsyncGenerator<Record<string,string|null>>{
 const input=gzip?createReadStream(path).pipe(createGunzip()):createReadStream(path);
 const lines=createInterface({input,crlfDelay:Infinity});
 let head=columns||null,pending='',n=0;
 for await(const line of lines){
  if(n++<skip)continue;
  const text=pending?pending+'\n'+line:line;
  if(sep!=='\t'&&openQuote(text)){pending=text;continue;}
  pending='';
  if(!text)continue;
  const f=splitLine(text,sep);
  if(!head){head=f.map(h=>h.trim());continue;}
  const r:Record<string,string|null>={};
  for(let i=0;i<head.length;i++){const v=f[i];r[head[i]]=v===undefined||v===''||v==='\\N'?null:v;}
  yield r;
 }
}
export const num=(v:string|null|undefined)=>{if(v==null||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};

// POST with a JSON body to a fixed publisher endpoint (PxWeb and Statistics Canada answer queries only by POST).
export async function postJson(url:string,body:unknown,{timeoutMs=60_000,maxMB=8}:{timeoutMs?:number;maxMB?:number}={}):Promise<any>{
 if(!url.startsWith('https://'))throw Error('Publisher endpoints are HTTPS only.');
 const res=await fetch(url,{method:'POST',headers:{'User-Agent':USER_AGENT,'Content-Type':'application/json',Accept:'application/json','Accept-Language':'en'},body:JSON.stringify(body),signal:AbortSignal.timeout(timeoutMs)});
 const text=await res.text();if(text.length>maxMB*1024*1024)throw Error('The answer is larger than '+maxMB+' MB; ask for less.');
 if(!res.ok)throw Error(new URL(url).hostname+' answered HTTP '+res.status+': '+text.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').slice(0,300));
 return JSON.parse(text);
}
