import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-02 (live calls): NASA JPL Solar System Dynamics APIs (fireballs, close approaches, Sentry impact
// risk), NIFC WFIGS wildfire incidents (ArcGIS, server-side statistics), GBFS bike-share feeds (MobilityData catalog).

const skTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const skQs=(o:Record<string,unknown>)=>Object.entries(o).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>k+'='+encodeURIComponent(String(v))).join('&');
const skN=(v:any)=>v==null||v===''?null:Number.isFinite(Number(v))?Number(v):null;

export const jplSsd:ProviderDef=(()=>{
const {str,int,num,opt,oneOf}=A;
const B='https://ssd-api.jpl.nasa.gov/';
const rows=(r:any)=>(r?.data||[]).map((d:any[])=>Object.fromEntries((r.fields as string[]).map((f,i)=>[f,d[i]])));
const AU_KM=149597870.7,LD_KM=384400;
return {id:'jpl_ssd',name:'NASA JPL Solar System Dynamics (fireballs, close approaches, impact risk)',description:'NASA JPL Center for Near-Earth Object Studies: fireballs (bright meteors) detected by US government sensors with their energy, asteroid and comet close approaches to Earth past and future, and the Sentry list of objects with a non-zero chance of hitting Earth.',tools:[
 skTool('fireballs','Fireballs (bolides) reported by US government sensors since 1988, ranked by energy or listed newest first.',{since:opt(str('From this date (YYYY-MM-DD).',10,/^\d{4}-\d\d-\d\d$/)),until:opt(str('Up to this date (YYYY-MM-DD).',10,/^\d{4}-\d\d-\d\d$/)),by:opt(oneOf(['energy','date'],'Largest impact energy first (default) or newest first.')),count:opt(int('How many (default 50, up to 2000).',1,2000))},
  async(a,{http})=>{const r=await http.json(B+'fireball.api?'+skQs({'date-min':a.since,'date-max':a.until,'sort':a.by==='date'?'-date':'-impact-e',limit:a.count||50,'vel-comp':'false'}),{cacheMs:6*3600_000});
   return {source:'NASA JPL CNEOS fireball data',total:skN(r?.count),rows:rows(r).map((x:any,i:number)=>({rank:i+1,date:x.date,impactEnergyKt:skN(x['impact-e']),radiatedEnergyJ:skN(x.energy)!=null?skN(x.energy)!*1e10:null,lat:x.lat!=null?skN(x.lat)!*(x['lat-dir']==='S'?-1:1):null,lon:x.lon!=null?skN(x.lon)!*(x['lon-dir']==='W'?-1:1):null,altitudeKm:skN(x.alt),velocityKmS:skN(x.vel)}))};}),
 skTool('approaches','Asteroid and comet close approaches to Earth (or another body), closest first, within a date range — past or future (to 2200).',{since:opt(str('From this date (YYYY-MM-DD, default today).',10,/^\d{4}-\d\d-\d\d$/)),until:opt(str('Up to this date (YYYY-MM-DD, default 60 days after since).',10,/^\d{4}-\d\d-\d\d$/)),maxDistanceLd:opt(num('Only approaches closer than this many lunar distances (default 10).',0.01,200)),body:opt(oneOf(['Earth','Moon','Mars','Venus','Merc','Juptr'],'Body approached (default Earth).')),by:opt(oneOf(['distance','date','size'],'Closest first (default), by date, or largest (brightest) first.')),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async(a,{http})=>{const since=a.since||new Date().toISOString().slice(0,10);const until=a.until||new Date(Date.parse(since)+60*86400_000).toISOString().slice(0,10);
   const r=await http.json(B+'cad.api?'+skQs({'date-min':since,'date-max':until,'dist-max':((a.maxDistanceLd||10)*LD_KM/AU_KM).toFixed(6),body:a.body||'Earth',sort:a.by==='date'?'date':a.by==='size'?'h':'dist',limit:a.count||100,fullname:'true'}),{cacheMs:6*3600_000});
   return {source:'NASA JPL SBDB close-approach data',total:skN(r?.total??r?.count),rows:rows(r).map((x:any,i:number)=>{const d=skN(x.dist)!;return {rank:i+1,object:String(x.fullname||x.des).trim(),designation:x.des,time:x.cd,distanceKm:Math.round(d*AU_KM),distanceLd:Math.round(d*AU_KM/LD_KM*1000)/1000,minDistanceKm:Math.round(skN(x.dist_min)!*AU_KM),velocityKmS:skN(x.v_rel),absoluteMagnitude:skN(x.h),timeUncertainty:x.t_sigma_f};})};}),
 skTool('impact_risk','Objects on NASA\'s Sentry impact-risk list, ranked by Palermo scale (overall hazard), impact probability or size.',{by:opt(oneOf(['palermo','probability','size','impacts'],'Order (default palermo).')),count:opt(int('How many (default 100, up to 3000).',1,3000))},
  async(a,{http})=>{const r=await http.json(B+'sentry.api',{cacheMs:12*3600_000}) as any;const by=a.by||'palermo';
   const list=(r?.data||[]).map((x:any)=>({object:String(x.fullname||x.des).trim(),designation:x.des,diameterKm:skN(x.diameter),absoluteMagnitude:skN(x.h),impactProbability:skN(x.ip),palermoCumulative:skN(x.ps_cum),palermoMax:skN(x.ps_max),torinoMax:skN(x.ts_max),possibleImpacts:skN(x.n_imp),years:x.range,velocityKmS:skN(x.v_inf),lastObserved:x.last_obs}));
   const k=by==='probability'?'impactProbability':by==='size'?'diameterKm':by==='impacts'?'possibleImpacts':'palermoCumulative';
   list.sort((p:any,q:any)=>(q[k]??-1e9)-(p[k]??-1e9));
   return {source:'NASA JPL Sentry impact monitoring',total:list.length,rows:list.slice(0,a.count||100).map((x:any,i:number)=>({rank:i+1,...x}))};}),
]};
})();

export const nifcWildfires:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations/FeatureServer/0/query';
const yr=(y:number)=>"FireDiscoveryDateTime >= TIMESTAMP '"+y+"-01-01 00:00:00' AND FireDiscoveryDateTime < TIMESTAMP '"+(y+1)+"-01-01 00:00:00'";
const base=(a:any)=>{const w=["IncidentTypeCategory IN ('WF','CX')","(IsCpxChild = 0 OR IsCpxChild IS NULL)"];if(a.state)w.push("POOState = 'US-"+a.state+"'");if(a.year)w.push(yr(a.year));if(a.cause)w.push("FireCause = '"+a.cause+"'");return w.join(' AND ');};
const STATS=JSON.stringify([{statisticType:'count',onStatisticField:'OBJECTID',outStatisticFieldName:'fires'},{statisticType:'sum',onStatisticField:'IncidentSize',outStatisticFieldName:'acres'},{statisticType:'max',onStatisticField:'IncidentSize',outStatisticFieldName:'largest'}]);
const q=(http:any,o:Record<string,unknown>)=>http.json(B+'?'+skQs({...o,f:'json'}),{cacheMs:6*3600_000,timeoutMs:90_000}).then((r:any)=>{if(r?.error)throw new Error('WFIGS: '+(r.error.message||'query failed'));return (r?.features||[]).map((f:any)=>f.attributes);});
const day=(t:any)=>t?new Date(t).toISOString().slice(0,10):null;
const r1=(x:any)=>x==null?null:Math.round(x);
return {id:'nifc_wildfires',name:'NIFC wildfire incidents (WFIGS)',description:'US wildland fire incidents reported to the interagency IRWIN system and published by the National Interagency Fire Center (WFIGS): every wildfire and complex since 2014 with size, cause, state and county, discovery and containment dates, cost and resources.',tools:[
 skTool('largest','Largest US wildfires by acres burned, optionally for one state, year or cause.',{state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),year:opt(int('Discovery year (2014 on).',2000,2100)),cause:opt(oneOf(['Human','Natural','Undetermined','Unknown'],'Cause.')),count:opt(int('How many (default 50, up to 2000).',1,2000))},
  async(a,{http})=>{const rows=await q(http,{where:base(a)+' AND IncidentSize > 0',outFields:'IncidentName,IncidentSize,POOState,POOCounty,FireDiscoveryDateTime,ContainmentDateTime,FireOutDateTime,FireCause,FireCauseGeneral,EstimatedCostToDate,TotalIncidentPersonnel,IncidentTypeCategory,UniqueFireIdentifier,InitialLatitude,InitialLongitude',orderByFields:'IncidentSize DESC',resultRecordCount:a.count||50,returnGeometry:'false'});
   return {source:'NIFC WFIGS incident locations',rows:rows.map((x:any,i:number)=>({rank:i+1,fire:x.IncidentName,acres:r1(x.IncidentSize),state:x.POOState?.replace('US-','')||null,county:x.POOCounty||null,discovered:day(x.FireDiscoveryDateTime),contained:day(x.ContainmentDateTime),out:day(x.FireOutDateTime),cause:x.FireCause||null,causeGeneral:x.FireCauseGeneral||null,estimatedCost:x.EstimatedCostToDate>1?r1(x.EstimatedCostToDate):null,personnel:x.TotalIncidentPersonnel??null,complex:x.IncidentTypeCategory==='CX',fireId:x.UniqueFireIdentifier,lat:x.InitialLatitude??null,lon:x.InitialLongitude??null}))};}),
 skTool('states','States ranked by acres burned (or number of fires) in a year or over all years.',{year:opt(int('Discovery year (default all years since 2014).',2000,2100)),cause:opt(oneOf(['Human','Natural','Undetermined','Unknown'],'Cause.')),by:opt(oneOf(['acres','fires'],'Order (default acres).'))},
  async(a,{http})=>{const rows=await q(http,{where:base(a),outStatistics:STATS,groupByFieldsForStatistics:'POOState',orderByFields:(a.by==='fires'?'fires':'acres')+' DESC'});
   return {source:'NIFC WFIGS incident locations'+(a.year?', '+a.year:''),rows:rows.filter((x:any)=>x.POOState).map((x:any,i:number)=>({rank:i+1,state:String(x.POOState).replace('US-',''),fires:x.fires,acres:r1(x.acres),largestFireAcres:r1(x.largest)}))};}),
 skTool('years','Wildfires and acres burned per year (since 2014), nationally or for one state.',{state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),cause:opt(oneOf(['Human','Natural','Undetermined','Unknown'],'Cause.'))},
  async(a,{http})=>{const now=new Date().getUTCFullYear();const ys=Array.from({length:now-2014+1},(_,i)=>2014+i);
   const rows=await Promise.all(ys.map(async y=>{const [x]=await q(http,{where:base({...a,year:y}),outStatistics:STATS});return {year:y,fires:x?.fires??0,acres:r1(x?.acres)??0,largestFireAcres:r1(x?.largest)};}));
   return {source:'NIFC WFIGS incident locations'+(a.state?', '+a.state:''),rows};}),
]};
})();

