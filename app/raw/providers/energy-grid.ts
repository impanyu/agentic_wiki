import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// GB Carbon Intensity API (studied 2026-12-03): api.carbonintensity.org.uk, by National Energy System Operator (NESO)
// with Environmental Defense Fund Europe, WWF and Oxford University; CC BY 4.0, no key. Half-hourly national
// intensity (forecast and actual), generation mix, 14 regional intensities, and stats over ranges (max 30 days a call).

const egTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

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
 egTool('air_quality','Current air quality of places, worst first.',{places:str('Place names or "lat,lon", separated by semicolons (e.g. Delhi; Beijing; Paris; Lagos).',2000)},
  async(a,{http})=>{const out:any[]=[];for(const p of places(a.places)){const w=await where(http,p);if(!w){out.push({place:p,error:'not found'});continue;}
    const r=await http.json('https://air-quality-api.open-meteo.com/v1/air-quality?latitude='+w.lat+'&longitude='+w.lon+'&current=us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,dust,uv_index',{cacheMs:30*60_000,timeoutMs:30_000});const c=r.current||{};
    out.push({place:w.name,country:w.country,time:c.time??null,usAqi:c.us_aqi??null,europeanAqi:c.european_aqi??null,pm25:c.pm2_5??null,pm10:c.pm10??null,ozone:c.ozone??null,nitrogenDioxide:c.nitrogen_dioxide??null,sulphurDioxide:c.sulphur_dioxide??null,carbonMonoxide:c.carbon_monoxide??null,dust:c.dust??null,uvIndex:c.uv_index??null,latitude:w.lat,longitude:w.lon});}
   out.sort((x,z)=>(z.usAqi??-1)-(x.usAqi??-1));return {source:'Open-Meteo air quality (Copernicus CAMS), µg/m³',rows:out.map((x,i)=>({rank:i+1,...x}))};}),
 egTool('river_discharge','Daily river discharge at a point (GloFAS), past and forecast, or yearly peaks.',{place:str('Place or "lat,lon" on or near a river.',100),from:opt(str('First day (default 60 days ago; data from 1997).',10)),to:opt(str('Last day (default 30 days ahead).',10)),period:opt(oneOf(['day','year'],'Daily values or each year\'s peak and mean (default day).'))},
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
 egTool('waves','Daily maximum wave height, dominant direction and period at sea points, next week.',{place:str('Sea point "lat,lon" or a coastal place.',100),days:opt(int('Days ahead (default 7, up to 16).',1,16))},
  async(a,{http})=>{const w=await where(http,a.place);if(!w)throw Error('Place not found: '+a.place);const r=await http.json('https://marine-api.open-meteo.com/v1/marine?latitude='+w.lat+'&longitude='+w.lon+'&daily=wave_height_max,wave_direction_dominant,wave_period_max,swell_wave_height_max,wind_wave_height_max&forecast_days='+(a.days||7),{cacheMs:3*3600_000,timeoutMs:30_000});const d=r.daily||{};
   if(!(d.time||[]).length||d.wave_height_max?.every((v:any)=>v==null))throw Error('No wave data at that point; give sea coordinates.');
   return {source:'Open-Meteo marine API, '+w.name+' (cell '+r.latitude+','+r.longitude+')',rows:(d.time||[]).map((x:string,i:number)=>({date:x,waveHeightMaxM:d.wave_height_max?.[i]??null,swellHeightMaxM:d.swell_wave_height_max?.[i]??null,windWaveHeightMaxM:d.wind_wave_height_max?.[i]??null,directionDeg:d.wave_direction_dominant?.[i]??null,periodMaxS:d.wave_period_max?.[i]??null}))};}),
]};
})();

