import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Country indices, studied 2026-12-02 (yearly files; live downloads): UNDP Human Development Report, Transparency
// International CPI, RSF World Press Freedom Index, World Happiness Report. Each file's name carries its edition, so
// links are read from the publisher's download page and the copy is cached under one fixed name.

const UA={'User-Agent':'Mozilla/5.0 (compatible; rankwiki-bot/1.0; +https://rankwiki.aisoup.net)'};
const page=(url:string)=>fetch(url,{headers:UA,signal:AbortSignal.timeout(60_000)}).then(r=>r.ok?r.text():'').catch(()=>'');
const cellValue=(c:any)=>c&&typeof c==='object'?(c.result??c.text??(c.richText?c.richText.map((t:any)=>t.text).join(''):null)):c;
// Rows of one sheet from the header row whose first cell matches.
const sheetRows=async(path:string,sheet:RegExp,firstHeader:RegExp)=>{const ExcelJS=(await import('exceljs')).default;const wb=new ExcelJS.Workbook();await wb.xlsx.readFile(path);
 const ws=wb.worksheets.find(w=>sheet.test(w.name));if(!ws)throw Error('No sheet like '+sheet);let head:string[]|null=null;const out:Record<string,any>[]=[];
 ws.eachRow({includeEmpty:false},r=>{const cells=(r.values as unknown[]).slice(1).map(cellValue);if(!head){if(firstHeader.test(String(cells[0]??'')))head=cells.map(c=>String(c??'').trim());return;}
  if(cells[0]==null||cells[0]==='')return;out.push(Object.fromEntries(head.map((h,i)=>[h,cells[i]??null])));});
 return out;};

export const undpHdr:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const IND:Record<string,string>={hdi:'Human Development Index (0–1)',le:'Life expectancy at birth (years)',eys:'Expected years of schooling',mys:'Mean years of schooling',gnipc:'Gross national income per capita (2021 PPP $)',ihdi:'Inequality-adjusted HDI',gdi:'Gender Development Index',gii:'Gender Inequality Index (lower is better)',phdi:'Planetary-pressures-adjusted HDI',co2_prod:'CO₂ emissions per capita, production (tonnes)',mmr:'Maternal mortality ratio (per 100,000 live births)',abr:'Adolescent birth rate (per 1,000 women 15–19)',coef_ineq:'Coefficient of human inequality',pop_total:'Population (millions)'};
const load=async()=>{const d=await import('@/app/raw/dump');const html=await page('https://hdr.undp.org/data-center/documentation-and-downloads');
 const url=html.match(/https:\/\/hdr\.undp\.org\/sites\/default\/files\/[^"]*Composite_indices_complete_time_series\.csv/)?.[0]||'https://hdr.undp.org/sites/default/files/2026_HDR/HDR26_Composite_indices_complete_time_series.csv';
 const path=await d.dumpFile(url,{maxAgeHours:30*24,maxMB:30,key:'undp-hdr-composite.csv'});const rows:Record<string,string|null>[]=[];for await(const r of d.records(path))rows.push(r);
 // Aggregates (regions, development groups) have codes starting ZZ.
 return {d,rows:rows.filter(r=>r.iso3&&!String(r.iso3).startsWith('ZZ')),edition:url.match(/HDR\d+/)?.[0]||''};};
const years=(r:Record<string,unknown>,ind:string)=>Object.keys(r).filter(k=>k.startsWith(ind+'_')&&/_\d{4}$/.test(k)).map(k=>Number(k.slice(-4)));
return {id:'undp_hdr',name:'UNDP Human Development Report data',description:'The UN Development Programme\'s Human Development Index and related composite indices (inequality-adjusted, gender, planetary pressures) with their components — life expectancy, schooling, income — for 190+ countries yearly since 1990.',tools:[
 tool('ranking','Every country ranked by an indicator for a year (default the latest).',{indicator:oneOf(Object.keys(IND),Object.entries(IND).map(([k,v])=>k+': '+v).join('; ')),year:opt(int('Year (default the latest with data).',1990,2100))},
  async a=>{const {d,rows,edition}=await load();const ys=years(rows[0]||{},a.indicator);if(!ys.length)throw Error('No indicator '+a.indicator);
   const y=a.year||Math.max(...ys.filter(y=>rows.some(r=>d.num(r[a.indicator+'_'+y])!=null)));const lowerBetter=['gii','mmr','abr','coef_ineq','co2_prod'].includes(a.indicator);
   const out=rows.map(r=>({country:r.country,iso3:r.iso3,region:r.region||null,group:r.hdicode||null,year:y,value:d.num(r[a.indicator+'_'+y])})).filter(r=>r.value!=null).sort((p,q)=>lowerBetter?p.value!-q.value!:q.value!-p.value!);
   return {source:'UNDP '+edition+' composite indices time series',indicator:IND[a.indicator],rows:out.map((r,i)=>({rank:i+1,...r,indicator:a.indicator}))};}),
 tool('series','One country\'s indicator over the years.',{indicator:oneOf(Object.keys(IND),'Indicator.'),country:str('Country name or ISO3 code.',60)},
  async a=>{const {d,rows,edition}=await load();const c=a.country.toLowerCase();const r=rows.find(x=>String(x.iso3).toLowerCase()===c)||rows.find(x=>String(x.country).toLowerCase()===c)||rows.find(x=>String(x.country).toLowerCase().includes(c));
   if(!r)throw Error('No country "'+a.country+'" in the HDR data.');
   return {source:'UNDP '+edition,indicator:IND[a.indicator],rows:years(r,a.indicator).map(y=>({country:r.country,iso3:r.iso3,year:y,value:d.num(r[a.indicator+'_'+y])})).filter(x=>x.value!=null)};}),
]};
})();

