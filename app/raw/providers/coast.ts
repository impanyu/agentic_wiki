import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): NOAA CO-OPS derived-product API — relative sea level trends per tide station, and
// annual high-tide flooding day counts per station and meteorological year (May-April) since 1920.

const csTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const noaaTides:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://api.tidesandcurrents.noaa.gov/dpapi/prod/webapi/';
const IN_MM=25.4;
// The API sometimes answers from a server holding only one station: such replies are retried, never kept.
const mem=new Map<string,{at:number;v:any[]}>();
const full=async(http:any,path:string,key:string,min:number)=>{const c=mem.get(path);if(c&&Date.now()-c.at<24*3600_000)return c.v;
 for(let i=0;i<6;i++){const v=((await http.json(B+path+(path.includes('?')?'&':'?')+'try='+i,{cacheMs:0,timeoutMs:90_000}) as any)?.[key]||[]) as any[];if(v.length>=min){mem.set(path,{at:Date.now(),v});return v;}}
 if(c)return c.v;throw new Error('NOAA CO-OPS returned a partial list; try again later');};
const flood=(http:any)=>full(http,'htf/htf_met_year_annual.json','MetYearAnnualFloodCount',5000);
const st=(s:string)=>{const m=String(s).match(/,\s*([A-Z]{2})$/);return m?m[1]:null;};
return {id:'noaa_tides',name:'NOAA Tides & Currents: sea level trends and high-tide flooding',description:'NOAA\'s Center for Operational Oceanographic Products and Services: the long-term rate of relative sea level rise at each US tide station, and how many days a year each station floods at high tide (minor, moderate, major) since 1920.',tools:[
 csTool('trends','US tide stations ranked by relative sea level trend (rise per century).',{order:opt(oneOf(['rising','falling'],'Fastest rising first (default) or falling.')),minYears:opt(int('Only stations with at least this many years of record (default 30).',0,200)),count:opt(int('How many (default 50, up to 200).',1,200))},
  async(a,{http})=>{const r=await full(http,'product/sealvltrends.json?affil=US','SeaLvlTrends',50);
   const yrs=(x:any)=>{const p=(d:string)=>Number(String(d).slice(-4));return p(x.endDate)-p(x.startDate);};
   const rows=r.filter((x:any)=>x.trend!=null&&yrs(x)>=(a.minYears??30)).map((x:any)=>({station:x.stationName,stationId:x.stationId,mmPerYear:Math.round(x.trend*IN_MM/10*100)/100,inchesPerCentury:Math.round(x.trend*10*10)/10,errorMmPerYear:x.trendError!=null?Math.round(x.trendError*IN_MM/10*100)/100:null,since:String(x.startDate).slice(-4),until:String(x.endDate).slice(-4),lat:x.latitude,lon:x.longitude}))
    .sort((p:any,q:any)=>a.order==='falling'?p.mmPerYear-q.mmPerYear:q.mmPerYear-p.mmPerYear).slice(0,a.count||50);
   return {source:'NOAA CO-OPS relative sea level trends',rows:rows.map((x:any,i:number)=>({rank:i+1,...x}))};}),
 csTool('flooding','Tide stations ranked by high-tide flood days in one meteorological year (May to April).',{year:opt(int('Meteorological year (starting May; default the latest complete).',1920,2100)),severity:opt(oneOf(['minor','moderate','major'],'Flood level counted (default minor).')),count:opt(int('How many (default 50, up to 200).',1,200))},
  async(a,{http})=>{const all=await flood(http);const ys=[...new Set(all.filter(x=>x.minCount!=null).map(x=>Number(x.metYear)))].sort((p,q)=>q-p);const y=a.year||ys.find(v=>v<new Date().getUTCFullYear())||ys[0];
   const k=(a.severity||'minor').slice(0,3)+'Count';
   const rows=all.filter(x=>Number(x.metYear)===y&&x[k]!=null).sort((p,q)=>q[k]-p[k]).slice(0,a.count||50);
   return {source:'NOAA CO-OPS annual high-tide flooding, met year '+y+'-'+(y+1),rows:rows.map((x,i)=>({rank:i+1,station:x.stnName,state:st(x.stnName),floodDays:x[k],minorDays:x.minCount,moderateDays:x.modCount,majorDays:x.majCount,missingDays:x.nanCount,stationId:x.stnId,lat:Number(x.lat),lon:Number(x.lon)}))};}),
 csTool('flood_history','High-tide flood days per year at one station.',{station:str('Station id or name text (e.g. 8638610, Charleston).',80),since:opt(int('From this year (default 1950).',1920,2100))},
  async(a,{http})=>{const all=await flood(http);const q=a.station.toLowerCase();const id=(all.find(x=>x.stnId===a.station)||all.find(x=>String(x.stnName).toLowerCase().includes(q)))?.stnId;if(!id)throw new Error('unknown station');
   const rows=all.filter(x=>x.stnId===id&&Number(x.metYear)>=(a.since||1950));
   return {source:'NOAA CO-OPS annual high-tide flooding, '+rows[0]?.stnName,rows:rows.map(x=>({year:Number(x.metYear),minorDays:x.minCount,moderateDays:x.modCount,majorDays:x.majCount,missingDays:x.nanCount}))};}),
]};
})();