// Launch Library 2 astronauts (studied 2026-12-03): ll.thespacedevs.com/2.3.0/astronauts/?mode=normal, about 870
// people and animals who flew or were selected (The Space Devs, free tier 15 requests an hour, no key; data free to use
// with credit). Loaded in 100-record pages and cached a week.
export const astronauts:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const dur=(s:any)=>{const m=/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/.exec(String(s||''));if(!m)return 0;return (+(m[1]||0))+(+(m[2]||0))/24+(+(m[3]||0))/1440+(+(m[4]||0))/86400;};
let memo:{at:number;rows:any[]}|null=null;
const load=async(http:any)=>{if(memo&&Date.now()-memo.at<24*3600_000)return memo.rows;const out:any[]=[];let url='https://ll.thespacedevs.com/2.3.0/astronauts/?mode=normal&limit=100&ordering=id';
 for(let p=0;p<20&&url;p++){const r=await http.json(url,{cacheMs:7*24*3600_000,timeoutMs:60_000});out.push(...(r.results||[]));url=r.next;}
 const rows=out.filter(x=>x.type?.name!=='Non-Human').map(x=>({name:x.name,nationality:(x.nationality||[]).map((n:any)=>n.name).join(', '),countryCode:x.nationality?.[0]?.alpha_2_code??null,agency:x.agency?.name??null,type:x.type?.name??null,status:x.status?.name??null,inSpaceNow:x.in_space?'yes':'no',daysInSpace:Math.round(10*dur(x.time_in_space))/10,evaHours:Math.round(10*dur(x.eva_time)*24)/10,flights:x.flights_count??0,spacewalks:x.spacewalks_count??0,firstFlight:x.first_flight?String(x.first_flight).slice(0,10):null,lastFlight:x.last_flight?String(x.last_flight).slice(0,10):null,born:x.date_of_birth??null,died:x.date_of_death??null,wiki:x.wiki||null}));
 if(rows.length<500)throw Error('Launch Library returned only '+rows.length+' astronauts.');memo={at:Date.now(),rows};return rows;};
