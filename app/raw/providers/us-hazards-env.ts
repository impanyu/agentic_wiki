import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// US disasters, storms, dams and toxic releases, studied 2026-12-02 (open federal data; live calls): OpenFEMA,
// NOAA Storm Events, USACE National Inventory of Dams, EPA Toxics Release Inventory. Helpers are scoped inside each source.

export const femaDisasters:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://www.fema.gov/api/open/v1/';
const all=async(http:any,entity:string)=>{const rows:any[]=[];for(let skip=0;skip<20000;skip+=1000){const r=await http.json(API+entity+'?$top=1000&$skip='+skip,{cacheMs:24*3600_000,timeoutMs:120_000}) as any;const d=r[entity]||[];rows.push(...d);if(d.length<1000)break;}return rows;};
const load=async(http:any)=>{const [decl,sum]=await Promise.all([all(http,'FemaWebDisasterDeclarations'),all(http,'FemaWebDisasterSummaries')]);const s=new Map(sum.map((x:any)=>[x.disasterNumber,x]));
 return decl.map((d:any)=>{const x:any=s.get(d.disasterNumber)||{};const ihp=x.totalAmountIhpApproved??null,pa=x.totalObligatedAmountPa??null,hm=x.totalObligatedAmountHmgp??null;
  return {disaster:d.disasterNumber,name:d.disasterName,state:d.stateCode,stateName:d.stateName,type:d.declarationType,incidentType:d.incidentType,declared:String(d.declarationDate||'').slice(0,10),begin:String(d.incidentBeginDate||'').slice(0,10)||null,end:String(d.incidentEndDate||'').slice(0,10)||null,closed:String(d.closeoutDate||'').slice(0,10)||null,householdsApproved:x.totalNumberIaApproved??null,individualAssistance:ihp,publicAssistance:pa,hazardMitigation:hm,totalAssistance:Math.round((ihp||0)+(pa||0)+(hm||0))||null,url:d.disasterPageUrl||'https://www.fema.gov/disaster/'+d.disasterNumber};});};
const filt=(rows:any[],a:any)=>rows.filter(r=>(!a.state||r.state===a.state)&&(!a.year||r.declared.startsWith(String(a.year)))&&(!a.incidentType||String(r.incidentType).toLowerCase()===a.incidentType.toLowerCase())&&(!a.type||r.type===a.type));
const F={state:opt(str('State or territory (two letters).',2,/^[A-Z]{2}$/)),year:opt(int('Year declared.',1953,2100)),incidentType:opt(str('Incident type (Hurricane, Flood, Severe Storm, Fire, Tornado, Snowstorm, Biological, Earthquake…).',40)),type:opt(oneOf(['Major Disaster','Emergency','Fire Management'],'Declaration type.'))};
return {id:'fema_disasters',name:'OpenFEMA disaster declarations',description:'Every US presidential disaster and emergency declaration since 1953 (5,000+), with FEMA\'s money approved or obligated for each: individual assistance to households, public assistance to governments and hazard mitigation grants.',tools:[
 tool('disasters','Disaster declarations, by FEMA money or newest first, filtered by state, year, incident type or declaration type.',{...F,by:opt(oneOf(['total','individual','public','date'],'Order (default total assistance).')),count:opt(int('How many (default 100, up to 6000).',1,6000))},
  async(a,{http})=>{const k:any={total:'totalAssistance',individual:'individualAssistance',public:'publicAssistance'};const by=a.by||'total';
   const rows=filt(await load(http),a).sort((p,q)=>by==='date'?q.declared.localeCompare(p.declared):(q[k[by]]||0)-(p[k[by]]||0));
   return {source:'OpenFEMA FemaWebDisasterDeclarations + FemaWebDisasterSummaries',rows:rows.slice(0,a.count||100)};}),
 tool('totals','Declarations counted and FEMA money summed by state, incident type or year.',{...F,by:oneOf(['state','incidentType','year'],'Group by.')},
  async(a,{http})=>{const g=new Map<string,any>();
   for(const r of filt(await load(http),a)){const k=a.by==='year'?r.declared.slice(0,4):a.by==='state'?r.state:r.incidentType;const x=g.get(k)||{[a.by]:a.by==='year'?Number(k):k,...(a.by==='state'?{stateName:r.stateName}:{}),declarations:0,majorDisasters:0,individualAssistance:0,publicAssistance:0,hazardMitigation:0,totalAssistance:0};
    x.declarations++;if(r.type==='Major Disaster')x.majorDisasters++;x.individualAssistance+=r.individualAssistance||0;x.publicAssistance+=r.publicAssistance||0;x.hazardMitigation+=r.hazardMitigation||0;x.totalAssistance+=r.totalAssistance||0;g.set(k,x);}
   return {source:'OpenFEMA',rows:[...g.values()].map(x=>({...x,individualAssistance:Math.round(x.individualAssistance),publicAssistance:Math.round(x.publicAssistance),hazardMitigation:Math.round(x.hazardMitigation),totalAssistance:Math.round(x.totalAssistance)})).sort((p,q)=>a.by==='year'?q.year-p.year:q.totalAssistance-p.totalAssistance)};}),
]};
})();

