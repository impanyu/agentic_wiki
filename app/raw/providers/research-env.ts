import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Research organisations, publishing, emissions, public tenders and crime, studied 2026-12-02 (open APIs; live calls):
// ROR, Crossref, Climate TRACE, TED (EU tenders), police.uk. Helpers are scoped inside each source.

export const ror:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'ror',name:'ROR (Research Organization Registry)',description:'The open registry of 120,000+ research organisations (universities, institutes, hospitals, companies, funders) with ROR id, type, country, city, founding year, website and Wikidata/GRID/ISNI ids.',tools:[
 tool('organizations','Organisations by name words, optionally type and country.',{query:opt(str('Name words.',120)),type:opt(oneOf(['education','healthcare','company','archive','nonprofit','government','facility','funder','other'],'Type.')),country:opt(str('Country (ISO2).',2,/^[A-Z]{2}$/)),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];const want=a.count||100;const f:string[]=['status:active'];if(a.type)f.push('types:'+a.type);if(a.country)f.push('country.country_code:'+a.country);
   for(let page=1;rows.length<want&&page<=50;page++){const p=new URLSearchParams({page:String(page),filter:f.join(',')});if(a.query)p.set('query',a.query);
    const r=await http.json('https://api.ror.org/v2/organizations?'+p,{cacheMs:7*24*3600_000}) as any;
    for(const x of r.items||[]){const loc=x.locations?.[0]?.geonames_details||{};const ext=(t:string)=>(x.external_ids||[]).find((e:any)=>e.type===t)?.preferred||(x.external_ids||[]).find((e:any)=>e.type===t)?.all?.[0]||null;
     rows.push({ror:x.id,name:(x.names||[]).find((n:any)=>(n.types||[]).includes('ror_display'))?.value,types:(x.types||[]).join(','),country:loc.country_code,city:loc.name,region:loc.country_subdivision_name||null,established:x.established??null,website:(x.links||[]).find((l:any)=>l.type==='website')?.value||null,wikidata:ext('wikidata'),grid:ext('grid')});}
    if((r.items||[]).length<20)break;}
   return {source:'ROR',rows:rows.slice(0,want)};}),
]};
})();

export const crossref:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'crossref',name:'Crossref',description:'The DOI registry of scholarly publishing: 170M+ works and 100,000+ journals with their publishers and article counts.',tools:[
 tool('journals','Journals by title words, with publisher, ISSN and DOI counts.',{query:str('Title words.',120),count:opt(int('How many (default 50, up to 1000).',1,1000))},
  async(a,{http})=>{const r=await http.json('https://api.crossref.org/journals?'+new URLSearchParams({query:a.query,rows:String(a.count||50)}),{cacheMs:7*24*3600_000,timeoutMs:60_000}) as any;
   return {total:r.message?.['total-results'],rows:(r.message?.items||[]).map((x:any)=>({title:x.title,publisher:x.publisher,issn:(x.ISSN||[]).join(','),totalDois:x.counts?.['total-dois'],currentDois:x.counts?.['current-dois'],subjects:(x.subjects||[]).map((s:any)=>s.name).join('; ')}))};}),
 tool('works_count','How many works match a query and filters (e.g. a publisher\'s articles in a year).',{query:opt(str('Words.',200)),filter:opt(str('Crossref filters, e.g. "from-pub-date:2025,until-pub-date:2025,type:journal-article".',300))},
  async(a,{http})=>{const p=new URLSearchParams({rows:'0'});if(a.query)p.set('query',a.query);if(a.filter)p.set('filter',a.filter);
   const r=await http.json('https://api.crossref.org/works?'+p,{cacheMs:7*24*3600_000,timeoutMs:60_000}) as any;return {rows:[{query:a.query||'',filter:a.filter||'',works:r.message?.['total-results']}]};}),
]};
})();

