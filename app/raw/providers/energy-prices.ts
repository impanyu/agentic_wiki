import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
const epTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
// EU Weekly Oil Bulletin (studied 2026-12-03): European Commission DG Energy, price history workbook
// energy.ec.europa.eu/document/download/906e60ca-8b6a-44e7-8589-652854d2fd3f_en (about 4.5 MB, every Monday since 2005;
// sheets "Prices with taxes" and "Prices wo taxes", one column per country and product named like
// AT_price_with_tax_euro95, prices in euros per 1,000 litres or per tonne). Reuse authorised with acknowledgement.
export const euOilBulletin:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://energy.ec.europa.eu/document/download/906e60ca-8b6a-44e7-8589-652854d2fd3f_en?filename=Weekly_Oil_Bulletin_Prices_History_maticni_4web.xlsx';
const FUELS:Record<string,string>={petrol:'euro95',diesel:'diesel',heating_oil:'heating_oil',lpg:'LPG'};
type Wk={date:string;v:Record<string,number>};
let memo:{at:number;with:Wk[];wo:Wk[]}|null=null;
const val=(c:any)=>{const v=c&&typeof c==='object'&&'result' in c?c.result:c;return typeof v==='number'&&Number.isFinite(v)?v:null;};
const sheet=(ws:any):Wk[]=>{const head=(ws.getRow(1).values as any[]).map(x=>typeof x==='string'?x:'');const out:Wk[]=[];
 ws.eachRow((row:any,i:number)=>{if(i<4)return;const vals=row.values as any[];const d=vals[1];const date=d instanceof Date?d.toISOString().slice(0,10):typeof d==='string'&&/^\d{4}-\d{2}-\d{2}/.test(d)?d.slice(0,10):null;if(!date)return;const v:Record<string,number>={};
  for(let c=2;c<head.length;c++){const h=head[c];const m=/^([A-Z]+)_price_(?:with_tax|wo_tax)_(euro95|diesel|heating_oil|LPG)$/.exec(h||'');if(!m)continue;const x=val(vals[c]);if(x!=null&&x>0)v[m[1]+'|'+m[2]]=x;}
  out.push({date,v});});
 return out.sort((x,z)=>z.date.localeCompare(x.date));};
const load=async()=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo;const d=await import('@/app/raw/dump');const path=await d.dumpFile(URL,{maxAgeHours:24,maxMB:60,key:'eu-weekly-oil-bulletin-history.xlsx'});
 const ExcelJS=(await import('exceljs')).default;const wb=new ExcelJS.Workbook();await wb.xlsx.readFile(path);const w=wb.worksheets.find(s=>/with taxes/i.test(s.name)),o=wb.worksheets.find(s=>/wo taxes/i.test(s.name));if(!w||!o)throw Error('Oil Bulletin workbook sheets not found.');
 memo={at:Date.now(),with:sheet(w),wo:sheet(o)};if(memo.with.length<500)throw Error('Oil Bulletin parsed to only '+memo.with.length+' weeks.');return memo;};
