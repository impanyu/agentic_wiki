import {RAW_PROVIDERS} from '@/app/raw/providers/index';
const http={text:async(u:string,o:any={})=>{const r=await fetch(u,{headers:{'User-Agent':'rankwiki-bot/1.0',...(o.headers||{})},signal:AbortSignal.timeout(120000)});if(!r.ok)throw Error('HTTP '+r.status+' '+(await r.text()).slice(0,200));return r.text();},json:async(u:string)=>(await fetch(u)).json()};
const p=RAW_PROVIDERS.find(x=>x.id==='sdmx')!;const T=(n:string)=>p.tools.find(x=>x.name===n)!;
const [ag,q,dimHint]=process.argv.slice(2);
try{const f:any=await T('dataflows').run({agency:ag,query:q},{http:http as any,env:()=>undefined});console.log(ag,'flows',f.rows.length,JSON.stringify(f.rows.slice(0,3)));
 const flow=f.rows[0].ref;const s:any=await T('structure').run({agency:ag,flow},{http:http as any,env:()=>undefined});console.log(' keyOrder',s.keyOrder,s.dimensions.map((d:any)=>d.id+':'+d.codeCount).join(' '));
 const d:any=await T('data').run({agency:ag,flow,key:dimHint||'all',lastN:1},{http:http as any,env:()=>undefined});console.log(' data rows',d.rows.length,JSON.stringify(d.rows[0]).slice(0,300));}catch(e){console.log(ag,'ERR',(e as Error).message.slice(0,300));}
