import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Canadian vehicle data from Natural Resources Canada and Transport Canada. Specs: app/raw/sources/vehicles-canada.ts.

const cvTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// NRCan Fuel consumption ratings (studied 2026-12-03): open.canada.ca dataset 98f1a129-f628-4ce4-b24d-6f16bf24dd64
// (Open Government Licence - Canada). English CSVs: my2026-, my2025- (one per recent model year), my2015-2024-,
// my1995-2014-...-5-cycle fuel-consumption-ratings.csv (conventional and hybrid vehicles: L/100 km city/highway/combined,
// CO2 g/km, CO2 and smog ratings 1-10), my2012-2026-battery-electric-vehicles.csv (kWh/100 km, Le/100 km, range, recharge
// time) and my2012-2026-plug-in-hybrid-electric-vehicles.csv. Resource links are read from the CKAN package (they change
// when a file is replaced). open.canada.ca asks for a 20-second crawl delay, so only the files a call needs are read
// (each kept a week).
export const nrcanFuelConsumption:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const PKG='https://open.canada.ca/data/api/3/action/package_show?id=98f1a129-f628-4ce4-b24d-6f16bf24dd64';
const FUEL:Record<string,string>={X:'Regular gasoline',Z:'Premium gasoline',D:'Diesel',E:'E85',N:'Natural gas',B:'Electricity'};
const TRANS:Record<string,string>={A:'Automatic',AM:'Automated manual',AS:'Automatic with select shift',AV:'Continuously variable',M:'Manual'};
type V={year:number;make:string;model:string;vehicleClass:string;kind:'conventional'|'battery-electric'|'plug-in hybrid';engineL:number|null;cylinders:number|null;motorKw:number|null;transmission:string|null;fuel:string|null;
 cityL:number|null;highwayL:number|null;combinedL:number|null;combinedMpg:number|null;combinedKwh:number|null;combinedLe:number|null;rangeKm:number|null;rechargeH:number|null;co2:number|null;co2Rating:number|null;smogRating:number|null};
const files=new Map<string,{at:number;rows:V[]}>();
const n=(v:any)=>{const t=String(v??'').trim();if(!t||/^n\/?a$/i.test(t))return null;const x=Number(t);return Number.isFinite(x)?x:null;};
const trans=(t:string)=>{const m=/^([A-Z]+?)(\d+)?$/.exec(String(t||'').trim());if(!m)return t||null;const k=TRANS[m[1]]||m[1];return m[2]?k+(m[2]==='1'?', single speed':', '+m[2]+' gears'):k;};
const links=async(http:any):Promise<Record<string,string>>=>{const j=await http.json(PKG,{cacheMs:24*3600_000,timeoutMs:60_000});const o:Record<string,string>={};
 for(const r of j.result?.resources||[]){const u=String(r.url||'');const f=u.split('/').pop()||'';if(!/^my.*\.csv$/i.test(f))continue;o[f.toLowerCase()]=u.startsWith('http')?u:'https://open.canada.ca'+u;}return o;};