export const stormEvents:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const DIR='https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/';
const money=(v:string|null)=>{if(!v)return 0;const m=v.trim().match(/^([\d.]+)\s*([KMBkmb]?)$/);if(!m)return 0;return Number(m[1])*({k:1e3,m:1e6,b:1e9} as any)[m[2].toLowerCase()||'x']||Number(m[1])||0;};
const load=async(http:any,year:number)=>{const d=await import('@/app/raw/dump');const list=await http.text!(DIR,{cacheMs:24*3600_000});
 const files=[...list.matchAll(new RegExp('StormEvents_details-ftp_v1\\.0_d'+year+'_c(\\d{8})\\.csv\\.gz','g'))].map(m=>m[0]).sort();if(!files.length)throw Error('No Storm Events file for '+year+'.');
 const path=await d.dumpFile(DIR+files[files.length-1],{maxAgeHours:7*24,maxMB:200,key:'storm-details-'+year+'.csv.gz'});const rows:any[]=[];
 for await(const r of d.records(path,{gzip:true})){const prop=money(r.DAMAGE_PROPERTY),crop=money(r.DAMAGE_CROPS);
  rows.push({event:Number(r.EVENT_ID),episode:Number(r.EPISODE_ID),state:r.STATE,eventType:r.EVENT_TYPE,county:r.CZ_NAME,zoneType:r.CZ_TYPE==='C'?'county':r.CZ_TYPE==='Z'?'forecast zone':'marine zone',month:r.MONTH_NAME,begin:r.BEGIN_DATE_TIME,deaths:(d.num(r.DEATHS_DIRECT)||0)+(d.num(r.DEATHS_INDIRECT)||0),injuries:(d.num(r.INJURIES_DIRECT)||0)+(d.num(r.INJURIES_INDIRECT)||0),propertyDamage:prop,cropDamage:crop,damage:prop+crop,magnitude:d.num(r.MAGNITUDE),magnitudeType:r.MAGNITUDE_TYPE||null,torScale:r.TOR_F_SCALE||null,torLengthMi:d.num(r.TOR_LENGTH),lat:d.num(r.BEGIN_LAT),lon:d.num(r.BEGIN_LON),narrative:String(r.EVENT_NARRATIVE||r.EPISODE_NARRATIVE||'').slice(0,300)});}
 return rows;};
const filt=(rows:any[],a:any)=>rows.filter(r=>(!a.state||r.state===a.state.toUpperCase())&&(!a.eventType||r.eventType.toLowerCase()===a.eventType.toLowerCase()));
const F={year:int('Year.',1950,2100),state:opt(str('State name (e.g. "NEBRASKA", "TEXAS").',40)),eventType:opt(str('Event type (Tornado, Flash Flood, Hail, Thunderstorm Wind, Wildfire, Excessive Heat, Winter Storm, Hurricane (Typhoon)…).',40))};
return {id:'storm_events',name:'NOAA Storm Events Database',description:'Every significant US storm and weather event reported by the National Weather Service since 1950 (~60,000 a year): type, place, deaths, injuries, property and crop damage, tornado scale and magnitude.',tools:[
 tool('events','Weather events of a year ranked by damage, deaths or injuries, filtered by state and event type.',{...F,by:oneOf(['damage','deaths','injuries','magnitude'],'Rank by.'),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async(a,{http})=>{const rows=filt(await load(http,a.year),a).filter(r=>a.by!=='magnitude'||r.magnitude!=null).sort((p,q)=>(q[a.by]||0)-(p[a.by]||0));
   return {source:'NOAA NCEI Storm Events Database, '+a.year,rows:rows.slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}))};}),
 tool('totals','Events counted and deaths, injuries and damage summed by state, event type or month.',{...F,by:oneOf(['state','eventType','month'],'Group by.')},
  async(a,{http})=>{const g=new Map<string,any>();
   for(const r of filt(await load(http,a.year),a)){const k=r[a.by];const x=g.get(k)||{[a.by]:k,events:0,deaths:0,injuries:0,propertyDamage:0,cropDamage:0,damage:0};x.events++;x.deaths+=r.deaths;x.injuries+=r.injuries;x.propertyDamage+=r.propertyDamage;x.cropDamage+=r.cropDamage;x.damage+=r.damage;g.set(k,x);}
   return {source:'NOAA NCEI Storm Events Database, '+a.year,rows:[...g.values()].map(x=>({...x,propertyDamage:Math.round(x.propertyDamage),cropDamage:Math.round(x.cropDamage),damage:Math.round(x.damage)})).sort((p,q)=>q.damage-p.damage||q.events-p.events)};}),
]};
})();

