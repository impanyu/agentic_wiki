import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// FDIC BankFind, studied 2026-12-01: api.fdic.gov/banks (no key). institutions: filters in Elasticsearch syntax
// (ACTIVE:1 AND STALP:NE), sort_by, fields, up to 10,000 a page. Money fields are in THOUSANDS of US dollars.
export const fdic:ProviderDef=(()=>{
const {str,int,list,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const DEFAULT=['NAME','CERT','CITY','STALP','ASSET','DEP','NETINC','OFFICES','ESTYMD','WEBADDR','REPDTE','BKCLASS','HCTMULT'];
return {id:'fdic',name:'FDIC BankFind',description:'Every FDIC-insured US bank and savings institution (~4,200 active, 27,000 historic): total assets, deposits, net income, offices, founding date, location; quarterly.',tools:[
 tool('institutions','Banks filtered and sorted at the source (default active banks by total assets). Money in US dollars (converted from the FDIC\'s thousands).',
  {state:opt(str('Two-letter state.',2,/^[A-Za-z]{2}$/)),includeInactive:opt(A.bool('Include closed and merged banks.')),filter:opt(str('Extra FDIC filter, e.g. "BKCLASS:N".',200)),
   fields:opt(list('Fields (default '+DEFAULT.join(', ')+').',40,20)),sort:opt(str('Sort field, descending (default ASSET).',20,/^[A-Z0-9_]+$/)),count:opt(int('How many (default 500, up to 30,000).',1,30000))},
  async(a,{http})=>{
   const f:string[]=[];if(!a.includeInactive)f.push('ACTIVE:1');if(a.state)f.push('STALP:'+a.state.toUpperCase());if(a.filter)f.push('('+a.filter+')');
   const fields=a.fields||DEFAULT;const want=a.count||500;const rows:Record<string,unknown>[]=[];
   for(let off=0;rows.length<want;off+=10000){
    const p=new URLSearchParams({fields:fields.join(','),sort_by:a.sort||'ASSET',sort_order:'DESC',limit:String(Math.min(10000,want-rows.length)),offset:String(off)});if(f.length)p.set('filters',f.join(' AND '));
    const r=await http.json('https://api.fdic.gov/banks/institutions?'+p,{cacheMs:24*3600_000}) as {data:{data:Record<string,unknown>}[];totals:{count:number}};
    for(const x of r.data||[]){const d={...x.data};delete d.ID;for(const k of ['ASSET','DEP','NETINC','EQ','LNLSNET'])if(typeof d[k]==='number')d[k]=(d[k] as number)*1000;rows.push(d);}
    if(!r.data?.length||off+10000>=r.totals.count)break;
   }
   return {title:'FDIC institutions',source:'FDIC BankFind API',rows:rows.slice(0,want)};
  }),
]};
})();
