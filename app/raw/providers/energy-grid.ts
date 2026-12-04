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
