import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// The ocean: marine biodiversity, sea level and coral reef heat stress. Specs: app/raw/sources/ocean.ts.

const ocTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// OBIS, the Ocean Biodiversity Information System (studied 2026-12-03): api.obis.org/v3, keyless JSON API of IOC-UNESCO
// (about 260 million occurrence records, 169,000 species, 7,300 datasets). /statistics gives totals for a marine area,
// /checklist the taxa ranked by records, /checklist/redlist those on the IUCN Red List, /area the 799 named areas
// (exclusive economic zones, IHO seas, large marine ecosystems, marine World Heritage sites, EBSAs, high seas).
// robots.txt on obis.org blocks only named SEO crawlers; api.obis.org has none.
export const obis:ProviderDef=(()=>{
const {str,int,opt,oneOf,bool}=A;
const B='https://api.obis.org/v3/';
const TYPES:Record<string,string>={country:'obis',sea:'iho',large_marine_ecosystem:'lme',world_heritage:'mwhs',ebsa:'ebsa',high_seas:'abnj'};
type Area={id:string;name:string;type:string};
const areas=async(http:any):Promise<Area[]>=>{const j=await http.json(B+'area',{cacheMs:7*24*3600_000,timeoutMs:60_000});const r=(j.results||[]) as Area[];if(r.length<500)throw Error('OBIS returned only '+r.length+' areas.');return r;};
const find=async(http:any,name:string)=>{const r=await areas(http);const t=name.trim().toLowerCase();
 const hit=r.find(a=>a.name.toLowerCase()===t+': all')||r.find(a=>a.name.toLowerCase()===t)||r.find(a=>a.name.toLowerCase().startsWith(t))||r.find(a=>a.name.toLowerCase().includes(t));
 if(!hit)throw Error('No OBIS area named "'+name+'". Countries are exclusive economic zones by English name; seas by IHO name (e.g. "Adriatic Sea"); large marine ecosystems (e.g. "Agulhas Current").');return hit;};
const stats=async(http:any,q:string)=>http.json(B+'statistics?'+q,{cacheMs:7*24*3600_000,timeoutMs:60_000});
const label=(a:Area)=>a.name.replace(/: all$/,'');
// Countries: "X: all" is the whole EEZ with overseas parts; parts ("X: Y") and joint regimes ("X - Y") are left out.
const pick=(r:Area[],type:string)=>{let x=r.filter(a=>a.type===TYPES[type]);if(type==='country'){const whole=new Set(x.filter(a=>/: all$/.test(a.name)).map(label));x=x.filter(a=>/: all$/.test(a.name)||(!a.name.includes(':')&&!a.name.includes(' - ')&&!whole.has(a.name)));}return x;};
const memo=new Map<string,{at:number;rows:any[]}>();
const ranked=async(http:any,type:string)=>{const m=memo.get(type);if(m&&Date.now()-m.at<24*3600_000)return m.rows;const list=pick(await areas(http),type);const out:any[]=[];
 for(let i=0;i<list.length;i+=4)await Promise.all(list.slice(i,i+4).map(async a=>{const s=await stats(http,'areaid='+a.id);out.push({area:label(a),areaId:a.id,species:s.species,taxa:s.taxa,records:s.records,datasets:s.datasets,firstYear:s.yearrange?.[0]??null,lastYear:s.yearrange?.[1]??null});}));
 memo.set(type,{at:Date.now(),rows:out});return out;};
const q=(o:Record<string,any>)=>Object.entries(o).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>k+'='+encodeURIComponent(String(v))).join('&');
const hab=(t:any)=>['marine','brackish','freshwater','terrestrial'].filter(k=>t['is_'+k]).join(', ')||null;
return {id:'obis',name:'OBIS (Ocean Biodiversity Information System)',description:'IOC-UNESCO\'s Ocean Biodiversity Information System: about 260 million occurrence records of 169,000 marine species from 7,300 datasets. Species counts for every exclusive economic zone, sea, large marine ecosystem and marine World Heritage site; species ranked by records in an area or taxon; IUCN Red List species; contributing institutions; records per year.',tools:[
 ocTool('overview','Totals for the whole ocean or one area: records, species, taxa, datasets, year range and records by group (birds, fish, mammals, other).',{area:opt(str('Area name: a country (its EEZ), sea, large marine ecosystem or World Heritage site. Default whole ocean.',100))},
  async(a,{http})=>{const ar=a.area?await find(http,a.area):null;const p=ar?'areaid='+ar.id:'';const s=await stats(http,p);const c=await http.json(B+'statistics/composition'+(p?'?'+p:''),{cacheMs:7*24*3600_000,timeoutMs:60_000}).catch(()=>({}));
   const g=(k:string)=>c?.[k]?.species??null;
   return {source:'OBIS statistics',rows:[{area:ar?label(ar):'Whole ocean',areaType:ar?Object.keys(TYPES).find(k=>TYPES[k]===ar.type)||ar.type:null,records:s.records,species:s.species,taxa:s.taxa,datasets:s.datasets,firstYear:s.yearrange?.[0]??null,lastYear:s.yearrange?.[1]??null,birdSpecies:g('birds'),fishSpecies:g('fish'),mammalSpecies:g('mammals'),otherSpecies:g('other')}]};}),
 ocTool('areas','Marine areas of one kind ranked by recorded species (or records): countries\' exclusive economic zones, seas, large marine ecosystems, marine World Heritage sites, EBSAs or high-seas regions.',{type:oneOf(Object.keys(TYPES),'Kind of area.'),order:opt(oneOf(['species','records','datasets'],'Rank by (default species).')),count:opt(int('How many (default 50).',1,320))},
  async(a,{http})=>{const o=a.order||'species';const r=[...await ranked(http,a.type)].sort((p,z)=>(z[o]||0)-(p[o]||0));
   return {source:'OBIS statistics per area ('+a.type.replace(/_/g,' ')+')',rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 ocTool('species','Species ranked by number of occurrence records, optionally in one area, within a higher taxon (e.g. Mammalia, Elasmobranchii, Scleractinia) or only those on the IUCN Red List.',{area:opt(str('Area name.',100)),taxon:opt(str('Scientific name of a higher taxon (class, order, family, genus).',80)),redlist:opt(bool('Only species on the IUCN Red List (Vulnerable or worse).')),category:opt(oneOf(['CR','EN','VU'],'Only one Red List category (implies redlist).')),count:opt(int('How many (default 50).',1,1000))},
  async(a,{http})=>{const ar=a.area?await find(http,a.area):null;const rl=a.redlist||!!a.category;const want=a.count||50;
   const j=await http.json(B+'checklist'+(rl?'/redlist':'')+'?'+q({areaid:ar?.id,scientificname:a.taxon,size:Math.min(5000,rl?5000:want*3+20)}),{cacheMs:7*24*3600_000,timeoutMs:90_000});
   let r=(j.results||[]).filter((t:any)=>t.taxonRank==='Species');if(a.category)r=r.filter((t:any)=>t.category===a.category);r.sort((p:any,z:any)=>(z.records||0)-(p.records||0));
   return {source:'OBIS checklist'+(rl?' (IUCN Red List species)':'')+(ar?', '+label(ar):'')+(a.taxon?', '+a.taxon:''),rows:r.slice(0,want).map((t:any,i:number)=>({rank:i+1,species:t.scientificName,authority:t.scientificNameAuthorship||null,records:t.records,redlistCategory:t.category||null,kingdom:t.kingdom||null,phylum:t.phylum||null,class:t.class||null,order:t.order||null,family:t.family||null,habitats:hab(t),wormsId:t.taxonID,url:'https://obis.org/taxon/'+t.taxonID}))};}),
 ocTool('by_year','Occurrence records per year, for the whole ocean, one area or one taxon.',{area:opt(str('Area name.',100)),taxon:opt(str('Scientific name (species or higher taxon).',80)),from:opt(int('From year (default 1900).',1000,2100))},
  async(a,{http})=>{const ar=a.area?await find(http,a.area):null;const j=await http.json(B+'statistics/years?'+q({areaid:ar?.id,scientificname:a.taxon}),{cacheMs:7*24*3600_000,timeoutMs:60_000});
   return {source:'OBIS records per year'+(ar?', '+label(ar):'')+(a.taxon?', '+a.taxon:''),rows:(j||[]).filter((x:any)=>x.year>=(a.from||1900)).map((x:any)=>({year:x.year,records:x.records}))};}),
 ocTool('institutes','Institutions ranked by the occurrence records they have contributed.',{count:opt(int('How many (default 50).',1,500))},
  async(a,{http})=>{const j=await http.json(B+'institute?size='+(a.count||50),{cacheMs:7*24*3600_000,timeoutMs:60_000});
   return {source:'OBIS institutes',rows:(j.results||[]).filter((x:any)=>x.name).map((x:any,i:number)=>({rank:i+1,institute:x.name,country:x.country||null,records:x.records,oceanExpertId:x.id??null}))};}),
]};
})();

// PSMSL, the Permanent Service for Mean Sea Level (studied 2026-12-03): psmsl.org/products/trends/trends.txt, the table
// of relative sea level trends (mm/yr) for about 830 tide gauges worldwide from the Revised Local Reference (RLR) annual
// data, and psmsl.org/data/obtaining/rlr.annual.data/<id>.rlrdata, one station's annual means (mm, -99999 missing).
// Free; PSMSL asks that the data set and Holgate et al. (2013) be cited.
export const psmsl:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
type S={id:number;gloss:number|null;years:number;from:number;to:number;trend:number;unc:number;lat:number;lon:number;country:string;name:string};
let memo:{at:number;rows:S[]}|null=null;
const load=async(http:any):Promise<S[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;const t=String(await http.text('https://psmsl.org/products/trends/trends.txt',{cacheMs:7*24*3600_000,timeoutMs:60_000}));
 const re=/^\s*(\d+)\s+(\d+)?\s+(\d+)\s+(\d{4})\s*-\s*(\d{4})\s+(-?[\d.]+)\s+\+-\s+([\d.]+)\s+[\d.]+\s+[\d.]+\s+[\d.]+\s+[\d.]+\s+(-?[\d.]+)\s+(-?[\d.]+)\s+([A-Z]{3})\s+(.+?)\s*$/;
 const rows:S[]=[];for(const l of t.split(/\r?\n/)){const m=re.exec(l);if(!m)continue;rows.push({id:+m[1],gloss:m[2]?+m[2]:null,years:+m[3],from:+m[4],to:+m[5],trend:+m[6],unc:+m[7],lat:+m[8],lon:+m[9],country:m[10],name:m[11]});}
 if(rows.length<500)throw Error('PSMSL trends table parsed to only '+rows.length+' stations.');memo={at:Date.now(),rows};return rows;};
const out=(s:S)=>({station:s.name,country:s.country,stationId:s.id,trendMmPerYear:s.trend,uncertaintyMm:s.unc,yearsOfData:s.years,firstYear:s.from,lastYear:s.to,latitude:s.lat,longitude:s.lon,glossCode:s.gloss,url:'https://psmsl.org/data/obtaining/stations/'+s.id+'.php'});
const med=(a:number[])=>{const s=[...a].sort((p,q)=>p-q);const n=s.length;return n?Math.round(100*(n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2))/100:null;};
return {id:'psmsl',name:'PSMSL tide gauge sea level trends',description:'The Permanent Service for Mean Sea Level\'s relative sea level trends for about 830 tide gauges worldwide (mm per year, not corrected for land movement), with record length, uncertainty and location, countries ranked by their median station trend, and each station\'s annual mean sea level series.',tools:[
 ocTool('trends','Tide gauges ranked by relative sea level trend (mm per year).',{country:opt(str('ISO 3166 alpha-3 country code (e.g. USA, JPN, NLD).',3,/^[A-Za-z]{3}$/)),minYears:opt(int('Only stations with at least this many years of data (default 30).',1,200)),order:opt(oneOf(['rising','falling','longest'],'Fastest rising (default), fastest falling, or longest records.')),count:opt(int('How many (default 50).',1,900))},
  async(a,{http})=>{let r=(await load(http)).filter(s=>s.years>=(a.minYears??30));if(a.country)r=r.filter(s=>s.country===a.country.toUpperCase());const o=a.order||'rising';
   r=[...r].sort((p,q)=>o==='falling'?p.trend-q.trend:o==='longest'?q.years-p.years:q.trend-p.trend);
   return {source:'PSMSL relative sea level trends (RLR annual data, mm/yr, not corrected for vertical land movement)',rows:r.slice(0,a.count||50).map((s,i)=>({rank:i+1,...out(s)}))};}),
 ocTool('countries','Countries ranked by the median relative sea level trend of their tide gauges.',{minYears:opt(int('Only stations with at least this many years (default 30).',1,200)),minStations:opt(int('Only countries with at least this many stations (default 1).',1,100)),count:opt(int('How many (default 100).',1,200))},
  async(a,{http})=>{const m=new Map<string,S[]>();for(const s of await load(http)){if(s.years<(a.minYears??30))continue;const l=m.get(s.country)||[];l.push(s);m.set(s.country,l);}
   const r=[...m.entries()].filter(([,l])=>l.length>=(a.minStations||1)).map(([c,l])=>({country:c,stations:l.length,medianTrendMmPerYear:med(l.map(s=>s.trend)),maxTrendMmPerYear:Math.max(...l.map(s=>s.trend)),minTrendMmPerYear:Math.min(...l.map(s=>s.trend)),longestRecordYears:Math.max(...l.map(s=>s.years))})).sort((p,q)=>(q.medianTrendMmPerYear??0)-(p.medianTrendMmPerYear??0));
   return {source:'PSMSL relative sea level trends, median of stations per country',rows:r.slice(0,a.count||100).map((x,i)=>({rank:i+1,...x}))};}),
 ocTool('station','One tide gauge\'s annual mean sea level (mm above its local datum) with its trend.',{station:str('Station name (e.g. "Brest", "New York") or PSMSL station id.',80)},
  async(a,{http})=>{const r=await load(http);const t=a.station.trim().toUpperCase();const s=/^\d+$/.test(t)?r.find(x=>x.id===+t):r.find(x=>x.name===t)||r.find(x=>x.name.startsWith(t))||r.find(x=>x.name.includes(t));
   if(!s)throw Error('No PSMSL station with a trend matches "'+a.station+'".');
   const d=String(await (http as any).text('https://psmsl.org/data/obtaining/rlr.annual.data/'+s.id+'.rlrdata',{cacheMs:7*24*3600_000,timeoutMs:60_000}));
   const rows=d.split(/\r?\n/).map(l=>l.split(';').map(x=>x.trim())).filter(f=>f.length>=3&&/^\d{4}$/.test(f[0])&&f[1]!=='-99999').map(f=>({year:+f[0],meanSeaLevelMm:+f[1],flagged:f[2]==='Y'?'yes':'no'}));
   return {source:'PSMSL RLR annual mean sea level, '+s.name+' ('+s.country+'), trend '+s.trend+' ± '+s.unc+' mm/yr',station:out(s),rows};}),
]};
})();