return {id:'astronauts',name:'Astronauts (Launch Library 2)',description:'The Space Devs\' Launch Library 2 astronaut database: about 870 astronauts, cosmonauts, taikonauts and private flyers with nationality, agency, status, total time in space, spacewalks and spacewalk hours, flights, first and last flight, and who is in space right now.',tools:[
 egTool('ranking','Space travellers ranked by days in space, spacewalk hours, spacewalks or flights.',{order:opt(oneOf(['days','evaHours','spacewalks','flights'],'Measure (default days).')),country:opt(str('Two-letter nationality code (e.g. US, RU, CN, JP).',2)),count:opt(int('How many (default 50).',1,1000))},
  async(a,{http})=>{const o=a.order||'days';const k=o==='days'?'daysInSpace':o;let r=(await load(http)).filter((x:any)=>x.flights>0);if(a.country)r=r.filter((x:any)=>x.countryCode===a.country.toUpperCase());
   return {source:'Launch Library 2 (The Space Devs) astronauts',rows:[...r].sort((x:any,z:any)=>z[k]-x[k]).slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...x}))};}),
 egTool('in_space','People in space right now.',{},
  async(a,{http})=>({source:'Launch Library 2 (The Space Devs), in space now',rows:(await load(http)).filter((x:any)=>x.inSpaceNow==='yes').sort((x:any,z:any)=>String(z.lastFlight).localeCompare(String(x.lastFlight)))})),
 egTool('countries','Countries ranked by people flown to space, with total days and spacewalks.',{},
  async(a,{http})=>{const m=new Map<string,{n:number;d:number;w:number;first:string}>();for(const x of await load(http)){if(!x.flights)continue;const c=x.nationality.split(', ')[0]||'Unknown';const o=m.get(c)||{n:0,d:0,w:0,first:'9999'};o.n++;o.d+=x.daysInSpace;o.w+=x.spacewalks;if(x.firstFlight&&x.firstFlight<o.first)o.first=x.firstFlight;m.set(c,o);}
   return {source:'Launch Library 2 (The Space Devs), by first nationality',rows:[...m.entries()].sort((p,q)=>q[1].n-p[1].n).map(([c,o],i)=>({rank:i+1,country:c,peopleFlown:o.n,totalDaysInSpace:Math.round(o.d),spacewalks:o.w,firstFlight:o.first}))};}),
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
 egTool('earthquakes','Significant earthquakes ranked by deaths or date.',args,
  async(a,{http})=>{const {items,total}=await load(http,'earthquakes',a);const rows=sortRows(items.map((x:any)=>({date:date(x),year:x.year,country:x.country??null,location:x.locationName??null,magnitude:x.eqMagnitude??null,intensity:x.intensity??null,depthKm:x.eqDepth??null,deaths:x.deathsTotal??x.deaths??null,injuries:x.injuriesTotal??x.injuries??null,damageMillionUSD:x.damageMillionsDollarsTotal??x.damageMillionsDollars??null,housesDestroyed:x.housesDestroyedTotal??null,tsunami:x.tsunamiEventId?'yes':'no',latitude:x.latitude??null,longitude:x.longitude??null,eventId:x.id})),a.order);
   return {source:src('significant earthquakes',total,items.length),rows:rows.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 egTool('tsunamis','Tsunamis ranked by deaths or date.',args,
  async(a,{http})=>{const C:Record<number,string>={0:'unknown',1:'earthquake',2:'questionable earthquake',3:'earthquake and landslide',4:'volcano and earthquake',5:'volcano, earthquake and landslide',6:'volcano',7:'volcano and landslide',8:'landslide',9:'meteorological',10:'explosion',11:'astronomical tide'};
   const {items,total}=await load(http,'tsunamis',a);const rows=sortRows(items.map((x:any)=>({date:date(x),year:x.year,country:x.country??null,location:x.locationName??null,cause:C[x.causeCode]??null,earthquakeMagnitude:x.eqMagnitude??null,maxWaterHeightM:x.maxWaterHeight??null,runups:x.numRunups??null,deaths:x.deathsTotal??x.deaths??null,damageMillionUSD:x.damageMillionsDollarsTotal??null,oceanWide:x.oceanicTsunami?'yes':'no',latitude:x.latitude??null,longitude:x.longitude??null,eventId:x.id})),a.order);
   return {source:src('tsunami events',total,items.length),rows:rows.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 egTool('volcanoes','Significant volcanic eruptions ranked by deaths or date.',args,
  async(a,{http})=>{const {items,total}=await load(http,'volcanoes',a);const rows=sortRows(items.map((x:any)=>({date:date(x),year:x.year,volcano:x.name??null,country:x.country??null,location:x.location??null,vei:x.vei??null,agent:x.agent??null,deaths:x.deathsTotal??x.deaths??null,damageMillionUSD:x.damageMillionsDollarsTotal??null,tsunami:x.tsunamiEventId?'yes':'no',latitude:x.latitude??null,longitude:x.longitude??null,eventId:x.id})),a.order);
   return {source:src('significant volcanic eruptions',total,items.length),rows:rows.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
]};
})();

// Blender Open Data (studied 2026-12-03): opendata.blender.org/benchmarks/query/?...&response_type=datatables, the
// median Blender Benchmark score (samples per minute over three scenes) per device from users' submitted runs. Data CC0;
// robots.txt allows the query pages (content signal use=reference, ai-train=no; /snapshots/ is off limits).
export const blenderBenchmark:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://opendata.blender.org/benchmarks/query/?';
const GPU=['OPTIX','CUDA','HIP','METAL','ONEAPI'];
const q=(http:any,p:[string,string][])=>http.json(B+new URLSearchParams([...p,['response_type','datatables']]),{cacheMs:24*3600_000,timeoutMs:60_000});
const vnum=(v:string)=>v.split('.').map(n=>Number(n)||0).reduce((s,n)=>s*1000+n,0);
const versions=async(http:any)=>{const r=await q(http,[['group_by','blender_version']]);return (r.rows||[]).map((x:any[])=>({version:String(x[0]),median:x[1],runs:x[2]})).sort((a:any,b:any)=>vnum(b.version)-vnum(a.version));};
const pick=async(http:any,v?:string)=>{if(v)return v;const vs=await versions(http);return (vs.find((x:any)=>x.runs>=300)||vs[0]).version;};
return {id:'blender_benchmark',name:'Blender Open Data benchmark',description:'Blender Open Data: median Blender Benchmark rendering scores (samples per minute) of CPUs and GPUs from users\' submitted runs, per Blender version and GPU backend (OptiX, CUDA, HIP, Metal, oneAPI), with the number of runs behind each median.',tools:[
 egTool('gpus','GPUs ranked by median score for a Blender version.',{version:opt(str('Blender version (default the newest with at least 300 runs).',10)),backend:opt(oneOf(GPU,'Only one GPU backend.')),minRuns:opt(int('Leave out devices with fewer runs (default 3).',1,1000)),query:opt(str('Text in the device name (e.g. RTX, Radeon, M4).',40)),count:opt(int('How many (default 50).',1,500))},
  async(a,{http})=>{const v=await pick(http,a.version);const r=await q(http,[...(a.backend?[a.backend]:GPU).map(c=>['compute_type',c] as [string,string]),['group_by','device_name'],['group_by','compute_type'],['blender_version',v]]);
   let rows=(r.rows||[]).map((x:any[])=>({device:x[0],backend:x[1],medianScore:Math.round(10*x[2])/10,runs:x[3]})).filter((x:any)=>x.runs>=(a.minRuns??3));if(a.query){const t=a.query.toLowerCase();rows=rows.filter((x:any)=>x.device.toLowerCase().includes(t));}
   rows.sort((x:any,z:any)=>z.medianScore-x.medianScore);return {source:'Blender Open Data, Blender '+v+' GPU benchmark medians',rows:rows.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...x,blenderVersion:v}))};}),
 egTool('cpus','CPUs ranked by median score for a Blender version.',{version:opt(str('Blender version (default the newest with at least 300 runs).',10)),minRuns:opt(int('Leave out devices with fewer runs (default 3).',1,1000)),query:opt(str('Text in the device name (e.g. Ryzen, Xeon, Apple M4).',40)),count:opt(int('How many (default 50).',1,500))},
  async(a,{http})=>{const v=await pick(http,a.version);const r=await q(http,[['compute_type','CPU'],['group_by','device_name'],['blender_version',v]]);
   let rows=(r.rows||[]).map((x:any[])=>({device:x[0],medianScore:Math.round(10*x[1])/10,runs:x[2]})).filter((x:any)=>x.runs>=(a.minRuns??3));if(a.query){const t=a.query.toLowerCase();rows=rows.filter((x:any)=>x.device.toLowerCase().includes(t));}
   rows.sort((x:any,z:any)=>z.medianScore-x.medianScore);return {source:'Blender Open Data, Blender '+v+' CPU benchmark medians',rows:rows.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...x,blenderVersion:v}))};}),
 egTool('versions','Blender versions with the number of benchmark runs.',{},
  async(a,{http})=>({source:'Blender Open Data, runs per Blender version',rows:(await versions(http)).map((x:any)=>({version:x.version,runs:x.runs,medianScoreAllDevices:Math.round(10*x.median)/10}))})),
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

// Google Fonts catalogue (studied 2026-12-03): fonts.google.com/metadata/fonts, the JSON behind the Google Fonts
// website (no key; robots.txt allows it). About 1,960 open-source families with category, designers, styles, variable
// axes, languages, dates and Google's popularity and trending ranks (1 = most used).
export const googleFonts:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const load=async(http:any)=>{const r=await http.json('https://fonts.google.com/metadata/fonts',{cacheMs:24*3600_000,timeoutMs:60_000});const f=r.familyMetadataList||[];if(f.length<1000)throw Error('Google Fonts returned only '+f.length+' families.');return f;};
const row=(x:any)=>({family:x.family,category:x.category,designers:(x.designers||[]).join(', '),styles:Object.keys(x.fonts||{}).length,variableAxes:(x.axes||[]).map((a:any)=>a.tag).join(', ')||null,subsets:(x.subsets||[]).filter((s:string)=>s!=='menu').join(', '),popularityRank:x.popularity,trendingRank:x.trending,added:x.dateAdded,lastModified:x.lastModified,noto:x.isNoto?'yes':'no',url:'https://fonts.google.com/specimen/'+encodeURIComponent(x.family).replace(/%20/g,'+')});
return {id:'google_fonts',name:'Google Fonts',description:'The Google Fonts catalogue: about 1,960 open-source font families with category (serif, sans serif, display, handwriting, monospace), designers, number of styles, variable axes, scripts, date added and Google\'s popularity and trending ranks.',tools:[
 egTool('families','Font families by popularity, trending or newest, with filters.',{order:opt(oneOf(['popular','trending','newest','styles'],'Order (default popular).')),category:opt(oneOf(['Sans Serif','Serif','Display','Handwriting','Monospace'],'Category.')),subset:opt(str('Script subset (e.g. cyrillic, greek, japanese, arabic, devanagari).',30)),variableOnly:opt(A.bool('Only variable fonts.')),query:opt(str('Family or designer text.',60)),count:opt(int('How many (default 50).',1,2000))},
  async(a,{http})=>{let f=await load(http);if(a.category)f=f.filter((x:any)=>x.category===a.category);if(a.subset){const s=a.subset.toLowerCase();f=f.filter((x:any)=>(x.subsets||[]).includes(s));}if(a.variableOnly)f=f.filter((x:any)=>(x.axes||[]).length);if(a.query){const t=a.query.toLowerCase();f=f.filter((x:any)=>(x.family+' '+(x.designers||[]).join(' ')).toLowerCase().includes(t));}
   const o=a.order||'popular';f=[...f].sort((x:any,z:any)=>o==='trending'?x.trending-z.trending:o==='newest'?String(z.dateAdded).localeCompare(String(x.dateAdded)):o==='styles'?Object.keys(z.fonts||{}).length-Object.keys(x.fonts||{}).length:x.popularity-z.popularity);
   return {source:'Google Fonts catalogue',rows:f.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...row(x)}))};}),
 egTool('designers','Type designers ranked by number of families on Google Fonts.',{count:opt(int('How many (default 50).',1,1000))},
  async(a,{http})=>{const m=new Map<string,{n:number;best:number;top:string}>();for(const x of await load(http))for(const d of x.designers||[]){const o=m.get(d)||{n:0,best:1e9,top:''};o.n++;if(x.popularity<o.best){o.best=x.popularity;o.top=x.family;}m.set(d,o);}
   return {source:'Google Fonts catalogue',rows:[...m.entries()].sort((p,q)=>q[1].n-p[1].n||p[1].best-q[1].best).slice(0,a.count||50).map(([d,o],i)=>({rank:i+1,designer:d,families:o.n,mostPopular:o.top,mostPopularRank:o.best}))};}),
 egTool('categories','Families per category with the most popular in each.',{},
  async(a,{http})=>{const m=new Map<string,any[]>();for(const x of await load(http))m.set(x.category,[...(m.get(x.category)||[]),x]);
   return {source:'Google Fonts catalogue',rows:[...m.entries()].map(([c,v])=>{v.sort((p:any,q:any)=>p.popularity-q.popularity);return {category:c,families:v.length,variable:v.filter((x:any)=>(x.axes||[]).length).length,top5:v.slice(0,5).map((x:any)=>x.family).join(', ')};}).sort((p,q)=>q.families-p.families)};}),
]};
})();