export const nidDams:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const URL='https://nid.sec.usace.army.mil/api/nation/csv';
let cache:{at:number;rows:any[]}|null=null;
const load=async()=>{if(cache&&Date.now()-cache.at<6*3600_000)return cache.rows;const d=await import('@/app/raw/dump');const path=await d.dumpFile(URL,{maxAgeHours:7*24,maxMB:300,key:'nid-nation.csv'});const rows:any[]=[];
 for await(const r of d.records(path,{skip:1}))rows.push({dam:r['Dam Name'],nidId:r['NID ID'],state:r.State,county:r.County,city:r.City||null,river:r['River or Stream Name']||null,owner:r['Owner Names']||null,ownerType:r['Primary Owner Type']||null,purpose:r['Primary Purpose']||null,purposes:r.Purposes||null,damType:r['Primary Dam Type']||null,heightFt:d.num(r['NID Height (Ft)']),lengthFt:d.num(r['Dam Length (Ft)']),volumeCuYd:d.num(r['Volume (Cubic Yards)']),storageAcreFt:d.num(r['NID Storage (Acre-Ft)']),surfaceAcres:d.num(r['Surface Area (Acres)']),drainageSqMi:d.num(r['Drainage Area (Sq Miles)']),yearCompleted:d.num(r['Year Completed']),hazard:r['Hazard Potential Classification']||null,condition:r['Condition Assessment']||null,lat:d.num(r.Latitude),lon:d.num(r.Longitude)});
 cache={at:Date.now(),rows};return rows;};
const filt=(rows:any[],a:any)=>rows.filter(r=>(!a.state||String(r.state).toLowerCase()===a.state.toLowerCase())&&(!a.purpose||String(r.purpose).toLowerCase()===a.purpose.toLowerCase())&&(!a.ownerType||String(r.ownerType).toLowerCase()===a.ownerType.toLowerCase())&&(!a.hazard||r.hazard===a.hazard));
const F={state:opt(str('State name (e.g. "Nebraska").',40)),purpose:opt(str('Primary purpose (Flood Risk Reduction, Recreation, Irrigation, Hydroelectric, Water Supply, Fire Protection, Stock, Or Small Fish Pond, Tailings…).',60)),ownerType:opt(str('Primary owner type (Private, Local Government, State, Federal, Public Utility…).',40)),hazard:opt(oneOf(['High','Significant','Low','Undetermined'],'Hazard potential if the dam failed.'))};
const BY:Record<string,string>={height:'heightFt',storage:'storageAcreFt',length:'lengthFt',volume:'volumeCuYd',surface:'surfaceAcres',age:'yearCompleted'};
return {id:'nid_dams',name:'National Inventory of Dams',description:'The US Army Corps of Engineers\' inventory of every US dam that is 25 ft+ high or holds a large reservoir, or whose failure would endanger lives (~92,000): height, length, storage, purpose, owner, year built, hazard potential and condition.',tools:[
 tool('dams','Dams ranked by height, storage, length, volume, surface area or age, filtered by state, purpose, owner type or hazard.',{...F,by:oneOf(Object.keys(BY),'Rank by (age = oldest first).'),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async a=>{const k=BY[a.by];const rows=filt(await load(),a).filter(r=>r[k]!=null&&(a.by!=='age'||r[k]>1000)).sort((p,q)=>a.by==='age'?p[k]-q[k]:q[k]-p[k]);
   return {source:'USACE National Inventory of Dams',rows:rows.slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}))};}),
 tool('totals','Dams counted and storage summed by state, primary purpose, owner type, hazard, condition, dam type or decade completed.',{...F,by:oneOf(['state','purpose','ownerType','hazard','condition','damType','decade'],'Group by.')},
  async a=>{const g=new Map<string,any>();
   for(const r of filt(await load(),a)){const k=a.by==='decade'?(r.yearCompleted?String(Math.floor(r.yearCompleted/10)*10)+'s':'unknown'):String(r[a.by]??'unknown');const x=g.get(k)||{[a.by]:k,dams:0,highHazard:0,storageAcreFt:0,medianYear:[] as number[]};
    x.dams++;if(r.hazard==='High')x.highHazard++;x.storageAcreFt+=r.storageAcreFt||0;if(r.yearCompleted)x.medianYear.push(r.yearCompleted);g.set(k,x);}
   return {source:'USACE National Inventory of Dams',rows:[...g.values()].map(x=>{const y=x.medianYear.sort((p:number,q:number)=>p-q);return {...x,storageAcreFt:Math.round(x.storageAcreFt),medianYear:y.length?y[Math.floor(y.length/2)]:null};}).sort((p,q)=>q.dams-p.dams)};}),
]};
})();

