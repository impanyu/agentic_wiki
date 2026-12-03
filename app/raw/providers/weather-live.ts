import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): NWS public alerts API (api.weather.gov, needs a User-Agent), NOAA Space Weather
// Prediction Center JSON products (services.swpc.noaa.gov), and the NRCS Air and Water Database REST API for SNOTEL
// (wcc.sc.egov.usda.gov/awdbRestApi; at most 1000 station-elements per call and medians only work per state).

const wlTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const wlR=(v:any,d=1)=>v==null||!isFinite(Number(v))?null:Math.round(Number(v)*10**d)/10**d;

export const nwsAlerts:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://api.weather.gov/alerts/active';
const H={headers:{Accept:'application/geo+json'},cacheMs:5*60_000,timeoutMs:60_000};
const NAMES:Record<string,string>={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming',PR:'Puerto Rico',GU:'Guam',VI:'US Virgin Islands',AS:'American Samoa',MP:'Northern Mariana Islands'};
const MARINE:Record<string,string>={AM:'Western Atlantic waters',AN:'Northwest Atlantic waters',GM:'Gulf of America waters',LC:'Lake St. Clair',LE:'Lake Erie',LH:'Lake Huron',LM:'Lake Michigan',LO:'Lake Ontario',LS:'Lake Superior',SL:'St. Lawrence River',PH:'Hawaiian waters',PK:'Alaskan waters',PM:'Mariana Islands waters',PS:'American Samoa waters',PZ:'Eastern Pacific waters'};
const SEV=['Extreme','Severe','Moderate','Minor','Unknown'];
const feats=async(http:any,q:string)=>((await http.json(B+'?status=actual&message_type=alert'+q,H)).features||[]).map((f:any)=>f.properties);
return {id:'nws_alerts',name:'National Weather Service active alerts',description:'Every weather warning, watch and advisory currently in effect from the US National Weather Service: tornado, flood, winter storm, heat, fire weather, marine and other alerts, with severity, affected areas and expiry.',tools:[
 wlTool('active','Alerts in effect now, most severe first.',{state:opt(str('Two-letter state or marine area code (e.g. TX, GM).',2)),event:opt(str('Event name text (e.g. Tornado Warning, Winter Storm).',60)),severity:opt(oneOf(SEV,'Only this severity.')),count:opt(int('How many (default 100, up to 500).',1,500))},
  async(a,{http})=>{let q='';if(a.state)q+='&area='+encodeURIComponent(a.state.toUpperCase());if(a.severity)q+='&severity='+a.severity;
   let r=await feats(http,q);if(a.event){const e=a.event.toLowerCase();r=r.filter((p:any)=>String(p.event).toLowerCase().includes(e));}
   r.sort((x:any,z:any)=>SEV.indexOf(x.severity)-SEV.indexOf(z.severity)||String(x.expires).localeCompare(String(z.expires)));
   return {source:'NWS active alerts',rows:r.slice(0,a.count||100).map((p:any)=>({event:p.event,severity:p.severity,urgency:p.urgency,certainty:p.certainty,area:String(p.areaDesc||'').slice(0,400),sender:p.senderName,effective:p.effective,expires:p.expires,headline:p.headline,id:p.id}))};}),
 wlTool('states','States and marine areas ranked by alerts in effect now.',{},
  async(_a,{http})=>{const c=await http.json(B+'/count',{cacheMs:5*60_000,timeoutMs:60_000});const e=Object.entries(c.areas||{}).sort((x:any,z:any)=>z[1]-x[1]);
   return {source:'NWS active alert counts ('+c.total+' total, '+c.land+' land, '+c.marine+' marine)',rows:e.map(([k,v],i)=>({rank:i+1,area:k,name:NAMES[k]||MARINE[k]||null,marine:!NAMES[k],alerts:v}))};}),
 wlTool('events','Alert types ranked by how many are in effect now.',{state:opt(str('Two-letter state or marine area code.',2))},
  async(a,{http})=>{const r=await feats(http,a.state?'&area='+encodeURIComponent(a.state.toUpperCase()):'');const m=new Map<string,{n:number;sev:string;senders:Set<string>}>();
   for(const p of r){const o=m.get(p.event)||{n:0,sev:p.severity,senders:new Set<string>()};o.n++;o.senders.add(p.senderName);m.set(p.event,o);}
   const e=[...m.entries()].sort((x,z)=>z[1].n-x[1].n);
   return {source:'NWS active alerts'+(a.state?' in '+a.state.toUpperCase():''),rows:e.map(([k,v],i)=>({rank:i+1,event:k,alerts:v.n,severity:v.sev,offices:v.senders.size}))};}),
]};
})();

