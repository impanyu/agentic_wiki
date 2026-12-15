// One memory for what the sources parse out of their files and listings, with a ceiling. A source that reads a whole
// file (a registry of 90,000 mines, a year of road accidents) keeps the parsed rows so the next call does not parse
// again — but each source kept its own copy for as long as the process lived, in every process, and together they
// held gigabytes. Here they share one budget (RAW_MEMORY_MB, 400 MB a process): past it the copies used longest ago
// go, and a copy older than its own age limit goes whenever the memory is next used. The file itself stays on disk
// (dump.ts), so a dropped copy costs one more parse, never one more download.
type Entry={at:number;used:number;weight:number;maxAge:number;value:unknown};
const kept=new Map<string,Entry>();
const loading=new Map<string,Promise<unknown>>();
const BUDGET=Math.max(1,Number(process.env.RAW_MEMORY_MB)||400)*1e6;
let total=0;

// A rough size in bytes: collections by a sample of their items, text by its length. Good enough to rank and to cap.
export function weigh(v:unknown,depth=0):number{
 if(v==null)return 8;
 if(typeof v==='string')return 16+2*v.length;
 if(typeof v!=='object')return 8;
 if(depth>4)return 64;
 const sample=(items:Iterable<unknown>,n:number)=>{let s=0,k=0;for(const x of items){s+=weigh(x,depth+1);if(++k>=40)break;}return k?16+n*(s/k+16):16;};
 if(Array.isArray(v))return sample(v,v.length);
 if(v instanceof Map)return sample((function*(){for(const [a,b] of v){yield [a,b];}})(),v.size);
 if(v instanceof Set)return sample(v,v.size);
 let s=32;for(const x of Object.values(v as Record<string,unknown>))s+=16+weigh(x,depth+1);return s;
}
function drop(key:string){const e=kept.get(key);if(e){total-=e.weight;kept.delete(key);}}
function trim(keep:string){
 if(total<=BUDGET)return;
 for(const [k] of [...kept.entries()].filter(([k])=>k!==keep).sort((a,b)=>a[1].used-b[1].used)){if(total<=BUDGET)break;drop(k);}
}

// The value under this key, loaded when absent or older than maxAgeMs. key: the source's id and what it holds
// ("spec_cpu", "uk_accidents:2023"), unique across sources. Concurrent callers share one load.
export async function remembered<T>(key:string,maxAgeMs:number,load:()=>Promise<T>):Promise<T>{
 const now=Date.now();
 for(const [k,e] of kept)if(k!==key&&now-e.at>e.maxAge)drop(k);
 const e=kept.get(key);
 if(e&&now-e.at<maxAgeMs){e.used=now;return e.value as T;}
 const running=loading.get(key);if(running)return running as Promise<T>;
 const job=(async()=>{
  try{
   const value=await load();drop(key);
   const weight=weigh(value);
   // A value larger than the whole budget is handed over and not kept.
   if(weight<=BUDGET){kept.set(key,{at:Date.now(),used:Date.now(),weight,maxAge:maxAgeMs,value});total+=weight;trim(key);}
   return value;
  }finally{loading.delete(key);}
 })();
 loading.set(key,job);return job;
}
// Forgets a key (the source learned its copy is stale) or, with no key, everything.
export function forget(key?:string){if(key)drop(key);else{kept.clear();total=0;}}
export const memoryUse=()=>({bytes:Math.round(total),entries:kept.size,budget:BUDGET});
