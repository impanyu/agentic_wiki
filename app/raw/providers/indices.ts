import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Country indices, studied 2026-12-02 (yearly files; live downloads): UNDP Human Development Report, Transparency
// International CPI, RSF World Press Freedom Index, World Happiness Report. Each file's name carries its edition, so
// links are read from the publisher's download page and the copy is cached under one fixed name.

const UA={'User-Agent':'Mozilla/5.0 (compatible; rankwiki-bot/1.0; +https://rankwiki.aisoup.net)'};
const sheetRows=async(path:string,sheet:RegExp,firstHeader:RegExp)=>(await import('@/app/raw/dump')).xlsxSheetRows(path,sheet,firstHeader);
const page=(url:string)=>fetch(url,{headers:UA,signal:AbortSignal.timeout(60_000)}).then(r=>r.ok?r.text():'').catch(()=>'');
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

export const bigMac:ProviderDef=(()=>{
const {str,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const load=async(http:any)=>{const text=await http.text('https://raw.githubusercontent.com/TheEconomist/big-mac-data/master/output-data/big-mac-full-index.csv',{cacheMs:7*24*3600_000}) as string;
 const f=await import('@/app/raw/formats');return f.csvRows(text);};
const n=(v:unknown)=>v===''||v==null?null:Number(v);
const row=(r:any)=>({country:r.name,iso3:r.iso_a3,date:r.date,currency:r.currency_code,localPrice:n(r.local_price),exchangeRate:n(r.dollar_ex),dollarPrice:Math.round(Number(r.dollar_price)*100)/100,vsUsdPct:r.USD_raw===''?null:Math.round(Number(r.USD_raw)*1000)/10,vsUsdGdpAdjustedPct:r.USD_adjusted===''?null:Math.round(Number(r.USD_adjusted)*1000)/10});
return {id:'big_mac',name:'The Economist Big Mac Index',description:'The Economist\'s Big Mac Index: the local price of a Big Mac in ~55 countries in dollars, and how far each currency is over- or under-valued against the dollar (raw and GDP-adjusted), twice a year since 2000.',tools:[
 tool('ranking','Countries by Big Mac dollar price (or valuation) for a release date (default the latest).',{by:opt(oneOf(['dollarPrice','vsUsd','vsUsdGdpAdjusted'],'Order (default dollar price).')),date:opt(str('Release date YYYY-MM-DD (e.g. 2026-07-01).',10,/^\d{4}-\d{2}-\d{2}$/))},
  async(a,{http})=>{const all=await load(http);const d=a.date||all.map(r=>r.date).sort().pop();const key=a.by==='vsUsd'?'vsUsdPct':a.by==='vsUsdGdpAdjusted'?'vsUsdGdpAdjustedPct':'dollarPrice';
   const rows=all.filter(r=>r.date===d).map(row).sort((p:any,q:any)=>(q[key]??-1e9)-(p[key]??-1e9));if(!rows.length)throw Error('No Big Mac release on '+d+'.');
   return {source:'The Economist Big Mac Index '+d,rows:rows.map((r,i)=>({rank:i+1,...r}))};}),
 tool('series','One country over the releases.',{country:str('Country name or ISO3.',60)},
  async(a,{http})=>{const c=a.country.toLowerCase();return {source:'The Economist Big Mac Index',rows:(await load(http)).filter(r=>r.iso_a3.toLowerCase()===c||r.name.toLowerCase()===c).map(row)};}),
]};
})();

export const sdgIndex:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const load=async()=>{const d=await import('@/app/raw/dump');const html=await page('https://dashboards.sdgindex.org/downloads');
 const f=html.match(/\/static\/downloads\/database_(\d{4})\.xlsx/);const url='https://dashboards.sdgindex.org'+(f?.[0]||'/static/downloads/database_2026.xlsx');
 const path=await d.dumpFile(url,{maxAgeHours:30*24,maxMB:40,key:'sdg-index-database.xlsx'});const edition=Number(f?.[1]||2026);
 const back=(await sheetRows(path,/^Backdated SDG Index$/,/^id$/)).map(r=>({country:r.country,iso3:r.id,year:Number(r.year),score:typeof r.sdgi_s==='number'?Math.round(r.sdgi_s*100)/100:null,region:r.indexreg_||null}));
 const latest=(await sheetRows(path,/^SDR\d{4} Data$/,/^Country Code ISO3$/)).map(r=>({country:r.country,iso3:r['Country Code ISO3'],score:typeof r[edition+' SDG Index Score']==='number'?Math.round(r[edition+' SDG Index Score']*100)/100:null,officialRank:r[edition+' SDG Index Rank']??null,spillovers:typeof r['International Spillovers Score (0-100)']==='number'?Math.round(r['International Spillovers Score (0-100)']*10)/10:null,region:r['Regions used for the SDR']||null,population:r['Population in '+(edition-1)]??null}));
 return {edition,back,latest};};
return {id:'sdg_index',name:'SDG Index (Sustainable Development Report)',description:'The UN Sustainable Development Solutions Network\'s SDG Index: how far each of ~190 countries is toward the 17 Sustainable Development Goals (0–100), with the international-spillovers score and a back-dated series since 2000.',tools:[
 tool('ranking','Countries by SDG Index score (the latest report, or a back-dated year).',{year:opt(int('Back-dated year (default the latest report).',2000,2100))},
  async a=>{const {edition,back,latest}=await load();
   if(!a.year){const rows=latest.filter(r=>r.score!=null).sort((p,q)=>q.score!-p.score!);return {source:'Sustainable Development Report '+edition,rows:rows.map((r,i)=>({rank:i+1,...r}))};}
   const rows=back.filter(r=>r.year===a.year&&r.score!=null).sort((p,q)=>q.score!-p.score!);if(!rows.length)throw Error('No back-dated scores for '+a.year+'.');
   return {source:'Sustainable Development Report '+edition+', back-dated index',rows:rows.map((r,i)=>({rank:i+1,...r}))};}),
 tool('series','One country\'s back-dated SDG Index score since 2000.',{country:str('Country name or ISO3.',60)},
  async a=>{const {edition,back}=await load();const c=a.country.toLowerCase();return {source:'Sustainable Development Report '+edition,rows:back.filter(r=>String(r.iso3).toLowerCase()===c||String(r.country).toLowerCase()===c)};}),
]};
})();

