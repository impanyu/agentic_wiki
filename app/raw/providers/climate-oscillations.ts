import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Ocean-atmosphere oscillations (ENSO, PDO, AMO, NAO…). Specs: app/raw/sources/climate-oscillations.ts.

const coTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// NOAA Physical Sciences Laboratory climate indices (studied 2026-12-03): psl.noaa.gov/data/correlation/<index>.data
// and psl.noaa.gov/enso/mei/data/meiv2.data. Each file: a line with the first and last year, one line per year with
// twelve monthly values, a line holding the missing-value marker (-99.9, -99.99, -999 or -9999 by file) and notes.
// Several are copies PSL keeps of CPC indices (NAO, AO, PNA, SOI…) or computed by PSL (AMO, QBO, Niño 3.4, TNA, TSA).
// US government work, public domain. psl.noaa.gov has no robots.txt.
export const pslIndices:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const B='https://psl.noaa.gov/';
const IX:Record<string,{path:string;name:string;unit:string;about:string}>={
 nino34:{path:'data/correlation/nina34.anom.data',name:'Niño 3.4 SST anomaly',unit:'°C',about:'Sea surface temperature anomaly in the central equatorial Pacific (5N-5S, 170W-120W); above +0.5 El Niño-like, below -0.5 La Niña-like.'},
 mei:{path:'enso/mei/data/meiv2.data',name:'Multivariate ENSO Index v2',unit:'index',about:'Combined ENSO index from pressure, SST, winds and radiation; values are two-month seasons (Dec-Jan … Nov-Dec) since 1979.'},
 soi:{path:'data/correlation/soi.data',name:'Southern Oscillation Index',unit:'index',about:'Standardised Tahiti minus Darwin pressure difference; negative during El Niño.'},
 pdo:{path:'data/correlation/pdo.data',name:'Pacific Decadal Oscillation',unit:'index',about:'Leading pattern of North Pacific SST variability (Mantua); positive = warm phase.'},
 amo:{path:'data/correlation/amon.us.data',name:'Atlantic Multidecadal Oscillation',unit:'°C',about:'Detrended North Atlantic SST anomaly (Kaplan SST, unsmoothed).'},
 nao:{path:'data/correlation/nao.data',name:'North Atlantic Oscillation',unit:'index',about:'CPC NAO index; positive = strong Icelandic low and Azores high, mild wet northern European winters.'},
 ao:{path:'data/correlation/ao.data',name:'Arctic Oscillation',unit:'index',about:'CPC AO index; negative phases bring cold outbreaks to mid-latitudes.'},
 aao:{path:'data/correlation/aao.data',name:'Antarctic Oscillation (Southern Annular Mode)',unit:'index',about:'CPC AAO index of the Southern Hemisphere westerly belt since 1979.'},
 pna:{path:'data/correlation/pna.data',name:'Pacific/North American pattern',unit:'index',about:'CPC PNA index of the North Pacific-North America wave train.'},
 wp:{path:'data/correlation/wp.data',name:'West Pacific pattern',unit:'index',about:'CPC West Pacific teleconnection index.'},
 ea:{path:'data/correlation/ea.data',name:'East Atlantic pattern',unit:'index',about:'CPC East Atlantic teleconnection index.'},
 epo:{path:'data/correlation/epo.data',name:'East Pacific/North Pacific pattern',unit:'index',about:'CPC EP/NP teleconnection index.'},
 qbo:{path:'data/correlation/qbo.data',name:'Quasi-Biennial Oscillation',unit:'m/s',about:'Zonal-mean 30 hPa zonal wind at the equator; sign flips about every 14 months.'},
 tna:{path:'data/correlation/tna.data',name:'Tropical Northern Atlantic index',unit:'°C',about:'SST anomaly 5.5N-23.5N, 15W-57.5W (HadISST, 1991-2020 normal).'},
 tsa:{path:'data/correlation/tsa.data',name:'Tropical Southern Atlantic index',unit:'°C',about:'SST anomaly 0-20S, 10E-30W.'},
};
type V={year:number;month:number;value:number};
const load=async(http:any,k:string):Promise<V[]>=>{const t=String(await http.text(B+IX[k].path,{cacheMs:24*3600_000,timeoutMs:60_000}));const lines=t.split(/\r?\n/);let i=0;while(i<lines.length&&!lines[i].trim())i++;i++;
 const rows:V[]=[];let missing:number|null=null;
 for(;i<lines.length;i++){const f=lines[i].trim().split(/\s+/);if(f.length===13&&/^\d{4}$/.test(f[0])){f.slice(1).forEach((s,m)=>rows.push({year:+f[0],month:m+1,value:Number(s)}));continue;}if(f.length===1&&f[0]!==''&&Number.isFinite(Number(f[0]))){missing=Number(f[0]);break;}if(rows.length)break;}
 const ok=rows.filter(r=>Number.isFinite(r.value)&&(missing==null?Math.abs(r.value)<99:Math.abs(r.value-missing)>1e-6));
 if(ok.length<300)throw Error('PSL index '+k+' parsed to only '+ok.length+' months.');return ok;};
