import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Electricity and agriculture, studied 2026-12-02 (open bulk files; live calls): Ember yearly electricity data, USDA
// PSD (Production, Supply and Distribution), FAOSTAT crops and livestock production, EPA GHGRP facility emissions. Helpers scoped inside each.

export const ember:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const URL='https://files.ember-energy.org/public-downloads/generation/outputs/release_generation_yearly_global.csv';
const SOURCES=['Total generation','Demand','Net imports','Clean','Fossil','Renewables','Wind and solar','Hydro, bioenergy and other renewables','Solar','Wind','Hydro','Nuclear','Coal','Gas','Bioenergy','Other fossil','Other renewables'];
const METRIC:Record<string,string>={generation:'Generation (TWh)',share:'Share of generation (%)',capacity:'Capacity (GW)',emissions:'Emissions (MtCO2e)',intensity:'Emissions intensity (gCO2e/kWh)',change:'Generation YoY change (%)'};
const row=(d:any,r:any)=>({area:r.Area,iso3:r['ISO 3 code']||null,type:r['Area type']==='Region'?'region':'country',year:Number(r.Year),source:r['Electricity source'],generationTwh:d.num(r['Generation (TWh)']),sharePct:d.num(r['Share of generation (%)']),capacityGw:d.num(r['Capacity (GW)']),emissionsMt:d.num(r['Emissions (MtCO2e)']),intensityG:d.num(r['Emissions intensity (gCO2e/kWh)']),changePct:d.num(r['Generation YoY change (%)']),continent:r.Continent||null});
return {id:'ember',name:'Ember electricity data',description:'Ember\'s yearly electricity data for 200+ countries and regions since 2000: generation, share, capacity and emissions by source (solar, wind, coal, gas, nuclear…), demand and imports.',tools:[
 tool('ranking','Countries (or regions) ranked by a metric of one source in a year.',{source:oneOf(SOURCES,'Electricity source.'),metric:oneOf(Object.keys(METRIC),'generation TWh, share of generation %, capacity GW, emissions MtCO2e, emissions intensity g/kWh, change % on the year before.'),year:int('Year.',2000,2100),regions:opt(A.bool('Rank regions (EU, Asia, World…) instead of countries.'))},
  async a=>{const d=await import('@/app/raw/dump');const path=await d.dumpFile(URL,{maxAgeHours:7*24,maxMB:100});const rows:any[]=[];
   for await(const r of d.records(path)){if(Number(r.Year)!==a.year||r['Electricity source']!==a.source||(r['Area type']==='Region')!==!!a.regions)continue;const x=row(d,r);if(d.num(r[METRIC[a.metric]])==null)continue;rows.push(x);}
   const k={generation:'generationTwh',share:'sharePct',capacity:'capacityGw',emissions:'emissionsMt',intensity:'intensityG',change:'changePct'}[a.metric as string]!;
   rows.sort((p,q)=>q[k]-p[k]);return {source:'Ember yearly electricity data',rows};}),
 tool('mix','One country\'s (or region\'s) electricity by source over the years.',{area:str('Country or region as Ember writes it (Germany, United States of America, World, EU…) or ISO3.',60),from:opt(int('From year.',2000,2100))},
  async a=>{const d=await import('@/app/raw/dump');const path=await d.dumpFile(URL,{maxAgeHours:7*24,maxMB:100});const rows:any[]=[];const want=a.area.toLowerCase();
   for await(const r of d.records(path)){if(String(r.Area).toLowerCase()!==want&&String(r['ISO 3 code']).toLowerCase()!==want)continue;if(a.from&&Number(r.Year)<a.from)continue;rows.push(row(d,r));}
   if(!rows.length)throw Error('No area '+a.area+' in Ember (country names are English, e.g. "United States of America", or ISO3).');return {source:'Ember yearly electricity data',rows};}),
]};
})();

