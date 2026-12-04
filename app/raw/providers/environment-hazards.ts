import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Environmental conditions and historical natural hazards. Specs: app/raw/sources/environment-hazards.ts.

const ehTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// Open-Meteo environment APIs (studied 2026-12-03): air-quality-api (CAMS global and European air quality forecasts),
// flood-api (GloFAS river discharge, reanalysis since 1984 and forecasts) and marine-api (wave models). CC BY 4.0 data;
// the free API is for non-commercial use under 10,000 calls a day. Places by name go through Open-Meteo geocoding.
export const openmeteoEnv:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const where=async(http:any,place:string)=>{const m=place.match(/^(-?[\d.]+),\s*(-?[\d.]+)$/);if(m)return {name:place,country:null,lat:+m[1],lon:+m[2]};const g=await http.json('https://geocoding-api.open-meteo.com/v1/search?count=1&name='+encodeURIComponent(place),{cacheMs:30*24*3600_000,timeoutMs:30_000});const x=g.results?.[0];if(!x)return null;return {name:x.name,country:x.country_code,lat:x.latitude,lon:x.longitude};};
const places=(s:any)=>(Array.isArray(s)?s:String(s).split(';')).map((x:string)=>x.trim()).filter(Boolean).slice(0,50);
const avg=(v:any[])=>{const n=v.filter(x=>x!=null);return n.length?Math.round(10*n.reduce((s,x)=>s+x,0)/n.length)/10:null;};
const mx=(v:any[])=>{const n=v.filter(x=>x!=null);return n.length?Math.max(...n):null;};
return {id:'openmeteo_env',name:'Open-Meteo air quality, river flow and waves',description:'Open-Meteo\'s environmental APIs for any place on Earth: current air quality (US and European AQI, PM2.5, PM10, ozone, nitrogen dioxide, pollen in Europe) from Copernicus CAMS, daily river discharge from the Copernicus GloFAS flood model (since 1997, with a 30-day forecast), and daily wave height and period from marine models.',tools:[
 ehTool('air_quality','Current air quality of places, worst first.',{places:str('Place names or "lat,lon", separated by semicolons (e.g. Delhi; Beijing; Paris; Lagos).',2000)},
  async(a,{http})=>{const out:any[]=[];for(const p of places(a.places)){const w=await where(http,p);if(!w){out.push({place:p,error:'not found'});continue;}
    const r=await http.json('https://air-quality-api.open-meteo.com/v1/air-quality?latitude='+w.lat+'&longitude='+w.lon+'&current=us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,dust,uv_index',{cacheMs:30*60_000,timeoutMs:30_000});const c=r.current||{};
    out.push({place:w.name,country:w.country,time:c.time??null,usAqi:c.us_aqi??null,europeanAqi:c.european_aqi??null,pm25:c.pm2_5??null,pm10:c.pm10??null,ozone:c.ozone??null,nitrogenDioxide:c.nitrogen_dioxide??null,sulphurDioxide:c.sulphur_dioxide??null,carbonMonoxide:c.carbon_monoxide??null,dust:c.dust??null,uvIndex:c.uv_index??null,latitude:w.lat,longitude:w.lon});}
   out.sort((x,z)=>(z.usAqi??-1)-(x.usAqi??-1));return {source:'Open-Meteo air quality (Copernicus CAMS), µg/m³',rows:out.map((x,i)=>({rank:i+1,...x}))};}),
 ehTool('river_discharge','Daily river discharge at a point (GloFAS), past and forecast, or yearly peaks.',{place:str('Place or "lat,lon" on or near a river.',100),from:opt(str('First day (default 60 days ago; data from 1997).',10)),to:opt(str('Last day (default 30 days ahead).',10)),period:opt(oneOf(['day','year'],'Daily values or each year\'s peak and mean (default day).'))},
  async(a,{http})=>{const w0=await where(http,a.place);if(!w0)throw Error('Place not found: '+a.place);const today=Date.now();
   // GloFAS cells are about 5 km: a point a few km off the channel reads a tiny creek. Look at the 5x5 cells around the
   // point over the last 30 days and use the one carrying the most water (the main river).
   const la:number[]=[],lo:number[]=[];for(const dy of [-0.1,-0.05,0,0.05,0.1])for(const dx of [-0.1,-0.05,0,0.05,0.1]){la.push(Math.round(100*(w0.lat+dy))/100);lo.push(Math.round(100*(w0.lon+dx))/100);}
   const near=await http.json('https://flood-api.open-meteo.com/v1/flood?latitude='+la.join(',')+'&longitude='+lo.join(',')+'&daily=river_discharge&past_days=30&forecast_days=1',{cacheMs:24*3600_000,timeoutMs:60_000});
   let best=0,bm=-1;(Array.isArray(near)?near:[near]).forEach((c:any,i:number)=>{const m=avg(c.daily?.river_discharge||[])??-1;if(m>bm){bm=m;best=i;}});const w={...w0,lat:la[best],lon:lo[best]};const f=a.from||new Date(today-60*86400_000).toISOString().slice(0,10),t=a.to||new Date(today+30*86400_000).toISOString().slice(0,10);
   const r=await http.json('https://flood-api.open-meteo.com/v1/flood?latitude='+w.lat+'&longitude='+w.lon+'&daily=river_discharge,river_discharge_max&start_date='+f+'&end_date='+t,{cacheMs:12*3600_000,timeoutMs:60_000});const d=r.daily||{};const now=new Date().toISOString().slice(0,10);
   const days=(d.time||[]).map((x:string,i:number)=>({date:x,dischargeM3s:d.river_discharge?.[i]??null,ensembleMaxM3s:d.river_discharge_max?.[i]??null,kind:x>now?'forecast':'model'}));
   if(a.period==='year'){const m=new Map<string,number[]>();for(const x of days)if(x.kind==='model'){const y=x.date.slice(0,4);m.set(y,[...(m.get(y)||[]),x.dischargeM3s]);}
    return {source:'Open-Meteo flood API (Copernicus GloFAS), '+w.name+' (cell '+r.latitude+','+r.longitude+')',rows:[...m.entries()].map(([y,v])=>({year:Number(y),meanM3s:avg(v),peakM3s:mx(v),days:v.length}))};}
   return {source:'Open-Meteo flood API (Copernicus GloFAS), '+w.name+' (cell '+r.latitude+','+r.longitude+')',rows:days};}),
 ehTool('waves','Daily maximum wave height, dominant direction and period at sea points, next week.',{place:str('Sea point "lat,lon" or a coastal place.',100),days:opt(int('Days ahead (default 7, up to 16).',1,16))},
  async(a,{http})=>{const w=await where(http,a.place);if(!w)throw Error('Place not found: '+a.place);const r=await http.json('https://marine-api.open-meteo.com/v1/marine?latitude='+w.lat+'&longitude='+w.lon+'&daily=wave_height_max,wave_direction_dominant,wave_period_max,swell_wave_height_max,wind_wave_height_max&forecast_days='+(a.days||7),{cacheMs:3*3600_000,timeoutMs:30_000});const d=r.daily||{};
   if(!(d.time||[]).length||d.wave_height_max?.every((v:any)=>v==null))throw Error('No wave data at that point; give sea coordinates.');
   return {source:'Open-Meteo marine API, '+w.name+' (cell '+r.latitude+','+r.longitude+')',rows:(d.time||[]).map((x:string,i:number)=>({date:x,waveHeightMaxM:d.wave_height_max?.[i]??null,swellHeightMaxM:d.swell_wave_height_max?.[i]??null,windWaveHeightMaxM:d.wind_wave_height_max?.[i]??null,directionDeg:d.wave_direction_dominant?.[i]??null,periodMaxS:d.wave_period_max?.[i]??null}))};}),
]};
})();

