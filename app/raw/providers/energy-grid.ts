import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Electricity grids: carbon intensity and power prices. Specs: app/raw/sources/energy-grid.ts.

const egTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// GB Carbon Intensity API (studied 2026-12-03): api.carbonintensity.org.uk, by National Energy System Operator (NESO)
// with Environmental Defense Fund Europe, WWF and Oxford University; CC BY 4.0, no key. Half-hourly national
// intensity (forecast and actual), generation mix, 14 regional intensities, and stats over ranges (max 30 days a call).
export const ukCarbonIntensity:ProviderDef=(()=>{
const {str,int,opt}=A;
const B='https://api.carbonintensity.org.uk/';
const mix=(g:any[])=>Object.fromEntries((g||[]).map((x:any)=>[x.fuel+'Percent',x.perc]));
const day=(s?:string)=>{const d=s||new Date(Date.now()-86400_000).toISOString().slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(d))throw Error('Use a date like 2026-11-30.');return d;};
return {id:'uk_carbon_intensity',name:'GB electricity carbon intensity',description:'The Carbon Intensity API of Great Britain\'s electricity system operator (NESO): grams of CO2 per kWh of electricity now, forecast and actual every half hour since 2017, the generation mix (gas, wind, nuclear, solar, biomass, imports...) and the intensity and mix of 14 regions.',tools:[
 egTool('now','Current national intensity and generation mix.',{},
  async(a,{http})=>{const [i,g]=await Promise.all([http.json(B+'intensity',{cacheMs:15*60_000,timeoutMs:30_000}),http.json(B+'generation',{cacheMs:15*60_000,timeoutMs:30_000})]);const x=i.data?.[0];
   return {source:'GB Carbon Intensity API (NESO), national',rows:[{from:x?.from,to:x?.to,forecastGCO2PerKWh:x?.intensity?.forecast??null,actualGCO2PerKWh:x?.intensity?.actual??null,index:x?.intensity?.index??null,...mix(g.data?.generationmix)}]};}),
 egTool('regions','The 14 regions (plus nations) ranked by current forecast intensity, with each one\'s mix.',{},
  async(a,{http})=>{const r=await http.json(B+'regional',{cacheMs:15*60_000,timeoutMs:30_000});const rg=(r.data?.[0]?.regions||[]).map((x:any)=>({region:x.shortname,operator:x.dnoregion,forecastGCO2PerKWh:x.intensity?.forecast??null,index:x.intensity?.index??null,...mix(x.generationmix)}));
   rg.sort((p:any,q:any)=>(p.forecastGCO2PerKWh??0)-(q.forecastGCO2PerKWh??0));return {source:'GB Carbon Intensity API (NESO), regional forecast '+(r.data?.[0]?.from||''),rows:rg.map((x:any,i:number)=>({rank:i+1,...x}))};}),
 egTool('day','Half-hourly national intensity and generation mix for one day.',{date:opt(str('Date (default yesterday).',10))},
  async(a,{http})=>{const d=day(a.date);const nx=new Date(Date.parse(d)+86400_000).toISOString().slice(0,10);const [i,g]=await Promise.all([http.json(B+'intensity/date/'+d,{cacheMs:6*3600_000,timeoutMs:30_000}),http.json(B+'generation/'+d+'T00:00Z/'+nx+'T00:00Z',{cacheMs:6*3600_000,timeoutMs:30_000})]);
   const gm=new Map((g.data||[]).map((x:any)=>[x.to,x.generationmix]));return {source:'GB Carbon Intensity API (NESO), '+d,rows:(i.data||[]).map((x:any)=>({from:x.from,to:x.to,forecastGCO2PerKWh:x.intensity?.forecast??null,actualGCO2PerKWh:x.intensity?.actual??null,index:x.intensity?.index??null,...mix(gm.get(x.to) as any)}))};}),
 egTool('daily','Daily average, minimum and maximum national intensity over a range (up to a year).',{from:str('First day (e.g. 2026-11-01).',10),to:opt(str('Last day (default yesterday).',10))},
  async(a,{http})=>{const f=day(a.from),t=day(a.to);const out:any[]=[];let s=Date.parse(f);const end=Date.parse(t)+86400_000;if(end-s>366*86400_000)throw Error('At most a year.');
   while(s<end){const e=Math.min(end,s+30*86400_000);const r=await http.json(B+'intensity/stats/'+new Date(s).toISOString().slice(0,16)+'Z/'+new Date(e).toISOString().slice(0,16)+'Z/24',{cacheMs:24*3600_000,timeoutMs:60_000});for(const x of r.data||[])out.push({date:String(x.from).slice(0,10),averageGCO2PerKWh:x.intensity?.average??null,minGCO2PerKWh:x.intensity?.min??null,maxGCO2PerKWh:x.intensity?.max??null,index:x.intensity?.index??null});s=e;}
   return {source:'GB Carbon Intensity API (NESO), daily stats',rows:out};}),
]};
})();