const read=async(http:any,url:string):Promise<V[]>=>{const hit=files.get(url);if(hit&&Date.now()-hit.at<12*3600_000)return hit.rows;const {csvRows}=await import('@/app/raw/formats');
 const t:string=await http.text(url,{cacheMs:7*24*3600_000,timeoutMs:120_000});const rows:V[]=[];
 for(const x0 of csvRows(t.replace(/^﻿/,''))){const x:Record<string,string>={};for(const [k,v] of Object.entries(x0))x[k.trim()]=v;const year=n(x['Model year']);if(!year||!x.Make)continue;
  const bev=('Range (km)' in x)&&!('Fuel type 2' in x);const phev='Fuel type 2' in x;
  const le=phev?/^([\d.]+)\s*\(\[?([\d.]+)\s*kWh/.exec(x['Combined Le/100 km']||''):null;
  rows.push({year,make:x.Make.trim(),model:x.Model.trim(),vehicleClass:String(x['Vehicle class']||'').trim(),kind:bev?'battery-electric':phev?'plug-in hybrid':'conventional',engineL:n(x['Engine size (L)']),cylinders:n(x.Cylinders),motorKw:n(x['Motor (kW)']),transmission:trans(x.Transmission),
   fuel:bev?'Electricity':phev?'Electricity + '+(FUEL[String(x['Fuel type 2']).trim()]||x['Fuel type 2']):FUEL[String(x['Fuel type']).trim()]||x['Fuel type']||null,
   cityL:bev?null:n(x['City (L/100 km)']),highwayL:bev?null:n(x['Highway (L/100 km)']),combinedL:bev?null:n(x['Combined (L/100 km)']),combinedMpg:n(x['Combined (mpg)']),
   combinedKwh:bev?n(x['Combined (kWh/100 km)']):le?Number(le[2]):null,combinedLe:bev?n(x['Combined (Le/100 km)']):le?Number(le[1]):null,
   rangeKm:bev?n(x['Range (km)']):phev?n(x['Range 1 (km)']):null,rechargeH:n(x['Recharge time (h)']),co2:n(x['CO2 emissions (g/km)']),co2Rating:n(x['CO2 rating']),smogRating:n(x['Smog rating'])});}
 if(rows.length<50)throw Error('NRCan file parsed to only '+rows.length+' rows: '+url);files.set(url,{at:Date.now(),rows});return rows;};
const load=async(http:any,a:any):Promise<V[]>=>{const L=await links(http);const names=Object.keys(L);const years=names.map(f=>/^my(\d{4})-fuel/.exec(f)).filter(Boolean).map(m=>Number(m![1]));const latest=Math.max(...years);
 const year=a.year||latest;const want:string[]=[];const kind=a.kind;
 if(!kind||kind==='conventional'){const f=names.find(f=>new RegExp('^my'+year+'-fuel').test(f))||names.find(f=>{const m=/^my(\d{4})-(\d{4})-fuel/.exec(f);return m&&+m[1]<=year&&year<=+m[2]&&!/original/.test(f);});if(f)want.push(f);}
 if(!kind||kind==='battery-electric'){const f=names.find(f=>/battery-electric/.test(f));if(f)want.push(f);}
 if(!kind||kind==='plug-in hybrid'){const f=names.find(f=>/plug-in-hybrid/.test(f));if(f)want.push(f);}
 const rows:V[]=[];for(const f of want)rows.push(...(await read(http,L[f])).filter(v=>v.year===year));return rows;};
const filt=(r:V[],a:any)=>{if(a.make){const t=a.make.toLowerCase();r=r.filter(v=>v.make.toLowerCase()===t);}if(a.vehicleClass){const t=a.vehicleClass.toLowerCase();r=r.filter(v=>v.vehicleClass.toLowerCase().includes(t));}if(a.query){const t=a.query.toLowerCase();r=r.filter(v=>(v.make+' '+v.model).toLowerCase().includes(t));}return r;};
const KINDS=['conventional','battery-electric','plug-in hybrid'];
const SORT:Record<string,(v:V)=>number|null>={consumption:v=>v.kind==='battery-electric'?v.combinedLe:v.combinedL,co2:v=>v.co2,kwh:v=>v.combinedKwh,range:v=>v.rangeKm,co2Rating:v=>v.co2Rating,smogRating:v=>v.smogRating,engine:v=>v.engineL};
const DESC=new Set(['range','co2Rating','smogRating','engine']);
const common={year:opt(int('Model year (default the latest; 1995 onward, electric from 2012).',1995,2100)),kind:opt(oneOf(KINDS,'Conventional (gasoline, diesel, hybrid), battery-electric or plug-in hybrid.')),make:opt(str('Make, e.g. "Toyota".',40)),vehicleClass:opt(str('Vehicle class contains, e.g. "SUV" is "Sport utility vehicle", "Compact", "Pickup".',60))};
return {id:'nrcan_fuel_consumption',name:'Canada fuel consumption ratings (NRCan)',description:'Natural Resources Canada\'s official fuel consumption ratings of every new light-duty vehicle sold in Canada since 1995 (battery-electric and plug-in hybrids since 2012): city, highway and combined L/100 km (or kWh/100 km and electric range), CO2 g/km and the 1-10 CO2 and smog ratings on the EnerGuide label.',tools:[
 cvTool('vehicles','Model variants of one model year, filtered and ranked by fuel consumption, CO2, electric range or rating (most efficient first).',{...common,query:opt(str('Make or model words, e.g. "RAV4".',60)),sort:opt(oneOf(Object.keys(SORT),'Order (default consumption: lowest L/100 km, or Le/100 km for electric). range, ratings and engine sort highest first.')),count:opt(int('How many (default 100).',1,3000))},
  async(a,{http})=>{const s=a.sort||'consumption';const f=SORT[s]!;let r=filt(await load(http,a),a).filter(v=>f(v)!=null);r=[...r].sort((p,q)=>DESC.has(s)?f(q)!-f(p)!:f(p)!-f(q)!);
   return {source:'Natural Resources Canada, Fuel consumption ratings',total:r.length,rows:r.slice(0,a.count||100).map((v,i)=>({rank:i+1,year:v.year,make:v.make,model:v.model,vehicleClass:v.vehicleClass,kind:v.kind,fuel:v.fuel,engineL:v.engineL,cylinders:v.cylinders,motorKw:v.motorKw,transmission:v.transmission,cityL100km:v.cityL,highwayL100km:v.highwayL,combinedL100km:v.combinedL,combinedMpg:v.combinedMpg,combinedKwh100km:v.combinedKwh,combinedLe100km:v.combinedLe,electricRangeKm:v.rangeKm,rechargeHours:v.rechargeH,co2GPerKm:v.co2,co2Rating:v.co2Rating,smogRating:v.smogRating}))};}),
 cvTool('makes','Makes of one model year ranked by average CO2 emissions per km (lowest first), with model counts and best model.',{...common,count:opt(int('How many (default 60).',1,200))},
  async(a,{http})=>{const r=filt(await load(http,a),a);const m=new Map<string,V[]>();for(const v of r){const k=v.make.toLowerCase();const l=m.get(k)||[];l.push(v);m.set(k,l);}
   const avg=(l:number[])=>l.length?Math.round(l.reduce((p,q)=>p+q,0)/l.length*10)/10:null;
   const rows=[...m.values()].map(l=>{const sp=new Map<string,number>();for(const v of l)sp.set(v.make,(sp.get(v.make)||0)+1);const make=[...sp.entries()].sort((p,q)=>q[1]-p[1])[0][0];const c=l.map(v=>v.co2).filter((x):x is number=>x!=null);const best=[...l].sort((p,q)=>(p.co2??1e9)-(q.co2??1e9))[0];return {make,variants:l.length,electric:l.filter(v=>v.kind!=='conventional').length,avgCo2GPerKm:avg(c),avgCombinedL100km:avg(l.filter(v=>v.kind==='conventional').map(v=>v.combinedL!).filter(x=>x!=null)),lowestCo2Model:best?best.model:null,lowestCo2:best?.co2??null};}).sort((p,q)=>(p.avgCo2GPerKm??1e9)-(q.avgCo2GPerKm??1e9));
   return {source:'Natural Resources Canada, Fuel consumption ratings',year:r[0]?.year??a.year??null,rows:rows.slice(0,a.count||60).map((x,i)=>({rank:i+1,...x}))};}),
 cvTool('trend','Average combined fuel consumption and CO2 of conventional vehicles per model year (1995 onward), optionally for one make or class.',{make:opt(str('Make.',40)),vehicleClass:opt(str('Vehicle class contains.',60)),from:opt(int('First model year (default 1995).',1995,2100))},
  async(a,{http})=>{const L=await links(http);const rows:V[]=[];for(const f of Object.keys(L).filter(f=>/fuel-consumption-ratings/.test(f)&&!/original/.test(f)))rows.push(...await read(http,L[f]));
   const r=filt(rows,a).filter(v=>v.year>=(a.from||1995));const m=new Map<number,V[]>();for(const v of r){const l=m.get(v.year)||[];l.push(v);m.set(v.year,l);}
   const avg=(l:(number|null)[])=>{const x=l.filter((y):y is number=>y!=null);return x.length?Math.round(x.reduce((p,q)=>p+q,0)/x.length*10)/10:null;};
   return {source:'Natural Resources Canada, Fuel consumption ratings (conventional vehicles; 5-cycle method throughout)',rows:[...m.entries()].sort((p,q)=>p[0]-q[0]).map(([y,l])=>({year:y,variants:l.length,avgCombinedL100km:avg(l.map(v=>v.combinedL)),avgCo2GPerKm:avg(l.map(v=>v.co2)),avgEngineL:avg(l.map(v=>v.engineL))}))};}),
]};
})();

