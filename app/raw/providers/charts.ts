import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Rankings and charts published by third parties, studied 2026-12-01 (live calls): Kworb (Spotify and YouTube chart
// totals compiled from the platforms' public charts), Forbes lists (the JSON behind forbes.com list pages), Numbeo indices,
// TIOBE index, CTBUH Skyscraper Center, UNEP-WCMC World Database on Protected Areas (ArcGIS service), and product
// databases that publish their data files (The Knife Index, Flashlight Hero, MultiToolDB). Used best effort.

export const kworb:ProviderDef=(()=>{
const {str,oneOf,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const PAGES:Record<string,string>={spotify_song_totals:'spotify/country/global_daily_totals.html',spotify_listeners:'spotify/listeners.html',spotify_artists:'spotify/artists.html',youtube_videos:'youtube/topvideos.html',youtube_artists:'youtube/archive.html'};
const kwTable=async(http:any,path:string)=>{const h=await import('@/app/data-tools/html');const url='https://kworb.net/'+path;const html=await http.text(url,{cacheMs:12*3600_000,timeoutMs:60_000});
 const t=(h.extractTables(html,{baseUrl:url}) as {rows:Record<string,unknown>[]}[]).sort((a,b)=>b.rows.length-a.rows.length)[0];return {url,rows:t?.rows||[]};};
return {id:'kworb',name:'Kworb',description:'Music streaming charts compiled by Kworb: all-time Spotify stream totals of songs, artists by monthly listeners and total streams, YouTube\'s most viewed music videos, and every country\'s Spotify daily and weekly charts.',tools:[
 tool('chart','A global Kworb table: spotify_song_totals (songs by total global streams), spotify_listeners (artists by monthly listeners), spotify_artists (artists by total streams), youtube_videos (most viewed music videos).',
  {chart:oneOf(Object.keys(PAGES),'Table.'),count:opt(int('How many (default 1,000).',1,10000))},
  async(a,{http})=>{const t=await kwTable(http,PAGES[a.chart]);return {title:'Kworb '+a.chart,source:'Kworb '+t.url,rows:t.rows.slice(0,a.count||1000)};}),
 tool('country_chart','A country\'s current Spotify chart (daily or weekly) with streams and totals.',{country:str('ISO2 code in lower case or "global", e.g. "pl".',6,/^[a-z]{2}$|^global$/),period:oneOf(['daily','weekly'],'Period.')},
  async(a,{http})=>{const t=await kwTable(http,'spotify/country/'+a.country+'_'+a.period+'.html');return {title:'Kworb Spotify '+a.country+' '+a.period,source:'Kworb '+t.url,rows:t.rows};}),
]};
})();

export const forbes:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'forbes',name:'Forbes lists',description:'Forbes rankings: Global 2000 companies (revenue, profits, assets, market value), billionaires (net worth), Forbes 400, largest private companies, best employers, and other yearly lists.',tools:[
 tool('list','One Forbes list for a year, in rank order. kind "org" for companies (global2000, americas-top-private-companies, worlds-best-employers), "person" for people (billionaires, forbes400).',
  {kind:oneOf(['org','person'],'Companies or people.'),list:str('List id, e.g. "global2000", "billionaires".',60,/^[a-z0-9-]+$/),year:int('Year.',1990,2100),count:opt(int('How many (default 2,000).',1,5000))},
  async(a,{http})=>{const r=await http.json('https://www.forbes.com/forbesapi/'+a.kind+'/'+a.list+'/'+a.year+'/position/true.json?limit='+(a.count||2000),{cacheMs:7*24*3600_000,timeoutMs:60_000}) as any;
   const items=a.kind==='org'?r?.organizationList?.organizationsLists:r?.personList?.personsLists;
   const rows=(items||[]).map((o:any)=>a.kind==='org'?{rank:Number(o.rank)||o.position,name:o.organizationName,country:o.country,state:o.state||null,city:o.city||null,industry:o.industry,revenueMusd:o.revenue,profitsMusd:o.profits,assetsMusd:o.assets,marketValueMusd:o.marketValue,employees:o.employees??null,ceo:o.ceoName||null,founded:o.yearFounded||null,website:o.webSite||null}
    :{rank:Number(o.rank)||o.position,name:o.personName,netWorthMusd:o.finalWorth,age:o.age??null,country:o.countryOfCitizenship||o.country,source:o.source,industry:(o.industries||[])[0]||o.category,selfMade:o.selfMade,gender:o.gender,birthDate:o.birthDate?new Date(o.birthDate).toISOString().slice(0,10):null});
   return {title:'Forbes '+a.list+' '+a.year,source:'Forbes '+a.list+' '+a.year,rows};}),
]};
})();