// Energi Data Service (studied 2026-12-03): api.energidataservice.dk/dataset/{name}, Energinet's open data (Danish
// TSO; free, no key, CC BY 4.0-style "free use with source"). DayAheadPrices: 15-minute Nord Pool day-ahead prices
// since 1 October 2025 for DK1, DK2 and neighbouring zones; Elspotprices: hourly prices 1999 to 30 September 2025.
// The API rate-limits hard (a few calls a minute, then minutes of 429s), so calls are spaced and cached for a day.
export const energiDataService:ProviderDef=(()=>{
const {str,int,opt}=A;
const B='https://api.energidataservice.dk/dataset/';
const CUT='2025-10-01';
const get=(http:any,ds:string,q:Record<string,string>)=>http.json(B+ds+'?'+new URLSearchParams(q),{cacheMs:24*3600_000,timeoutMs:120_000});
const d10=(s:string)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('Use a date like 2026-11-30.');return s;};
const daily=(recs:any[],time:string,price:string)=>{const m=new Map<string,{area:string;day:string;s:number;n:number;min:number;max:number}>();for(const r of recs){const v=r[price];if(v==null)continue;const day=String(r[time]).slice(0,10);const k=r.PriceArea+'|'+day;const o=m.get(k)||{area:r.PriceArea,day,s:0,n:0,min:Infinity,max:-Infinity};o.s+=v;o.n++;o.min=Math.min(o.min,v);o.max=Math.max(o.max,v);m.set(k,o);}
 return [...m.values()].map(o=>({area:o.area,date:o.day,averageEURPerMWh:Math.round(100*o.s/o.n)/100,minEURPerMWh:Math.round(100*o.min)/100,maxEURPerMWh:Math.round(100*o.max)/100,intervals:o.n}));};
return {id:'energi_data_service',name:'Energi Data Service (Nordic power prices)',description:'Energinet\'s Energi Data Service: Nord Pool day-ahead electricity prices for Denmark\'s two zones (DK1, DK2) and neighbouring zones in Norway, Sweden, Finland and Germany, hourly since 1999 and every 15 minutes since October 2025, in EUR per MWh, plus any of its 100+ other Danish energy datasets.',tools:[
 egTool('prices','Average, lowest and highest day-ahead price of each zone on one day (local Danish day).',{date:opt(str('Delivery day (default today).',10))},
  async(a,{http})=>{const d=d10(a.date||new Date().toISOString().slice(0,10));const nx=new Date(Date.parse(d)+86400_000).toISOString().slice(0,10);const old=d<CUT;
   const r=await get(http,old?'Elspotprices':'DayAheadPrices',{start:d+'T00:00',end:nx+'T00:00',limit:'0'});const rows=daily(r.records||[],old?'HourDK':'TimeDK',old?'SpotPriceEUR':'DayAheadPriceEUR').sort((x,z)=>z.averageEURPerMWh-x.averageEURPerMWh);
   if(!rows.length)throw Error('No prices for '+d+' yet (published around 13:00 CET the day before).');return {source:'Energi Data Service, '+(old?'Elspotprices':'DayAheadPrices')+' '+d,rows:rows.map((x,i)=>({rank:i+1,...x}))};}),
 egTool('history','Daily average day-ahead price of one zone over a range (up to two years).',{area:str('Zone: DK1, DK2, DE, NO2, SE3, SE4, SYS (Nordic system price, before Oct 2025)...',5),from:str('First day.',10),to:opt(str('Last day (default today).',10))},
  async(a,{http})=>{const f=d10(a.from),t=d10(a.to||new Date().toISOString().slice(0,10));if(Date.parse(t)-Date.parse(f)>731*86400_000)throw Error('At most two years per call.');const area=a.area.toUpperCase();const nx=new Date(Date.parse(t)+86400_000).toISOString().slice(0,10);const out:any[]=[];
   if(f<CUT){const r=await get(http,'Elspotprices',{start:f+'T00:00',end:(nx<CUT?nx:CUT)+'T00:00',filter:JSON.stringify({PriceArea:[area]}),limit:'0'});out.push(...daily(r.records||[],'HourDK','SpotPriceEUR'));}
   if(nx>CUT){const r=await get(http,'DayAheadPrices',{start:(f>CUT?f:CUT)+'T00:00',end:nx+'T00:00',filter:JSON.stringify({PriceArea:[area]}),limit:'0'});out.push(...daily(r.records||[],'TimeDK','DayAheadPriceEUR'));}
   return {source:'Energi Data Service day-ahead prices, '+area,rows:out.sort((x,z)=>x.date.localeCompare(z.date))};}),
 egTool('dataset','Latest records of any Energi Data Service dataset (e.g. CO2Emis, ProductionConsumptionSettlement, Forecasts_Hour, ElectricityBalanceNonv).',{dataset:str('Dataset name.',60),filter:opt(str('Filter as JSON (e.g. {"PriceArea":["DK1"]}).',300)),count:opt(int('How many newest records (default 100, up to 5000).',1,5000))},
  async(a,{http})=>{if(!/^[A-Za-z0-9_]+$/.test(a.dataset))throw Error('Dataset names are letters, digits and underscores.');const q:Record<string,string>={limit:String(a.count||100)};if(a.filter){JSON.parse(a.filter);q.filter=a.filter;}
   const r=await get(http,a.dataset,q);return {source:'Energi Data Service, '+a.dataset+' ('+(r.total??'?')+' records)',rows:r.records||[]};}),
]};
})();
