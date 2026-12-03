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