export const numbeo:ProviderDef=(()=>{
const {int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const IDX:Record<string,string>={cost_of_living:'cost-of-living',quality_of_life:'quality-of-life',crime:'crime',health_care:'health-care',pollution:'pollution',property_prices:'property-investment',traffic:'traffic'};
return {id:'numbeo',name:'Numbeo',description:'Numbeo crowd-sourced indices by country or city: cost of living, quality of life, crime, health care, pollution, property prices, traffic.',tools:[
 tool('rankings','An index ranking of countries or cities, current or for a year (Numbeo publishes "2025", "2025-mid").',{index:oneOf(Object.keys(IDX),'Index.'),by:oneOf(['country','city'],'Countries or cities.'),year:opt(int('Year (default current).',2009,2100))},
  async(a,{http})=>{const h=await import('@/app/data-tools/html');const url='https://www.numbeo.com/'+IDX[a.index]+'/'+(a.by==='country'?'rankings_by_country.jsp':'rankings.jsp')+(a.year?'?title='+a.year:'');
   const html=await http.text!(url,{cacheMs:7*24*3600_000});const t=(h.extractTables(html,{baseUrl:url}) as {rows:Record<string,unknown>[]}[]).sort((x,y)=>y.rows.length-x.rows.length)[0];
   return {title:'Numbeo '+a.index+' by '+a.by+(a.year?' '+a.year:''),source:'Numbeo '+url,rows:(t?.rows||[]).map((r,i)=>{const o:Record<string,unknown>={rank:i+1};for(const [k,v] of Object.entries(r))if(k!=='Rank')o[k]=v;return o;})};}),
]};
})();

export const tiobe:ProviderDef=(()=>{
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'tiobe',name:'TIOBE index',description:'The TIOBE programming community index: the 50 most popular programming languages this month, by share of search engine results.',tools:[
 tool('index','This month\'s TIOBE index (positions 1–50, ratings in %).',{},
  async(_a,{http})=>{const h=await import('@/app/data-tools/html');const url='https://www.tiobe.com/tiobe-index/';const html=await http.text!(url,{cacheMs:24*3600_000});
   const rows:Record<string,unknown>[]=[];for(const t of h.extractTables(html,{baseUrl:url}) as {rows:Record<string,unknown>[]}[])for(const r of t.rows){const lang=r['Programming Language']||r['Programming Language (2)'];const pos=r['Position']??r['Dec 2026']??Object.values(r)[0];
    const rating=Object.entries(r).find(([k])=>/^Ratings?$/.test(k))?.[1];if(lang&&rating!=null)rows.push({position:Number(pos)||null,language:String(lang).replace(/ page$/,''),ratingPct:typeof rating==='number'?rating:parseFloat(String(rating)),change:r['Change']??null});}
   return {source:'TIOBE index',rows:rows.sort((x:any,y:any)=>(x.position??99)-(y.position??99))};}),
]};
})();

export const skyscrapers:ProviderDef=(()=>{
const {int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'skyscrapers',name:'CTBUH Skyscraper Center',description:'The Council on Tall Buildings and Urban Habitat\'s list of the world\'s 100 tallest completed buildings: height, floors, completion year, city, function.',tools:[
 tool('tallest','The 100 tallest completed buildings in the world.',{count:opt(int('How many (default 100).',1,100))},
  async(a,{http})=>{const h=await import('@/app/data-tools/html');const url='https://www.skyscrapercenter.com/buildings';const html=await http.text!(url,{cacheMs:7*24*3600_000});
   const t=(h.extractTables(html,{baseUrl:url}) as {rows:Record<string,unknown>[]}[]).sort((x,y)=>y.rows.length-x.rows.length)[0];
   // Column headers carry long help texts: keep each header's first words.
   const rows=(t?.rows||[]).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k.split(/ (?=[A-Z][a-z]+ [a-z])/)[0].replace(/\s+[A-Z].*$/,'').trim()||k,v])));
   return {source:'CTBUH Skyscraper Center',rows:rows.slice(0,a.count||100)};}),
]};
})();