export const usdaPsd:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const URL='https://apps.fas.usda.gov/psdonline/downloads/psd_alldata_csv.zip';
const file=async()=>{const d=await import('@/app/raw/dump');return {d,path:await d.dumpFile(URL,{maxAgeHours:7*24,maxMB:100})};};
const out=(d:any,r:any)=>({country:r.Country_Name,countryCode:r.Country_Code,commodity:r.Commodity_Description,attribute:r.Attribute_Description,marketYear:Number(r.Market_Year),value:d.num(r.Value),unit:String(r.Unit_Description||'').replace(/[()]/g,'')});
return {id:'usda_psd',name:'USDA PSD (Production, Supply and Distribution)',description:'The US Department of Agriculture\'s official estimates of production, consumption, trade and stocks of every major crop, livestock product and commodity by country and marketing year (since 1960), updated monthly with the WASDE.',tools:[
 tool('ranking','Countries ranked by one attribute (Production, Exports, Imports, Domestic Consumption, Ending Stocks, Area Harvested, Yield…) of a commodity in a marketing year.',{commodity:str('Commodity as USDA writes it: "Wheat", "Corn", "Rice, Milled", "Oilseed, Soybean", "Coffee, Green", "Cotton", "Sugar, Centrifugal", "Meat, Beef and Veal"…',80),attribute:str('Attribute: Production, Exports, Imports, Domestic Consumption, Ending Stocks, Area Harvested, Yield…',60),year:int('Marketing year.',1960,2100)},
  async a=>{const {d,path}=await file();const rows:any[]=[];
   for await(const r of d.records(path,{zipEntry:'psd_alldata.csv'})){if(Number(r.Market_Year)!==a.year||r.Commodity_Description!==a.commodity||r.Attribute_Description!==a.attribute)continue;const x=out(d,r);if(x.value)rows.push(x);}
   if(!rows.length)throw Error('Nothing for '+a.commodity+' / '+a.attribute+' / '+a.year+': check exact names with the commodities operation.');
   rows.sort((p,q)=>q.value-p.value);return {source:'USDA PSD',rows};}),
 tool('series','One country\'s (or "World"\'s sum is not given: a country) balance sheet of a commodity over the years.',{commodity:str('Commodity as USDA writes it.',80),country:str('Country name as USDA writes it (e.g. "United States", "China", "European Union", "Brazil").',60),from:opt(int('From marketing year.',1960,2100))},
  async a=>{const {d,path}=await file();const rows:any[]=[];
   for await(const r of d.records(path,{zipEntry:'psd_alldata.csv'})){if(r.Commodity_Description!==a.commodity||r.Country_Name!==a.country||(a.from&&Number(r.Market_Year)<a.from))continue;rows.push(out(d,r));}
   return {source:'USDA PSD',rows};}),
 tool('commodities','Every commodity with its attributes and the years covered.',{},
  async()=>{const {d,path}=await file();const m=new Map<string,{attrs:Set<string>;min:number;max:number}>();
   for await(const r of d.records(path,{zipEntry:'psd_alldata.csv'})){const k=String(r.Commodity_Description);const e=m.get(k)||{attrs:new Set<string>(),min:9999,max:0};e.attrs.add(String(r.Attribute_Description));const y=Number(r.Market_Year);if(y<e.min)e.min=y;if(y>e.max)e.max=y;m.set(k,e);}
   return {source:'USDA PSD',rows:[...m].sort().map(([k,e])=>({commodity:k,attributes:[...e.attrs].join('; '),from:e.min,to:e.max}))};}),
]};
})();