export const climatetrace:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://api.climatetrace.org/v6';
const SECTORS=['power','manufacturing','fossil-fuel-operations','transportation','buildings','agriculture','waste','mineral-extraction','forestry-and-land-use','fluorinated-gases'];
return {id:'climatetrace',name:'Climate TRACE',description:'Independent greenhouse-gas emissions inventory from satellites and AI: every country\'s emissions by year and sector, and 700M+ individual emitters (power plants, steel mills, oil fields, ships…) with owners.',tools:[
 tool('countries','Every country\'s emissions for a year (or a few countries), ranked.',{year:int('Year.',2015,2100),countries:opt(str('ISO3 codes, comma-separated (default all).',2000,/^[A-Z,]+$/)),sector:opt(A.oneOf(SECTORS,'Only this sector.'))},
  async(a,{http})=>{let list=a.countries;if(!list){const d=await http.json(API+'/definitions/countries',{cacheMs:30*24*3600_000}) as any[];list=(d||[]).map(c=>c.alpha3).join(',');}
   const p=new URLSearchParams({since:String(a.year),to:String(a.year),countries:list});if(a.sector)p.set('sectors',a.sector);
   const r=await http.json(API+'/country/emissions?'+p,{cacheMs:7*24*3600_000,timeoutMs:90_000}) as any[];
   const rows=(Array.isArray(r)?r:[]).filter(x=>x.country&&x.country!=='all').map(x=>({country:x.country,rank:x.rank,co2eTonnes100yr:x.emissions?.co2e_100yr,co2Tonnes:x.emissions?.co2,ch4Tonnes:x.emissions?.ch4,n2oTonnes:x.emissions?.n2o,year:a.year}));
   rows.sort((p,q)=>Number(q.co2eTonnes100yr||0)-Number(p.co2eTonnes100yr||0));return {source:'Climate TRACE '+a.year,rows};}),
 tool('emitters','The largest individual emitters (assets) of a sector, optionally in a country, for a year.',{sector:A.oneOf(SECTORS,'Sector.'),country:opt(str('ISO3.',3,/^[A-Z]{3}$/)),year:opt(int('Year (default the latest).',2015,2100)),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const p=new URLSearchParams({sectors:a.sector,limit:String(a.count||100)});if(a.country)p.set('countries',a.country);if(a.year)p.set('year',String(a.year));
   const r=await http.json(API+'/assets?'+p,{cacheMs:7*24*3600_000,timeoutMs:90_000}) as any;
   return {source:'Climate TRACE assets',rows:(r.assets||[]).map((x:any)=>{const e=(x.EmissionsSummary||[]).find((s:any)=>s.Gas==='co2e_100yr')||x.EmissionsSummary?.[0]||{};
    return {id:x.Id,name:x.Name,country:x.Country,sector:x.Sector,type:x.AssetType,owners:(x.Owners||[]).map((o:any)=>o.CompanyName).join('; '),co2eTonnes100yr:e.EmissionsQuantity??null,activity:e.Activity??null,activityUnit:e.ActivityUnits||null,capacity:e.Capacity??null,capacityUnit:e.CapacityUnits||null,lat:x.Centroid?.Geometry?.[1]??null,lon:x.Centroid?.Geometry?.[0]??null};})};}),
]};
})();

export const ted:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const pick=(m:any)=>m&&typeof m==='object'?(m.eng||m[Object.keys(m)[0]]):m;const first=(v:any)=>Array.isArray(v)?v[0]:v;
return {id:'ted',name:'TED (EU public tenders)',description:'Tenders Electronic Daily, the EU\'s official journal of public procurement: every above-threshold tender and award notice in the EU and EEA (~800,000 a year).',tools:[
 tool('notices','Notices matching an expert query (buyer country, dates, CPV code, words), newest first.',{query:str('TED expert query, e.g. "buyer-country=FRA AND publication-date>=20260101 AND classification-cpv=33*".',500),count:opt(int('How many (default 100, up to 250).',1,250))},
  async(a)=>{const d=await import('@/app/raw/dump');
   const r=await d.postJson('https://api.ted.europa.eu/v3/notices/search',{query:a.query+' SORT BY publication-date DESC',fields:['publication-number','notice-title','buyer-name','buyer-country','publication-date','notice-type','classification-cpv','total-value','total-value-cur','winner-name'],limit:a.count||100,page:1}) as any;
   return {total:r.totalNoticeCount,source:'TED',rows:(r.notices||[]).map((n:any)=>({notice:n['publication-number'],date:String(n['publication-date']||'').slice(0,10),type:n['notice-type'],title:pick(n['notice-title']),buyer:first(pick(n['buyer-name'])),country:first(n['buyer-country']),cpv:first(n['classification-cpv']),value:first(n['total-value'])??null,currency:first(n['total-value-cur'])??null,winner:first(pick(n['winner-name']))??null,url:'https://ted.europa.eu/en/notice/-/detail/'+n['publication-number']}))};}),
]};
})();

export const policeUk:ProviderDef=(()=>{
const {str,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'police_uk',name:'police.uk crime data',description:'Street-level crime and outcomes reported by every police force in England, Wales and Northern Ireland, by month and place.',tools:[
 tool('crimes','Crimes within a mile of a point in a month, counted by category (or listed).',{lat:A.num('Latitude.',49,61),lon:A.num('Longitude.',-9,2),month:opt(str('Month YYYY-MM (default the latest).',7,/^\d{4}-\d{2}$/)),list:opt(A.bool('List each crime instead of counting by category.'))},
  async(a,{http})=>{const r=await http.json('https://data.police.uk/api/crimes-street/all-crime?'+new URLSearchParams({lat:String(a.lat),lng:String(a.lon),...(a.month?{date:a.month}:{})}),{cacheMs:7*24*3600_000,timeoutMs:60_000}) as any[];
   if(a.list)return {source:'police.uk',rows:(r||[]).map(c=>({id:c.id,category:c.category,month:c.month,street:c.location?.street?.name,lat:Number(c.location?.latitude),lon:Number(c.location?.longitude),outcome:c.outcome_status?.category||null}))};
   const n=new Map<string,number>();for(const c of r||[])n.set(c.category,(n.get(c.category)||0)+1);
   return {source:'police.uk',rows:[...n].sort((p,q)=>q[1]-p[1]).map(([category,crimes])=>({category,crimes,month:r?.[0]?.month||a.month||null}))};}),
 tool('forces','The police forces with their ids.',{},
  async(_a,{http})=>({rows:(await http.json('https://data.police.uk/api/forces',{cacheMs:30*24*3600_000}) as any[]).map(f=>({id:f.id,name:f.name}))})),
]};
})();
