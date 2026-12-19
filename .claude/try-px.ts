import {RAW_PROVIDERS} from '@/app/raw/providers/index';
const http={json:async(u:string)=>{const r=await fetch(u,{headers:{'User-Agent':'rankwiki-bot/1.0'}});if(!r.ok)throw Error('HTTP '+r.status+' '+u);return r.json();}};
const p=RAW_PROVIDERS.find(x=>x.id==='pxweb')!;const T=(n:string)=>p.tools.find(x=>x.name===n)!;
const [c,path,table,sel]=process.argv.slice(2);
try{const r:any=await T('browse').run({country:c,path},{http:http as any,env:()=>undefined});console.log(c,path,JSON.stringify(r.rows||r.variables?.map((v:any)=>v.code+':'+v.count)).slice(0,300));
 if(table){const d:any=await T('data').run({country:c,table,selection:sel},{http:http as any,env:()=>undefined});console.log(' data',d.rows.length,JSON.stringify(d.rows.slice(0,2)).slice(0,300));}}catch(e){console.log(c,'ERR',(e as Error).message.slice(0,200));}