const names=new Intl.DisplayNames(['en'],{type:'region'});
const cname=(c:string)=>c==='EU'?'EU average (27)':c==='EUR'?'Euro area average':c==='EL'?'Greece':(()=>{try{return names.of(c)||c;}catch{return c;}})();
const perL=(v:number|undefined,f:string)=>v==null?null:f==='heating_oil'||f==='LPG'||f==='euro95'||f==='diesel'?Math.round(v)/1000:v;
const week=(ws:Wk[],date?:string)=>date?ws.find(w=>w.date<=date):ws[0];
return {id:'eu_oil_bulletin',name:'EU Weekly Oil Bulletin (fuel prices by country)',description:'The European Commission\'s Weekly Oil Bulletin: pump prices of petrol (Euro-super 95), diesel, heating oil and LPG in every EU country every week since 2005, with and without duties and taxes, so the share of taxes in the price can be compared, plus the EU and euro-area averages.',tools:[
 epTool('prices','EU countries ranked by fuel price (euros per litre) in the latest or a given week.',{fuel:opt(oneOf(Object.keys(FUELS),'Fuel (default petrol, Euro-super 95).')),date:opt(str('Week on or before YYYY-MM-DD (default latest).',10)),order:opt(oneOf(['highest','lowest'],'Order (default highest).'))},
  async(a)=>{const f=FUELS[a.fuel||'petrol'];const m=await load();const w=week(m.with,a.date);if(!w)throw Error('No bulletin on or before '+a.date);const wo=m.wo.find(x=>x.date===w.date);
   const rows=Object.entries(w.v).filter(([k])=>k.endsWith('|'+f)).map(([k,v])=>{const c=k.split('|')[0];const n=wo?.v[k];return {country:cname(c),code:c,pricePerLitre:perL(v,f),priceBeforeTaxes:perL(n,f),taxSharePercent:n!=null?Math.round(1000*(v-n)/v)/10:null,average:c==='EU'||c==='EUR'};});
   const ranked=rows.filter(x=>!x.average).sort((x,z)=>a.order==='lowest'?(x.pricePerLitre??9)-(z.pricePerLitre??9):(z.pricePerLitre??0)-(x.pricePerLitre??0));
   return {source:'EU Weekly Oil Bulletin, '+w.date+', '+(a.fuel||'petrol')+' (euros per litre, consumer prices)',rows:[...ranked.map((x,i)=>({rank:i+1,...x})),...rows.filter(x=>x.average).map(x=>({rank:null,...x}))].map(({average,...x})=>x)};}),
 epTool('history','Weekly price of a fuel in one country (or the EU average), with and without taxes.',{country:opt(str('Country ISO code or name (default EU average; e.g. DE, France, PL).',40)),fuel:opt(oneOf(Object.keys(FUELS),'Fuel (default petrol).')),since:opt(str('From YYYY-MM-DD (default 3 years ago).',10)),monthly:opt(A.bool('Monthly averages instead of weeks.'))},
  async(a)=>{const f=FUELS[a.fuel||'petrol'];const m=await load();const t=(a.country||'EU').trim();const codes=new Set(Object.keys(m.with[0].v).map(k=>k.split('|')[0]));const c=[...codes].find(x=>x.toLowerCase()===t.toLowerCase()||cname(x).toLowerCase()===t.toLowerCase())||(t.toUpperCase()==='GR'?'EL':null);if(!c)throw Error('No country '+a.country+' in the Oil Bulletin.');
   const since=a.since||new Date(Date.now()-3*365*86400_000).toISOString().slice(0,10);const wo=new Map(m.wo.map(x=>[x.date,x]));
   let rows=m.with.filter(w=>w.date>=since&&w.v[c+'|'+f]!=null).map(w=>({date:w.date,pricePerLitre:perL(w.v[c+'|'+f],f)!,priceBeforeTaxes:perL(wo.get(w.date)?.v[c+'|'+f],f)})).reverse();
   if(a.monthly){const g=new Map<string,{s:number;b:number;n:number;nb:number}>();for(const r of rows){const k=r.date.slice(0,7);const o=g.get(k)||{s:0,b:0,n:0,nb:0};o.s+=r.pricePerLitre;o.n++;if(r.priceBeforeTaxes!=null){o.b+=r.priceBeforeTaxes;o.nb++;}g.set(k,o);}
    return {source:'EU Weekly Oil Bulletin, '+cname(c)+', '+(a.fuel||'petrol')+', monthly average (euros per litre)',rows:[...g.entries()].map(([k,o])=>({month:k,pricePerLitre:Math.round(1000*o.s/o.n)/1000,priceBeforeTaxes:o.nb?Math.round(1000*o.b/o.nb)/1000:null}))};}
   return {source:'EU Weekly Oil Bulletin, '+cname(c)+', '+(a.fuel||'petrol')+' (euros per litre)',rows};}),
]};
})();