// NOAA NCEI Natural Hazards (studied 2026-12-03): www.ngdc.noaa.gov/hazel/hazard-service/api/v1 — the Global Historical
// Tsunami Database (about 3,100 events from 2100 BC), Significant Earthquake Database (about 6,700) and Significant
// Volcanic Eruptions Database (about 900). Public domain. 200 events a page; robots.txt asks 60 seconds between
// requests, so a call reads at most two pages (filters narrow the set) and results are cached a week.
export const nceiHazards:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://www.ngdc.noaa.gov/hazel/hazard-service/api/v1/';
const DS:Record<string,{path:string;minDeaths:number}>={earthquakes:{path:'earthquakes',minDeaths:1000},tsunamis:{path:'tsunamis/events',minDeaths:100},volcanoes:{path:'volcanoes',minDeaths:100}};
const load=async(http:any,kind:string,a:any)=>{const q=new URLSearchParams({maxEventsPerPage:'200'});const md=a.minDeaths??DS[kind].minDeaths;if(md>0)q.set('minDeaths',String(md));if(a.since)q.set('minYear',String(a.since));if(a.until)q.set('maxYear',String(a.until));if(a.country)q.set('country',a.country.toUpperCase());
 const items:any[]=[];let total=0;for(let p=1;p<=2;p++){q.set('page',String(p));const r=await http.json(B+DS[kind].path+'?'+q,{cacheMs:7*24*3600_000,timeoutMs:120_000});items.push(...(r.items||[]));total=r.totalItems||items.length;if(p>=(r.totalPages||1))break;}return {items,total};};
