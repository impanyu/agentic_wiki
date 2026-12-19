import {AsyncLocalStorage} from 'node:async_hooks';import {agentName} from './http';
// A few things a source's code does deep inside, without the Http it was handed: fetch a large file to disk and send
// a question as a body (dump.ts), read a publisher's listing page to find where this month's file is, see whether a
// host answers. While the platform runs a source, its door is kept here and all of them go through it; run outside a
// platform (an application calling the library's code itself) they make the request themselves, under its name.
export type Door={
 text(url:string,o?:{headers?:Record<string,string>;timeoutMs?:number}):Promise<string>;
 post(url:string,body:unknown,o?:{headers?:Record<string,string>;timeoutMs?:number;maxMB?:number}):Promise<any>;
 download(url:string,path:string,o?:{headers?:Record<string,string>;maxMB?:number}):Promise<void>};
const doors=new AsyncLocalStorage<Door>();
export const door=():Door|undefined=>doors.getStore();
export const throughDoor=<T>(d:Door,fn:()=>Promise<T>):Promise<T>=>doors.run(d,fn);
// A page read to find a link in it: its text, or '' when it does not answer.
export async function pageText(url:string,timeoutMs=60_000):Promise<string>{
 const d=door();if(d)return d.text(url,{timeoutMs}).catch(()=>'');
 return fetch(url,{headers:{'User-Agent':agentName()},signal:AbortSignal.timeout(timeoutMs)}).then(r=>r.ok?r.text():'').catch(()=>'');
}
// A query sent as a form (a SPARQL endpoint): the JSON it answers.
export async function postForm(url:string,form:Record<string,string>,{accept='application/json',timeoutMs=120_000}:{accept?:string;timeoutMs?:number}={}):Promise<any>{
 const body=new URLSearchParams(form).toString(),headers={'Content-Type':'application/x-www-form-urlencoded',Accept:accept};
 const d=door();if(d)return d.post(url,body,{headers,timeoutMs});
 const res=await fetch(url,{method:'POST',headers:{...headers,'User-Agent':agentName()},body,signal:AbortSignal.timeout(timeoutMs)});
 if(!res.ok)throw Error(new URL(url).hostname+' answered HTTP '+res.status);return res.json();
}
// Does the host answer at all.
export async function reachable(url:string,timeoutMs=15_000):Promise<boolean>{
 const d=door();if(d)return d.text(url,{timeoutMs}).then(()=>true,e=>typeof (e as {status?:unknown})?.status==='number');
 return fetch(url,{method:'HEAD',signal:AbortSignal.timeout(timeoutMs)}).then(()=>true,()=>false);
}
