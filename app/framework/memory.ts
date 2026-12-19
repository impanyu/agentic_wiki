// A memory with a ceiling, for values that are costly to make and cheap to make again: what sources parse out of their
// files, the answers of the data APIs and of questions. Each use of it (createMemory) has a budget in bytes: past it
// the values used longest ago go, and a value older than its own age limit goes whenever the memory is next used.
// A cap on the number of values is not a ceiling: one answer can be a few bytes or several megabytes.
type Entry={at:number;used:number;weight:number;maxAge:number;value:unknown};
export type Memory={
 // The value under this key, made when absent or older than maxAgeMs; concurrent callers share one making.
 // fresh: make it again whatever is kept. keep: whether a made value may be kept (an error answer is not).
 remembered<T>(key:string,maxAgeMs:number,load:()=>Promise<T>,o?:{fresh?:boolean;keep?:(v:T)=>boolean}):Promise<T>;
 // Forgets a key or, with no key, everything.
 forget(key?:string):void;
 use():{bytes:number;entries:number;budget:number};
};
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
export function createMemory(budgetBytes:number):Memory{
 const BUDGET=Math.max(1e6,budgetBytes);const kept=new Map<string,Entry>();const loading=new Map<string,Promise<unknown>>();let total=0;
 const drop=(key:string)=>{const e=kept.get(key);if(e){total-=e.weight;kept.delete(key);}};
 const trim=(keep:string)=>{if(total<=BUDGET)return;
  for(const [k] of [...kept.entries()].filter(([k])=>k!==keep).sort((a,b)=>a[1].used-b[1].used)){if(total<=BUDGET)break;drop(k);}};
 return {
  async remembered<T>(key:string,maxAgeMs:number,load:()=>Promise<T>,o:{fresh?:boolean;keep?:(v:T)=>boolean}={}):Promise<T>{
   const now=Date.now();
   for(const [k,e] of kept)if(k!==key&&now-e.at>e.maxAge)drop(k);
   const e=kept.get(key);
   if(!o.fresh&&e&&now-e.at<maxAgeMs){e.used=now;return e.value as T;}
   const running=loading.get(key);if(running&&!o.fresh)return running as Promise<T>;
   const mine:{job?:Promise<T>}={};
   const job:Promise<T>=(async()=>{
    try{
     const value=await load();drop(key);
     const weight=weigh(value);
     // A value larger than the whole budget is handed over and not kept.
     if(weight<=BUDGET&&(!o.keep||o.keep(value))){kept.set(key,{at:Date.now(),used:Date.now(),weight,maxAge:maxAgeMs,value});total+=weight;trim(key);}
     return value;
    }finally{if(loading.get(key)===mine.job)loading.delete(key);}
   })();
   mine.job=job;loading.set(key,job);return job;
  },
  forget(key?:string){if(key)drop(key);else{kept.clear();total=0;}},
  use:()=>({bytes:Math.round(total),entries:kept.size,budget:BUDGET}),
 };
}
// One memory per name in a process. The server's bundles can load this module more than once (one copy per kind of
// route), and a memory per copy would be a budget per copy: the named ones are kept on the process itself.
export function sharedMemory(name:string,budgetBytes:number):Memory{
 const all=((globalThis as {__adpMemories?:Map<string,Memory>}).__adpMemories??=new Map<string,Memory>());
 let m=all.get(name);if(!m){m=createMemory(budgetBytes);all.set(name,m);}return m;
}
// The answers of the data APIs, page parts and questions, in one memory (ANSWER_MEMORY_MB, 300 MB a process).
export const answers=sharedMemory('answers',(Number(process.env.ANSWER_MEMORY_MB)||300)*1e6);