export const epaTri:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const url=(y:number)=>'https://data.epa.gov/efservice/downloads/tri/mv_tri_basic_download/'+y+'_US/csv';
const cache=new Map<number,{at:number;rows:any[]}>();
const load=async(year:number)=>{const c=cache.get(year);if(c&&Date.now()-c.at<6*3600_000)return c.rows;const d=await import('@/app/raw/dump');const path=await d.dumpFile(url(year),{maxAgeHours:30*24,maxMB:600,key:'tri-basic-'+year+'.csv'});const rows:any[]=[];
 for await(const r0 of d.records(path)){const r:any={};for(const k in r0)r[k.replace(/^\d+\.\s*/,'')]=r0[k];const g=r['UNIT OF MEASURE']==='Grams'?1/453.59237:1;
  rows.push({facility:r['FACILITY NAME'],trifd:r.TRIFD,city:r.CITY,county:r.COUNTY,state:r.ST,parent:r['STANDARD PARENT CO NAME']||r['PARENT CO NAME']||null,industry:r['INDUSTRY SECTOR']||null,naics:r['PRIMARY NAICS']||null,chemical:r.CHEMICAL,carcinogen:r.CARCINOGEN==='YES',pfas:r.PFAS==='YES',pbt:r.PBT==='YES',onSite:(d.num(r['ON-SITE RELEASE TOTAL'])||0)*g,offSite:(d.num(r['OFF-SITE RELEASE TOTAL'])||0)*g,air:((d.num(r['5.1 - FUGITIVE AIR'])||0)+(d.num(r['5.2 - STACK AIR'])||0))*g,water:(d.num(r['5.3 - WATER'])||0)*g,total:(d.num(r['TOTAL RELEASES'])||0)*g,lat:d.num(r.LATITUDE),lon:d.num(r.LONGITUDE)});}
 if(!rows.length)throw Error('No TRI data for '+year+'.');cache.set(year,{at:Date.now(),rows});return rows;};
const filt=(rows:any[],a:any)=>rows.filter(r=>(!a.state||r.state===a.state)&&(!a.chemical||String(r.chemical).toLowerCase().includes(a.chemical.toLowerCase()))&&(!a.industry||String(r.industry).toLowerCase().includes(a.industry.toLowerCase()))&&(!a.carcinogens||r.carcinogen));
const F={year:int('Reporting year (data appear about 10 months after the year ends).',1987,2100),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),chemical:opt(str('Chemical name contains (e.g. "lead", "ammonia", "PFAS" names).',80)),industry:opt(str('Industry sector contains (e.g. "Metal Mining", "Chemicals", "Electric Utilities").',80)),carcinogens:opt(A.bool('Only OSHA carcinogens.'))};
const sum=(rows:any[],key:(r:any)=>string,init:(r:any)=>any)=>{const g=new Map<string,any>();for(const r of rows){const k=key(r);const x=g.get(k)||{...init(r),chemicals:new Set<string>(),total:0,onSite:0,offSite:0,air:0,water:0};x.chemicals.add(r.chemical);x.total+=r.total;x.onSite+=r.onSite;x.offSite+=r.offSite;x.air+=r.air;x.water+=r.water;g.set(k,x);}
 return [...g.values()].sort((p,q)=>q.total-p.total).map((x,i)=>({rank:i+1,...x,chemicals:x.chemicals.size,total:Math.round(x.total),onSite:Math.round(x.onSite),offSite:Math.round(x.offSite),air:Math.round(x.air),water:Math.round(x.water)}));};