// YGOPRODeck (studied 2026-12-03): db.ygoprodeck.com/api/v7/cardinfo.php?misc=yes, the whole Yu-Gi-Oh! card database
// (about 14,700 cards, 25 MB) in one call. The API guide asks clients to download the database and keep a local copy
// rather than call per card, so the file is read at most weekly. Card text is Konami's; data is free to use with
// credit. Views are YGOPRODeck page views (all-time and this week), prices the lowest listed per marketplace.
export const ygoprodeck:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
let memo:{at:number;rows:any[]}|null=null;
const num=(v:any)=>{const x=Number(v);return Number.isFinite(x)&&x>0?x:null;};
const load=async()=>{if(memo&&Date.now()-memo.at<24*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');
 const path=await d.dumpFile('https://db.ygoprodeck.com/api/v7/cardinfo.php?misc=yes',{maxAgeHours:168,maxMB:200,key:'ygoprodeck-cardinfo.json'});const data=JSON.parse(await readFile(path,'utf8')).data||[];
 const rows=data.map((c:any)=>{const m=c.misc_info?.[0]||{};const p=c.card_prices?.[0]||{};return {card:c.name,type:c.humanReadableCardType||c.type,race:c.race??null,attribute:c.attribute??null,archetype:c.archetype??null,level:c.level??null,atk:c.atk==null||c.atk<0?null:c.atk,def:c.def==null||c.def<0?null:c.def,views:m.views??0,viewsThisWeek:m.viewsweek??0,tcgDate:m.tcg_date??null,ocgDate:m.ocg_date??null,formats:(m.formats||[]).join(', '),tcgBan:c.banlist_info?.ban_tcg??null,ocgBan:c.banlist_info?.ban_ocg??null,sets:(c.card_sets||[]).length,tcgplayerUSD:num(p.tcgplayer_price),cardmarketEUR:num(p.cardmarket_price),ebayUSD:num(p.ebay_price),cardId:c.id,url:c.ygoprodeck_url}; });
 if(rows.length<12000)throw Error('YGOPRODeck returned only '+rows.length+' cards.');memo={at:Date.now(),rows};return rows;};
return {id:'ygoprodeck',name:'YGOPRODeck Yu-Gi-Oh! cards',description:'YGOPRODeck\'s Yu-Gi-Oh! card database: about 14,700 cards with type, attribute, archetype, level, ATK/DEF, release dates (TCG and OCG), ban-list status, number of printings, lowest prices on TCGplayer, Cardmarket and eBay, and YGOPRODeck page views all-time and this week.',tools:[
 egTool('cards','Cards ranked by views, views this week, price or newest, with filters.',{order:opt(oneOf(['views','week','price','newest','atk'],'Order (default views).')),type:opt(str('Type text (e.g. Effect Monster, Spell, Trap, Link Monster, XYZ).',30)),archetype:opt(str('Archetype (e.g. Blue-Eyes, Branded, Snake-Eye).',40)),banned:opt(oneOf(['Forbidden','Limited','Semi-Limited'],'TCG ban-list status.')),query:opt(str('Text in the name.',60)),count:opt(int('How many (default 50).',1,2000))},
  async(a)=>{let r=await load();if(a.type){const t=a.type.toLowerCase();r=r.filter((x:any)=>String(x.type).toLowerCase().includes(t));}if(a.archetype){const t=a.archetype.toLowerCase();r=r.filter((x:any)=>String(x.archetype||'').toLowerCase()===t);}if(a.banned)r=r.filter((x:any)=>x.tcgBan===a.banned);if(a.query){const t=a.query.toLowerCase();r=r.filter((x:any)=>x.card.toLowerCase().includes(t));}
   const o=a.order||'views';r=[...r].sort((x:any,z:any)=>o==='week'?z.viewsThisWeek-x.viewsThisWeek:o==='price'?(z.tcgplayerUSD??-1)-(x.tcgplayerUSD??-1):o==='newest'?String(z.tcgDate||z.ocgDate).localeCompare(String(x.tcgDate||x.ocgDate)):o==='atk'?(z.atk??-1)-(x.atk??-1):z.views-x.views);
   return {source:'YGOPRODeck card database',rows:r.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...x}))};}),
 egTool('archetypes','Archetypes ranked by total views or number of cards.',{order:opt(oneOf(['views','week','cards'],'Order (default views).')),count:opt(int('How many (default 50).',1,1000))},
  async(a)=>{const m=new Map<string,{n:number;v:number;w:number;top:string;tv:number}>();for(const x of await load()){if(!x.archetype)continue;const o=m.get(x.archetype)||{n:0,v:0,w:0,top:'',tv:-1};o.n++;o.v+=x.views;o.w+=x.viewsThisWeek;if(x.views>o.tv){o.tv=x.views;o.top=x.card;}m.set(x.archetype,o);}
   const k=a.order==='cards'?'n':a.order==='week'?'w':'v';return {source:'YGOPRODeck card database, by archetype',rows:[...m.entries()].sort((p:any,q:any)=>q[1][k]-p[1][k]).slice(0,a.count||50).map(([n,o],i)=>({rank:i+1,archetype:n,cards:o.n,views:o.v,viewsThisWeek:o.w,mostViewedCard:o.top}))};}),
]};
})();

