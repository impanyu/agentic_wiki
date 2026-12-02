import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Housing prices and aircraft, studied 2026-12-02 (open files and endpoints; live calls): Zillow Home Value Index,
// the UK House Price Index (HM Land Registry linked data), the OpenSky aircraft database. Helpers scoped inside each.

export const zillow:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const FILE:Record<string,string>={metro:'Metro',state:'State',city:'City',county:'County'};
return {id:'zillow',name:'Zillow Home Value Index',description:'Zillow\'s typical home value (ZHVI, all homes, mid-tier, seasonally adjusted) by US metro, state, county and city, monthly since 2000.',tools:[
 tool('values','Typical home values of every metro/state/county/city for the latest months, largest markets first.',{level:oneOf(Object.keys(FILE),'Geography.'),state:opt(str('Only this state (two letters).',2,/^[A-Z]{2}$/)),months:opt(int('Latest N months (default 1, up to 300).',1,300)),count:opt(int('How many places (default 300, up to 30000).',1,30000))},
  async a=>{const d=await import('@/app/raw/dump');const path=await d.dumpFile('https://files.zillowstatic.com/research/public_csvs/zhvi/'+FILE[a.level]+'_zhvi_uc_sfrcondo_tier_0.33_0.67_sm_sa_month.csv',{maxAgeHours:7*24,maxMB:200});
   const rows:Record<string,unknown>[]=[];let places=0;const want=a.count||300;
   for await(const r of d.records(path)){if(a.state&&a.level!=='state'&&(r.State||r.StateName)!==a.state)continue;
    const months=Object.keys(r).filter(k=>/^\d{4}-\d{2}-\d{2}$/.test(k)).slice(-(a.months||1));
    for(const m of months){const v=d.num(r[m]);if(v!=null)rows.push({place:r.RegionName,type:r.RegionType,state:r.State||r.StateName||null,metro:r.Metro||null,sizeRank:d.num(r.SizeRank),month:m.slice(0,7),typicalValueUsd:Math.round(v)});}
    if(++places>=want)break;}
   return {source:'Zillow Home Value Index (ZHVI), '+FILE[a.level],rows};}),
]};
})();