return {id:'epa_tri',name:'EPA Toxics Release Inventory',description:'What ~21,000 US industrial facilities report releasing of 800 toxic chemicals each year (air, water, land, off-site disposal), with parent company, industry and location; facilities, companies, chemicals and states ranked by pounds released.',tools:[
 tool('facilities','Facilities ranked by total releases (pounds) in a year, summed over chemicals, filtered by state, chemical, industry or carcinogens.',{...F,count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async a=>{const rows=sum(filt(await load(a.year),a),r=>r.trifd,r=>({facility:r.facility,trifd:r.trifd,city:r.city,state:r.state,parent:r.parent,industry:r.industry,lat:r.lat,lon:r.lon}));
   return {source:'EPA TRI Basic Data Files, '+a.year,rows:rows.slice(0,a.count||100)};}),
 tool('totals','Releases summed by parent company, state, industry or chemical in a year, ranked by pounds.',{...F,by:oneOf(['parent','state','industry','chemical'],'Group by.'),count:opt(int('How many (default 100).',1,5000))},
  async a=>{const rows=sum(filt(await load(a.year),a),r=>String(r[a.by]||'unknown'),r=>({[a.by]:r[a.by]||'unknown',...(a.by==='chemical'?{carcinogen:r.carcinogen,pfas:r.pfas}:{}),facilities:0}));
   const fac=new Map<string,Set<string>>();for(const r of filt(await load(a.year),a)){const k=String(r[a.by]||'unknown');if(!fac.has(k))fac.set(k,new Set());fac.get(k)!.add(r.trifd);}
   return {source:'EPA TRI Basic Data Files, '+a.year,rows:rows.slice(0,a.count||100).map(x=>({...x,facilities:fac.get(String(x[a.by]))?.size||0}))};}),
]};
})();

export const fars:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const file=async(year:number)=>{const d=await import('@/app/raw/dump');return {d,path:await d.dumpFile('https://static.nhtsa.gov/nhtsa/downloads/FARS/'+year+'/National/FARS'+year+'NationalCSV.zip',{maxAgeHours:30*24,maxMB:200,key:'fars-'+year+'.zip'})};};
const CRASH:Record<string,(r:any)=>string>={state:r=>r.STATENAME,county:r=>(r.COUNTYNAME||'county '+r.COUNTY)+', '+r.STATENAME,city:r=>(r.CITYNAME||'city '+r.CITY)+', '+r.STATENAME,month:r=>r.MONTHNAME,weekday:r=>r.DAY_WEEKNAME,hour:r=>r.HOURNAME,weather:r=>r.WEATHERNAME,light:r=>r.LGT_CONDNAME,area:r=>r.RUR_URBNAME,road:r=>r.FUNC_SYSNAME,firstEvent:r=>r.HARM_EVNAME,collision:r=>r.MAN_COLLNAME,workZone:r=>r.WRK_ZONENAME};
const VICTIM:Record<string,(r:any)=>string>={personType:r=>r.PER_TYPNAME,ageGroup:r=>{const a=Number(r.AGE);return a>=998||!Number.isFinite(a)?'Unknown':a<15?'0–14':a<21?'15–20':a<25?'21–24':a<35?'25–34':a<45?'35–44':a<55?'45–54':a<65?'55–64':a<75?'65–74':'75+';},sex:r=>r.SEXNAME,restraint:r=>r.REST_USENAME,helmet:r=>r.HELM_USENAME,ejection:r=>r.EJECTIONNAME,seat:r=>r.SEAT_POSNAME,state:r=>r.STATENAME,vehicleMake:r=>r.MAKENAME||r.VPICMAKENAME};
return {id:'fars',name:'FARS (US fatal traffic crashes)',description:'NHTSA\'s Fatality Analysis Reporting System: every motor-vehicle crash on US public roads that killed someone within 30 days, since 1975 (~37,000 crashes, ~40,000 deaths a year): when, where, road, light, weather, and who died (driver, passenger, pedestrian, cyclist; age, sex, restraint use).',tools:[
 tool('crashes','Fatal crashes and deaths of a year summed by state, county, city, month, weekday, hour, weather, light, rural/urban, road type, first harmful event, collision type or work zone.',{year:int('Year (2010 or later; final files about 18 months after the year).',2010,2100),by:oneOf(Object.keys(CRASH),'Group by.'),state:opt(str('State name (e.g. "Nebraska").',40)),count:opt(int('How many groups (default all).',1,5000))},
  async a=>{const {d,path}=await file(a.year);const g=new Map<string,{crashes:number;fatalities:number}>();
   for await(const r of d.records(path,{zipEntry:'accident.csv'})){if(a.state&&String(r.STATENAME).toLowerCase()!==a.state.toLowerCase())continue;const k=CRASH[a.by](r)||'Unknown';const x=g.get(k)||{crashes:0,fatalities:0};x.crashes++;x.fatalities+=Number(r.FATALS)||0;g.set(k,x);}
   const rows=[...g].map(([k,x])=>({[a.by]:k,...x})).sort((p,q)=>q.fatalities-p.fatalities);
   return {source:'NHTSA FARS '+a.year+' (crash file)',totalFatalities:rows.reduce((s,r)=>s+r.fatalities,0),rows:rows.slice(0,a.count||1e9).map((r,i)=>({rank:i+1,...r}))};}),
 tool('victims','People killed in a year counted by person type, age group, sex, restraint use, helmet use, ejection, seat, state or vehicle make.',{year:int('Year (2010 or later).',2010,2100),by:oneOf(Object.keys(VICTIM),'Group by.'),state:opt(str('State name.',40)),count:opt(int('How many groups (default all).',1,5000))},
  async a=>{const {d,path}=await file(a.year);const g=new Map<string,number>();
   for await(const r of d.records(path,{zipEntry:'person.csv'})){if(r.INJ_SEV!=='4')continue;if(a.state&&String(r.STATENAME).toLowerCase()!==a.state.toLowerCase())continue;const k=VICTIM[a.by](r)||'Unknown';g.set(k,(g.get(k)||0)+1);}
   const rows=[...g].map(([k,n])=>({[a.by]:k,deaths:n})).sort((p,q)=>q.deaths-p.deaths);
   return {source:'NHTSA FARS '+a.year+' (person file)',rows:rows.slice(0,a.count||1e9).map((r,i)=>({rank:i+1,...r}))};}),
]};
})();

