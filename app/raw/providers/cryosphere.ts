import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Glaciers and snow. Specs: app/raw/sources/cryosphere.ts. NSIDC sea ice is left out: the noaadata.apps.nsidc.org host
// disallows all crawling in robots.txt.

const cyTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const cyCountry=(()=>{let n:Intl.DisplayNames|null=null;return (c:string)=>{try{n=n||new Intl.DisplayNames(['en'],{type:'region'});return c?n.of(c.toUpperCase())||c:null;}catch{return c||null;}};})();

// WGMS Fluctuations of Glaciers database (studied 2026-12-03): wgms.ch/downloads/DOI-WGMS-FoG-2026-02-10.zip (39 MB zip,
// one CSV per table; the change table alone unpacks to 815 MB and is never read). mass_balance.csv: glacier-wide annual,
// winter and summer balance (m water equivalent), ELA, AAR and area for about 510 glaciers, 1885-2025;
// front_variation.csv: length change (m) between surveys for about 2,600 glaciers; glacier.csv: names, coordinates and
// GTN-G regions. Open access under citation (CC BY 4.0 equivalent). The zip is read at most weekly; WGMS issues a new
// database version about once a year, so the URL is a constant to bump.
export const wgmsGlaciers:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://wgms.ch/downloads/DOI-WGMS-FoG-2026-02-10.zip';
type MB={year:number;annual:number|null;winter:number|null;summer:number|null;ela:number|null;aar:number|null;areaKm2:number|null};
type G={id:string;name:string;country:string;region:string|null;lat:number|null;lon:number|null;mb:MB[];front:{end:string;change:number}[]};
let memo:{at:number;rows:Map<string,G>}|null=null;
const load=async():Promise<Map<string,G>>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;const d=await import('@/app/raw/dump');
 const p=await d.dumpFile(URL,{maxAgeHours:168,maxMB:120,key:'wgms-fog.zip'});const m=new Map<string,G>();
 const g=(x:Record<string,string|null>)=>{const id=String(x.glacier_id);let o=m.get(id);if(!o){o={id,name:String(x.glacier_name||''),country:String(x.country||''),region:null,lat:null,lon:null,mb:[],front:[]};m.set(id,o);}return o;};
 for await(const x of d.records(p,{zipEntry:'mass_balance.csv'})){if(!x.glacier_id||!x.year)continue;const o=g(x);o.mb.push({year:+x.year,annual:d.num(x.annual_balance),winter:d.num(x.winter_balance),summer:d.num(x.summer_balance),ela:d.num(x.ela),aar:d.num(x.aar),areaKm2:x.area?Math.round(Number(x.area)/1e4)/100:null});}
 // Front variation: a glacier can have several survey series; the one with most surveys is kept.
 const fs=new Map<string,Map<string,{end:string;change:number}[]>>();
 for await(const x of d.records(p,{zipEntry:'front_variation.csv'})){const c=d.num(x.length_change);if(!x.glacier_id||c==null||!x.end_date)continue;g(x);const s=fs.get(x.glacier_id)||new Map();const l=s.get(String(x.series_id))||[];l.push({end:String(x.end_date),change:c});s.set(String(x.series_id),l);fs.set(x.glacier_id,s);}
 for(const [id,s] of fs){const best=[...s.values()].sort((p,q)=>q.length-p.length)[0];m.get(id)!.front=best.sort((p,q)=>p.end.localeCompare(q.end));}
 for await(const x of d.records(p,{zipEntry:'glacier.csv'})){const o=m.get(String(x.id));if(!o)continue;o.region=x.gtng_region?String(x.gtng_region).replace(/^\d+_/,'').replace(/_/g,' '):null;o.lat=d.num(x.latitude);o.lon=d.num(x.longitude);
  const nm=String(x.names||'').split('|')[0].trim();if(nm)o.name=nm;}
 for(const o of m.values())o.mb.sort((p,q)=>p.year-q.year);
 if([...m.values()].filter(o=>o.mb.length).length<400)throw Error('WGMS mass balance table parsed to too few glaciers.');memo={at:Date.now(),rows:m};return m;};
