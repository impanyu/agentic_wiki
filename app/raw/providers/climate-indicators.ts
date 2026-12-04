import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls). NOAA Global Monitoring Laboratory trend files (gml.noaa.gov/webdata/ccgg/trends,
// US government, public domain), NASA GISTEMP v4 tables (data.giss.nasa.gov/gistemp/tabledata_v4, public domain) and
// NOAA CPC Oceanic Nino Index (www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt). NSIDC sea ice is left out: the
// noaadata.apps.nsidc.org host disallows all crawling in robots.txt.

const ciTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const ciNum=(s:any)=>{const t=String(s??'').trim();if(!t||t==='***')return null;const x=Number(t);return Number.isFinite(x)&&x>-99?x:null;};

export const noaaGhg:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const B='https://gml.noaa.gov/webdata/ccgg/trends/';
const GAS:Record<string,{file:string;unit:string;name:string}>={co2:{file:'co2/co2_mm_gl.csv',unit:'ppm',name:'Carbon dioxide'},ch4:{file:'ch4/ch4_mm_gl.csv',unit:'ppb',name:'Methane'},n2o:{file:'n2o/n2o_mm_gl.csv',unit:'ppb',name:'Nitrous oxide'},sf6:{file:'sf6/sf6_mm_gl.csv',unit:'ppt',name:'Sulfur hexafluoride'},co2_mauna_loa:{file:'co2/co2_mm_mlo.csv',unit:'ppm',name:'Carbon dioxide at Mauna Loa'}};
type M={year:number;month:number;value:number;trend:number|null};
const load=async(http:any,g:string):Promise<M[]>=>{const t=String(await http.text(B+GAS[g].file,{cacheMs:24*3600_000,timeoutMs:60_000}));const lines=t.split(/\r?\n/).filter(l=>l&&!l.startsWith('#'));const head=lines[0].split(',');const iv=head.indexOf('average'),it=head.indexOf(g==='co2_mauna_loa'?'deseasonalized':'trend');if(head[0]!=='year'||iv<0)throw Error('NOAA GML file not as expected: '+GAS[g].file);
 const rows=lines.slice(1).map(l=>{const f=l.split(',');const v=ciNum(f[iv]);return v==null?null:{year:Number(f[0]),month:Number(f[1]),value:v,trend:it>=0?ciNum(f[it]):null};}).filter(Boolean) as M[];if(rows.length<200)throw Error('NOAA GML file parsed to only '+rows.length+' months.');return rows;};
const years=(r:M[])=>{const m=new Map<number,number[]>();for(const x of r){const a=m.get(x.year)||[];a.push(x.value);m.set(x.year,a);}return [...m.entries()].filter(([,a])=>a.length===12).map(([y,a])=>({year:y,mean:Math.round(1000*a.reduce((s,v)=>s+v,0)/12)/1000}));};
const r3=(x:number)=>Math.round(1000*x)/1000;
return {id:'noaa_ghg',name:'NOAA greenhouse gas trends',description:'NOAA Global Monitoring Laboratory\'s monthly global averages of the long-lived greenhouse gases measured by its worldwide air-sampling network: carbon dioxide (since 1979), methane (1983), nitrous oxide (2001) and sulfur hexafluoride (1997), plus the Mauna Loa carbon dioxide record since 1958, with annual means and growth rates.',tools:[
 ciTool('latest','Latest monthly level of each gas, its change over a year and the latest full-year growth.',{},
  async(a,{http})=>{const out=[];for(const g of Object.keys(GAS)){const r=await load(http,g);const last=r[r.length-1];const ago=r.find(x=>x.year===last.year-1&&x.month===last.month);const y=years(r);const gy=y.length>1?r3(y[y.length-1].mean-y[y.length-2].mean):null;
   out.push({gas:GAS[g].name,key:g,unit:GAS[g].unit,month:last.year+'-'+String(last.month).padStart(2,'0'),level:last.value,yearAgo:ago?.value??null,changeOverYear:ago?r3(last.value-ago.value):null,lastFullYear:y[y.length-1]?.year??null,lastFullYearMean:y[y.length-1]?.mean??null,lastFullYearGrowth:gy,since:r[0].year});}
   return {source:'NOAA Global Monitoring Laboratory, monthly means',rows:out};}),
 ciTool('history','Monthly or yearly level of one gas with growth over the previous year.',{gas:oneOf(Object.keys(GAS),'Gas.'),period:opt(oneOf(['month','year'],'Period (default year).')),from:opt(int('From year.',1958,2100))},
  async(a,{http})=>{const r=await load(http,a.gas);const g=GAS[a.gas];
   if(a.period==='month'){const rows=r.filter(x=>x.year>=(a.from||0)).map(x=>{const p=r.find(z=>z.year===x.year-1&&z.month===x.month);return {month:x.year+'-'+String(x.month).padStart(2,'0'),level:x.value,trend:x.trend,changeOverYear:p?r3(x.value-p.value):null,unit:g.unit};});return {source:'NOAA GML, '+g.name+', monthly',rows};}
   const y=years(r);return {source:'NOAA GML, '+g.name+', annual mean of complete years',rows:y.map((x,i)=>({year:x.year,mean:x.mean,growth:i?r3(x.mean-y[i-1].mean):null,unit:g.unit})).filter(x=>x.year>=(a.from||0))};}),
 ciTool('growth_ranking','Years ranked by annual growth of one gas.',{gas:oneOf(Object.keys(GAS),'Gas.'),order:opt(oneOf(['fastest','slowest'],'Order (default fastest).')),count:opt(int('How many (default 20).',1,100))},
  async(a,{http})=>{const y=years(await load(http,a.gas));const g=y.slice(1).map((x,i)=>({year:x.year,mean:x.mean,growth:r3(x.mean-y[i].mean)}));g.sort((p,q)=>a.order==='slowest'?p.growth-q.growth:q.growth-p.growth);
   return {source:'NOAA GML, '+GAS[a.gas].name+', growth of annual means',rows:g.slice(0,a.count||20).map((x,i)=>({rank:i+1,...x,unit:GAS[a.gas].unit}))};}),
]};
})();