export const nbiBridges:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const FIPS:Record<string,string>={'01':'AL','02':'AK','04':'AZ','05':'AR','06':'CA','08':'CO','09':'CT','10':'DE','11':'DC','12':'FL','13':'GA','15':'HI','16':'ID','17':'IL','18':'IN','19':'IA','20':'KS','21':'KY','22':'LA','23':'ME','24':'MD','25':'MA','26':'MI','27':'MN','28':'MS','29':'MO','30':'MT','31':'NE','32':'NV','33':'NH','34':'NJ','35':'NM','36':'NY','37':'NC','38':'ND','39':'OH','40':'OK','41':'OR','42':'PA','44':'RI','45':'SC','46':'SD','47':'TN','48':'TX','49':'UT','50':'VT','51':'VA','53':'WA','54':'WV','55':'WI','56':'WY','72':'PR','78':'VI'};
const KIND:Record<string,string>={'1':'Concrete','2':'Concrete continuous','3':'Steel','4':'Steel continuous','5':'Prestressed concrete','6':'Prestressed concrete continuous','7':'Wood or timber','8':'Masonry','9':'Aluminum, wrought or cast iron','0':'Other'};
const OWNER:Record<string,string>={'01':'State highway agency','02':'County highway agency','03':'Town or township','04':'City or municipal','11':'State park, forest or reservation','12':'Local park, forest or reservation','21':'Other state agency','25':'Other local agency','26':'Private (not railroad)','27':'Railroad','31':'State toll authority','32':'Local toll authority','60':'Other federal','62':'Bureau of Indian Affairs','64':'US Forest Service','66':'National Park Service','68':'Bureau of Land Management','69':'Bureau of Reclamation','70':'US Army Corps of Engineers','71':'Air Force','72':'Navy/Marines','73':'Army','74':'NASA','80':'Unknown'};
const COND:Record<string,string>={G:'Good',F:'Fair',P:'Poor'};
const dms=(v:string|null,w:number)=>{const s=String(v||'').padStart(w,'0');if(!/^\d+$/.test(s)||/^0+$/.test(s))return null;const dl=w-6;return Math.round((Number(s.slice(0,dl))+Number(s.slice(dl,dl+2))/60+Number(s.slice(dl+2))/100/3600)*1e5)/1e5;};
const q=(v:string|null)=>String(v||'').replace(/^'|'$/g,'').trim()||null;
const URL='https://www.fhwa.dot.gov/bridge/nbi/';
const scan=async function*(state?:string){const d=await import('@/app/raw/dump');const y=new Date().getUTCFullYear();let path='',year=0;
 for(const yy of [y,y-1,y-2]){try{path=await d.dumpFile(URL+yy+'hwybronefiledel.zip',{maxAgeHours:30*24,maxMB:300,key:'nbi-'+yy+'.zip'});year=yy;break;}catch{}}
 if(!path)throw Error('No NBI file found.');
 for await(const r of d.records(path,{zipEntry:'*',quote:"'"})){const st=FIPS[String(r.STATE_CODE_001||'').padStart(2,'0')]||r.STATE_CODE_001;if(state&&st!==state)continue;
  yield {year,row:{structure:q(r.STRUCTURE_NUMBER_008),state:st,county:r.COUNTY_CODE_003,carries:q(r.FACILITY_CARRIED_007),crosses:q(r.FEATURES_DESC_006A),location:q(r.LOCATION_009),owner:OWNER[String(r.OWNER_022||'').padStart(2,'0')]||'code '+r.OWNER_022,material:KIND[String(r.STRUCTURE_KIND_043A||'')]||null,yearBuilt:d.num(r.YEAR_BUILT_027),yearReconstructed:d.num(r.YEAR_RECONSTRUCTED_106)||null,dailyTraffic:d.num(r.ADT_029),truckPercent:d.num(r.PERCENT_ADT_TRUCK_109),lengthM:d.num(r.STRUCTURE_LEN_MT_049),maxSpanM:d.num(r.MAX_SPAN_LEN_MT_048),deckAreaM2:d.num(r.DECK_AREA),condition:COND[String(r.BRIDGE_CONDITION||'')]||null,lowestRating:d.num(r.LOWEST_RATING),improvementCostK:d.num(r.TOTAL_IMP_COST_096),lastInspected:(m=>m?'20'+m[2]+'-'+m[1]:null)(String(r.DATE_OF_INSPECT_090||'').padStart(4,'0').match(/^(0[1-9]|1[0-2])(\d\d)$/)),lat:dms(r.LAT_016,8),lon:(x=>x==null?null:-x)(dms(r.LONG_017,9))}};}};
