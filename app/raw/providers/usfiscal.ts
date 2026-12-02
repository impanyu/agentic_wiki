import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// US federal finance and internet infrastructure, studied 2026-12-02 (open APIs; live calls): Treasury Fiscal Data,
// USAspending, PeeringDB. Helpers are scoped inside each source.

export const fiscaldata:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const B='https://api.fiscaldata.treasury.gov';
return {id:'fiscaldata',name:'US Treasury Fiscal Data',description:'The US Treasury\'s fiscal data: national debt (to the penny), revenue and spending (Monthly Treasury Statement), interest rates and expense, exchange rates, savings bonds, gold reserve — 56 datasets, 180+ tables.',tools:[
 tool('tables','Tables whose dataset or table name matches words, with their endpoint and fields.',{query:opt(str('Words, e.g. "debt", "exchange rates".',100))},
  async(a,{http})=>{const d=await http.json(B+'/services/dtg/metadata/',{cacheMs:7*24*3600_000}) as any[];const w=(a.query||'').toLowerCase().split(/\s+/).filter(Boolean);const rows:Record<string,unknown>[]=[];
   for(const ds of d||[])for(const t of ds.apis||[]){const text=(ds.title+' '+t.table_name+' '+t.table_description).toLowerCase();if(!w.every((x:string)=>text.includes(x)))continue;
    rows.push({endpoint:t.endpoint_txt.replace('/services/api/fiscal_service',''),dataset:ds.title,table:t.table_name,frequency:t.update_frequency,from:t.earliest_date,to:t.latest_date,rows:t.row_count,row:t.row_definition,fields:(t.fields||[]).map((f:any)=>f.column_name+' ('+f.pretty_name+', '+f.data_type+')').join('; ')});}
   return {rows};}),
 tool('data','Rows of a table, newest first, with filters and chosen fields.',{endpoint:str('Endpoint from tables, e.g. "/v2/accounting/od/debt_to_penny".',120,/^\/v[12]\/[a-z0-9_\/]+$/),filter:opt(str('Filters "field:op:value" joined by commas (ops eq, gt, gte, lt, lte, in), e.g. "record_date:gte:2025-01-01".',300)),fields:opt(str('Fields, comma-separated.',500,/^[a-z0-9_,]+$/)),count:opt(int('How many (default 100, up to 10000).',1,10000))},
  async(a,{http})=>{const p=new URLSearchParams({sort:'-record_date','page[size]':String(a.count||100)});if(a.filter)p.set('filter',a.filter);if(a.fields)p.set('fields',a.fields);
   const r=await http.json(B+'/services/api/fiscal_service'+a.endpoint+'?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;
   const types=(r.meta?.dataTypes||{}) as Record<string,string>;const conv=(k:string,v:unknown)=>v==null||v==='null'?null:/CURRENCY|NUMBER|PERCENTAGE|INTEGER/.test(types[k]||'')?Number(v):v;
   return {source:'US Treasury Fiscal Data '+a.endpoint,columns:Object.entries(r.meta?.labels||{}).map(([name,label])=>({name,meaning:label,type:types[name]})),rows:(r.data||[]).map((x:Record<string,unknown>)=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,conv(k,v)])))};}),
]};
})();

export const usaspending:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const CATS=['awarding_agency','awarding_subagency','recipient','state_territory','country','naics','psc','cfda','federal_account'];
return {id:'usaspending',name:'USAspending',description:'Every US federal award (contracts, grants, loans, direct payments) since 2008: spending ranked by agency, recipient, state, country, industry (NAICS) or program.',tools:[
 tool('top','Federal award spending of a fiscal year grouped by a category, largest first.',{by:oneOf(CATS,'Group by.'),fiscalYear:int('Fiscal year (FY2026 = Oct 2025–Sep 2026).',2008,2100),awardType:opt(oneOf(['contracts','grants','loans','direct_payments','all'],'Award type (default all).')),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a)=>{const TYPES:Record<string,string[]>={contracts:['A','B','C','D'],grants:['02','03','04','05'],loans:['07','08'],direct_payments:['06','10']};
   const filters:Record<string,unknown>={time_period:[{start_date:(a.fiscalYear-1)+'-10-01',end_date:a.fiscalYear+'-09-30'}]};if(a.awardType&&a.awardType!=='all')filters.award_type_codes=TYPES[a.awardType];
   const d=await import('@/app/raw/dump');const rows:Record<string,unknown>[]=[];const want=a.count||100;
   for(let page=1;rows.length<want&&page<=10;page++){const r=await d.postJson('https://api.usaspending.gov/api/v2/search/spending_by_category/'+a.by+'/',{category:a.by,filters,limit:100,page}) as any;
    for(const x of r.results||[])rows.push({name:x.name,code:x.code,id:x.id??x.recipient_id??null,uei:x.uei??null,amountUsd:x.amount,outlaysUsd:x.total_outlays??null});if(!r.page_metadata?.hasNext)break;}
   return {source:'USAspending FY'+a.fiscalYear+' by '+a.by,rows:rows.slice(0,want)};}),
]};
})();