// NOAA Coral Reef Watch 5 km regional virtual stations (studied 2026-12-03): coralreefwatch.noaa.gov/product/vs/data.php
// lists about 219 reef stations with the current bleaching heat-stress level; data/<station>.txt holds each station's
// daily series since 1985 (SST, SST anomaly, HotSpot, Degree Heating Weeks, 7-day maximum Bleaching Alert Area level),
// about 1.2 MB each. US government work, public domain. robots.txt is absent.
export const coralReefWatch:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://coralreefwatch.noaa.gov/product/vs/';
const LEVELS=['No Stress','Bleaching Watch','Bleaching Warning','Alert Level 1','Alert Level 2','Alert Level 3','Alert Level 4','Alert Level 5'];
type St={station:string;key:string;region:string;level:string;change:string};
const list=async(http:any):Promise<St[]>=>{const h=String(await http.text(B+'data.php',{cacheMs:6*3600_000,timeoutMs:90_000}));const out:St[]=[];const seen=new Set<string>();
 const re=/href="timeseries\/([a-z_]+)\.php#([a-z0-9_]+)">([^<]+)<\/a>\s*<\/td>\s*<td[^>]*>\s*<a[^>]*>([^<]+)<\/a>\s*<\/td>\s*<td[^>]*>\s*([^<]*?)\s*<\/td>/g;
 for(const m of h.matchAll(re)){if(seen.has(m[2]))continue;seen.add(m[2]);out.push({station:m[3].trim(),key:m[2],region:m[1].replace(/_/g,' '),level:m[4].trim(),change:m[5].replace(/^==>\s*/,'').trim()});}
 if(out.length<150)throw Error('Coral Reef Watch station list parsed to only '+out.length+' stations.');return out;};
