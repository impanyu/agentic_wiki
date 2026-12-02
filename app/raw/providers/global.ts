import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Global compilations, studied 2026-12-02 (open, no key; live calls): Our World in Data's charts, UN Comtrade's public
// preview API, the IMF DataMapper. Helpers are scoped inside each source.

// Our World in Data: ~12,800 charts (grapher), each a table of entities × years with full metadata (unit, source).
export const owid:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const G='https://ourworldindata.org/grapher/';
return {id:'owid',name:'Our World in Data',description:'Our World in Data charts: ~12,800 indicators by country and year (health, population, energy, emissions, economy, education, food, technology), each with its unit and original sources.',tools:[
 tool('charts','Charts whose name (slug) contains all the words.',{query:str('Words, e.g. "co2 per capita", "life expectancy".',120)},
  async(a,{http})=>{if(!http.text)throw Error('text transport unavailable');const x=await http.text('https://ourworldindata.org/sitemap.xml',{cacheMs:7*24*3600_000,timeoutMs:90_000});
   const slugs=[...new Set([...x.matchAll(/https:\/\/ourworldindata\.org\/grapher\/([a-z0-9-]+)/g)].map(m=>m[1]))];const w=a.query.toLowerCase().split(/[\s-]+/).filter(Boolean);
   return {total:slugs.length,rows:slugs.filter(s=>w.every((t:string)=>s.includes(t))).sort((p,q)=>p.length-q.length).slice(0,100).map(s=>({chart:s,url:G+s}))};}),
 tool('chart','A chart\'s data (one row per entity and year) with each column\'s unit, description and sources.',
  {chart:str('Chart slug from charts, e.g. "life-expectancy".',150,/^[a-z0-9-]+$/),entities:opt(str('Only these entities (names or ISO3 codes), comma-separated.',2000)),fromYear:opt(int('From year.',-10000,2100)),toYear:opt(int('To year.',-10000,2100)),latest:opt(A.bool('Only each entity\'s latest year.'))},
  async(a,{http})=>{if(!http.text)throw Error('text transport unavailable');
   const meta=await http.json(G+a.chart+'.metadata.json?v=1',{cacheMs:7*24*3600_000}) as any;
   const csv=await http.text(G+a.chart+'.csv?v=1&csvType=full&useColumnShortNames=true',{cacheMs:24*3600_000,timeoutMs:120_000});
   const f=await import('@/app/raw/formats');let rows=f.csvRows(csv).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,k==='entity'||k==='code'?v:f.numOrText(v)]))) as Record<string,unknown>[];
   const want=new Set((a.entities||'').split(',').map((s:string)=>s.trim().toLowerCase()).filter(Boolean));
   if(want.size)rows=rows.filter(r=>want.has(String(r.entity).toLowerCase())||want.has(String(r.code).toLowerCase()));
   if(a.fromYear!=null)rows=rows.filter(r=>Number(r.year??r.day)>=a.fromYear!);if(a.toYear!=null)rows=rows.filter(r=>Number(r.year??r.day)<=a.toYear!);
   if(a.latest){const last=new Map<string,Record<string,unknown>>();for(const r of rows){const k=String(r.entity);const p=last.get(k);if(!p||String(r.year??r.day)>String(p.year??p.day))last.set(k,r);}rows=[...last.values()];}
   const columns=Object.values(meta.columns||{}).map((c:any)=>({name:c.shortName,title:c.titleShort,unit:c.unit,shortUnit:c.shortUnit,description:c.descriptionShort,sources:c.citationShort,timespan:c.timespan,lastUpdated:c.lastUpdated}));
   return {title:meta.chart?.title||a.chart,source:'Our World in Data ('+(meta.chart?.citation||'')+')',columns,rows};}),
]};
})();

