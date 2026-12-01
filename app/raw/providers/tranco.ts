import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Tranco, studied 2026-12-01: a research-grade top-sites list (KU Leuven / TU Delft) combining five providers over 30
// days. tranco-list.eu: /api/lists/date/latest names today's list; the list is a CSV of rank,domain; /api/ranks/domain/<d>
// gives one domain's daily ranks.
export const tranco:ProviderDef=(()=>{
const {str,int,list,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'tranco',name:'Tranco',description:'Research top-sites list: the 1 million most popular registrable domains, ranked daily by combining Chrome UX Report, Cloudflare Radar, Farsight, Majestic and Umbrella over 30 days.',tools:[
 tool('top','The top domains of today\'s Tranco list, in rank order, optionally only those ending in a suffix (".de", ".edu").',
  {count:opt(int('How many (default 1,000, up to 1,000,000).',1,1000000)),suffix:opt(str('Keep only domains ending in this suffix, e.g. ".de".',40,/^\.?[a-z0-9.-]+$/))},
  async(a,{http})=>{
   const meta=await http.json('https://tranco-list.eu/api/lists/date/latest',{cacheMs:3600_000}) as {list_id:string;created_on:string};
   const d=await import('@/app/raw/dump');const path=await d.dumpFile('https://tranco-list.eu/download/'+meta.list_id+'/1000000',{maxAgeHours:48});
   const want=a.count||1000,suf=a.suffix?(a.suffix.startsWith('.')?a.suffix:'.'+a.suffix).toLowerCase():'';const rows:Record<string,unknown>[]=[];
   for await(const r of d.records(path,{columns:['rank','domain']})){if(suf&&!String(r.domain).endsWith(suf))continue;rows.push({rank:d.num(r.rank),domain:r.domain});if(rows.length>=want)break;}
   return {title:'Tranco top sites',source:'Tranco list '+meta.list_id+' ('+meta.created_on.slice(0,10)+')',listId:meta.list_id,rows};
  }),
 tool('rank','Today\'s Tranco rank of up to 5,000 domains (null when outside the top million), read from the same daily list.',{domains:list('Registrable domains, e.g. ["github.com","bbc.co.uk"].',5000,120)},
  async(a,{http})=>{
   const meta=await http.json('https://tranco-list.eu/api/lists/date/latest',{cacheMs:3600_000}) as {list_id:string;created_on:string};
   const d=await import('@/app/raw/dump');const path=await d.dumpFile('https://tranco-list.eu/download/'+meta.list_id+'/1000000',{maxAgeHours:48});
   const want=new Map((a.domains as string[]).map(x=>[x.toLowerCase().replace(/^www\./,''),null as number|null]));let left=want.size;
   for await(const r of d.records(path,{columns:['rank','domain']})){if(want.has(r.domain!)&&want.get(r.domain!)==null){want.set(r.domain!,d.num(r.rank));if(--left===0)break;}}
   return {source:'Tranco list '+meta.list_id,rows:[...want].map(([domain,rank])=>({domain,rank}))};
  }),
]};
})();