export const peeringdb:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'peeringdb',name:'PeeringDB',description:'The internet\'s interconnection database: 1,300+ internet exchanges, 5,000+ data centres and 30,000+ networks (ISPs, clouds, CDNs) with their sizes and locations.',tools:[
 tool('exchanges','Internet exchanges, optionally of a country, largest (most member networks) first.',{country:opt(str('ISO2.',2,/^[A-Z]{2}$/)),count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async(a,{http})=>{const r=await http.json('https://www.peeringdb.com/api/ix?depth=0'+(a.country?'&country='+a.country:''),{cacheMs:7*24*3600_000,timeoutMs:60_000}) as any;
   const rows=(r.data||[]).map((x:any)=>({id:x.id,name:x.name,longName:x.name_long,city:x.city,country:x.country,continent:x.region_continent,networks:x.net_count,facilities:x.fac_count,ipv6:x.proto_ipv6,website:x.website,status:x.status}));
   rows.sort((p:any,q:any)=>q.networks-p.networks);return {source:'PeeringDB exchanges',rows:rows.slice(0,a.count||100)};}),
 tool('facilities','Data centres (colocation facilities), optionally of a country, by connected networks.',{country:opt(str('ISO2.',2,/^[A-Z]{2}$/)),count:opt(int('How many (default 100, up to 6000).',1,6000))},
  async(a,{http})=>{const r=await http.json('https://www.peeringdb.com/api/fac?depth=0'+(a.country?'&country='+a.country:''),{cacheMs:7*24*3600_000,timeoutMs:60_000}) as any;
   const rows=(r.data||[]).map((x:any)=>({id:x.id,name:x.name,operator:x.org_name||null,city:x.city,country:x.country,networks:x.net_count,exchanges:x.ix_count,lat:x.latitude,lon:x.longitude,website:x.website}));
   rows.sort((p:any,q:any)=>(q.networks||0)-(p.networks||0));return {source:'PeeringDB facilities',rows:rows.slice(0,a.count||100)};}),
 tool('networks','Networks by name or AS number, or the networks present at most exchanges.',{query:opt(str('Words in the name.',80)),asn:opt(int('AS number.',1,4294967295)),type:opt(oneOf(['NSP','Content','Cable/DSL/ISP','Enterprise','Educational/Research','Non-Profit','Route Server','Network Services','Route Collector','Government'],'Network type.')),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const p=new URLSearchParams({depth:'0',limit:String(a.query||a.asn?a.count||100:5000)});if(a.query)p.set('name__contains',a.query);if(a.asn)p.set('asn',String(a.asn));if(a.type)p.set('info_type',a.type);
   const r=await http.json('https://www.peeringdb.com/api/net?'+p,{cacheMs:7*24*3600_000,timeoutMs:60_000}) as any;
   const rows=(r.data||[]).map((x:any)=>({id:x.id,name:x.name,asn:x.asn,type:x.info_type,scope:x.info_scope,traffic:x.info_traffic||null,prefixesV4:x.info_prefixes4,exchanges:x.ix_count,facilities:x.fac_count,policy:x.policy_general,website:x.website}));
   rows.sort((p:any,q:any)=>(q.exchanges||0)-(p.exchanges||0));return {source:'PeeringDB networks',rows:rows.slice(0,a.count||100)};}),
]};
})();