const BY:Record<string,string>={traffic:'dailyTraffic',length:'lengthM',span:'maxSpanM',age:'yearBuilt',deck:'deckAreaM2'};
return {id:'nbi_bridges',name:'National Bridge Inventory',description:'The Federal Highway Administration\'s inventory of every US highway bridge over 20 ft (~620,000): location, owner, material, year built, daily traffic, length, and condition (good, fair, poor) from state inspections.',tools:[
 tool('bridges','Bridges ranked by daily traffic, length, main span, deck area or age, optionally one state and condition.',{by:oneOf(Object.keys(BY),'Rank by (age = oldest first).'),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),condition:opt(oneOf(['Good','Fair','Poor'],'Only bridges in this condition.')),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async a=>{const k=BY[a.by];const want=a.count||100;let top:any[]=[];let year=0;const better=(p:any,q2:any)=>a.by==='age'?p[k]-q2[k]:q2[k]-p[k];
   for await(const {year:y,row} of scan(a.state)){year=y;if(row[k as keyof typeof row]==null||(a.by==='age'&&(row.yearBuilt||0)<1700))continue;if(a.condition&&row.condition!==a.condition)continue;top.push(row);if(top.length>want*4){top.sort(better);top=top.slice(0,want);}}
   top.sort(better);return {source:'FHWA National Bridge Inventory '+year,rows:top.slice(0,want).map((r,i)=>({rank:i+1,...r}))};}),
 tool('totals','Bridges counted by condition (good / fair / poor, by number and deck area) per state, owner, material or decade built.',{by:oneOf(['state','owner','material','decade'],'Group by.'),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/))},
  async a=>{const g=new Map<string,any>();let year=0;
   for await(const {year:y,row} of scan(a.state)){year=y;const k=a.by==='decade'?(row.yearBuilt&&row.yearBuilt>1700?Math.floor(row.yearBuilt/10)*10+'s':'unknown'):String((row as any)[a.by]||'unknown');
    const x=g.get(k)||{[a.by]:k,bridges:0,good:0,fair:0,poor:0,deckAreaM2:0,poorDeckAreaM2:0,dailyCrossings:0};x.bridges++;if(row.condition==='Good')x.good++;if(row.condition==='Fair')x.fair++;if(row.condition==='Poor'){x.poor++;x.poorDeckAreaM2+=row.deckAreaM2||0;}x.deckAreaM2+=row.deckAreaM2||0;x.dailyCrossings+=row.dailyTraffic||0;g.set(k,x);}
   return {source:'FHWA National Bridge Inventory '+year,rows:[...g.values()].map(x=>({...x,poorPercent:x.bridges?Math.round(x.poor/x.bridges*1000)/10:null,poorDeckPercent:x.deckAreaM2?Math.round(x.poorDeckAreaM2/x.deckAreaM2*1000)/10:null,deckAreaM2:Math.round(x.deckAreaM2),poorDeckAreaM2:Math.round(x.poorDeckAreaM2)})).sort((p,q2)=>q2.bridges-p.bridges)};}),
]};
})();