// Transport Canada Vehicle Recalls Database (studied 2026-12-03): opendatatc.tc.canada.ca/vrdb_full_monthly.csv (about
// 205 MB, 147,700 rows = one per recall x make x model x model year; about 18,100 recalls since 1975; monthly; Open
// Government Licence - Canada). Columns: RECALL_NUMBER_NUM, YEAR (model year), MANUFACTURER_RECALL_NO_TXT, CATEGORY_ETXT,
// MAKE_NAME_NM, MODEL_NAME_NM, UNIT_AFFECTED_NBR (units in Canada, repeated on each row of a recall), SYSTEM_TYPE_ETXT,
// NOTIFICATION_TYPE_ETXT, COMMENT_ETXT, RECALL_DATE_DTE (and French twins). Streamed once a week into compact rows.
export const tcVehicleRecalls:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://opendatatc.tc.canada.ca/vrdb_full_monthly.csv';
type R={no:string;date:string;year:number;mfrNo:string|null;category:string|null;system:string|null;notice:string|null;units:number;comment:string;makes:Set<string>;models:Set<string>;years:Set<number>};
type M={make:string;model:string;recalls:Set<string>;units:number;years:Set<number>};
let memo:{at:number;recalls:R[];models:M[]}|null=null;
const nv=(s:string|null|undefined)=>{const t=String(s??'').trim();return t&&t!=='Not Entered'?t:null;};
const load=async()=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo;const d=await import('@/app/raw/dump');const p=await d.dumpFile(URL,{maxAgeHours:7*24,maxMB:500,key:'tc-vrdb.csv'});
 const rec=new Map<string,R>();const mod=new Map<string,M>();
 for await(const x of d.records(p)){const no=nv(x.RECALL_NUMBER_NUM);if(!no)continue;let r=rec.get(no);const units=Number(x.UNIT_AFFECTED_NBR||0)||0;
  if(!r){r={no,date:String(x.RECALL_DATE_DTE||'').slice(0,10),year:Number(String(x.RECALL_DATE_DTE||'').slice(0,4))||0,mfrNo:nv(x.MANUFACTURER_RECALL_NO_TXT),category:nv(x.CATEGORY_ETXT),system:nv(x.SYSTEM_TYPE_ETXT),notice:nv(x.NOTIFICATION_TYPE_ETXT),units:0,comment:String(x.COMMENT_ETXT||'').replace(/\s+/g,' ').trim(),makes:new Set(),models:new Set(),years:new Set()};rec.set(no,r);}
  r.units=Math.max(r.units,units);const mk=nv(x.MAKE_NAME_NM),md=nv(x.MODEL_NAME_NM),y=Number(x.YEAR)||0;if(mk)r.makes.add(mk);if(mk&&md)r.models.add(mk+' '+md);if(y)r.years.add(y);
  if(mk&&md){const k=mk+'|'+md;const m=mod.get(k)||{make:mk,model:md,recalls:new Set(),units:0,years:new Set()};m.recalls.add(no);if(y)m.years.add(y);mod.set(k,m);}}
 for(const m of mod.values())m.units=[...m.recalls].reduce((s,no)=>s+(rec.get(no)?.units||0),0);
 const recalls=[...rec.values()];if(recalls.length<15000)throw Error('Transport Canada recalls parsed to only '+recalls.length+' recalls.');memo={at:Date.now(),recalls,models:[...mod.values()]};return memo;};