export const swpc:ProviderDef=(()=>{
const {int,opt,bool}=A;
const S='https://services.swpc.noaa.gov/';
const g=(http:any,p:string,ms=10*60_000)=>http.json(S+p,{cacheMs:ms,timeoutMs:60_000});
const flux=(c:string)=>{const m=/^([ABCMX])([\d.]+)/.exec(c||'');if(!m)return 0;return {A:1e-8,B:1e-7,C:1e-6,M:1e-5,X:1e-4}[m[1] as 'A']*Number(m[2]);};
return {id:'swpc',name:'NOAA Space Weather Prediction Center',description:'Space weather from NOAA\'s Space Weather Prediction Center: the planetary K index of geomagnetic activity (observed and 3-day forecast), solar X-ray flares seen by GOES satellites in the last 7 days, the current NOAA space weather scales, and the monthly sunspot number since 1749.',tools:[
 wlTool('kp','Planetary K index (0-9 geomagnetic activity) every 3 hours: the last 7 days observed and the 3-day forecast.',{forecastOnly:opt(bool('Only predicted values.'))},
  async(a,{http})=>{const r=await g(http,'products/noaa-planetary-k-index-forecast.json');const rows=(Array.isArray(r[0])?r.slice(1).map((x:any)=>({time_tag:x[0],kp:x[1],observed:x[2],noaa_scale:x[3]})):r).map((x:any)=>({time:x.time_tag,kp:wlR(x.kp,2),status:x.observed,stormScale:x.noaa_scale||null}));
   return {source:'NOAA SWPC planetary K index',rows:a.forecastOnly?rows.filter((x:any)=>x.status==='predicted'):rows};}),
 wlTool('flares','Solar X-ray flares in the last 7 days, strongest first.',{count:opt(int('How many (default 50).',1,200))},
  async(a,{http})=>{const r=await g(http,'json/goes/primary/xray-flares-7-day.json');const s=r.filter((x:any)=>x.max_class).sort((x:any,z:any)=>flux(z.max_class)-flux(x.max_class));
   return {source:'NOAA SWPC GOES X-ray flares, last 7 days',rows:s.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,peakClass:x.max_class,peakTime:x.max_time,begin:x.begin_time,end:x.end_time,peakFlux:x.max_xrlong,satellite:'GOES-'+x.satellite}))};}),
 wlTool('scales','Current NOAA space weather scales (radio blackouts R, solar radiation storms S, geomagnetic storms G) and the 3-day outlook.',{},
  async(_a,{http})=>{const r=await g(http,'products/noaa-scales.json');const lab:Record<string,string>={'-1':'24 hours ago','0':'now','1':'today','2':'tomorrow','3':'day after tomorrow'};
   return {source:'NOAA SWPC space weather scales',rows:Object.entries(r).map(([k,v]:any)=>({when:lab[k]||k,date:v.DateStamp,radioBlackout:v.R?.Scale!=null?'R'+v.R.Scale:null,radioBlackoutMinorChance:v.R?.MinorProb!=null?Number(v.R.MinorProb):null,radioBlackoutMajorChance:v.R?.MajorProb!=null?Number(v.R.MajorProb):null,radiationStorm:v.S?.Scale!=null?'S'+v.S.Scale:null,radiationStormChance:v.S?.Prob!=null?Number(v.S.Prob):null,geomagneticStorm:v.G?.Scale!=null?'G'+v.G.Scale:null}))};}),
 wlTool('sunspots','Monthly (or yearly) sunspot number and 10.7 cm solar radio flux since 1749.',{yearly:opt(bool('Yearly averages.')),from:opt(int('From year.',1749,2100))},
  async(a,{http})=>{const r=await g(http,'json/solar-cycle/observed-solar-cycle-indices.json',24*3600_000);const v=(x:any)=>x==null||x<0?null:x;
   let rows=r.map((x:any)=>({month:x['time-tag'],sunspotNumber:v(x.ssn),smoothedSunspotNumber:v(x.smoothed_ssn),radioFlux:v(x['f10.7'])})).filter((x:any)=>!a.from||Number(x.month.slice(0,4))>=a.from);
   if(a.yearly){const m=new Map<number,number[]>();for(const x of rows){const y=Number(x.month.slice(0,4));if(x.sunspotNumber!=null)m.set(y,[...(m.get(y)||[]),x.sunspotNumber]);}
    rows=[...m.entries()].map(([y,l])=>({year:y,sunspotNumber:wlR(l.reduce((s,n)=>s+n,0)/l.length),months:l.length}));}
   return {source:'NOAA SWPC observed solar cycle indices (SILSO sunspot number)',rows};}),
]};
})();