export const wdpa:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const LAYER='https://data-gis.unep-wcmc.org/server/rest/services/ProtectedSites/The_World_Database_of_Protected_Areas/FeatureServer/1/query';
return {id:'wdpa',name:'World Database on Protected Areas',description:'Every protected area in the world (UNEP-WCMC and IUCN, ~300,000): designation, IUCN category, reported and GIS area (km²), status year, governance, country.',tools:[
 tool('areas','Protected areas filtered at the source, largest first: by country (ISO3), IUCN category, designation or minimum area.',
  {country:opt(str('ISO3 code.',3,/^[A-Za-z]{3}$/)),iucn:opt(str('IUCN category: Ia, Ib, II, III, IV, V, VI.',4,/^(Ia|Ib|II|III|IV|V|VI)$/)),designation:opt(str('English designation, e.g. "National Park".',80)),
   minAreaKm2:opt(int('GIS area at least (km²).',0,10000000)),count:opt(int('How many (default 1,000, up to 20,000).',1,20000))},
  async(a,{http})=>{const w:string[]=[];
   if(a.country)w.push(`iso3 like '%${a.country.toUpperCase()}%'`);if(a.iucn)w.push(`iucn_cat='${a.iucn}'`);if(a.designation)w.push(`desig_eng='${a.designation.replace(/'/g,"''")}'`);if(a.minAreaKm2)w.push('gis_area>='+a.minAreaKm2);
   const want=a.count||1000;const rows:Record<string,unknown>[]=[];
   for(let off=0;rows.length<want;off+=2000){const p=new URLSearchParams({where:w.join(' and ')||'1=1',outFields:'site_id,name_eng,name,desig_eng,iucn_cat,rep_area,gis_area,rep_m_area,status,status_yr,gov_type,own_type,mang_auth,iso3,realm',orderByFields:'gis_area DESC',resultOffset:String(off),resultRecordCount:String(Math.min(2000,want-rows.length)),returnGeometry:'false',f:'json'});
    const r=await http.json(LAYER+'?'+p,{cacheMs:7*24*3600_000,timeoutMs:90_000}) as {features?:{attributes:Record<string,unknown>}[];error?:{message:string}};
    if(r.error)throw Error('WDPA: '+r.error.message);const f=r.features||[];rows.push(...f.map(x=>x.attributes));if(f.length<2000)break;}
   return {title:'WDPA protected areas',source:'UNEP-WCMC/IUCN WDPA (FeatureServer)',rows};}),
]};
})();

export const productData:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const FILES:Record<string,{url:string;kind:'csv'|'json';what:string}>={
 knives:{url:'https://theknifeindex.com/data/knives.csv',kind:'csv',what:'The Knife Index: kitchen and pocket knives across shops and markets — brand, type, blade length, steel, layers, handle, price, list price, survey date'},
 flashlights:{url:'https://flashlighthero.com/data/lights.json',kind:'json',what:'Flashlight Hero: flashlights — brand, model, form, size, weight, battery, max lumens, throw, candela, price'},
 multitools:{url:'https://www.multitooldb.com/data/multitools.csv',kind:'csv',what:'MultiToolDB: multitools — brand, family, weight, size, tool count, blade steel and length, locks, pliers, MSRP, release year, country of manufacture'},
};
return {id:'product_data',name:'Product databases (published data files)',description:Object.values(FILES).map(f=>f.what).join('; ')+'.',tools:[
 tool('items','Rows of a product database, filtered by brand and words, ordered by a numeric column.',{database:oneOf(Object.keys(FILES),'Database.'),brand:opt(str('Brand (exact, case-insensitive).',60)),query:opt(str('Words in any field.',80)),
   sort:opt(str('Numeric column to sort by, descending (e.g. max_lumens, price, weight_g).',40,/^[a-z_]+$/)),count:opt(int('How many (default 1,000, up to 100,000).',1,100000))},
  async(a,{http})=>{const f=FILES[a.database];const d=await import('@/app/raw/dump');let all:Record<string,unknown>[]=[];
   if(f.kind==='json'){const j=await http.json(f.url,{cacheMs:24*3600_000}) as any;all=j.lights||j.items||j;}
   else{const p=await d.dumpFile(f.url,{maxAgeHours:24});for await(const r of d.records(p))all.push(Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v!=null&&/^-?\d+(\.\d+)?$/.test(v)&&!/id|upc|url/.test(k)?Number(v):v])));}
   const w=(a.query||'').toLowerCase();let rows=all.filter(r=>(!a.brand||String(r.brand||'').toLowerCase()===a.brand.toLowerCase())&&(!w||JSON.stringify(r).toLowerCase().includes(w)));
   if(a.sort)rows=rows.slice().sort((x,y)=>(Number(y[a.sort])||-Infinity)-(Number(x[a.sort])||-Infinity));
   return {title:a.database,source:f.what.split(':')[0]+' ('+f.url+')',rows:rows.slice(0,a.count||1000)};}),
]};
})();