export const tiCpi:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const load=async()=>{const d=await import('@/app/raw/dump');const html=await page('https://www.transparency.org/en/cpi');
 const f=html.match(/images\/CPI\d{4}_Results\.xlsx/)?.[0];const url=f?'https://images.transparencycdn.org/'+f:'https://images.transparencycdn.org/images/CPI2025_Results.xlsx';
 const path=await d.dumpFile(url,{maxAgeHours:30*24,maxMB:20,key:'ti-cpi-results.xlsx'});
 return (await sheetRows(path,/^CPI Historical/,/^Country/)).map(r=>({country:r['Country / Territory'],iso3:r.ISO3,year:Number(r.Year),region:r.Region,score:Number(r['CPI score']),rank:Number(r.Rank)||null,sources:Number(r['Number of sources'])||null,standardError:Number(r['Standard error'])||null,lowerCi:Number(r['Lower CI'])||null,upperCi:Number(r['Upper CI'])||null})).filter(r=>r.iso3&&Number.isFinite(r.score));};
return {id:'ti_cpi',name:'Corruption Perceptions Index (Transparency International)',description:'Transparency International\'s yearly Corruption Perceptions Index: perceived public-sector corruption of 180 countries on a 0 (highly corrupt) to 100 (very clean) scale, comparable since 2012.',tools:[
 tool('ranking','Every country\'s CPI score for a year, cleanest first.',{year:opt(int('Year (default the latest).',2012,2100))},
  async a=>{const all=await load();const y=a.year||Math.max(...all.map(r=>r.year));const rows=all.filter(r=>r.year===y).sort((p,q)=>q.score-p.score||(p.rank??999)-(q.rank??999));
   if(!rows.length)throw Error('No CPI for '+y+'.');return {source:'Transparency International CPI '+y,rows};}),
 tool('series','One country\'s CPI score over the years.',{country:str('Country name or ISO3.',60)},
  async a=>{const c=a.country.toLowerCase();const rows=(await load()).filter(r=>String(r.iso3).toLowerCase()===c||String(r.country).toLowerCase()===c).sort((p,q)=>p.year-q.year);
   if(!rows.length)throw Error('No country "'+a.country+'" in the CPI (use the name as TI writes it or ISO3).');return {source:'Transparency International CPI',rows};}),
]};
})();