// Energy-Charts (studied 2026-12-03): Fraunhofer ISE's public API api.energy-charts.info (OpenAPI at /openapi.json):
// /price?bzn=&start=&end= (day-ahead prices per bidding zone, EUR/MWh, 15-minute or hourly), /public_power?country=
// (net generation by source, MW every 15 minutes) and /ren_share_daily_avg?country=&year=. Each response names its
// licence (mostly CC BY 4.0; some zones' prices are marked for private and internal use only). The API answers 429 to
// bursts, so the host interval is 2.5 seconds and responses are cached.
export const energyCharts:ProviderDef=(()=>{
const {str,int,opt,list}=A as any;
const B='https://api.energy-charts.info/';
const ZONES=['DE-LU','FR','NL','BE','AT','CH','PL','CZ','SK','HU','SI','HR','RO','BG','GR','IT-North','IT-Centre-North','IT-Centre-South','IT-South','IT-Sicily','IT-Sardinia','ES','PT','DK1','DK2','NO1','NO2','NO3','NO4','NO5','SE1','SE2','SE3','SE4','FI','EE','LV','LT','RS','ME'];
const day=(d:Date)=>d.toISOString().slice(0,10);
const range=(from?:string,to?:string)=>{const t=to||day(new Date(Date.now()-86400_000));const f=from||day(new Date(Date.parse(t)-29*86400_000));if(!/^\d{4}-\d{2}-\d{2}$/.test(f)||!/^\d{4}-\d{2}-\d{2}$/.test(t))throw Error('Dates must be YYYY-MM-DD.');if(Date.parse(t)-Date.parse(f)>370*86400_000)throw Error('At most about a year at a time.');return {f,t};};
const cache=(t:string)=>Date.parse(t)<Date.now()-3*86400_000?30*24*3600_000:3*3600_000;
const prices=async(http:any,z:string,f:string,t:string)=>{const r=await http.json(B+'price?bzn='+encodeURIComponent(z)+'&start='+f+'&end='+t,{cacheMs:cache(t),timeoutMs:60_000});const ts:number[]=r?.unix_seconds||[];const p:(number|null)[]=r?.price||[];return {ts,p,licence:String(r?.license_info||'')};};
const r1=(v:number)=>Math.round(v*10)/10;
return {id:'energy_charts',name:'Energy-Charts (European electricity prices and generation)',description:'Fraunhofer ISE\'s Energy-Charts data on European electricity: day-ahead wholesale prices for about 40 bidding zones (Germany, France, the Nordic zones, Italy\'s zones, Iberia, central and eastern Europe), net electricity generation by source (nuclear, coal, gas, wind, solar, hydro, biomass) per country, and the daily renewable share.',tools:[
 epTool('prices','Bidding zones ranked by average day-ahead electricity price over a period (default the last 30 days).',{from:opt(str('Start YYYY-MM-DD.',10)),to:opt(str('End YYYY-MM-DD (default yesterday).',10)),zones:opt(list(str('Zone.',20),'Only these bidding zones (e.g. DE-LU, FR, NO2, SE3, IT-North, ES).',40)),order:opt(str('highest (default) or lowest.',10))},
  async(a,{http})=>{const {f,t}=range(a.from,a.to);const zs=(a.zones?.length?a.zones:ZONES) as string[];const rows:any[]=[];const lic=new Set<string>();
   for(const z of zs){try{const {p,licence}=await prices(http,z,f,t);const v=p.filter((x):x is number=>x!=null);if(!v.length)continue;lic.add(licence.slice(0,80));rows.push({zone:z,averagePrice:r1(v.reduce((s,x)=>s+x,0)/v.length),minPrice:r1(Math.min(...v)),maxPrice:r1(Math.max(...v)),negativeSharePercent:r1(100*v.filter(x=>x<0).length/v.length),intervals:v.length,licence:licence.startsWith('CC BY')?'CC BY 4.0':'private and internal use only'});}catch(e){if(zs.length===1)throw e;}}
   rows.sort((x,z)=>a.order==='lowest'?x.averagePrice-z.averagePrice:z.averagePrice-x.averagePrice);
   return {source:'Energy-Charts (Fraunhofer ISE), day-ahead prices in EUR/MWh, '+f+' to '+t,rows:rows.map((x,i)=>({rank:i+1,...x}))};}),
 epTool('price_history','Daily average day-ahead price of one bidding zone.',{zone:str('Bidding zone (e.g. DE-LU, FR, NO2, ES).',20),from:opt(str('Start YYYY-MM-DD (default 30 days ago).',10)),to:opt(str('End YYYY-MM-DD.',10))},
  async(a,{http})=>{const {f,t}=range(a.from,a.to);const {ts,p,licence}=await prices(http,a.zone,f,t);const m=new Map<string,{s:number;n:number;min:number;max:number}>();
   ts.forEach((u,i)=>{const v=p[i];if(v==null)return;const k=new Date(u*1000+3600_000).toISOString().slice(0,10);const o=m.get(k)||{s:0,n:0,min:Infinity,max:-Infinity};o.s+=v;o.n++;o.min=Math.min(o.min,v);o.max=Math.max(o.max,v);m.set(k,o);});
   return {source:'Energy-Charts, day-ahead prices '+a.zone+' (EUR/MWh; '+licence.slice(0,60)+')',rows:[...m.entries()].map(([k,o])=>({date:k,averagePrice:r1(o.s/o.n),minPrice:r1(o.min),maxPrice:r1(o.max)}))};}),
 epTool('generation_mix','Net electricity generation of one country by source over a period, in GWh and share.',{country:str('Country code (e.g. de, fr, es, it, pl, nl, se, no, gb).',4),from:opt(str('Start YYYY-MM-DD (default 30 days ago).',10)),to:opt(str('End YYYY-MM-DD.',10))},
  async(a,{http})=>{const {f,t}=range(a.from,a.to);const r=await http.json(B+'public_power?country='+encodeURIComponent(a.country.toLowerCase())+'&start='+f+'&end='+t,{cacheMs:cache(t),timeoutMs:120_000});const ts:number[]=r?.unix_seconds||[];if(ts.length<2)throw Error('No generation data for '+a.country);
   const h=(ts[1]-ts[0])/3600;const SKIP=/load|share|cross border|consumption/i;const rows=(r.production_types||[]).filter((x:any)=>!SKIP.test(x.name)).map((x:any)=>({source:x.name,gwh:Math.round((x.data||[]).reduce((s:number,v:number|null)=>s+(v??0),0)*h/100)/10})).filter((x:any)=>x.gwh>0);
   const tot=rows.reduce((s:number,x:any)=>s+x.gwh,0);
   return {source:'Energy-Charts (Fraunhofer ISE), net public generation, '+a.country.toUpperCase()+', '+f+' to '+t,rows:rows.sort((x:any,z:any)=>z.gwh-x.gwh).map((x:any,i:number)=>({rank:i+1,...x,sharePercent:r1(100*x.gwh/tot)}))};}),
 epTool('renewable_share','Daily average renewable share of electricity load in one country for a year.',{country:str('Country code (e.g. de, fr, es).',4),year:opt(int('Year (default this year).',2015,2100))},
  async(a,{http})=>{const y=a.year||new Date().getUTCFullYear();const r=await http.json(B+'ren_share_daily_avg?country='+encodeURIComponent(a.country.toLowerCase())+'&year='+y,{cacheMs:y<new Date().getUTCFullYear()?30*24*3600_000:6*3600_000,timeoutMs:60_000});const d:string[]=r?.days||[];const v:(number|null)[]=r?.data||[];
   return {source:'Energy-Charts, renewable share of load, '+a.country.toUpperCase()+' '+y,rows:d.map((s,i)=>({date:s.split('.').reverse().join('-'),renewableSharePercent:v[i]})).filter(x=>x.renewableSharePercent!=null)};}),
]};
})();