export const ghi:ProviderDef=(()=>{
const {int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const load=async()=>{const d=await import('@/app/raw/dump');const html=await page('https://www.globalhungerindex.org/download/all.html');
 const y=[...html.matchAll(/\/xlsx\/(\d{4})\.xlsx/g)].map(m=>Number(m[1])).sort().pop()||2026;
 const path=await d.dumpFile('https://www.globalhungerindex.org/xlsx/'+y+'.xlsx',{maxAgeHours:30*24,maxMB:20,key:'ghi.xlsx'});
 const rows=await sheetRows(path,/^GHI Scores/,/^Country/);const cols=Object.keys(rows[0]||{}).filter(k=>/^\d{4}/.test(k));
 return {edition:y,rows:rows.flatMap(r=>cols.map(c=>{const v=r[c];return {country:String(Object.values(r)[0]).trim(),year:Number(c.slice(0,4)),period:c.split('\n')[1]?.trim()||null,score:typeof v==='number'?Math.round(v*10)/10:null,below5:v==='<5'};})).filter(r=>r.score!=null||r.below5)};};
const level=(s:number|null,b:boolean)=>b||s!=null&&s<10?'low':s!<20?'moderate':s!<35?'serious':s!<50?'alarming':'extremely alarming';
return {id:'ghi',name:'Global Hunger Index',description:'The Global Hunger Index (Welthungerhilfe and Concern Worldwide): hunger in ~130 countries scored 0 (none) to 100 from undernourishment, child stunting, child wasting and child mortality, for reference years since 2000.',tools:[
 tool('ranking','Countries by GHI score for a reference year (lowest hunger first), default the latest.',{year:opt(int('Reference year (e.g. 2026, 2018, 2000).',2000,2100))},
  async a=>{const {edition,rows}=await load();const y=a.year||Math.max(...rows.map(r=>r.year));const out=rows.filter(r=>r.year===y).sort((p,q)=>(p.below5?0:p.score!)-(q.below5?0:q.score!));
   if(!out.length)throw Error('No GHI reference year '+y+' (years: '+[...new Set(rows.map(r=>r.year))].join(', ')+').');
   return {source:'Global Hunger Index '+edition,rows:out.map(r=>({country:r.country,year:r.year,dataPeriod:r.period,score:r.below5?'<5':r.score,severity:level(r.score,r.below5)}))};}),
]};
})();

export const ndGain:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const FILES:Record<string,string>={gain:'gain/gain.csv',vulnerability:'vulnerability/vulnerability.csv',readiness:'readiness/readiness.csv'};
const load=async(measure:string)=>{const d=await import('@/app/raw/dump');const html=await page('https://gain.nd.edu/our-work/country-index/download-data/');
 const f=html.match(/\/assets\/\d+\/ndgain_countryindex_\d{4}\.zip/)?.[0]||'/assets/647440/ndgain_countryindex_2026.zip';
 const path=await d.dumpFile('https://gain.nd.edu'+f,{maxAgeHours:30*24,maxMB:50,key:'nd-gain.zip'});const rows:Record<string,string|null>[]=[];
 for await(const r of d.records(path,{zipEntry:FILES[measure]}))rows.push(r);return {d,rows,edition:f.match(/\d{4}(?=\.zip)/)?.[0]||''};};
const measure=oneOf(Object.keys(FILES),'gain (overall, higher is better adapted), vulnerability (0–1, lower is better), readiness (0–1, higher is better).');
return {id:'nd_gain',name:'ND-GAIN Country Index',description:'The University of Notre Dame Global Adaptation Initiative index: each of ~185 countries\' vulnerability to climate change and readiness to adapt, yearly since 1995.',tools:[
 tool('ranking','Countries ranked by the ND-GAIN score, vulnerability or readiness for a year (default the latest).',{measure,year:opt(int('Year.',1995,2100))},
  async a=>{const {d,rows,edition}=await load(a.measure);const years=Object.keys(rows[0]||{}).filter(k=>/^\d{4}$/.test(k));const y=String(a.year||years.filter(k=>rows.some(r=>d.num(r[k])!=null)).pop());
   const out=rows.map(r=>({country:r.Name,iso3:r.ISO3,year:Number(y),value:d.num(r[y])==null?null:Math.round(d.num(r[y])!*1000)/1000})).filter(r=>r.value!=null).sort((p,q)=>a.measure==='vulnerability'?p.value!-q.value!:q.value!-p.value!);
   return {source:'ND-GAIN Country Index '+edition,rows:out.map((r,i)=>({rank:i+1,...r,measure:a.measure}))};}),
 tool('series','One country\'s score over the years.',{measure,country:str('Country name or ISO3.',60)},
  async a=>{const {d,rows,edition}=await load(a.measure);const c=a.country.toLowerCase();const r=rows.find(x=>String(x.ISO3).toLowerCase()===c||String(x.Name).toLowerCase()===c);if(!r)throw Error('No country "'+a.country+'".');
   return {source:'ND-GAIN Country Index '+edition,rows:Object.keys(r).filter(k=>/^\d{4}$/.test(k)).map(k=>({country:r.Name,year:Number(k),value:d.num(r[k])})).filter(x=>x.value!=null)};}),
]};
})();