export const rsfIndex:ProviderDef=(()=>{
const {int}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const num=(v:unknown)=>{const n=Number(String(v??'').replace(',','.').trim());return v==null||v===''||!Number.isFinite(n)?null:n;};
return {id:'rsf_index',name:'World Press Freedom Index (RSF)',description:'Reporters Without Borders\' yearly ranking of press freedom in 180 countries since 2002 (files since 2013), with political, economic, legal, social and safety sub-scores since 2022.',tools:[
 tool('ranking','The press-freedom ranking of a year.',{year:int('Year of the index (2013 onwards).',2013,2100)},
  async(a,{http})=>{const r=await http.raw!('https://rsf.org/sites/default/files/import_classement/'+a.year+'.csv',{cacheMs:30*24*3600_000,timeoutMs:60_000});
   if(r.status!==200)throw Error('RSF has no file for '+a.year+' (HTTP '+r.status+').');
   let text:string;try{text=new TextDecoder('utf-8',{fatal:true}).decode(r.bytes);}catch{text=new TextDecoder('latin1').decode(r.bytes);}
   const f=await import('@/app/raw/formats');const rows=f.csvRows(text.replace(/^﻿/,''),';');
   // 2022 changed the method (five sub-scores); RSF's files carry older scores rescaled to "higher is freer" too.
   const modern=a.year>=2022;
   const out=rows.map(x=>modern?{rank:num(x.Rank),country:x.Country_EN,iso3:x.ISO,score:num(x['Score '+a.year]??x.Score),political:num(x['Political Context']),economic:num(x['Economic Context']),legal:num(x['Legal Context']),social:num(x['Social Context']),safety:num(x.Safety),zone:x.Zone,year:a.year}
    :{rank:num(x['Rank N']),country:x.EN_country,iso3:x.ISO,score:num(x['Score N']),political:null,economic:null,legal:null,social:null,safety:null,zone:x.Zone,year:a.year}).filter(x=>x.rank!=null).sort((p,q)=>p.rank!-q.rank!);
   return {source:'RSF World Press Freedom Index '+a.year,scale:modern?'0–100, higher is freer':'0–100, higher is freer (RSF\'s rescaled pre-2022 method: not comparable with 2022 onwards)',rows:out};}),
]};
})();

export const happiness:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const load=async()=>{const d=await import('@/app/raw/dump');const html=await page('https://worldhappiness.report/data-sharing/');
 const files=[...html.matchAll(/https:\/\/files\.worldhappiness\.report\/WHR(\d\d)_Data_Figure_2\.1[^"]*\.xlsx/g)].sort((p,q)=>Number(q[1])-Number(p[1]));
 const url=files[0]?.[0]||'https://files.worldhappiness.report/WHR26_Data_Figure_2.1.xlsx';
 const path=await d.dumpFile(url,{maxAgeHours:30*24,maxMB:20,key:'whr-figure-2-1.xlsx'});
 return {edition:'WHR 20'+(url.match(/WHR(\d\d)/)?.[1]||''),rows:(await sheetRows(path,/./,/^Year$/)).map(r=>({year:Number(r.Year),rank:Number(r.Rank)||null,country:r['Country name'],lifeEvaluation:Number(r['Life evaluation (3-year average)'])||null,lower:Number(r['Lower whisker'])||null,upper:Number(r['Upper whisker'])||null,gdp:r['Explained by: Log GDP per capita']??null,socialSupport:r['Explained by: Social support']??null,healthyLife:r['Explained by: Healthy life expectancy']??null,freedom:r['Explained by: Freedom to make life choices']??null,generosity:r['Explained by: Generosity']??null,corruption:r['Explained by: Perceptions of corruption']??null,residual:r['Dystopia + residual']??null})).filter(r=>r.country&&r.lifeEvaluation!=null)};};
return {id:'world_happiness',name:'World Happiness Report',description:'The World Happiness Report\'s country ranking by average life evaluation (Gallup World Poll Cantril ladder, 0–10, three-year average) with the share explained by GDP, social support, healthy life expectancy, freedom, generosity and corruption — yearly since 2011.',tools:[
 tool('ranking','Countries ranked by life evaluation for a year (the 3-year window ending that year).',{year:opt(int('Year (default the latest).',2011,2100))},
  async a=>{const {edition,rows}=await load();const y=a.year||Math.max(...rows.map(r=>r.year));const out=rows.filter(r=>r.year===y).sort((p,q)=>q.lifeEvaluation!-p.lifeEvaluation!);
   if(!out.length)throw Error('No ranking for '+y+'.');return {source:edition+' Figure 2.1 data',rows:out};}),
 tool('series','One country\'s life evaluation over the years.',{country:str('Country name as written in the report.',60)},
  async a=>{const {edition,rows}=await load();const c=a.country.toLowerCase();return {source:edition,rows:rows.filter(r=>String(r.country).toLowerCase()===c).sort((p,q)=>p.year-q.year)};}),
]};
})();