export const gistemp:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const F:Record<string,string>={global:'GLB',north:'NH',south:'SH'};
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const load=async(http:any,reg:string)=>{const t=String(await http.text('https://data.giss.nasa.gov/gistemp/tabledata_v4/'+F[reg]+'.Ts+dSST.csv',{cacheMs:24*3600_000,timeoutMs:60_000}));const lines=t.split(/\r?\n/);const hi=lines.findIndex(l=>l.startsWith('Year,'));if(hi<0)throw Error('GISTEMP table not as expected.');const head=lines[hi].split(',');
 const rows=lines.slice(hi+1).filter(l=>/^\d{4},/.test(l)).map(l=>{const f=l.split(',');const r:Record<string,any>={year:Number(f[0])};head.forEach((h,i)=>{if(i)r[h]=ciNum(f[i]);});return r;});if(rows.length<140)throw Error('GISTEMP parsed to only '+rows.length+' years.');return rows;};
return {id:'gistemp',name:'NASA GISTEMP surface temperature',description:'NASA Goddard Institute for Space Studies surface temperature analysis (GISTEMP v4): monthly, seasonal and annual global, Northern and Southern Hemisphere land-ocean temperature anomalies since 1880, in degrees Celsius relative to the 1951-1980 average.',tools:[
 ciTool('annual','Annual (January to December) anomaly by year, with seasons.',{region:opt(oneOf(Object.keys(F),'Region (default global).')),from:opt(int('From year (default 1880).',1880,2100))},
  async(a,{http})=>{const r=await load(http,a.region||'global');return {source:'NASA GISTEMP v4, '+(a.region||'global')+' land-ocean anomaly vs 1951-1980 (°C)',rows:r.filter(x=>x.year>=(a.from||1880)).map(x=>({year:x.year,anomaly:x['J-D'],winterDJF:x.DJF,springMAM:x.MAM,summerJJA:x.JJA,autumnSON:x.SON}))};}),
 ciTool('monthly','Monthly anomalies.',{region:opt(oneOf(Object.keys(F),'Region (default global).')),from:opt(int('From year (default 2000).',1880,2100))},
  async(a,{http})=>{const r=await load(http,a.region||'global');const out:any[]=[];for(const x of r){if(x.year<(a.from||2000))continue;MON.forEach((m,i)=>{if(x[m]!=null)out.push({month:x.year+'-'+String(i+1).padStart(2,'0'),anomaly:x[m]});});}
   return {source:'NASA GISTEMP v4, '+(a.region||'global')+' monthly anomaly vs 1951-1980 (°C)',rows:out};}),
 ciTool('warmest','Years or months ranked by anomaly.',{region:opt(oneOf(Object.keys(F),'Region (default global).')),period:opt(oneOf(['year','month'],'Rank years (default) or single months.')),order:opt(oneOf(['warmest','coolest'],'Order (default warmest).')),count:opt(int('How many (default 20).',1,200))},
  async(a,{http})=>{const r=await load(http,a.region||'global');let v:{when:string;anomaly:number}[]=[];
   if(a.period==='month'){for(const x of r)MON.forEach((m,i)=>{if(x[m]!=null)v.push({when:x.year+'-'+String(i+1).padStart(2,'0'),anomaly:x[m]});});}else v=r.filter(x=>x['J-D']!=null).map(x=>({when:String(x.year),anomaly:x['J-D']}));
   v.sort((p,q)=>a.order==='coolest'?p.anomaly-q.anomaly:q.anomaly-p.anomaly);return {source:'NASA GISTEMP v4, '+(a.region||'global')+' (°C vs 1951-1980)',rows:v.slice(0,a.count||20).map((x,i)=>({rank:i+1,[a.period==='month'?'month':'year']:x.when,anomaly:x.anomaly}))};}),
]};
})();