// Retraction Watch database (studied 2026-12-03): api.labs.crossref.org/data/retractionwatch, the full CSV (about
// 74,000 notices, 68 MB) that Crossref publishes since acquiring the database in 2023; openly available with credit to
// Retraction Watch and Crossref. Read at most weekly and kept as compact rows in memory.
export const retractionWatch:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
type R={title:string;journal:string;publisher:string;countries:string[];reasons:string[];subjects:string[];nature:string;type:string;retracted:string|null;published:string|null;doi:string;retractionDoi:string;institution:string;authors:string};
let memo:{at:number;rows:R[]}|null=null;
const dt=(s:string)=>{const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s||'');return m?m[3]+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0'):null;};
const split=(s:string)=>String(s||'').split(';').map(x=>x.trim().replace(/^\+/,'')).filter(Boolean);
const load=async():Promise<R[]>=>{if(memo&&Date.now()-memo.at<24*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const {csvRows}=await import('@/app/raw/formats');
 const path=await d.dumpFile('https://api.labs.crossref.org/data/retractionwatch',{maxAgeHours:168,maxMB:400,key:'retractionwatch.csv'});
 const rows=csvRows(await readFile(path,'utf8')).map(x=>({title:x.Title,journal:x.Journal,publisher:x.Publisher,countries:[...new Set(split(x.Country))],reasons:split(x.Reason),subjects:split(x.Subject),nature:x.RetractionNature,type:x.ArticleType,retracted:dt(x.RetractionDate),published:dt(x.OriginalPaperDate),doi:x.OriginalPaperDOI,retractionDoi:x.RetractionDOI,institution:split(x.Institution)[0]||'',authors:x.Author}));
 if(rows.length<50000)throw Error('Retraction Watch file parsed to only '+rows.length+' notices.');memo={at:Date.now(),rows};return rows;};
const filt=(r:R[],a:any)=>{let x=r.filter(n=>n.nature===(a.nature||'Retraction'));if(a.since)x=x.filter(n=>(n.retracted||'')>=String(a.since));if(a.until)x=x.filter(n=>n.retracted&&n.retracted.slice(0,4)<=String(a.until));if(a.country){const c=a.country.toLowerCase();x=x.filter(n=>n.countries.some(k=>k.toLowerCase()===c));}if(a.publisher){const p=a.publisher.toLowerCase();x=x.filter(n=>n.publisher.toLowerCase().includes(p));}return x;};
const NAT=['Retraction','Expression of concern','Correction','Reinstatement'];
const common={nature:opt(oneOf(NAT,'Notice kind (default Retraction).')),since:opt(int('Retracted in or after this year.',1900,2100)),until:opt(int('Retracted in or before this year.',1900,2100)),country:opt(str('Author country (e.g. China, United States, India).',40)),publisher:opt(str('Publisher text (e.g. Elsevier, Hindawi, IEEE).',60))};
const rank=(m:Map<string,number>,label:string,count?:number)=>[...m.entries()].sort((p,q)=>q[1]-p[1]).slice(0,count||50).map(([k,n],i)=>({rank:i+1,[label]:k,notices:n}));
return {id:'retraction_watch',name:'Retraction Watch database',description:'The Retraction Watch database, published openly by Crossref: about 74,000 retractions, expressions of concern and corrections of scholarly papers since the 1920s, with journal, publisher, author countries, institution, subject, reasons (misconduct, paper mills, fake peer review, errors...), and original and retraction dates and DOIs.',tools:[
 egTool('rank','Countries, publishers, journals, reasons or subjects ranked by number of notices.',{by:oneOf(['country','publisher','journal','reason','subject'],'What to rank.'),...common,count:opt(int('How many (default 50).',1,1000))},
  async(a)=>{const m=new Map<string,number>();for(const n of filt(await load(),a)){const keys=a.by==='country'?n.countries:a.by==='reason'?n.reasons:a.by==='subject'?n.subjects:[a.by==='journal'?n.journal:n.publisher];for(const k of keys)if(k)m.set(k,(m.get(k)||0)+1);}
   return {source:'Retraction Watch database (Crossref), '+(a.nature||'Retraction').toLowerCase()+' notices by '+a.by,rows:rank(m,a.by,a.count)};}),
 egTool('by_year','Notices per year of retraction, with the share for paper-mill, fake peer review and misconduct reasons.',{...common},
  async(a)=>{const m=new Map<string,{n:number;pm:number;pr:number;mis:number}>();for(const n of filt(await load(),a)){if(!n.retracted)continue;const y=n.retracted.slice(0,4);const o=m.get(y)||{n:0,pm:0,pr:0,mis:0};o.n++;const r=n.reasons.join('|');if(/Paper Mill/i.test(r))o.pm++;if(/Peer Review/i.test(r))o.pr++;if(/Misconduct|Falsification|Fabrication|Plagiarism/i.test(r))o.mis++;m.set(y,o);}
   return {source:'Retraction Watch database (Crossref)',rows:[...m.entries()].sort((p,q)=>p[0].localeCompare(q[0])).map(([y,o])=>({year:Number(y),notices:o.n,paperMill:o.pm,peerReviewIssues:o.pr,misconductOrPlagiarism:o.mis}))};}),
 egTool('notices','Individual notices, newest first, matching title, journal, author or institution text.',{query:opt(str('Text in title, journal, authors or institution.',100)),...common,count:opt(int('How many (default 50).',1,1000))},
  async(a)=>{let r=filt(await load(),a);if(a.query){const t=a.query.toLowerCase();r=r.filter(n=>(n.title+' '+n.journal+' '+n.authors+' '+n.institution).toLowerCase().includes(t));}r=[...r].sort((x,z)=>String(z.retracted).localeCompare(String(x.retracted)));
   return {source:'Retraction Watch database (Crossref)',rows:r.slice(0,a.count||50).map(n=>({retracted:n.retracted,title:n.title,journal:n.journal,publisher:n.publisher,countries:n.countries.join(', '),institution:n.institution||null,reasons:n.reasons.join('; '),published:n.published,doi:n.doi?'https://doi.org/'+n.doi:null,retractionNotice:n.retractionDoi&&n.retractionDoi!=='unavailable'?'https://doi.org/'+n.retractionDoi:null}))};}),
]};
})();