const filt=(r:R[],a:any)=>{if(a.make){const t=a.make.toUpperCase();r=r.filter(x=>x.makes.has(t));}if(a.category){const t=a.category.toLowerCase();r=r.filter(x=>(x.category||'').toLowerCase().includes(t));}if(a.system){const t=a.system.toLowerCase();r=r.filter(x=>(x.system||'').toLowerCase().includes(t));}if(a.since)r=r.filter(x=>x.year>=a.since);if(a.until)r=r.filter(x=>x.year<=a.until);if(a.modelYear)r=r.filter(x=>x.years.has(a.modelYear));if(a.safetyOnly)r=r.filter(x=>/^safety/i.test(x.notice||''));return r;};
const common={make:opt(str('Make as Transport Canada writes it, e.g. "FORD", "TOYOTA".',40)),category:opt(str('Category contains, e.g. "Car", "SUV", "Motorcycle", "Bus", "Truck".',40)),system:opt(str('System contains, e.g. "Airbag", "Brakes", "Electrical", "Fuel".',40)),since:opt(int('Recalls from this year.',1975,2100)),until:opt(int('Recalls up to this year.',1975,2100)),modelYear:opt(int('Only recalls covering this model year.',1950,2100)),safetyOnly:opt(A.bool('Only safety recalls (not compliance or service campaigns).'))};
const BY=['make','category','system','notice','year'];
return {id:'tc_vehicle_recalls',name:'Transport Canada vehicle recalls',description:'Every vehicle, tire and child-seat recall notified to Transport Canada since 1975 (about 18,100 recalls): make, model, model years, category (car, SUV, truck, motorcycle, bus, RV…), system (airbag, brakes, electrical, fuel…), units affected in Canada and the defect described.',tools:[
 cvTool('ranking','Recalls counted and ranked by make, category, system, notice type or recall year, with units affected.',{by:oneOf(BY,'Group by.'),...common,count:opt(int('How many (default 50).',1,1000))},
  async(a)=>{const r=filt((await load()).recalls,a);const m=new Map<string,{n:number;u:number}>();for(const x of r){const ks=a.by==='make'?[...x.makes]:[a.by==='category'?x.category:a.by==='system'?x.system:a.by==='notice'?x.notice:String(x.year)];for(const k of ks){if(!k)continue;const o=m.get(k)||{n:0,u:0};o.n++;o.u+=x.units;m.set(k,o);}}
   const e=[...m.entries()];const rows=a.by==='year'?e.sort((p,q)=>p[0].localeCompare(q[0])).map(([k,o])=>({year:Number(k),recalls:o.n,unitsAffected:o.u})):e.sort((p,q)=>q[1].n-p[1].n).slice(0,a.count||50).map(([k,o],i)=>({rank:i+1,[a.by]:k,recalls:o.n,unitsAffected:o.u}));
   return {source:'Transport Canada, Vehicle Recalls Database',total:r.length,rows};}),
 cvTool('models','Models ranked by number of recalls (or units recalled), optionally for one make or recall period.',{make:opt(str('Make, e.g. "HONDA".',40)),modelYear:opt(int('Only models of this model year.',1950,2100)),order:opt(oneOf(['recalls','units'],'Rank by number of recalls (default) or total units affected.')),count:opt(int('How many (default 50).',1,2000))},
  async(a)=>{let m=(await load()).models;if(a.make){const t=a.make.toUpperCase();m=m.filter(x=>x.make===t);}if(a.modelYear)m=m.filter(x=>x.years.has(a.modelYear));
   m=[...m].sort((p,q)=>a.order==='units'?q.units-p.units:q.recalls.size-p.recalls.size||q.units-p.units);
   return {source:'Transport Canada, Vehicle Recalls Database',rows:m.slice(0,a.count||50).map((x,i)=>{const ys=[...x.years].sort();return {rank:i+1,make:x.make,model:x.model,recalls:x.recalls.size,unitsInTheseRecalls:x.units,firstModelYear:ys[0]??null,lastModelYear:ys[ys.length-1]??null};})};}),
 cvTool('search','Recalls matching a make, model, model year, system or words in the defect description; newest first.',{query:opt(str('Words in the defect description.',80)),model:opt(str('Model contains, e.g. "CIVIC".',40)),...common,count:opt(int('How many (default 50).',1,2000))},
  async(a)=>{let r=filt((await load()).recalls,a);if(a.model){const t=a.model.toUpperCase();r=r.filter(x=>[...x.models].some(m=>m.includes(t)));}if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>x.comment.toLowerCase().includes(t));}r=[...r].sort((p,q)=>q.date.localeCompare(p.date)||q.no.localeCompare(p.no));
   return {source:'Transport Canada, Vehicle Recalls Database',total:r.length,rows:r.slice(0,a.count||50).map(x=>{const ys=[...x.years].sort();return {recallNumber:x.no,date:x.date,makes:[...x.makes].join(', '),models:[...x.models].slice(0,30).join(', ')+(x.models.size>30?' (+'+(x.models.size-30)+' more)':''),modelYears:ys.length?ys[0]+(ys.length>1?'-'+ys[ys.length-1]:''):null,category:x.category,system:x.system,notice:x.notice,unitsAffected:x.units,manufacturerRecallNo:x.mfrNo,defect:x.comment.slice(0,600),url:'https://wwwapps.tc.gc.ca/Saf-Sec-Sur/7/VRDB-BDRV/search-recherche/detail.aspx?lang=eng&rn='+x.no};})};}),
]};
})();