export const noaaOni:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
type S={season:string;year:number;total:number;anom:number};
const load=async(http:any):Promise<S[]>=>{const t=String(await http.text('https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt',{cacheMs:24*3600_000,timeoutMs:60_000}));const rows=t.split(/\r?\n/).map(l=>l.trim().split(/\s+/)).filter(f=>f.length===4&&/^\d{4}$/.test(f[1])).map(f=>({season:f[0],year:Number(f[1]),total:Number(f[2]),anom:Number(f[3])}));if(rows.length<800)throw Error('ONI parsed to only '+rows.length+' seasons.');return rows;};
const strength=(x:number)=>{const a=Math.abs(x);return a>=2?'very strong':a>=1.5?'strong':a>=1?'moderate':'weak';};
// NOAA's rule: an episode needs the index at or beyond +/-0.5 for at least five consecutive overlapping seasons.
const episodes=(r:S[])=>{const out:any[]=[];let i=0;while(i<r.length){const sgn=r[i].anom>=0.5?1:r[i].anom<=-0.5?-1:0;if(!sgn){i++;continue;}let j=i;while(j+1<r.length&&(sgn>0?r[j+1].anom>=0.5:r[j+1].anom<=-0.5))j++;if(j-i+1>=5){const seg=r.slice(i,j+1);const pk=seg.reduce((p,q)=>sgn>0?(q.anom>p.anom?q:p):(q.anom<p.anom?q:p));out.push({phase:sgn>0?'El Niño':'La Niña',start:r[i].season+' '+r[i].year,end:r[j].season+' '+r[j].year,seasons:j-i+1,ongoing:j===r.length-1?'yes':'no',peak:pk.anom,peakSeason:pk.season+' '+pk.year,strength:strength(pk.anom)});}i=j+1;}return out;};
return {id:'noaa_oni',name:'NOAA Oceanic Niño Index (ENSO)',description:'NOAA Climate Prediction Center\'s Oceanic Niño Index since 1950: three-month running sea surface temperature anomaly in the Niño 3.4 region of the Pacific, the official measure of El Niño and La Niña, with episodes derived by NOAA\'s five-season rule.',tools:[
 ciTool('seasons','Three-month seasons with the index and the state they indicate.',{from:opt(int('From year (default 2015).',1950,2100))},
  async(a,{http})=>{const r=await load(http);return {source:'NOAA CPC Oceanic Niño Index (°C anomaly, Niño 3.4)',rows:r.filter(x=>x.year>=(a.from||2015)).map(x=>({season:x.season,year:x.year,seaSurfaceTemp:x.total,anomaly:x.anom,state:x.anom>=0.5?'El Niño level':x.anom<=-0.5?'La Niña level':'neutral'}))};}),
 ciTool('episodes','El Niño and La Niña episodes, newest or strongest first.',{phase:opt(oneOf(['El Niño','La Niña'],'Only one phase.')),order:opt(oneOf(['newest','strongest'],'Order (default newest).')),count:opt(int('How many (default 30).',1,100))},
  async(a,{http})=>{let e=episodes(await load(http));if(a.phase)e=e.filter(x=>x.phase===a.phase);e=a.order==='strongest'?e.sort((p,q)=>Math.abs(q.peak)-Math.abs(p.peak)):e.reverse();return {source:'NOAA CPC Oceanic Niño Index, episodes of five or more seasons beyond ±0.5 °C',rows:e.slice(0,a.count||30).map((x,i)=>({rank:i+1,...x}))};}),
]};
})();