// Directory of Open Access Journals (studied 2026-12-03): doaj.org/csv, the daily CSV of every listed journal (about
// 23,700, 26 MB). Journal metadata CC0; robots.txt allows /csv (only /search and account pages are disallowed). Read
// at most daily.
export const doaj:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
let memo:{at:number;rows:any[]}|null=null;
const usd=(s:string)=>{const m=/(\d[\d,.]*)\s*USD/.exec(s||'');return m?Number(m[1].replace(/,/g,'')):null;};
const load=async()=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const {csvRows}=await import('@/app/raw/formats');
 const path=await d.dumpFile('https://doaj.org/csv',{maxAgeHours:24,maxMB:200,key:'doaj-journals.csv'});
 const rows=csvRows(await readFile(path,'utf8')).map(x=>({journal:x['Journal title'],publisher:x.Publisher,country:x['Country of publisher'],subjects:x.Subjects,languages:x['Languages in which the journal accepts manuscripts'],license:x['Journal license'],apc:x.APC==='Yes'?'yes':'no',apcAmount:x['APC amount']||null,apcUSD:usd(x['APC amount']),weeksToPublication:Number(x['Average number of weeks between article submission and publication'])||null,review:x['Review process'],articles:Number(x['Number of Article Records'])||0,openSince:Number(x['When did the journal start to publish all content using an open license?'])||null,added:String(x['Added on Date']||'').slice(0,10)||null,issn:x['Journal EISSN (online version)']||x['Journal ISSN (print version)']||null,url:x['URL in DOAJ']||x['Journal URL']}));
 if(rows.length<15000)throw Error('DOAJ CSV parsed to only '+rows.length+' journals.');memo={at:Date.now(),rows};return rows;};