export const ukhpi:ProviderDef=(()=>{
const {str,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'ukhpi',name:'UK House Price Index',description:'The official UK House Price Index (HM Land Registry, ONS and the devolved statistics offices): average price and annual change for every UK country, region, county and local authority, monthly since 1995.',tools:[
 tool('regions','Average house price of every region and local authority for a month, highest first (optionally only names containing words).',{month:str('Month YYYY-MM.',7,/^\d{4}-\d{2}$/),name:opt(str('Words in the region name.',80))},
  async a=>{const filter=a.name?' FILTER(CONTAINS(LCASE(STR(?region)), "'+a.name.toLowerCase().replace(/["\\]/g,'')+'"))':'';
   const q=`PREFIX ukhpi: <http://landregistry.data.gov.uk/def/ukhpi/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>
SELECT ?region ?reg ?avg ?change ?sales WHERE { ?r ukhpi:refRegion ?reg ; ukhpi:refMonth "${a.month}"^^xsd:gYearMonth ; ukhpi:averagePrice ?avg . OPTIONAL { ?r ukhpi:percentageAnnualChange ?change } OPTIONAL { ?r ukhpi:salesVolume ?sales }
 ?reg rdfs:label ?region . FILTER(langMatches(lang(?region),"en"))${filter} } ORDER BY DESC(?avg) LIMIT 2000`;
   const res=await fetch('https://landregistry.data.gov.uk/landregistry/query',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/sparql-results+json','User-Agent':'rankwiki-bot/1.0 (+https://rankwiki.aisoup.net)'},body:new URLSearchParams({query:q}),signal:AbortSignal.timeout(120_000)});
   if(!res.ok)throw Error('Land Registry answered HTTP '+res.status);const j=await res.json() as any;
   return {source:'UK House Price Index '+a.month,rows:(j.results?.bindings||[]).map((b:any)=>({region:b.region.value,regionUri:b.reg.value,month:a.month,averagePriceGbp:Number(b.avg.value),annualChangePct:b.change?Number(b.change.value):null,salesVolume:b.sales?Number(b.sales.value):null}))};}),
]};
})();

export const openskyAircraft:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const URL='https://s3.opensky-network.org/data-samples/metadata/aircraft-database-complete-2025-08.csv';
// The file quotes text with single quotes.
const split=(line:string)=>{const out:string[]=[];let cur='',q=false;for(let i=0;i<line.length;i++){const c=line[i];if(q){if(c==="'"){if(line[i+1]==="'"){cur+="'";i++;}else q=false;}else cur+=c;}else if(c==="'"&&cur==='')q=true;else if(c===','){out.push(cur);cur='';}else cur+=c;}out.push(cur);return out;};
return {id:'opensky_aircraft',name:'OpenSky aircraft database',description:'OpenSky Network\'s database of ~600,000 aircraft seen by ADS-B receivers: registration, type, manufacturer, model, operator, owner, build year — fleets of airlines and counts by type.',tools:[
 tool('fleets','Aircraft counted by operator, type or manufacturer (largest first), optionally of one country or manufacturer.',{by:oneOf(['operator','typecode','manufacturer','model'],'Count by.'),country:opt(str('Registration country as written (e.g. "United States").',60)),manufacturer:opt(str('Manufacturer contains (e.g. "Boeing").',60)),count:opt(int('How many groups (default 100, up to 5000).',1,5000))},
  async a=>{const d=await import('@/app/raw/dump');const {createReadStream}=await import('node:fs');const {createInterface}=await import('node:readline');
   const path=await d.dumpFile(URL,{maxAgeHours:30*24,maxMB:400});const lines=createInterface({input:createReadStream(path),crlfDelay:Infinity});
   let head:string[]|null=null;const n=new Map<string,number>();const col:Record<string,string>={operator:'operator',typecode:'typecode',manufacturer:'manufacturerName',model:'model'};
   for await(const line of lines){const f=split(line);if(!head){head=f;continue;}const r:Record<string,string>={};head.forEach((h,i)=>r[h]=f[i]||'');
    if(a.country&&r.country!==a.country)continue;if(a.manufacturer&&!r.manufacturerName.toLowerCase().includes(a.manufacturer.toLowerCase()))continue;
    const k=r[col[a.by]].trim();if(!k)continue;n.set(k,(n.get(k)||0)+1);}
   return {source:'OpenSky aircraft database (2025-08)',rows:[...n].sort((p,q)=>q[1]-p[1]).slice(0,a.count||100).map(([k,v])=>({[a.by]:k,aircraft:v}))};}),
 tool('aircraft','Aircraft of an operator, type or registration.',{operator:opt(str('Operator contains (e.g. "Delta").',80)),typecode:opt(str('ICAO type code (B738, A320…).',4,/^[A-Z0-9]+$/)),registration:opt(str('Registration (N12345).',12)),count:opt(int('How many (default 500, up to 10000).',1,10000))},
  async a=>{if(!a.operator&&!a.typecode&&!a.registration)throw Error('Give an operator, type code or registration.');const d=await import('@/app/raw/dump');const {createReadStream}=await import('node:fs');const {createInterface}=await import('node:readline');
   const path=await d.dumpFile(URL,{maxAgeHours:30*24,maxMB:400});const lines=createInterface({input:createReadStream(path),crlfDelay:Infinity});let head:string[]|null=null;const rows:Record<string,unknown>[]=[];const want=a.count||500;
   for await(const line of lines){const f=split(line);if(!head){head=f;continue;}const r:Record<string,string>={};head.forEach((h,i)=>r[h]=f[i]||'');
    if(a.operator&&!r.operator.toLowerCase().includes(a.operator.toLowerCase()))continue;if(a.typecode&&r.typecode!==a.typecode)continue;if(a.registration&&r.registration!==a.registration)continue;
    rows.push({icao24:r.icao24,registration:r.registration,typecode:r.typecode,manufacturer:r.manufacturerName,model:r.model,operator:r.operator,owner:r.owner,country:r.country,built:r.built||null,firstFlight:r.firstFlightDate||null,engines:r.engines});if(rows.length>=want)break;}
   return {source:'OpenSky aircraft database (2025-08)',rows};}),
]};
})();