export const epaAirData:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const cache=new Map<string,{at:number;rows:any[]}>();
const load=async(kind:'county'|'cbsa',y:number)=>{const k=kind+y;const c=cache.get(k);if(c&&Date.now()-c.at<12*3600_000)return c.rows;const d=await import('@/app/raw/dump');
 let path:string;try{path=await d.dumpFile('https://aqs.epa.gov/aqsweb/airdata/annual_aqi_by_'+kind+'_'+y+'.zip',{maxAgeHours:30*24,maxMB:50,key:'epa-aqi-'+k+'.zip'});}catch{throw Error('EPA has no annual AQI file for '+y+' (years 1980 on; the current year fills in through the year).');}
 const rows:any[]=[];for await(const r of d.records(path,{zipEntry:'annual_aqi_by_*'})){const n=(x:string)=>Number(r[x])||0;const days=n('Days with AQI');
  const bad=n('Unhealthy for Sensitive Groups Days')+n('Unhealthy Days')+n('Very Unhealthy Days')+n('Hazardous Days');
  rows.push({...(kind==='county'?{state:r.State,county:r.County}:{metro:r.CBSA,cbsaCode:r['CBSA Code']}),year:y,daysMeasured:days,medianAqi:n('Median AQI'),p90Aqi:n('90th Percentile AQI'),maxAqi:n('Max AQI'),
   goodDays:n('Good Days'),moderateDays:n('Moderate Days'),unhealthyDays:bad,veryUnhealthyOrWorseDays:n('Very Unhealthy Days')+n('Hazardous Days'),goodShare:days?Math.round(n('Good Days')/days*1000)/10:null,
   ozoneDays:n('Days Ozone'),pm25Days:n('Days PM2.5'),pm10Days:n('Days PM10'),no2Days:n('Days NO2'),coDays:n('Days CO')});}
 cache.set(k,{at:Date.now(),rows});return rows;};
const BY=['medianAqi','p90Aqi','maxAqi','unhealthyDays','goodShare'];
const F={year:int('Year (1980 on).',1980,2100),by:oneOf(BY,'Rank by: median, 90th-percentile or maximum daily AQI, days unhealthy for sensitive groups or worse, or share of good days.'),order:opt(oneOf(['worst','best'],'Worst air first (default) or best.')),minDays:opt(int('Only places measured on at least this many days (default 300).',1,366)),count:opt(int('How many (default 100).',1,2000))};
const rank=(rows:any[],a:any)=>{const worst=a.order!=='best';const sign=(a.by==='goodShare'?-1:1)*(worst?1:-1);
 return rows.filter(r=>r.daysMeasured>=(a.minDays??300)&&r[a.by]!=null).sort((p,q)=>sign*(q[a.by]-p[a.by])||sign*(q.p90Aqi-p.p90Aqi)).slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}));};
return {id:'epa_air',name:'EPA air quality (annual AQI by county and metro)',description:'The US EPA\'s yearly Air Quality Index summaries from its monitoring network (AQS): for every county and metro area with monitors, days of good, moderate and unhealthy air, median, 90th-percentile and worst AQI, and which pollutant drove each day.',tools:[
 tool('counties','Counties ranked by air quality for a year.',{...F,state:opt(str('State (full name, e.g. California).',40))},
  async a=>({source:'EPA AirData annual AQI by county '+a.year,rows:rank((await load('county',a.year)).filter(r=>!a.state||r.state.toLowerCase()===a.state.toLowerCase()),a)})),
 tool('metros','Metro areas (CBSAs) ranked by air quality for a year.',{...F,query:opt(str('Only metros whose name contains this (e.g. ", CA").',60))},
  async a=>({source:'EPA AirData annual AQI by metro area '+a.year,rows:rank((await load('cbsa',a.year)).filter(r=>!a.query||r.metro.toLowerCase().includes(a.query.toLowerCase())),a)})),
]};
})();