// UN Comtrade public preview API (no key): official merchandise trade by reporter, partner, commodity and year/month.
export const comtrade:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const REF='https://comtradeapi.un.org/files/v1/app/reference/';
return {id:'comtrade',name:'UN Comtrade',description:'Official international merchandise trade statistics reported by ~200 countries to the UN: exports and imports by partner and HS commodity, yearly and monthly.',tools:[
 tool('codes','Reporter/partner country codes or HS commodity codes, filtered by words.',{list:oneOf(['reporters','partners','hs'],'Which list.'),query:opt(str('Words or a code prefix.',100))},
  async(a,{http})=>{const file=a.list==='reporters'?'Reporters.json':a.list==='partners'?'partnerAreas.json':'HS.json';const r=await http.json(REF+file,{cacheMs:30*24*3600_000,timeoutMs:90_000}) as any;
   const q=(a.query||'').toLowerCase();return {rows:(r.results||[]).filter((x:any)=>!q||String(x.text).toLowerCase().includes(q)||String(x.id).startsWith(q)).slice(0,300).map((x:any)=>({code:x.id,text:x.text,iso3:x.reporterCodeIsoAlpha3||x.PartnerCodeIsoAlpha3||null}))};}),
 tool('trade','Trade values for a reporter (and partners, commodities, periods); at most 500 rows a call.',
  {reporter:str('Reporter code(s), M49 numeric, comma-separated (842 USA, 156 China, 276 Germany).',100,/^[0-9,]+$/),period:str('Year(s) (2023) or months (202306), comma-separated.',100,/^[0-9,]+$/),
   flow:oneOf(['X','M','RX','RM'],'X exports, M imports, RX re-exports, RM re-imports.'),partner:opt(str('Partner code(s); 0 = World (default).',200,/^[0-9,]+$/)),
   commodity:opt(str('HS code(s): TOTAL, chapters (2 digits), headings (4), subheadings (6); comma-separated; default TOTAL.',400,/^[A-Z0-9,]+$/)),frequency:opt(oneOf(['A','M'],'A annual (default) or M monthly.'))},
  async(a,{http})=>{const p=new URLSearchParams({reporterCode:a.reporter,period:a.period,flowCode:a.flow,partnerCode:a.partner||'0',cmdCode:a.commodity||'TOTAL',includeDesc:'true'});
   const r=await http.json('https://comtradeapi.un.org/public/v1/preview/C/'+(a.frequency||'A')+'/HS?'+p,{cacheMs:24*3600_000,timeoutMs:90_000}) as any;
   if(r.error)throw Error('Comtrade: '+r.error);
   return {source:'UN Comtrade (public preview)',rows:(r.data||[]).map((x:any)=>({period:x.period,reporter:x.reporterDesc||x.reporterCode,reporterIso:x.reporterISO,partner:x.partnerDesc||x.partnerCode,partnerIso:x.partnerISO,flow:x.flowDesc||x.flowCode,commodity:x.cmdCode,commodityName:x.cmdDesc,valueUsd:x.primaryValue,netWeightKg:x.netWgt,quantity:x.qty,quantityUnit:x.qtyUnitAbbr}))};}),
]};
})();

// IMF DataMapper: the World Economic Outlook and other IMF datasets as simple country × year series (with projections).
export const imfDatamapper:ProviderDef=(()=>{
const {str,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://www.imf.org/external/datamapper/api/v1';
return {id:'imf_datamapper',name:'IMF DataMapper',description:'IMF World Economic Outlook and fiscal, external and financial indicators by country and year, including the IMF\'s projections.',tools:[
 tool('indicators','Indicators whose label or description matches words.',{query:opt(str('Words.',120))},
  async(a,{http})=>{const r=await http.json(API+'/indicators',{cacheMs:7*24*3600_000}) as any;const w=(a.query||'').toLowerCase().split(/\s+/).filter(Boolean);
   return {rows:Object.entries(r.indicators||{}).filter(([id,x]:[string,any])=>w.every((t:string)=>(id+' '+x.label+' '+x.description).toLowerCase().includes(t))).map(([id,x]:[string,any])=>({id,label:x.label,unit:x.unit,dataset:x.dataset,source:x.source,description:String(x.description||'').slice(0,300)}))};}),
 tool('values','An indicator\'s values for every country (or given ones), one row per country and year.',{indicator:str('Indicator id (NGDP_RPCH, PCPIPCH, LUR, NGDPDPC…).',40,/^[A-Za-z0-9_]+$/),countries:opt(str('ISO3 codes, comma-separated.',1000,/^[A-Z0-9,]+$/)),years:opt(str('Years, comma-separated.',200,/^[0-9,]+$/))},
  // The API answers the whole indicator whatever the path asks: countries and years are filtered here.
  async(a,{http})=>{const r=await http.json(API+'/'+a.indicator,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;const v=r.values?.[a.indicator]||{};const rows:Record<string,unknown>[]=[];
   const cs=new Set((a.countries||'').split(',').filter(Boolean)),ys=new Set((a.years||'').split(',').filter(Boolean));
   for(const [c,byYear] of Object.entries(v as Record<string,Record<string,number>>)){if(cs.size&&!cs.has(c))continue;for(const [y,val] of Object.entries(byYear))if(!ys.size||ys.has(y))rows.push({country:c,year:Number(y),value:val});}
   return {source:'IMF DataMapper '+a.indicator,rows};}),
]};
})();