export const snotel:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const W='https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/';
const STATES=['AK','AZ','CA','CO','ID','MT','NV','NM','OR','SD','UT','WA','WY'];
const stations=async(http:any)=>(await http.json(W+'stations?stationTriplets=*:*:SNTL&activeOnly=true&returnStationElements=false&returnForecastPointMetadata=false&returnReservoirMetadata=false',{cacheMs:7*24*3600_000,timeoutMs:120_000})) as any[];
const day=(d:Date)=>d.toISOString().slice(0,10);
const current=async(http:any,st:string,el:string)=>{const e=new Date(),b=new Date(Date.now()-4*86400_000);
 const r=await http.json(W+'data?stationTriplets=*:'+st+':SNTL&elements='+el+'&duration=DAILY&beginDate='+day(b)+'&endDate='+day(e)+'&centralTendencyType=MEDIAN',{cacheMs:3*3600_000,timeoutMs:120_000});
 return (r as any[]).map(x=>{const vs=(x.data?.[0]?.values||[]).filter((v:any)=>v.value!=null);const l=vs[vs.length-1];return l?{triplet:x.stationTriplet,date:l.date,value:l.value,median:l.median??null,peak:x.data[0].timingCentralTendencies?.medianPeak?.value??null}:null;}).filter(Boolean) as any[];};