export const gbfs:ProviderDef=(()=>{
const {str,int,opt}=A;
const CAT='https://raw.githubusercontent.com/MobilityData/gbfs/master/systems.csv';
type S={country:string;name:string;location:string;id:string;url:string;feed:string;versions:string;auth:boolean};
let cat:{at:number;v:S[]}|null=null;
const systems=async(http:any)=>{if(cat&&Date.now()-cat.at<24*3600_000)return cat.v;const t=await http.text(CAT,{cacheMs:24*3600_000}) as string;const d=await import('@/app/raw/dump');
 const lines=t.split(/\r?\n/).filter(Boolean);const h=d.splitLine(lines[0]!,',');const v:S[]=[];for(const l of lines.slice(1)){const c=d.splitLine(l,',');const r:Record<string,string>=Object.fromEntries(h.map((k,i)=>[k,c[i]??'']));if(!r['System ID'])continue;v.push({country:r['Country Code']!,name:r['Name']!,location:r['Location']!,id:r['System ID']!,url:r['URL']||'',feed:r['Auto-Discovery URL']||'',versions:r['Supported Versions']||'',auth:!!r['Authentication Type']});}
 cat={at:Date.now(),v};return v;};
const feeds=async(http:any,url:string)=>{const g=await http.json(url,{cacheMs:24*3600_000,timeoutMs:20_000}) as any;const d=g?.data||{};
 const list:any[]=d.feeds||d.en?.feeds||(Object.values(d)[0] as any)?.feeds||[];return Object.fromEntries(list.map((f:any)=>[f.name,f.url]));};
const stats=async(http:any,s:S)=>{const f=await feeds(http,s.feed);
 const [info,status,free]=await Promise.all([f.station_information?http.json(f.station_information,{cacheMs:24*3600_000,timeoutMs:20_000}).catch(()=>null):null,f.station_status?http.json(f.station_status,{cacheMs:30*60_000,timeoutMs:20_000}).catch(()=>null):null,
  (f.vehicle_status||f.free_bike_status)?http.json(f.vehicle_status||f.free_bike_status,{cacheMs:30*60_000,timeoutMs:20_000}).catch(()=>null):null]) as any[];
 const st:any[]=info?.data?.stations||[];const ss:any[]=status?.data?.stations||[];const fv:any[]=(free?.data?.vehicles||free?.data?.bikes||[]).filter((v:any)=>!v.station_id&&!v.is_reserved&&!v.is_disabled);
 return {stations:st,status:ss,free:fv,docks:st.reduce((t,x)=>t+(Number(x.capacity)||0),0),docked:ss.reduce((t,x)=>t+(Number(x.num_vehicles_available??x.num_bikes_available)||0),0)};};
const pool=async<T,R>(items:T[],k:number,f:(x:T)=>Promise<R>)=>{const out:R[]=new Array(items.length);let i=0;await Promise.all(Array.from({length:k},async()=>{while(i<items.length){const j=i++;out[j]=await f(items[j]);}}));return out;};
return {id:'gbfs',name:'GBFS bike-share and scooter feeds',description:'Live open feeds (General Bikeshare Feed Specification) published by about 1,000 bike-share, e-bike and scooter systems worldwide, catalogued by MobilityData: stations, dock capacity and the bikes and scooters available right now.',tools:[
 skTool('systems','The catalogue of public shared-mobility systems with open feeds, by country or name.',{country:opt(str('Country (two-letter code).',2,/^[A-Za-z]{2}$/)),query:opt(str('Text in the system name or city.',80))},
  async(a,{http})=>{const q=(a.query||'').toLowerCase();const rows=(await systems(http)).filter(s=>(!a.country||s.country===a.country.toUpperCase())&&(!q||(s.name+' '+s.location).toLowerCase().includes(q)));
   return {source:'MobilityData GBFS systems catalogue',total:rows.length,rows:rows.map(s=>({system:s.name,location:s.location,country:s.country,systemId:s.id,website:s.url||null,feed:s.feed,versions:s.versions,needsKey:s.auth}))};}),
 skTool('ranking','Systems in one country (or matching a name) ranked by size: stations, docks, and vehicles available now.',{country:opt(str('Country (two-letter code).',2,/^[A-Za-z]{2}$/)),query:opt(str('Text in the system name or city.',80)),count:opt(int('How many systems to read (default all matching, up to 250).',1,250))},
  async(a,{http})=>{if(!a.country&&!a.query)throw new Error('give a country or a query');const q=(a.query||'').toLowerCase();
   const list=(await systems(http)).filter(s=>!s.auth&&s.feed&&(!a.country||s.country===a.country.toUpperCase())&&(!q||(s.name+' '+s.location).toLowerCase().includes(q))).slice(0,a.count||250);
   const res=await pool(list,12,async s=>{try{const x=await stats(http,s);return {system:s.name,location:s.location,country:s.country,stations:x.stations.length,docks:x.docks||null,bikesDocked:x.docked,freeFloating:x.free.length,vehiclesAvailable:x.docked+x.free.length,systemId:s.id,ok:true};}catch{return {system:s.name,location:s.location,country:s.country,systemId:s.id,ok:false};}});
   const rows=res.filter((x:any)=>x.ok).sort((p:any,q:any)=>(q.vehiclesAvailable+q.stations)-(p.vehiclesAvailable+p.stations)).map((x:any,i)=>{const {ok,...r}=x;return {rank:i+1,...r};});
   return {source:'GBFS feeds read live',read:list.length,failed:res.filter((x:any)=>!x.ok).map((x:any)=>x.systemId),rows};}),
 skTool('stations','Stations of one system ranked by capacity, with bikes and docks available now.',{system:str('System id from the catalogue (e.g. lyft_nyc for Citi Bike, Bixi_MTL).',120),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async(a,{http})=>{const s=(await systems(http)).find(x=>x.id.toLowerCase()===a.system.toLowerCase());if(!s)throw new Error('unknown system id; use systems');const x=await stats(http,s);
   const st=new Map(x.status.map((r:any)=>[String(r.station_id),r]));
   const rows=x.stations.map((r:any)=>{const z:any=st.get(String(r.station_id))||{};const nm=typeof r.name==='string'?r.name:r.name?.[0]?.text;
    return {station:nm||r.station_id,stationId:String(r.station_id),capacity:skN(r.capacity),bikesAvailable:skN(z.num_vehicles_available??z.num_bikes_available),ebikesAvailable:skN(z.num_ebikes_available),docksAvailable:skN(z.num_docks_available),renting:z.is_renting==null?null:!!z.is_renting,lat:skN(r.lat),lon:skN(r.lon),address:r.address||null};})
    .sort((p:any,q:any)=>(q.capacity??-1)-(p.capacity??-1)).slice(0,a.count||100).map((r:any,i:number)=>({rank:i+1,...r}));
   return {source:'GBFS feed of '+s.name,total:x.stations.length,rows};}),
]};
})();