const lv=(s:string)=>{const i=LEVELS.indexOf(s);return i<0?-1:i;};
type D={date:string;sst:number;anomaly:number;hotspot:number;dhw:number;baa:number};
const series=async(http:any,key:string)=>{const t=String(await http.text(B+'data/'+key+'.txt',{cacheMs:24*3600_000,timeoutMs:90_000}));const lines=t.split(/\r?\n/);
 const get=(k:string)=>{const i=lines.findIndex(l=>l.trim().startsWith(k));return i>=0?lines[i+1].trim():null;};
 const rows:D[]=[];for(const l of lines){const f=l.trim().split(/\s+/);if(f.length!==10||!/^\d{4}$/.test(f[0]))continue;rows.push({date:f[0]+'-'+f[1]+'-'+f[2],sst:+f[5],anomaly:+f[6],hotspot:+f[7],dhw:+f[8],baa:+f[9]});}
 if(rows.length<1000)throw Error('Coral Reef Watch series for '+key+' parsed to only '+rows.length+' days.');return {rows,lat:Number(get('Polygon Middle Latitude')),lon:Number(get('Polygon Middle Longitude')),mmm:Number(get('Averaged Maximum Monthly Mean'))};};
const r2=(x:number)=>Math.round(100*x)/100;
const BAA=LEVELS;
const findSt=async(http:any,name:string)=>{const l=await list(http);const t=name.trim().toLowerCase();const s=l.find(x=>x.station.toLowerCase()===t||x.key===t)||l.find(x=>x.station.toLowerCase().includes(t));if(!s)throw Error('No Coral Reef Watch station matches "'+name+'".');return s;};
return {id:'coral_reef_watch',name:'NOAA Coral Reef Watch virtual stations',description:'NOAA Coral Reef Watch\'s 5 km satellite virtual stations for about 219 coral reef regions worldwide: today\'s bleaching heat-stress level (No Stress to Alert Level 5), and for each station the daily sea surface temperature, anomaly, Degree Heating Weeks and alert level since 1985, with each year\'s peak heat stress.',tools:[
 ocTool('stations','Reef stations ranked by current bleaching heat-stress level.',{region:opt(str('Region text (e.g. caribbean, great barrier reef, hawaii, red sea).',60)),minLevel:opt(oneOf(LEVELS,'Only stations at or above this level.')),count:opt(int('How many (default all).',1,300))},
  async(a,{http})=>{let r=await list(http);if(a.region){const t=a.region.toLowerCase();r=r.filter(s=>s.region.includes(t)||s.station.toLowerCase().includes(t));}if(a.minLevel)r=r.filter(s=>lv(s.level)>=lv(a.minLevel));r=[...r].sort((p,q)=>lv(q.level)-lv(p.level)||p.station.localeCompare(q.station));
   return {source:'NOAA Coral Reef Watch 5 km regional virtual stations, latest daily update',rows:r.slice(0,a.count||300).map((s,i)=>({rank:i+1,station:s.station,region:s.region,stressLevel:s.level,levelIndex:lv(s.level),changeFromLastUpdate:s.change,dataUrl:B+'data/'+s.key+'.txt'}))};}),
 ocTool('station','One reef station: latest conditions and recent daily values.',{station:str('Station name (e.g. "Belize", "Florida Keys").',80),days:opt(int('Recent days to list (default 30).',1,400))},
  async(a,{http})=>{const s=await findSt(http,a.station);const d=await series(http,s.key);const last=d.rows[d.rows.length-1];
   return {source:'NOAA Coral Reef Watch virtual station '+s.station+' (lat '+d.lat+', lon '+d.lon+'; maximum monthly mean '+d.mmm+' °C)',latest:{station:s.station,region:s.region,date:last.date,stressLevel:BAA[last.baa]??null,degreeHeatingWeeks:last.dhw,seaSurfaceTempC:last.sst,anomalyC:last.anomaly,maximumMonthlyMeanC:d.mmm,latitude:d.lat,longitude:d.lon},
    rows:d.rows.slice(-(a.days||30)).reverse().map(x=>({date:x.date,seaSurfaceTempC:x.sst,anomalyC:x.anomaly,hotspotC:x.hotspot,degreeHeatingWeeks:x.dhw,alertLevel:BAA[x.baa]??String(x.baa)}))};}),
 ocTool('yearly_peaks','One station\'s peak heat stress each year (maximum Degree Heating Weeks and alert level), or the years ranked by it.',{station:str('Station name.',80),order:opt(oneOf(['year','worst'],'By year (default) or worst first.'))},
  async(a,{http})=>{const s=await findSt(http,a.station);const d=await series(http,s.key);const m=new Map<number,{dhw:number;baa:number;sst:number;days:number}>();
   for(const x of d.rows){const y=+x.date.slice(0,4);const o=m.get(y)||{dhw:0,baa:0,sst:-99,days:0};o.dhw=Math.max(o.dhw,x.dhw);o.baa=Math.max(o.baa,x.baa);o.sst=Math.max(o.sst,x.sst);if(x.baa>=3)o.days++;m.set(y,o);}
   let r=[...m.entries()].map(([y,o])=>({year:y,maxDegreeHeatingWeeks:r2(o.dhw),peakAlertLevel:BAA[o.baa]??String(o.baa),daysAtAlertLevel1OrAbove:o.days,maxSeaSurfaceTempC:o.sst}));
   if(a.order==='worst')r.sort((p,q)=>q.maxDegreeHeatingWeeks-p.maxDegreeHeatingWeeks);
   return {source:'NOAA Coral Reef Watch virtual station '+s.station+', daily values since 1985',rows:r.map((x,i)=>a.order==='worst'?{rank:i+1,...x}:x)};}),
]};
})();
