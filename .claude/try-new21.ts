import * as M from '@/app/raw/providers/research-more';const RAW_PROVIDERS=Object.values(M) as any[];
// Plain fetch stand-in for the http helper (local trial only).
const http={json:async(u:string,o:any={})=>{await new Promise(z=>setTimeout(z,400));const r=await fetch(u,{headers:{'User-Agent':'rankwiki-bot/1.0 (+https://rankwiki.aisoup.net)',...(o.headers||{})}});if(!r.ok)throw Error('HTTP '+r.status+' '+u);return r.json();},
 text:async(u:string,o:any={})=>{const r=await fetch(u,{headers:{'User-Agent':'rankwiki-bot/1.0 (+https://rankwiki.aisoup.net)',...(o.headers||{})}});if(!r.ok)throw Error('HTTP '+r.status+' '+(await r.text()).slice(0,200));return r.text();},
 raw:async(u:string)=>{const r=await fetch(u,{headers:{'User-Agent':'rankwiki-bot/1.0'}});const h:Record<string,string>={};r.headers.forEach((v,k)=>h[k]=v);return {status:r.status,headers:h,bytes:new Uint8Array(await r.arrayBuffer()),url:u};}};
const [src,tool,args]=process.argv.slice(2);
const p=RAW_PROVIDERS.find(x=>x.id===src)!;const t=p.tools.find(x=>x.name===tool)!;
const t0=Date.now();const r:any=await t.run(JSON.parse(args||'{}'),{http:http as any,env:k=>process.env[k]});
const rows=r.rows||r;if(!Array.isArray(rows)){console.log(src,tool,'object ms',Date.now()-t0);console.log(JSON.stringify(r).slice(0,900));}else{console.log(src,tool,'rows',rows.length,'ms',Date.now()-t0);console.log(JSON.stringify(rows.slice(0,2)).slice(0,600));if(process.env.FULL)(await import("fs")).writeFileSync(process.env.FULL,JSON.stringify(rows));}