const r3=(x:number)=>Math.round(1000*x)/1000;
const SEAS=['Dec-Jan','Jan-Feb','Feb-Mar','Mar-Apr','Apr-May','May-Jun','Jun-Jul','Jul-Aug','Aug-Sep','Sep-Oct','Oct-Nov','Nov-Dec'];
const when=(k:string,v:V)=>v.year+'-'+String(v.month).padStart(2,'0')+(k==='mei'?' ('+SEAS[v.month-1]+')':'');
const phase=(k:string,x:number)=>{if(k==='nino34'||k==='mei')return x>=0.5?'El Niño-like':x<=-0.5?'La Niña-like':'neutral';if(k==='soi')return x<=-0.7?'El Niño-like':x>=0.7?'La Niña-like':'neutral';if(k==='qbo')return x>=0?'westerly':'easterly';return x>=0.5?'positive':x<=-0.5?'negative':'near zero';};
const annual=(r:V[])=>{const m=new Map<number,number[]>();for(const v of r){const l=m.get(v.year)||[];l.push(v.value);m.set(v.year,l);}return [...m.entries()].filter(([,l])=>l.length===12).map(([y,l])=>({year:y,mean:r3(l.reduce((p,q)=>p+q,0)/12)}));};
const index=oneOf(Object.keys(IX),'Index: '+Object.entries(IX).map(([k,v])=>k+' = '+v.name).join('; ')+'.');
return {id:'psl_indices',name:'NOAA PSL climate indices (ENSO, PDO, AMO, NAO…)',description:'NOAA Physical Sciences Laboratory\'s monthly climate index series: Niño 3.4, Multivariate ENSO Index, Southern Oscillation, Pacific Decadal and Atlantic Multidecadal Oscillations, North Atlantic, Arctic and Antarctic Oscillations, Pacific/North American and other teleconnection patterns, the Quasi-Biennial Oscillation and tropical Atlantic SST indices, most since 1948, with the latest phase of each and months or years ranked.',tools:[
 coTool('latest','Latest value of every index, its phase and its mean over the last 12 months.',{},
  async(a,{http})=>{const out:any[]=[];for(const k of Object.keys(IX)){const r=await load(http,k);const l=r[r.length-1];const y=r.slice(-12);
   out.push({index:IX[k].name,key:k,month:when(k,l),value:l.value,unit:IX[k].unit,phase:phase(k,l.value),mean12Months:r3(y.reduce((p,q)=>p+q.value,0)/y.length),since:r[0].year,about:IX[k].about});}
   return {source:'NOAA PSL climate indices',rows:out};}),
 coTool('history','Monthly values or annual means of one index.',{index,period:opt(oneOf(['month','year'],'Period (default month).')),from:opt(int('From year (default 2000).',1850,2100))},
  async(a,{http})=>{const r=await load(http,a.index);const from=a.from||2000;
   if(a.period==='year')return {source:'NOAA PSL, '+IX[a.index].name+', annual mean of complete years ('+IX[a.index].unit+')',rows:annual(r).filter(x=>x.year>=from).map(x=>({...x,phase:phase(a.index,x.mean)}))};
   return {source:'NOAA PSL, '+IX[a.index].name+' ('+IX[a.index].unit+')',rows:r.filter(x=>x.year>=from).map(x=>({month:when(a.index,x),value:x.value,phase:phase(a.index,x.value)}))};}),
 coTool('extremes','Months or years of one index ranked by value (highest or lowest).',{index,period:opt(oneOf(['month','year'],'Rank single months (default) or annual means.')),order:opt(oneOf(['highest','lowest'],'Order (default highest).')),count:opt(int('How many (default 20).',1,200))},
  async(a,{http})=>{const r=await load(http,a.index);const lo=a.order==='lowest';
   const v=a.period==='year'?annual(r).map(x=>({when:String(x.year),value:x.mean})):r.map(x=>({when:when(a.index,x),value:x.value}));v.sort((p,q)=>lo?p.value-q.value:q.value-p.value);
   return {source:'NOAA PSL, '+IX[a.index].name+' ('+IX[a.index].unit+')',rows:v.slice(0,a.count||20).map((x,i)=>({rank:i+1,[a.period==='year'?'year':'month']:x.when,value:x.value,phase:phase(a.index,x.value)}))};}),
]};
})();