export const fsi:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const PAGE='https://fragilestatesindex.org/excel/';
const IND:Record<string,RegExp>={total:/^Total$/i,security:/^C1/,factionalizedElites:/^C2/,groupGrievance:/^C3/,economy:/^E1/,inequality:/^E2/,brainDrain:/^E3/,legitimacy:/^P1/,publicServices:/^P2/,humanRights:/^P3/,demographicPressures:/^S1/,refugees:/^S2/,externalIntervention:/^X1/};
return {id:'fsi',name:'Fragile States Index',description:'The Fund for Peace\'s yearly Fragile States Index of 178 countries (2006–): a 0–120 score (higher = more fragile) from 12 indicators of cohesion, economy, politics and society.',tools:[
 tool('ranking','Countries ranked by the total score or one indicator in a year (most fragile first unless order is low).',{year:int('Year.',2006,2100),by:opt(oneOf(Object.keys(IND),'Total (default) or one indicator.')),order:opt(oneOf(['high','low'],'Most fragile (high, default) or most stable first.'))},
  async(a,{http})=>{const html=await http.text!(PAGE,{cacheMs:7*24*3600_000});const url=[...html.matchAll(/https?:\/\/[^"']+\.xlsx/g)].map(m=>m[0]).find(u=>new RegExp('fsi-'+a.year+'(-download)?\\.xlsx$','i').test(u));
   if(!url)throw Error('No Fragile States Index spreadsheet for '+a.year+' on '+PAGE+'.');
   const d=await import('@/app/raw/dump');const path=await d.dumpFile(url,{maxAgeHours:30*24,maxMB:20,key:'fsi-'+a.year+'.xlsx'});const rows=await d.tableFromBytes(new Uint8Array(await (await import('fs/promises')).readFile(path)),{name:'fsi.xlsx'});
   const head=Object.keys(rows[0]||{});const col=head.find(h=>IND[a.by||'total'].test(h.trim()));if(!col)throw Error('Indicator column not found in '+a.year+' file.');
   const out=rows.filter((r:any)=>r.Country&&r[col]!=null&&r[col]!=='').map((r:any)=>({country:String(r.Country).trim(),score:Math.round(Number(r[col])*10)/10,total:Math.round(Number(r.Total)*10)/10,officialRank:r.Rank!=null?Number(String(r.Rank).replace(/\D/g,''))||null:null}));
   out.sort((p,q)=>a.order==='low'?p.score-q.score:q.score-p.score);
   return {source:'Fund for Peace, Fragile States Index '+a.year+(a.by&&a.by!=='total'?' — '+col:''),rows:out.map((r,i)=>({rank:i+1,...r}))};}),
]};
})();