export const faostat:ProviderDef=(()=>{
const {str,int,opt,bool}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const URL='https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_All_Data_(Normalized).zip';
const ENTRY='Production_Crops_Livestock_E_All_Data_(Normalized).csv';
const file=async()=>{const d=await import('@/app/raw/dump');return {d,path:await d.dumpFile(URL,{maxAgeHours:30*24,maxMB:200})};};
// FAOSTAT area codes 5000 and above are World, continents and economic groups; 351 is China (mainland + Taiwan + HK + Macao).
const isRegion=(code:number)=>code>=5000||code===351;
const out=(d:any,r:any)=>({area:r.Area,m49:String(r['Area Code (M49)']||'').replace(/^'/,''),item:r.Item,element:r.Element,year:Number(r.Year),value:d.num(r.Value),unit:r.Unit,flag:r.Flag||null});
return {id:'faostat',name:'FAOSTAT crops and livestock',description:'The UN Food and Agriculture Organization\'s production statistics: area harvested, yield and production of ~280 crops and livestock products for every country since 1961.',tools:[
 tool('ranking','Countries ranked by an element (Production, Area harvested, Yield, Stocks, Producing Animals/Slaughtered) of one item in a year.',{item:str('Item as FAO writes it: "Wheat", "Maize (corn)", "Rice", "Soya beans", "Coffee, green", "Bananas", "Cattle", "Meat of chicken, fresh or chilled", "Raw milk of cattle"…',100),element:str('Element: Production, Area harvested, Yield, Stocks, Producing Animals/Slaughtered, Milk Animals, Laying, Yield/Carcass Weight.',60),year:int('Year.',1961,2100),regions:opt(bool('Rank regions (World, continents, groups) instead of countries.'))},
  async a=>{const {d,path}=await file();const rows:any[]=[];
   for await(const r of d.records(path,{zipEntry:ENTRY})){if(r.Item!==a.item||r.Element!==a.element||Number(r.Year)!==a.year||isRegion(Number(r['Area Code']))!==!!a.regions)continue;const x=out(d,r);if(x.value)rows.push(x);}
   if(!rows.length)throw Error('Nothing for '+a.item+' / '+a.element+' / '+a.year+': check exact names with the items operation.');
   rows.sort((p,q)=>q.value-p.value);return {source:'FAOSTAT QCL',rows};}),
 tool('series','One country\'s (or World\'s) figures of an item over the years.',{item:str('Item as FAO writes it.',100),area:str('Area as FAO writes it (e.g. "United States of America", "China, mainland", "World").',80),element:opt(str('Only this element.',60))},
  async a=>{const {d,path}=await file();const rows:any[]=[];
   for await(const r of d.records(path,{zipEntry:ENTRY})){if(r.Item!==a.item||r.Area!==a.area||(a.element&&r.Element!==a.element))continue;rows.push(out(d,r));}
   return {source:'FAOSTAT QCL',rows};}),
 tool('items','Every item as written in the data, with its CPC code, elements and years covered.',{},
  async()=>{const {d,path}=await file();const m=new Map<string,{cpc:string;els:Set<string>;min:number;max:number}>();
   for await(const r of d.records(path,{zipEntry:ENTRY})){const k=String(r.Item);const e=m.get(k)||{cpc:String(r['Item Code (CPC)']||'').replace(/^'/,''),els:new Set<string>(),min:9999,max:0};e.els.add(String(r.Element));const y=Number(r.Year);if(y<e.min)e.min=y;if(y>e.max)e.max=y;m.set(k,e);}
   return {source:'FAOSTAT QCL',rows:[...m].sort().map(([k,e])=>({item:k,cpc:e.cpc,elements:[...e.els].join('; '),from:e.min,to:e.max}))};}),
]};
})();

export const epaGhgrp:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const EF='https://data.epa.gov/efservice/';
// Envirofacts pages rows by ROWS/first:last; a year's tables are read whole in pages kept under the 8 MB answer limit
// (facility rows are ~1.2 kB each).
const all=async(http:any,path:string,page:number)=>{const out:any[]=[];for(let i=0;i<60000;i+=page){const r=await http.json(EF+path+'/ROWS/'+i+':'+(i+page-1)+'/JSON',{cacheMs:7*24*3600_000,timeoutMs:120_000}) as any[];out.push(...(r||[]));if((r||[]).length<page)break;}return out;};
return {id:'epa_ghgrp',name:'EPA Greenhouse Gas Reporting Program',description:'Facility-level greenhouse-gas emissions reported to the US EPA by ~8,000 large emitters (power plants, refineries, chemicals, metals, landfills…) every year since 2010, with parent companies.',tools:[
 tool('facilities','Facilities ranked by reported direct emissions (CO2e) in a year, optionally of a state or sector; or suppliers ranked by the emissions of the fuels and gases they supply.',{year:int('Reporting year.',2010,2100),suppliers:opt(A.bool('Rank suppliers of fossil fuels and industrial gases (emissions when their products are used) instead of direct emitters.')),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),sector:opt(str('Sector name contains (Power Plants, Refineries, Chemicals, Metals, Minerals, Waste, Petroleum and Natural Gas Systems, Pulp and Paper…).',60)),count:opt(int('How many (default 200, up to 10000).',1,10000))},
  async(a,{http})=>{const [facts,facs,sectors]=await Promise.all([all(http,'PUB_FACTS_SECTOR_GHG_EMISSION/year/'+a.year,10000),all(http,'PUB_DIM_FACILITY/year/'+a.year,3000),http.json(EF+'PUB_DIM_SECTOR/JSON',{cacheMs:30*24*3600_000}) as Promise<any[]>]);
   const sec=new Map((sectors||[]).map((s:any)=>[s.sector_id,s.sector_name]));const kind=new Map((sectors||[]).map((s:any)=>[s.sector_id,s.sector_type]));const fac=new Map(facs.map((f:any)=>[f.facility_id,f]));
   const tot=new Map<number,{t:number;s:Set<string>}>();for(const x of facts){if((kind.get(x.sector_id)==='S')!==!!a.suppliers)continue;const e=tot.get(x.facility_id)||{t:0,s:new Set<string>()};e.t+=Number(x.co2e_emission||0);e.s.add(String(sec.get(x.sector_id)||x.sector_id));tot.set(x.facility_id,e);}
   const rows=[...tot].map(([id,e])=>{const f:any=fac.get(id)||{};return {facilityId:id,name:f.facility_name||null,state:f.state||null,city:f.city||null,sectors:[...e.s].join('; '),co2eTonnes:Math.round(e.t),parentCompany:f.parent_company||null,naics:f.naics_code||null,lat:f.latitude??null,lon:f.longitude??null,year:a.year};})
    .filter(r=>(!a.state||r.state===a.state)&&(!a.sector||r.sectors.toLowerCase().includes(a.sector.toLowerCase()))).sort((p,q)=>q.co2eTonnes-p.co2eTonnes);
   return {source:'EPA GHGRP '+a.year,rows:rows.slice(0,a.count||200)};}),
]};
})();

export const noaaFisheries:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://apps-st.fisheries.noaa.gov/ods/foss/landings/';
const fetchAll=async(http:any,q:any)=>{const rows:any[]=[];for(let off=0;off<200000;off+=10000){const r=await http.json(API+'?q='+encodeURIComponent(JSON.stringify(q))+'&limit=10000&offset='+off,{cacheMs:7*24*3600_000,timeoutMs:180_000}) as any;rows.push(...(r.items||[]));if(!r.hasMore)break;}return rows;};
const name=(s:string)=>String(s||'').replace(/\s*\*+$/,'').trim();
const BY=oneOf(['dollars','pounds'],'Rank by landed value (default) or weight.');
return {id:'noaa_fisheries',name:'NOAA Fisheries commercial landings (FOSS)',description:'NOAA Fisheries\' Fisheries One Stop Shop: US commercial fish and shellfish landings by species, state and year since 1950 — pounds landed and dockside value — the official ranking of the most valuable US catches and fishing states.',tools:[
 tool('species','Species ranked by landed value or weight in a year, nationally or in one state.',{year:int('Year (1950 on; about a year behind).',1950,2100),state:opt(str('Only this state (full name, e.g. ALASKA).',40)),by:opt(BY),count:opt(int('How many (default 100).',1,2000))},
  async(a,{http})=>{const rows=await fetchAll(http,{year:a.year,collection:'Commercial'});if(!rows.length)throw Error('No landings yet for '+a.year+'.');const m=new Map<string,any>();
   for(const r of rows){if(a.state&&r.state_name!==a.state.toUpperCase())continue;if(r.dollars==null&&r.pounds==null)continue;const k=name(r.ts_afs_name);const x=m.get(k)||{species:k,scientificName:r.ts_scientific_name||null,dollars:0,pounds:0,states:new Set()};x.dollars+=r.dollars||0;x.pounds+=r.pounds||0;x.states.add(r.state_name);m.set(k,x);}
   const by=a.by||'dollars';const out=[...m.values()].sort((p,q)=>q[by]-p[by]).slice(0,a.count||100).map((x,i)=>({rank:i+1,species:x.species,scientificName:x.scientificName,dollars:Math.round(x.dollars),pounds:Math.round(x.pounds),dollarsPerPound:x.pounds?Math.round(x.dollars/x.pounds*100)/100:null,states:x.states.size}));
   return {source:'NOAA Fisheries FOSS commercial landings '+a.year+(a.state?', '+a.state.toUpperCase():''),rows:out};}),
 tool('states','States ranked by commercial landings in a year, optionally of species whose name contains a word.',{year:int('Year.',1950,2100),species:opt(str('Only species whose name contains this (e.g. SALMON, CRAB).',40)),by:opt(BY)},
  async(a,{http})=>{const rows=await fetchAll(http,{year:a.year,collection:'Commercial'});const m=new Map<string,any>();
   for(const r of rows){if(a.species&&!String(r.ts_afs_name).includes(a.species.toUpperCase()))continue;const x=m.get(r.state_name)||{state:r.state_name,region:r.region_name,dollars:0,pounds:0,confidentialRows:0};if(r.dollars==null&&r.pounds==null)x.confidentialRows++;x.dollars+=r.dollars||0;x.pounds+=r.pounds||0;m.set(r.state_name,x);}
   const by=a.by||'dollars';return {source:'NOAA Fisheries FOSS commercial landings '+a.year,rows:[...m.values()].filter(x=>x.dollars||x.pounds).sort((p,q)=>q[by]-p[by]).map((x,i)=>({rank:i+1,...x,dollars:Math.round(x.dollars),pounds:Math.round(x.pounds)}))};}),
 tool('history','Yearly US commercial landings of species whose name contains a word.',{species:str('Word in the species name (e.g. LOBSTER, SALMON, CRAB, SHRIMP).',40),from:opt(int('From year (default 1950).',1950,2100))},
  async(a,{http})=>{const rows=(await fetchAll(http,{collection:'Commercial',ts_afs_name:{$instr:a.species.toUpperCase()}})).filter(r=>r.year>=(a.from||1950));/* range operators are refused by the host firewall */const m=new Map<number,any>();
   for(const r of rows){const x=m.get(r.year)||{year:r.year,dollars:0,pounds:0};x.dollars+=r.dollars||0;x.pounds+=r.pounds||0;m.set(r.year,x);}
   return {source:'NOAA Fisheries FOSS commercial landings, species containing '+a.species.toUpperCase(),rows:[...m.values()].sort((p,q)=>p.year-q.year).map(x=>({...x,dollars:Math.round(x.dollars),pounds:Math.round(x.pounds)}))};}),
]};
})();