const date=(x:any)=>[x.year,x.month,x.day].filter(v=>v!=null).map((v,i)=>i?String(v).padStart(2,'0'):String(v)).join('-');
const args={since:opt(int('From year (negative for BC).',-4000,2100)),until:opt(int('Up to year.',-4000,2100)),country:opt(str('Country name as NOAA writes it (e.g. JAPAN, CHINA, USA, INDONESIA).',40)),minDeaths:opt(int('Minimum deaths (default 1,000 for earthquakes, 100 for tsunamis and eruptions; 0 for all).',0,1000000)),order:opt(oneOf(['deaths','newest','oldest'],'Order (default deaths).')),count:opt(int('How many (default 50).',1,400))};
const sortRows=(rows:any[],o?:string)=>rows.sort((x,z)=>o==='newest'?z.year-x.year:o==='oldest'?x.year-z.year:(z.deaths??-1)-(x.deaths??-1));
const src=(k:string,t:number,n:number)=>'NOAA NCEI '+k+' ('+t+' matching events'+(t>n?'; read the first '+n+' by year, narrow the filters for the rest':'')+')';
return {id:'ncei_hazards',name:'NOAA NCEI significant natural hazards',description:'NOAA National Centers for Environmental Information historical hazard databases: significant earthquakes (deaths, damage, magnitude, intensity) since 2150 BC, tsunamis (cause, maximum water height, runups, deaths) and significant volcanic eruptions (VEI, deaths, agent), ranked by deaths or date and filtered by country and years.',tools:[
 ehTool('earthquakes','Significant earthquakes ranked by deaths or date.',args,
  async(a,{http})=>{const {items,total}=await load(http,'earthquakes',a);const rows=sortRows(items.map((x:any)=>({date:date(x),year:x.year,country:x.country??null,location:x.locationName??null,magnitude:x.eqMagnitude??null,intensity:x.intensity??null,depthKm:x.eqDepth??null,deaths:x.deathsTotal??x.deaths??null,injuries:x.injuriesTotal??x.injuries??null,damageMillionUSD:x.damageMillionsDollarsTotal??x.damageMillionsDollars??null,housesDestroyed:x.housesDestroyedTotal??null,tsunami:x.tsunamiEventId?'yes':'no',latitude:x.latitude??null,longitude:x.longitude??null,eventId:x.id})),a.order);
   return {source:src('significant earthquakes',total,items.length),rows:rows.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 ehTool('tsunamis','Tsunamis ranked by deaths or date.',args,
  async(a,{http})=>{const C:Record<number,string>={0:'unknown',1:'earthquake',2:'questionable earthquake',3:'earthquake and landslide',4:'volcano and earthquake',5:'volcano, earthquake and landslide',6:'volcano',7:'volcano and landslide',8:'landslide',9:'meteorological',10:'explosion',11:'astronomical tide'};
   const {items,total}=await load(http,'tsunamis',a);const rows=sortRows(items.map((x:any)=>({date:date(x),year:x.year,country:x.country??null,location:x.locationName??null,cause:C[x.causeCode]??null,earthquakeMagnitude:x.eqMagnitude??null,maxWaterHeightM:x.maxWaterHeight??null,runups:x.numRunups??null,deaths:x.deathsTotal??x.deaths??null,damageMillionUSD:x.damageMillionsDollarsTotal??null,oceanWide:x.oceanicTsunami?'yes':'no',latitude:x.latitude??null,longitude:x.longitude??null,eventId:x.id})),a.order);
   return {source:src('tsunami events',total,items.length),rows:rows.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 ehTool('volcanoes','Significant volcanic eruptions ranked by deaths or date.',args,
  async(a,{http})=>{const {items,total}=await load(http,'volcanoes',a);const rows=sortRows(items.map((x:any)=>({date:date(x),year:x.year,volcano:x.name??null,country:x.country??null,location:x.location??null,vei:x.vei??null,agent:x.agent??null,deaths:x.deathsTotal??x.deaths??null,damageMillionUSD:x.damageMillionsDollarsTotal??null,tsunami:x.tsunamiEventId?'yes':'no',latitude:x.latitude??null,longitude:x.longitude??null,eventId:x.id})),a.order);
   return {source:src('significant volcanic eruptions',total,items.length),rows:rows.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
]};
})();
