import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): US Drought Monitor data services (usdmdataservices.unl.edu/api). States are named by
// FIPS code (abbreviations return nothing), several FIPS can be joined with commas, counties take a state abbreviation
// or a county FIPS. Percentages are cumulative (d1 = share in D1 or worse); dates are M/D/YYYY.

const dmTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const droughtMonitor:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const U='https://usdmdataservices.unl.edu/api/';
const FIPS:Record<string,string>={AL:'01',AK:'02',AZ:'04',AR:'05',CA:'06',CO:'08',CT:'09',DE:'10',DC:'11',FL:'12',GA:'13',HI:'15',ID:'16',IL:'17',IN:'18',IA:'19',KS:'20',KY:'21',LA:'22',ME:'23',MD:'24',MA:'25',MI:'26',MN:'27',MS:'28',MO:'29',MT:'30',NE:'31',NV:'32',NH:'33',NJ:'34',NM:'35',NY:'36',NC:'37',ND:'38',OH:'39',OK:'40',OR:'41',PA:'42',RI:'44',SC:'45',SD:'46',TN:'47',TX:'48',UT:'49',VT:'50',VA:'51',WA:'53',WV:'54',WI:'55',WY:'56',PR:'72'};
const md=(d:Date)=>(d.getUTCMonth()+1)+'/'+d.getUTCDate()+'/'+d.getUTCFullYear();
const get=(http:any,path:string,aoi:string,from:Date,to:Date)=>http.json(U+path+'?aoi='+aoi+'&startdate='+md(from)+'&enddate='+md(to)+'&statisticsType=1',{headers:{Accept:'application/json'},cacheMs:6*3600_000,timeoutMs:120_000}) as Promise<any[]>;
const win=(date?:string)=>{const t=date?new Date(date+'T00:00:00Z'):new Date();if(isNaN(+t))throw Error('Bad date '+date);return {from:new Date(+t-7*86400_000),to:t};};
const latest=(r:any[],k:string)=>{const m=new Map<string,any>();for(const x of r){const o=m.get(x[k]);if(!o||x.mapDate>o.mapDate)m.set(x[k],x);}return [...m.values()];};
const num=(v:any)=>v==null?null:Number(v);
const row=(x:any)=>({week:String(x.mapDate).slice(0,10),abnormallyDryOrWorse:num(x.d0),moderateOrWorse:num(x.d1),severeOrWorse:num(x.d2),extremeOrWorse:num(x.d3),exceptional:num(x.d4),dsci:Math.round(['d0','d1','d2','d3','d4'].reduce((s,k)=>s+Number(x[k]||0),0))});
const BY:Record<string,string>={dsci:'dsci',drought:'moderateOrWorse',severe:'severeOrWorse',extreme:'extremeOrWorse',exceptional:'exceptional'};
return {id:'drought_monitor',name:'U.S. Drought Monitor',description:'The weekly U.S. Drought Monitor map (National Drought Mitigation Center at the University of Nebraska-Lincoln, USDA and NOAA) as statistics: the share of each state, county and the nation in each drought category D0-D4 every week since 2000, and the Drought Severity and Coverage Index.',tools:[
 dmTool('states','States ranked by drought for one week (default latest map).',{by:opt(oneOf(Object.keys(BY),'Order: dsci (Drought Severity and Coverage Index, default), drought (share in D1 or worse), severe, extreme or exceptional.')),date:opt(str('A date YYYY-MM-DD; the map valid that week is used.',10))},
  async(a,{http})=>{const w=win(a.date);const r=latest(await get(http,'StateStatistics/GetDroughtSeverityStatisticsByAreaPercent',Object.values(FIPS).join(','),w.from,w.to),'stateAbbreviation');
   const k=BY[a.by||'dsci'];const rows=r.map(x=>({state:x.stateAbbreviation,...row(x)})).sort((x:any,z:any)=>z[k]-x[k]||z.dsci-x.dsci);
   return {source:'U.S. Drought Monitor, map of '+(rows[0]?.week||'?'),rows:rows.map((x,i)=>({rank:i+1,...x}))};}),
 dmTool('counties','Counties ranked by drought for one week, in one state.',{state:str('Two-letter state code.',2),by:opt(oneOf(Object.keys(BY),'Order (default dsci).')),date:opt(str('A date YYYY-MM-DD.',10))},
  async(a,{http})=>{const s=a.state.toUpperCase();if(!FIPS[s])throw Error('Unknown state '+a.state);const w=win(a.date);const r=latest(await get(http,'CountyStatistics/GetDroughtSeverityStatisticsByAreaPercent',s,w.from,w.to),'fips');
   const k=BY[a.by||'dsci'];const rows=r.map(x=>({county:x.county,state:x.state,fips:x.fips,...row(x)})).sort((x:any,z:any)=>z[k]-x[k]||z.dsci-x.dsci);
   return {source:'U.S. Drought Monitor, '+s+' counties, map of '+(rows[0]?.week||'?'),rows:rows.map((x,i)=>({rank:i+1,...x}))};}),
 dmTool('history','Weekly drought shares for the contiguous US, a state or a county, or yearly averages.',{state:opt(str('Two-letter state code (default contiguous US).',2)),county:opt(str('County FIPS (5 digits).',5)),from:opt(int('From year (default 10 years ago; weekly) or 2000 (yearly).',2000,2100)),yearly:opt(A.bool('Yearly averages since 2000.'))},
  async(a,{http})=>{const y0=a.from||(a.yearly?2000:new Date().getUTCFullYear()-10);const from=new Date(Date.UTC(y0,0,1)),to=new Date();
   const r=a.county?await get(http,'CountyStatistics/GetDroughtSeverityStatisticsByAreaPercent',a.county,from,to):a.state?await get(http,'StateStatistics/GetDroughtSeverityStatisticsByAreaPercent',FIPS[a.state.toUpperCase()]||'x',from,to):(await get(http,'USStatistics/GetDroughtSeverityStatisticsByAreaPercent','conus',from,to));
   const label=a.county?'county '+a.county:a.state?a.state.toUpperCase():'contiguous US';let rows:any[]=r.map(row).sort((x,z)=>x.week.localeCompare(z.week));
   if(a.yearly){const m=new Map<number,any[]>();for(const x of rows){const y=Number(x.week.slice(0,4));m.set(y,[...(m.get(y)||[]),x]);}
    const av=(l:any[],k:string)=>Math.round(10*l.reduce((s,x)=>s+(x[k]||0),0)/l.length)/10;
    rows=[...m.entries()].map(([y,l])=>({year:y,weeks:l.length,moderateOrWorse:av(l,'moderateOrWorse'),severeOrWorse:av(l,'severeOrWorse'),extremeOrWorse:av(l,'extremeOrWorse'),exceptional:av(l,'exceptional'),dsci:av(l,'dsci')}));}
   return {source:'U.S. Drought Monitor, '+label,rows};}),
]};
})();