const r3=(x:number)=>Math.round(1000*x)/1000;
const base=(o:G)=>({glacier:o.name,country:cyCountry(o.country),countryCode:o.country,region:o.region,latitude:o.lat,longitude:o.lon,wgmsId:o.id});
const filt=(r:G[],a:any)=>{if(a.country){const c=a.country.toLowerCase();r=r.filter(o=>o.country.toLowerCase()===c||(cyCountry(o.country)||'').toLowerCase()===c);}if(a.region){const t=a.region.toLowerCase();r=r.filter(o=>(o.region||'').includes(t));}return r;};
const latestYear=(m:Map<string,G>)=>{const c=new Map<number,number>();for(const o of m.values())for(const b of o.mb)if(b.annual!=null)c.set(b.year,(c.get(b.year)||0)+1);return Math.max(...[...c.entries()].filter(([,n])=>n>=50).map(([y])=>y));};
const where={country:opt(str('Country name or ISO alpha-2 code (e.g. Switzerland, NO, US).',60)),region:opt(str('GTN-G glacier region text (e.g. central europe, alaska, scandinavia, south asia west).',60))};
return {id:'wgms_glaciers',name:'WGMS glacier mass balance and length change',description:'The World Glacier Monitoring Service\'s Fluctuations of Glaciers database: glacier-wide annual mass balance (metres of water equivalent) for about 510 glaciers since 1885 and front (length) changes for about 2,600 glaciers since the 1500s, with country, region and coordinates. Rank glaciers by mass loss, see each year\'s global picture, and follow one glacier.',tools:[
 cyTool('glaciers','Glaciers ranked by mean annual mass balance (most negative = fastest thinning) over a period.',{from:opt(int('First year (default ten years before the latest).',1900,2100)),to:opt(int('Last year (default latest).',1900,2100)),minYears:opt(int('Only glaciers measured in at least this many years of the period (default 80% of it).',1,200)),...where,order:opt(oneOf(['losing','gaining'],'Most loss first (default) or least.')),count:opt(int('How many (default 50).',1,600))},
  async(a,{})=>{const m=await load();const to=a.to||latestYear(m);const from=a.from||to-9;const need=a.minYears??Math.max(1,Math.ceil(0.8*(to-from+1)));const out:any[]=[];
   for(const o of filt([...m.values()],a)){const v=o.mb.filter(b=>b.year>=from&&b.year<=to&&b.annual!=null);if(v.length<need)continue;const s=v.reduce((p,b)=>p+(b.annual as number),0);out.push({...base(o),yearsMeasured:v.length,meanAnnualBalanceMwe:r3(s/v.length),cumulativeBalanceMwe:r3(s),latestYear:v[v.length-1].year,latestBalanceMwe:v[v.length-1].annual});}
   out.sort((p,q)=>a.order==='gaining'?q.meanAnnualBalanceMwe-p.meanAnnualBalanceMwe:p.meanAnnualBalanceMwe-q.meanAnnualBalanceMwe);
   return {source:'WGMS Fluctuations of Glaciers, annual mass balance '+from+'-'+to+' (m w.e.)',rows:out.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 cyTool('year','Glaciers ranked by annual mass balance in one hydrological year.',{year:opt(int('Year the balance year ends (default latest with broad reporting).',1900,2100)),...where,count:opt(int('How many (default 50).',1,600))},
  async(a,{})=>{const m=await load();const y=a.year||latestYear(m);const out:any[]=[];for(const o of filt([...m.values()],a)){const b=o.mb.find(x=>x.year===y&&x.annual!=null);if(b)out.push({...base(o),annualBalanceMwe:b.annual,winterBalanceMwe:b.winter,summerBalanceMwe:b.summer,equilibriumLineAltitudeM:b.ela,accumulationAreaRatio:b.aar,areaKm2:b.areaKm2});}
   out.sort((p,q)=>p.annualBalanceMwe-q.annualBalanceMwe);return {source:'WGMS Fluctuations of Glaciers, annual mass balance '+y+' (m w.e.)',rows:out.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 cyTool('by_year','Each year: glaciers reported, their mean and median annual balance and the share with a positive balance.',{from:opt(int('From year (default 1950).',1900,2100)),...where},
  async(a,{})=>{const m=await load();const c=new Map<number,number[]>();for(const o of filt([...m.values()],a))for(const b of o.mb)if(b.annual!=null&&b.year>=(a.from||1950)){const l=c.get(b.year)||[];l.push(b.annual);c.set(b.year,l);}
   const md=(l:number[])=>{const s=[...l].sort((p,q)=>p-q),n=s.length;return n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2;};
   return {source:'WGMS Fluctuations of Glaciers, all reported glacier-wide annual balances (m w.e.)',rows:[...c.entries()].sort((p,q)=>p[0]-q[0]).map(([y,l])=>({year:y,glaciers:l.length,meanBalanceMwe:r3(l.reduce((p,v)=>p+v,0)/l.length),medianBalanceMwe:r3(md(l)),positiveShare:r3(l.filter(v=>v>0).length/l.length)}))};}),
 cyTool('countries','Countries ranked by glaciers with mass-balance measurements, with their mean balance over the last ten years.',{count:opt(int('How many (default 60).',1,100))},
  async(a,{})=>{const m=await load();const to=latestYear(m);const c=new Map<string,{g:number;v:number[];front:number}>();
   for(const o of m.values()){const x=c.get(o.country)||{g:0,v:[],front:0};if(o.mb.some(b=>b.annual!=null))x.g++;if(o.front.length)x.front++;for(const b of o.mb)if(b.annual!=null&&b.year>to-10)x.v.push(b.annual);c.set(o.country,x);}
   const r=[...c.entries()].filter(([,x])=>x.g||x.front).map(([k,x])=>({country:cyCountry(k),countryCode:k,massBalanceGlaciers:x.g,frontVariationGlaciers:x.front,meanBalanceLast10YearsMwe:x.v.length?r3(x.v.reduce((p,v)=>p+v,0)/x.v.length):null,glacierYearsLast10:x.v.length})).sort((p,q)=>q.massBalanceGlaciers-p.massBalanceGlaciers||q.frontVariationGlaciers-p.frontVariationGlaciers);
   return {source:'WGMS Fluctuations of Glaciers ('+(to-9)+'-'+to+' for the mean)',rows:r.slice(0,a.count||60).map((x,i)=>({rank:i+1,...x}))};}),
 cyTool('retreat','Glaciers ranked by total front (length) change since a year, from repeated terminus surveys.',{since:opt(int('Surveys ending in or after this year (default 1950).',1500,2100)),minSurveys:opt(int('Only glaciers with at least this many surveys in the period (default 10).',1,500)),...where,order:opt(oneOf(['retreat','advance'],'Most retreat first (default) or most advance.')),count:opt(int('How many (default 50).',1,2600))},
  async(a,{})=>{const m=await load();const since=String(a.since||1950);const out:any[]=[];
   for(const o of filt([...m.values()],a)){const f=o.front.filter(x=>x.end>=since);if(f.length<(a.minSurveys??10))continue;const s=f.reduce((p,x)=>p+x.change,0);out.push({...base(o),totalLengthChangeM:Math.round(s),surveys:f.length,firstSurveyEnd:f[0].end,lastSurveyEnd:f[f.length-1].end});}
   out.sort((p,q)=>a.order==='advance'?q.totalLengthChangeM-p.totalLengthChangeM:p.totalLengthChangeM-q.totalLengthChangeM);
   return {source:'WGMS Fluctuations of Glaciers, front variation since '+since+' (m; negative = retreat)',rows:out.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 cyTool('glacier','One glacier\'s mass balance series (and its length-change surveys).',{glacier:str('Glacier name (e.g. Hintereisferner, Storglaciaeren, South Cascade) or WGMS id.',80),what:opt(oneOf(['mass_balance','length'],'Mass balance (default) or length-change surveys.'))},
  async(a,{})=>{const m=await load();const t=a.glacier.trim().toLowerCase();const all=[...m.values()];const pref=(o:G)=>o.mb.length*10+o.front.length;
   const o=m.get(a.glacier.trim())||all.filter(x=>x.name.toLowerCase()===t).sort((p,q)=>pref(q)-pref(p))[0]||all.filter(x=>x.name.toLowerCase().includes(t)).sort((p,q)=>pref(q)-pref(p))[0];
   if(!o)throw Error('No WGMS glacier matches "'+a.glacier+'".');
   if(a.what==='length'){let c=0;return {source:'WGMS front variation, '+o.name,glacier:base(o),rows:o.front.map(x=>{c+=x.change;return {surveyEnd:x.end,lengthChangeM:x.change,cumulativeM:Math.round(c)};})};}
   let c=0;return {source:'WGMS mass balance, '+o.name+' (m w.e.)',glacier:base(o),rows:o.mb.map(b=>{if(b.annual!=null)c+=b.annual;return {year:b.year,annualBalanceMwe:b.annual,winterBalanceMwe:b.winter,summerBalanceMwe:b.summer,cumulativeMwe:r3(c),equilibriumLineAltitudeM:b.ela,accumulationAreaRatio:b.aar,areaKm2:b.areaKm2};})};}),
]};
})();

// Rutgers University Global Snow Lab (studied 2026-12-03): climate.rutgers.edu/snowcover/190km/files/moncov.*.txt,
// monthly Northern Hemisphere snow cover extent (km²) since November 1966 from the NOAA snow chart Climate Data Record,
// for the hemisphere (land, with Greenland), Eurasia, North America with and without Greenland. Plain text, three
// columns (year, month, km²). robots.txt disallows only site-admin paths. The old /snowcover/files/ path redirects to
// plain http, so the https /190km/ path is used.
export const rutgersSnow:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const B='https://climate.rutgers.edu/snowcover/190km/files/';
const REG:Record<string,{file:string;name:string}>={northern_hemisphere:{file:'moncov.nhland.txt',name:'Northern Hemisphere'},eurasia:{file:'moncov.eurasia.txt',name:'Eurasia'},north_america:{file:'moncov.namgnld.txt',name:'North America (with Greenland)'},north_america_no_greenland:{file:'moncov.nam.txt',name:'North America (without Greenland)'}};
const MON=['January','February','March','April','May','June','July','August','September','October','November','December'];
type M={year:number;month:number;km2:number};
const load=async(http:any,reg:string):Promise<M[]>=>{const t=String(await http.text(B+REG[reg].file,{cacheMs:24*3600_000,timeoutMs:60_000}));
 const r=t.split(/\r?\n/).map(l=>l.trim().split(/\s+/)).filter(f=>f.length===3&&/^\d{4}$/.test(f[0])).map(f=>({year:+f[0],month:+f[1],km2:+f[2]})).filter(x=>x.km2>=0&&x.month>=1&&x.month<=12);
 if(r.length<600)throw Error('Rutgers snow cover file parsed to only '+r.length+' months.');return r;};
const mkm=(x:number)=>Math.round(x/1e4)/100;
const clim=(r:M[],month:number)=>{const v=r.filter(x=>x.month===month&&x.year>=1991&&x.year<=2020).map(x=>x.km2);return v.length?v.reduce((p,q)=>p+q,0)/v.length:null;};
const region=opt(oneOf(Object.keys(REG),'Region (default northern_hemisphere).'));
return {id:'rutgers_snow',name:'Rutgers Global Snow Lab snow cover extent',description:'Rutgers University Global Snow Lab\'s monthly Northern Hemisphere snow cover extent since 1966 (NOAA snow chart Climate Data Record): the hemisphere, Eurasia and North America, in million km², with anomalies against 1991-2020 and the years ranked for any month.',tools:[
 cyTool('latest','Latest month for each region with its 1991-2020 anomaly and rank among the same month of all years.',{},
  async(a,{http})=>{const out=[];for(const k of Object.keys(REG)){const r=await load(http,k);const l=r[r.length-1];const c=clim(r,l.month);const same=r.filter(x=>x.month===l.month).sort((p,q)=>q.km2-p.km2);
   out.push({region:REG[k].name,key:k,month:l.year+'-'+String(l.month).padStart(2,'0'),extentMillionKm2:mkm(l.km2),normal1991to2020MillionKm2:c==null?null:mkm(c),anomalyMillionKm2:c==null?null:mkm(l.km2-c),rankLargest:same.findIndex(x=>x===l)+1,yearsOfRecord:same.length});}
   return {source:'Rutgers Global Snow Lab, monthly snow cover extent',rows:out};}),
 cyTool('month_ranking','Years ranked by snow cover extent in one calendar month (largest or smallest).',{month:int('Calendar month 1-12.',1,12),region,order:opt(oneOf(['largest','smallest'],'Order (default smallest).')),count:opt(int('How many (default 20).',1,70))},
  async(a,{http})=>{const k=a.region||'northern_hemisphere';const r=await load(http,k);const c=clim(r,a.month);const v=r.filter(x=>x.month===a.month).sort((p,q)=>a.order==='largest'?q.km2-p.km2:p.km2-q.km2);
   return {source:'Rutgers Global Snow Lab, '+REG[k].name+', '+MON[a.month-1]+' snow cover (million km²)',rows:v.slice(0,a.count||20).map((x,i)=>({rank:i+1,year:x.year,extentMillionKm2:mkm(x.km2),anomalyMillionKm2:c==null?null:mkm(x.km2-c)}))};}),
 cyTool('history','Monthly or annual-mean snow cover extent over time.',{region,period:opt(oneOf(['month','year'],'Period (default year: mean of complete years).')),month:opt(int('Only this calendar month (period month).',1,12)),from:opt(int('From year (default 1967).',1966,2100))},
  async(a,{http})=>{const k=a.region||'northern_hemisphere';const r=(await load(http,k)).filter(x=>x.year>=(a.from||1967));
   if(a.period==='month'){const c=new Map<number,number|null>();const all=await load(http,k);for(let i=1;i<=12;i++)c.set(i,clim(all,i));return {source:'Rutgers Global Snow Lab, '+REG[k].name+', monthly (million km²)',rows:r.filter(x=>!a.month||x.month===a.month).map(x=>{const n=c.get(x.month);return {month:x.year+'-'+String(x.month).padStart(2,'0'),extentMillionKm2:mkm(x.km2),anomalyMillionKm2:n==null?null:mkm(x.km2-n)};})};}
   const y=new Map<number,number[]>();for(const x of r){const l=y.get(x.year)||[];l.push(x.km2);y.set(x.year,l);}
   return {source:'Rutgers Global Snow Lab, '+REG[k].name+', annual mean of complete years (million km²)',rows:[...y.entries()].filter(([,l])=>l.length===12).map(([yr,l])=>({year:yr,meanExtentMillionKm2:mkm(l.reduce((p,q)=>p+q,0)/12),maxExtentMillionKm2:mkm(Math.max(...l)),minExtentMillionKm2:mkm(Math.min(...l))}))};}),
]};
})();