const med=(v:number[])=>{if(!v.length)return null;const s=[...v].sort((a,b)=>a-b);return s[Math.floor(s.length/2)];};
return {id:'doaj',name:'Directory of Open Access Journals',description:'The Directory of Open Access Journals (DOAJ): about 23,700 vetted open-access journals with publisher, country, subjects, languages, licence, article processing charge (APC) and its amount, peer-review type, weeks from submission to publication, articles indexed and date added.',tools:[
 egTool('journals','Journals ranked by articles indexed, APC, speed or newest, with filters.',{country:opt(str('Publisher country (e.g. Indonesia, United Kingdom, Brazil).',40)),subject:opt(str('Subject text (e.g. Medicine, Agriculture, Computer science).',60)),apc:opt(oneOf(['yes','no'],'Charges an APC or not.')),query:opt(str('Title or publisher text.',60)),order:opt(oneOf(['articles','apc','fastest','newest'],'Order (default articles).')),count:opt(int('How many (default 50).',1,2000))},
  async(a)=>{let r=await load();if(a.country){const c=a.country.toLowerCase();r=r.filter((x:any)=>x.country.toLowerCase().startsWith(c));}if(a.subject){const t=a.subject.toLowerCase();r=r.filter((x:any)=>x.subjects.toLowerCase().includes(t));}if(a.apc)r=r.filter((x:any)=>x.apc===a.apc);if(a.query){const t=a.query.toLowerCase();r=r.filter((x:any)=>(x.journal+' '+x.publisher).toLowerCase().includes(t));}
   const o=a.order||'articles';if(o==='apc')r=r.filter((x:any)=>x.apcUSD!=null);if(o==='fastest')r=r.filter((x:any)=>x.weeksToPublication);r=[...r].sort((x:any,z:any)=>o==='apc'?z.apcUSD-x.apcUSD:o==='fastest'?x.weeksToPublication-z.weeksToPublication:o==='newest'?String(z.added).localeCompare(String(x.added)):z.articles-x.articles);
   return {source:'Directory of Open Access Journals',rows:r.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...x}))};}),
 egTool('countries','Publisher countries ranked by journals, with the share charging APCs and the median USD APC.',{count:opt(int('How many (default 50).',1,300))},
  async(a)=>{const m=new Map<string,any[]>();for(const x of await load())m.set(x.country,[...(m.get(x.country)||[]),x]);
   return {source:'Directory of Open Access Journals',rows:[...m.entries()].sort((p,q)=>q[1].length-p[1].length).slice(0,a.count||50).map(([c,v],i)=>({rank:i+1,country:c,journals:v.length,withApcPercent:Math.round(1000*v.filter((x:any)=>x.apc==='yes').length/v.length)/10,medianApcUSD:med(v.map((x:any)=>x.apcUSD).filter((n:any)=>n!=null)),articles:v.reduce((s:number,x:any)=>s+x.articles,0)}))};}),
 egTool('publishers','Publishers ranked by journals in DOAJ.',{count:opt(int('How many (default 50).',1,1000))},
  async(a)=>{const m=new Map<string,{n:number;art:number;c:string;apc:number}>();for(const x of await load()){const o=m.get(x.publisher)||{n:0,art:0,c:x.country,apc:0};o.n++;o.art+=x.articles;if(x.apc==='yes')o.apc++;m.set(x.publisher,o);}
   return {source:'Directory of Open Access Journals',rows:[...m.entries()].sort((p,q)=>q[1].n-p[1].n).slice(0,a.count||50).map(([p,o],i)=>({rank:i+1,publisher:p,country:o.c,journals:o.n,withApc:o.apc,articles:o.art}))};}),
]};
})();