const pool=async<T,U>(xs:T[],n:number,f:(x:T)=>Promise<U>)=>{const out:U[]=new Array(xs.length);let i=0;await Promise.all(Array.from({length:n},async()=>{while(i<xs.length){const k=i++;out[k]=await f(xs[k]);}}));return out;};
const find=async(http:any,s:string)=>{const all=await stations(http);if(/^\d+:[A-Z]{2}:SNTL$/i.test(s))return all.find(x=>x.stationTriplet===s.toUpperCase());const t=s.toLowerCase();return all.find(x=>x.name.toLowerCase()===t)||all.find(x=>x.name.toLowerCase().includes(t));};
return {id:'snotel',name:'NRCS SNOTEL snowpack network',description:'About 900 automated snow monitoring stations (SNOTEL) in the mountains of the western US and Alaska run by the USDA Natural Resources Conservation Service: daily snow water equivalent and snow depth with the 1991-2020 median for the date, station metadata and long-term records.',tools:[
 wlTool('stations','SNOTEL stations with location and elevation.',{state:opt(oneOf(STATES,'Only this state.')),query:opt(str('Text in the station name.',60))},
  async(a,{http})=>{let r=await stations(http);if(a.state)r=r.filter(x=>x.stateCode===a.state);if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>x.name.toLowerCase().includes(t));}
   return {source:'NRCS AWDB station metadata',rows:r.map(x=>({station:x.name,triplet:x.stationTriplet,state:x.stateCode,county:x.countyName,elevationFt:x.elevation,lat:x.latitude,lon:x.longitude,since:String(x.beginDate).slice(0,10)}))};}),
 wlTool('snowpack','Stations ranked by current snow water equivalent (or snow depth), with the median for the date and percent of median.',{state:opt(oneOf(STATES,'Only this state (default all).')),element:opt(oneOf(['swe','depth'],'Snow water equivalent (default) or snow depth.')),by:opt(oneOf(['amount','percentOfMedian'],'Order (default amount).')),count:opt(int('How many (default 50, up to 1000).',1,1000))},
  async(a,{http})=>{const el=a.element==='depth'?'SNWD':'WTEQ';const sts=a.state?[a.state]:STATES;const meta=new Map((await stations(http)).map(x=>[x.stationTriplet,x]));
   const all=(await pool(sts,4,s=>current(http,s,el))).flat();
   const rows=all.map(x=>{const m=meta.get(x.triplet)||{};return {station:m.name||x.triplet,state:m.stateCode,elevationFt:m.elevation??null,date:x.date,inches:x.value,medianInches:x.median,percentOfMedian:x.median>0?Math.round(100*x.value/x.median):null,medianPeakInches:wlR(x.peak),triplet:x.triplet};});
   const key=a.by==='percentOfMedian'?'percentOfMedian':'inches';const kv=(x:any)=>key==='percentOfMedian'&&!(x.medianInches>=1)?-1:(x[key]??-1);rows.sort((x:any,z:any)=>kv(z)-kv(x));
   return {source:'NRCS SNOTEL daily '+(el==='WTEQ'?'snow water equivalent':'snow depth')+' (median 1991-2020)',rows:rows.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 wlTool('states','States ranked by snowpack as a percent of median (sum of station snow water equivalent over sum of medians).',{},
  async(_a,{http})=>{const r=await pool(STATES,4,async s=>{const x=(await current(http,s,'WTEQ')).filter(v=>v.median!=null);const sv=x.reduce((t,v)=>t+v.value,0),sm=x.reduce((t,v)=>t+v.median,0);
    return {state:s,stations:x.length,averageSweInches:x.length?wlR(sv/x.length):null,percentOfMedian:sm>0?Math.round(100*sv/sm):null};});
   r.sort((x,z)=>(z.percentOfMedian??-1)-(x.percentOfMedian??-1));return {source:'NRCS SNOTEL daily snow water equivalent vs 1991-2020 median',rows:r.map((x,i)=>({rank:i+1,...x}))};}),
 wlTool('history','One station\'s yearly peak snow water equivalent and April 1 value for its whole record, or daily values for one water year.',{station:str('Station name or triplet (e.g. 303:CO:SNTL).',80),waterYear:opt(int('Daily values for this water year (Oct-Sep, named by the ending year).',1960,2100))},
  async(a,{http})=>{const s=await find(http,a.station);if(!s)throw Error('No SNOTEL station matches "'+a.station+'".');
   const b=a.waterYear?(a.waterYear-1)+'-10-01':String(s.beginDate).slice(0,10),e=a.waterYear?a.waterYear+'-09-30':day(new Date());
   const r=await http.json(W+'data?stationTriplets='+s.stationTriplet+'&elements=WTEQ&duration=DAILY&beginDate='+b+'&endDate='+e+(a.waterYear?'&centralTendencyType=MEDIAN':''),{cacheMs:12*3600_000,timeoutMs:120_000});
   const vs=((r as any[])[0]?.data?.[0]?.values||[]).filter((v:any)=>v.value!=null);const lab=s.name+' ('+s.stationTriplet+', '+s.elevation+' ft)';
   if(a.waterYear)return {source:'NRCS SNOTEL '+lab+', water year '+a.waterYear,rows:vs.map((v:any)=>({date:v.date,sweInches:v.value,medianInches:v.median??null}))};
   const m=new Map<number,{peak:number;peakDate:string;apr1:number|null;days:number}>();
   for(const v of vs){const d=new Date(v.date);const wy=d.getUTCMonth()>=9?d.getUTCFullYear()+1:d.getUTCFullYear();const o=m.get(wy)||{peak:-1,peakDate:'',apr1:null,days:0};o.days++;if(v.value>o.peak){o.peak=v.value;o.peakDate=v.date;}if(v.date.slice(5)==='04-01')o.apr1=v.value;m.set(wy,o);}
   return {source:'NRCS SNOTEL '+lab,rows:[...m.entries()].filter(([,o])=>o.days>=60).sort((x,z)=>x[0]-z[0]).map(([y,o])=>({waterYear:y,peakSweInches:o.peak,peakDate:o.peakDate,april1SweInches:o.apr1,daysReported:o.days}))};}),
]};
})();
