import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// UK transport statistics: rail stations, airports, road casualties. Specs: app/raw/sources/uk-transport.ts.

const utTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const utNum=(v:unknown)=>{if(v==null||v==='')return null;const n=Number(String(v).replace(/,/g,''));return Number.isFinite(n)?n:null;};
const utTitle=(s:string)=>String(s||'').toLowerCase().replace(/(^|[\s(\-\/'])([a-z])/g,(m,p,c)=>p+c.toUpperCase()).replace(/\b(Usa|Uae|Uk|Jf|Us|Raf)\b/g,w=>w.toUpperCase()).replace(/(\S) (Of|And|De|Du|La|Le)\b/g,(m,a,w)=>a+' '+w.toLowerCase());
const utPct=(a:number|null,b:number|null)=>a!=null&&b?Math.round((a/b-1)*1000)/10:null;

// Rows (arrays of cell text) of one sheet of an OpenDocument spreadsheet (.ods): content.xml read with a small parser
// (cell values from office:value, else the text; repeated columns capped so trailing blank runs stay short).
const utOdsSheet=async(path:string,sheet:RegExp):Promise<string[][]>=>{const {readFile}=await import('fs/promises');const JSZip=(await import('jszip')).default;
 const z=await JSZip.loadAsync(await readFile(path));const f=z.file('content.xml');if(!f)throw Error('Not an .ods file (no content.xml).');const x=await f.async('string');
 const open=[...x.matchAll(/<table:table table:name="([^"]*)"/g)].find(m=>sheet.test(m[1]));if(!open)throw Error('No sheet like '+sheet+' in the .ods file.');
 const start=open.index!;const end=x.indexOf('</table:table>',start);const t=x.slice(start,end);
 const dec=(s:string)=>s.replace(/<text:s[^>]*\/>/g,' ').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&apos;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
 const rows:string[][]=[];
 for(const r of t.matchAll(/<table:table-row[^>]*>([\s\S]*?)<\/table:table-row>/g)){const out:string[]=[];
  for(const c of r[1].matchAll(/<table:(?:covered-)?table-cell([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)){const at=c[1];const rep=Math.min(Number((/number-columns-repeated="(\d+)"/.exec(at)||[])[1]||1),60);
   const v=/office:value="([^"]*)"/.exec(at);const txt=v?v[1]:dec(c[2]||'').trim();for(let i=0;i<rep;i++)out.push(txt);}
  while(out.length&&out[out.length-1]==='')out.pop();if(out.length)rows.push(out);}
 return rows;};

// Office of Rail and Road, Estimates of station usage (studied 2026-12-03): dataportal.orr.gov.uk table 1410 (latest
// year April-March: entries and exits by ticket type, interchanges, region, facility owner, about 2,580 stations) and
// table 1415 (time series of entries and exits from April 1997). Both .ods files are linked from their table pages;
// the media links change with each release, so they are read from the pages.
export const orrStationUsage:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const P='https://dataportal.orr.gov.uk/statistics/usage/estimates-of-station-usage/';
const PAGES={t1410:P+'table-1410-passenger-entries-and-exits-and-interchanges-by-station/',t1415:P+'table-1415-time-series-of-passenger-entries-and-exits-and-interchanges-by-station/'};
type S={station:string;entriesExits:number|null;fullPrice:number|null;reduced:number|null;season:number|null;officialRank:number|null;interchanges:number|null;mainDestination:string|null;mainDestinationJourneys:number|null;tlc:string|null;nlc:string|null;region:string|null;owner:string|null};
type H={station:string;tlc:string|null;region:string|null;localAuthority:string|null;values:(number|null)[]};
let m1410:{at:number;year:string;rows:S[]}|null=null,m1415:{at:number;years:string[];rows:H[]}|null=null;
const odsUrl=async(http:any,page:string,re:RegExp)=>{const h:string=await http.text(page,{cacheMs:24*3600_000,timeoutMs:60_000});const m=re.exec(h);if(!m)throw Error('ORR page no longer links the .ods table: '+page);return 'https://dataportal.orr.gov.uk'+m[1].replace(/&amp;/g,'&');};
const clean=(v:string|undefined)=>v==null||v===''||/^\[[a-z]\]$/.test(v)?null:v;
const load1410=async(http:any)=>{if(m1410&&Date.now()-m1410.at<12*3600_000)return m1410;const d=await import('@/app/raw/dump');
 const p=await d.dumpFile(await odsUrl(http,PAGES.t1410,/"(\/media\/[^"]*table-1410[^"]*\.ods)[^"]*"/),{maxAgeHours:7*24,maxMB:50,key:'orr-table-1410.ods'});const g=await utOdsSheet(p,/^1410/);
 const title=g[0]?.[0]||'';const hi=g.findIndex(r=>r[0]==='Station name');if(hi<0)throw Error('ORR table 1410 header not found.');const H=g[hi];const ix=(re:RegExp)=>H.findIndex(h=>re.test(h));
 const c={ee:ix(/All tickets/),fp:ix(/Full price/),rp:ix(/Reduced/),st:ix(/Season/),rk:ix(/:Rank/),ic:ix(/^Interchanges/),md:ix(/^Main origin/),mj:ix(/^Number of journeys/),tlc:ix(/TLC/),nlc:ix(/NLC/),rg:ix(/^Region/),ow:ix(/facility owner/)};
 const rows=g.slice(hi+1).filter(r=>r[0]).map(r=>({station:r[0],entriesExits:utNum(clean(r[c.ee])),fullPrice:utNum(clean(r[c.fp])),reduced:utNum(clean(r[c.rp])),season:utNum(clean(r[c.st])),officialRank:utNum(clean(r[c.rk])),interchanges:utNum(clean(r[c.ic])),mainDestination:clean(r[c.md]),mainDestinationJourneys:utNum(clean(r[c.mj])),tlc:clean(r[c.tlc]),nlc:clean(r[c.nlc]),region:clean(r[c.rg]),owner:clean(r[c.ow])}));
 if(rows.length<2000)throw Error('ORR table 1410 parsed to only '+rows.length+' stations.');m1410={at:Date.now(),year:(/(April \d{4} to March \d{4})/.exec(title)||[])[1]||'latest year',rows};return m1410;};
const load1415=async(http:any)=>{if(m1415&&Date.now()-m1415.at<12*3600_000)return m1415;const d=await import('@/app/raw/dump');
 const p=await d.dumpFile(await odsUrl(http,PAGES.t1415,/"(\/media\/[^"]*table-1415[^"]*\.ods)[^"]*"/),{maxAgeHours:7*24,maxMB:50,key:'orr-table-1415.ods'});const g=await utOdsSheet(p,/^1415a/);
 const hi=g.findIndex(r=>r[1]==='Station name');if(hi<0)throw Error('ORR table 1415a header not found.');const H=g[hi];const y0=H.findIndex(h=>/^Apr \d{4}/.test(h));const years=H.slice(y0).filter(h=>/^Apr \d{4}/.test(h)).map(h=>{const m=/Apr (\d{4}) to Mar (\d{4})/.exec(h)!;return m[1]+'-'+m[2].slice(2);});
 const rows=g.slice(hi+1).filter(r=>r[1]).map(r=>({station:r[1],tlc:clean(r[2]),region:clean(r[4]),localAuthority:clean(r[5]),values:years.map((_,i)=>{const v=utNum(clean(r[y0+i]));return v==null?null:Math.round(v);})}));
 if(rows.length<2000)throw Error('ORR table 1415a parsed to only '+rows.length+' stations.');m1415={at:Date.now(),years,rows};return m1415;};
const find=<T extends {station:string;tlc:string|null}>(rows:T[],q:string)=>{const t=q.trim().toLowerCase();return rows.find(r=>(r.tlc||'').toLowerCase()===t)||rows.find(r=>r.station.toLowerCase()===t)||rows.find(r=>r.station.toLowerCase().includes(t));};
return {id:'orr_station_usage',name:'ORR estimates of station usage (Great Britain)',description:'The Office of Rail and Road\'s official estimates of passenger use of every railway station in Great Britain (about 2,580): entries and exits by ticket type (full price, reduced, season), interchanges, region, station operator and main destination for the latest April-March year, and each station\'s entries and exits every year since 1997-98.',tools:[
 utTool('stations','Stations ranked by passenger entries and exits (or interchanges) in the latest year, optionally one region or station operator.',{by:opt(oneOf(['entries_exits','interchanges','season_tickets'],'Order (default entries_exits).')),region:opt(str('Region (e.g. London, Scotland, Wales, North West, South East).',40)),operator:opt(str('Station facility owner text (e.g. Network Rail, Northern, Elizabeth line, TfW Rail).',60)),order:opt(oneOf(['busiest','least_used'],'Busiest first (default) or least used first.')),count:opt(int('How many (default 50).',1,3000))},
  async(a,{http})=>{const {year,rows}=await load1410(http);let r=rows.filter(s=>s.entriesExits!=null);if(a.region){const t=a.region.toLowerCase();r=r.filter(s=>(s.region||'').toLowerCase()===t);}if(a.operator){const t=a.operator.toLowerCase();r=r.filter(s=>(s.owner||'').toLowerCase().includes(t));}
   const k=a.by==='interchanges'?(s:S)=>s.interchanges??-1:a.by==='season_tickets'?(s:S)=>s.season??-1:(s:S)=>s.entriesExits??-1;r.sort(a.order==='least_used'?(p,q)=>k(p)-k(q):(p,q)=>k(q)-k(p));
   return {source:'ORR estimates of station usage, '+year,rows:r.slice(0,a.count||50).map((s,i)=>({rank:i+1,station:s.station,entriesExits:s.entriesExits,interchanges:s.interchanges,fullPrice:s.fullPrice,reducedPrice:s.reduced,season:s.season,region:s.region,operator:s.owner,mainDestination:s.mainDestination,mainDestinationJourneys:s.mainDestinationJourneys,officialRank:s.officialRank,code:s.tlc}))};}),
 utTool('regions','Regions and nations ranked by total station entries and exits in the latest year.',{},
  async(a,{http})=>{const {year,rows}=await load1410(http);const m=new Map<string,{stations:number;total:number;inter:number;top:S}>();for(const s of rows){if(!s.region||s.entriesExits==null)continue;const o=m.get(s.region)||{stations:0,total:0,inter:0,top:s};o.stations++;o.total+=s.entriesExits;o.inter+=s.interchanges||0;if((s.entriesExits||0)>(o.top.entriesExits||0))o.top=s;m.set(s.region,o);}
   return {source:'ORR estimates of station usage, '+year,rows:[...m.entries()].sort((p,q)=>q[1].total-p[1].total).map(([r,o],i)=>({rank:i+1,region:r,stations:o.stations,entriesExits:o.total,interchanges:o.inter,busiestStation:o.top.station,busiestEntriesExits:o.top.entriesExits}))};}),
 utTool('station_history','One station\'s entries and exits every year since April 1997.',{station:str('Station name or three-letter code (e.g. Waterloo, Manchester Piccadilly, EDB).',80)},
  async(a,{http})=>{const {years,rows}=await load1415(http);const s=find(rows,a.station);if(!s)throw Error('No station like '+a.station+'.');
   return {source:'ORR estimates of station usage, time series (table 1415)',station:s.station,rows:years.map((y,i)=>({year:y,station:s.station,entriesExits:s.values[i],change:i&&s.values[i]!=null&&s.values[i-1]?utPct(s.values[i],s.values[i-1]):null,region:s.region,localAuthority:s.localAuthority,code:s.tlc}))};}),
 utTool('changes','Stations ranked by change in entries and exits between two years (default the latest year against 2019-20, before the pandemic).',{from:opt(str('Base year as YYYY-YY (default 2019-20).',7,/^\d{4}-\d{2}$/)),to:opt(str('Year as YYYY-YY (default latest).',7,/^\d{4}-\d{2}$/)),minEntries:opt(int('Only stations with at least this many entries and exits in the base year (default 100000).',0,500000000)),order:opt(oneOf(['growth','decline','absolute_growth'],'Order (default growth, in percent).')),region:opt(str('Region.',40)),count:opt(int('How many (default 50).',1,3000))},
  async(a,{http})=>{const {years,rows}=await load1415(http);const fi=years.indexOf(a.from||'2019-20'),ti=a.to?years.indexOf(a.to):years.length-1;if(fi<0||ti<0)throw Error('Years are '+years[0]+' to '+years[years.length-1]+', written like 2019-20.');
   let r=rows.filter(s=>s.values[fi]!=null&&s.values[ti]!=null&&(s.values[fi] as number)>=(a.minEntries??100000));if(a.region){const t=a.region.toLowerCase();r=r.filter(s=>(s.region||'').toLowerCase()===t);}
   const out=r.map(s=>({station:s.station,before:s.values[fi] as number,after:s.values[ti] as number,changePct:utPct(s.values[ti],s.values[fi]) as number,change:(s.values[ti] as number)-(s.values[fi] as number),region:s.region,localAuthority:s.localAuthority,code:s.tlc}));
   out.sort(a.order==='decline'?(p,q)=>p.changePct-q.changePct:a.order==='absolute_growth'?(p,q)=>q.change-p.change:(p,q)=>q.changePct-p.changePct);
   return {source:'ORR estimates of station usage, '+years[fi]+' to '+years[ti],rows:out.slice(0,a.count||50).map((s,i)=>({rank:i+1,station:s.station,[years[fi]]:s.before,[years[ti]]:s.after,change:s.change,changePct:s.changePct,region:s.region,localAuthority:s.localAuthority,code:s.code}))};}),
]};
})();

// UK Civil Aviation Authority, UK airport data (studied 2026-12-03): www.caa.co.uk/data-and-analysis/uk-aviation-market/
// airports/uk-airport-data/uk-airport-data-YYYY/annual-YYYY/ lists CSV tables behind /Documents/Download/ links
// (Table 10 3 terminal passengers over 11 years, Table 03 1 aircraft movements, Table 13 2 freight over 11 years,
// Table 12 1 international passenger routes). Links are read from the page by their titles.
export const caaAirports:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const PAGE=(y:number)=>'https://www.caa.co.uk/data-and-analysis/uk-aviation-market/airports/uk-airport-data/uk-airport-data-'+y+'/annual-'+y+'/';
const links=new Map<number,{at:number;map:Map<string,string>}>();
const tableLinks=async(http:any,year?:number):Promise<{year:number;map:Map<string,string>}>=>{const now=new Date().getUTCFullYear();const tries=year?[year]:[now-1,now-2];
 for(const y of tries){const c=links.get(y);if(c&&Date.now()-c.at<24*3600_000)return {year:y,map:c.map};let h:string;try{h=await http.text(PAGE(y),{cacheMs:24*3600_000,timeoutMs:60_000});}catch{continue;}
  const map=new Map<string,string>();for(const m of h.matchAll(/<a[^>]*href="(\/Documents\/Download\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)){const t=m[2].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();if(/\(CSV/i.test(t))map.set(t.replace(/\s*\(CSV.*$/i,'').toLowerCase(),'https://www.caa.co.uk'+m[1]);}
  if(map.size>5){links.set(y,{at:Date.now(),map});return {year:y,map};}}
 throw Error('No CAA annual airport data page for '+tries.join(' or ')+'.');};
const table=async(http:any,year:number|undefined,title:RegExp)=>{const {year:y,map}=await tableLinks(http,year);const k=[...map.keys()].find(t=>title.test(t));if(!k)throw Error('CAA '+y+' page has no CSV table like '+title);
 const {csvRows}=await import('@/app/raw/formats');const txt:string=await http.text(map.get(k)!,{cacheMs:7*24*3600_000,timeoutMs:90_000});return {year:y,rows:csvRows(txt.replace(/^﻿/,''))};};
const yr=opt(int('Data year (default the latest annual release).',2010,2100));
return {id:'caa_airports',name:'UK CAA airport statistics',description:'The UK Civil Aviation Authority\'s annual airport statistics for about 60 UK, Channel Islands and Isle of Man airports: terminal passengers over the last 11 years, aircraft movements by type, freight tonnes, and international passenger routes from each UK airport to every foreign airport and country.',tools:[
 utTool('airports','UK airports ranked by terminal passengers, aircraft movements or freight in a year, with the change on the year before.',{by:opt(oneOf(['passengers','movements','freight'],'Order (default passengers).')),year:yr,count:opt(int('How many (default all, about 60).',1,100))},
  async(a,{http})=>{const by=a.by||'passengers';
   if(by==='movements'){const {year,rows}=await table(http,a.year,/^table 03 1 aircraft movements/);const r=rows.filter(x=>x.rpt_apt_name).map(x=>({airport:utTitle(x.rpt_apt_name),group:x.rpt_apt_grp_name,value:utNum(x.grand_total),airTransport:utNum(x.air_transport),businessAviation:utNum(x.business_aviation),private:utNum(x.private_flights),military:utNum(x.military)})).sort((p,q)=>(q.value||0)-(p.value||0));
    return {source:'UK CAA airport data '+year+', Table 03 1 (aircraft movements)',rows:r.slice(0,a.count||100).map((x,i)=>({rank:i+1,airport:x.airport,movements:x.value,airTransportMovements:x.airTransport,businessAviation:x.businessAviation,privateFlights:x.private,military:x.military,group:x.group,year}))};}
   const {year,rows}=await table(http,a.year,by==='freight'?/^table 13 2 freight$/:/^table 10 3 terminal pax timeseries/);const cols=Object.keys(rows[0]||{}).filter(k=>/^(Y|yr)\d+$/i.test(k));
   const r=rows.filter(x=>x.rpt_apt_name).map(x=>{const v=cols.map(c=>utNum(x[c]));return {airport:utTitle(x.rpt_apt_name),group:x.prt_apt_grp_name||x.rpt_apt_grp_name,value:v[v.length-1],prev:v[v.length-2],peak:Math.max(...v.map(n=>n??0)),tenYearsAgo:v[0]};}).sort((p,q)=>(q.value||0)-(p.value||0));
   const unit=by==='freight'?'tonnes':'passengers';
   return {source:'UK CAA airport data '+year+', '+(by==='freight'?'Table 13 2 (freight, tonnes)':'Table 10 3 (terminal passengers)'),rows:r.slice(0,a.count||100).map((x,i)=>({rank:i+1,airport:x.airport,[by==='freight'?'freightTonnes':'terminalPassengers']:x.value==null?null:Math.round(x.value),previousYear:x.prev==null?null:Math.round(x.prev),changePct:utPct(x.value,x.prev),tenYearsEarlier:x.tenYearsAgo==null?null:Math.round(x.tenYearsAgo),elevenYearPeak:Math.round(x.peak),unit,group:x.group,year}))};}),
 utTool('airport_history','One UK airport\'s terminal passengers and freight for each of the last 11 years.',{airport:str('Airport name (e.g. Heathrow, Manchester, Edinburgh, Stansted).',60),year:yr},
  async(a,{http})=>{const t=a.airport.trim().toUpperCase();const [p,f]=await Promise.all([table(http,a.year,/^table 10 3 terminal pax timeseries/),table(http,a.year,/^table 13 2 freight$/)]);
   const pick=(rows:any[])=>rows.find(x=>x.rpt_apt_name===t)||rows.find(x=>String(x.rpt_apt_name||'').includes(t));const pr=pick(p.rows),fr=pick(f.rows);if(!pr)throw Error('No UK airport like '+a.airport+' in the CAA tables.');
   const span=/(\d{4})\s*-\s*(\d{4})/.exec(pr.span||'');const y0=span?Number(span[1]):p.year-10;const pc=Object.keys(pr).filter(k=>/^Y\d+$/.test(k));const fc=fr?Object.keys(fr).filter(k=>/^yr\d+$/.test(k)):[];
   return {source:'UK CAA airport data '+p.year+' (Tables 10 3 and 13 2)',airport:utTitle(pr.rpt_apt_name),rows:pc.map((k,i)=>({year:y0+i,airport:utTitle(pr.rpt_apt_name),terminalPassengers:utNum(pr[k]),freightTonnes:fr&&fc[i]?Math.round(utNum(fr[fc[i]])||0):null}))};}),
 utTool('routes','International passenger traffic from UK airports, ranked by foreign airport, foreign country or route, with the change on the year before.',{group:opt(oneOf(['foreign_airport','foreign_country','route','region'],'What to rank (default foreign_airport).')),ukAirport:opt(str('Only this UK airport (e.g. Heathrow, Gatwick, Manchester).',60)),country:opt(str('Only this foreign country (e.g. Spain, United States).',60)),year:yr,count:opt(int('How many (default 50).',1,3000))},
  async(a,{http})=>{const {year,rows}=await table(http,a.year,/^table 12 1 intl air pax route analysis/);let r=rows.filter(x=>x.uk_apt&&x.foreign_apt);
   if(a.ukAirport){const t=a.ukAirport.trim().toUpperCase();r=r.filter(x=>x.uk_apt.includes(t));}if(a.country){const t=a.country.trim().toUpperCase();r=r.filter(x=>x.foreign_country.toUpperCase()===t);}
   const g=a.group||'foreign_airport';const key=(x:any)=>g==='foreign_country'?x.foreign_country:g==='region'?x.foreign_region:g==='route'?x.uk_apt+' – '+x.foreign_apt:x.foreign_apt+'|'+x.foreign_country;
   const m=new Map<string,{pax:number;prev:number;sched:number;charter:number;uk:Set<string>}>();for(const x of r){const k=key(x);const o=m.get(k)||{pax:0,prev:0,sched:0,charter:0,uk:new Set<string>()};o.pax+=utNum(x.ty_t_pax)||0;o.prev+=utNum(x.ly_t_pax)||0;o.sched+=utNum(x.ty_s_pax)||0;o.charter+=utNum(x.ty_c_pax)||0;o.uk.add(utTitle(x.uk_apt));m.set(k,o);}
   const out=[...m.entries()].sort((p,q)=>q[1].pax-p[1].pax).slice(0,a.count||50).map(([k,o],i)=>{const [name,ctry]=k.split('|');return {rank:i+1,[g==='foreign_country'?'country':g==='region'?'region':g==='route'?'route':'airport']:g==='route'?utTitle(name):utTitle(name),...(g==='foreign_airport'?{country:utTitle(ctry)}:{}),passengers:o.pax,previousYear:o.prev,changePct:utPct(o.pax,o.prev),scheduled:o.sched,charter:o.charter,ukAirports:g==='route'?undefined:o.uk.size,year};});
   return {source:'UK CAA airport data '+year+', Table 12 1 (international air passenger routes)',rows:out};}),
]};
})();

// Department for Transport, road safety open data / STATS19 (studied 2026-12-03): data.dft.gov.uk/road-accidents-
// safety-data/dft-road-casualty-statistics-{collision,casualty}-YYYY.csv (2025: about 101,500 reported injury collisions
// and 127,900 casualties in Great Britain; per-year files from 2021). Local authority names from the ONS Open Geography
// Portal (LAD_DEC_2024_UK_NC). Casualty ages, sexes and the home areas of casualties are not returned.
export const ukRoadSafety:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://data.dft.gov.uk/road-accidents-safety-data/dft-road-casualty-statistics-';
const PF:Record<string,string>={1:'Metropolitan Police',3:'Cumbria',4:'Lancashire',5:'Merseyside',6:'Greater Manchester',7:'Cheshire',10:'Northumbria',11:'Durham',12:'North Yorkshire',13:'West Yorkshire',14:'South Yorkshire',16:'Humberside',17:'Cleveland',20:'West Midlands',21:'Staffordshire',22:'West Mercia',23:'Warwickshire',30:'Derbyshire',31:'Nottinghamshire',32:'Lincolnshire',33:'Leicestershire',34:'Northamptonshire',35:'Cambridgeshire',36:'Norfolk',37:'Suffolk',40:'Bedfordshire',41:'Hertfordshire',42:'Essex',43:'Thames Valley',44:'Hampshire',45:'Surrey',46:'Kent',47:'Sussex',48:'City of London',50:'Devon and Cornwall',52:'Avon and Somerset',53:'Gloucestershire',54:'Wiltshire',55:'Dorset',60:'North Wales',61:'Gwent',62:'South Wales',63:'Dyfed-Powys',99:'Police Scotland'};
const CT:Record<string,string>={0:'Pedestrian',1:'Cyclist',2:'Motorcycle 50cc and under',3:'Motorcycle 125cc and under',4:'Motorcycle 125-500cc',5:'Motorcycle over 500cc',8:'Taxi or private hire car occupant',9:'Car occupant',10:'Minibus occupant',11:'Bus or coach occupant',16:'Horse rider',17:'Agricultural vehicle occupant',18:'Tram occupant',19:'Van or goods vehicle up to 3.5t occupant',20:'Goods vehicle 3.5-7.5t occupant',21:'Goods vehicle 7.5t and over occupant',22:'Mobility scooter rider',23:'Electric motorcycle rider',33:'E-scooter rider',90:'Other vehicle occupant',97:'Motorcycle (unknown cc)',98:'Goods vehicle (unknown weight) occupant',99:'Unknown'};
const LABELS:Record<string,Record<string,string>>={
 speed_limit:{},road_type:{1:'Roundabout',2:'One way street',3:'Dual carriageway',6:'Single carriageway',7:'Slip road',9:'Unknown',12:'One way street or slip road'},
 light_conditions:{1:'Daylight',4:'Darkness, lights lit',5:'Darkness, lights unlit',6:'Darkness, no lighting',7:'Darkness, lighting unknown'},
 weather_conditions:{1:'Fine, no high winds',2:'Raining, no high winds',3:'Snowing, no high winds',4:'Fine with high winds',5:'Raining with high winds',6:'Snowing with high winds',7:'Fog or mist',8:'Other',9:'Unknown'},
 road_surface_conditions:{1:'Dry',2:'Wet or damp',3:'Snow',4:'Frost or ice',5:'Flood over 3cm deep',6:'Oil or diesel',7:'Mud',9:'Unknown'},
 urban_or_rural_area:{1:'Urban',2:'Rural',3:'Unallocated'},day_of_week:{1:'Sunday',2:'Monday',3:'Tuesday',4:'Wednesday',5:'Thursday',6:'Friday',7:'Saturday'},hour:{}};
const FACTOR:Record<string,string>={speed_limit:'speed_limit',road_type:'road_type',light:'light_conditions',weather:'weather_conditions',surface:'road_surface_conditions',urban_rural:'urban_or_rural_area',day_of_week:'day_of_week',hour:'hour',month:'month'};
type C={la:string;pf:string;sev:number;cas:number;f:Record<string,string>};type K={la:string;pf:string;sev:number;type:string};
const memo=new Map<number,{at:number;col:C[];cas:K[]}>();let lad:{at:number;m:Map<string,string>}|null=null;
const ladNames=async(http:any)=>{if(lad&&Date.now()-lad.at<7*24*3600_000)return lad.m;const m=new Map<string,string>([['E08000038','Barnsley'],['E08000039','Sheffield'],['EHEATHROW','Heathrow Airport']]);
 try{const r=await http.json('https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/LAD_DEC_2024_UK_NC/FeatureServer/0/query?where=1%3D1&outFields=LAD24CD,LAD24NM&returnGeometry=false&resultRecordCount=2000&f=json',{cacheMs:30*24*3600_000,timeoutMs:60_000});for(const f of r.features||[])m.set(f.attributes.LAD24CD,f.attributes.LAD24NM);}catch{}
 lad={at:Date.now(),m};return m;};
const latestYear=()=>new Date().getUTCFullYear()-1;
const load=async(year:number)=>{const c=memo.get(year);if(c&&Date.now()-c.at<12*3600_000)return c;const d=await import('@/app/raw/dump');
 const get=async(kind:string)=>d.dumpFile(B+kind+'-'+year+'.csv',{maxAgeHours:7*24,maxMB:120,key:'dft-'+kind+'-'+year+'.csv'});
 const col:C[]=[];const where=new Map<string,[string,string]>();
 for await(const r of d.records(await get('collision'))){const la=String(r.local_authority_ons_district||''),pf=String(r.police_force||'');where.set(String(r.collision_index),[la,pf]);const date=String(r.date||'');
  col.push({la,pf,sev:Number(r.collision_severity),cas:Number(r.number_of_casualties)||0,f:{speed_limit:String(r.speed_limit),road_type:String(r.road_type),light_conditions:String(r.light_conditions),weather_conditions:String(r.weather_conditions),road_surface_conditions:String(r.road_surface_conditions),urban_or_rural_area:String(r.urban_or_rural_area),day_of_week:String(r.day_of_week),hour:String(r.time||'').slice(0,2),month:date.slice(3,5)}});}
 const cas:K[]=[];for await(const r of d.records(await get('casualty'))){const w=where.get(String(r.collision_index))||['',''];cas.push({la:w[0],pf:w[1],sev:Number(r.casualty_severity),type:String(r.casualty_type)});}
 if(col.length<50000)throw Error('DfT '+year+' collision file has only '+col.length+' rows.');const v={at:Date.now(),col,cas};memo.set(year,v);return v;};
const pickYear=async(y?:number)=>{if(y){if(y<2021)throw Error('Per-year files start in 2021.');return {year:y,...await load(y)};}const ly=latestYear();try{return {year:ly,...await load(ly)};}catch{return {year:ly-1,...await load(ly-1)};}};
const areaFilter=async(http:any,area:string|undefined)=>{if(!area)return null;const t=area.trim().toLowerCase();const pf=Object.entries(PF).find(([,n])=>n.toLowerCase()===t);if(pf)return (x:{pf:string;la:string})=>x.pf===pf[0];
 const names=await ladNames(http);const codes=new Set([...names.entries()].filter(([c,n])=>c.toLowerCase()===t||n.toLowerCase()===t).map(([c])=>c));if(!codes.size)throw Error('No police force or local authority named '+area+'.');return (x:{pf:string;la:string})=>codes.has(x.la);};
const yr=opt(int('Year (default the latest published, 2021 onward).',2021,2100));
return {id:'uk_road_safety',name:'UK road casualty statistics (DfT STATS19)',description:'The UK Department for Transport\'s road safety open data (STATS19): every police-reported personal injury road collision in Great Britain and its casualties, by year since 2021 — local authorities and police forces ranked by collisions, deaths and serious injuries; casualties by road user type (pedestrians, cyclists, motorcyclists, car occupants, e-scooter riders…); and collisions by speed limit, road type, light, weather, surface, day and hour.',tools:[
 utTool('areas','Local authorities or police forces ranked by people killed, killed or seriously injured, casualties or collisions in a year.',{level:opt(oneOf(['local_authority','police_force'],'Level (default local_authority).')),by:opt(oneOf(['killed','ksi','casualties','collisions'],'Order (default killed).')),year:yr,count:opt(int('How many (default 50).',1,400))},
  async(a,{http})=>{const {year,col,cas}=await pickYear(a.year);const lvl=a.level||'local_authority';const k=(x:{la:string;pf:string})=>lvl==='police_force'?x.pf:x.la;
   const m=new Map<string,{collisions:number;fatal:number;serious:number;casualties:number;killed:number;si:number}>();const o=(id:string)=>{let v=m.get(id);if(!v){v={collisions:0,fatal:0,serious:0,casualties:0,killed:0,si:0};m.set(id,v);}return v;};
   for(const c of col){const v=o(k(c));v.collisions++;if(c.sev===1)v.fatal++;if(c.sev===2)v.serious++;}for(const c of cas){const v=o(k(c));v.casualties++;if(c.sev===1)v.killed++;if(c.sev===2)v.si++;}
   const names=lvl==='police_force'?new Map(Object.entries(PF)):await ladNames(http);const key:Record<string,(v:any)=>number>={killed:v=>v.killed*1e6+v.si,ksi:v=>v.killed+v.si,casualties:v=>v.casualties,collisions:v=>v.collisions};const by=a.by||'killed';
   const rows=[...m.entries()].filter(([id])=>id&&id!=='-1').sort((p,q)=>key[by](q[1])-key[by](p[1])).slice(0,a.count||50).map(([id,v],i)=>({rank:i+1,area:names.get(id)||id,code:id,killed:v.killed,seriouslyInjured:v.si,killedOrSeriouslyInjured:v.killed+v.si,casualties:v.casualties,collisions:v.collisions,fatalCollisions:v.fatal,year}));
   return {source:'DfT road safety data (STATS19) '+year+', Great Britain',rows};}),
 utTool('road_users','Casualties by road user type (pedestrian, cyclist, car occupant…) and severity in a year, optionally one area.',{area:opt(str('Local authority (e.g. Birmingham, Westminster) or police force (e.g. Metropolitan Police, Police Scotland).',60)),year:yr},
  async(a,{http})=>{const {year,cas}=await pickYear(a.year);const f=await areaFilter(http,a.area);const m=new Map<string,{k:number;s:number;l:number}>();for(const c of cas){if(f&&!f(c))continue;const t=CT[c.type]||('Other (code '+c.type+')');const v=m.get(t)||{k:0,s:0,l:0};if(c.sev===1)v.k++;else if(c.sev===2)v.s++;else v.l++;m.set(t,v);}
   const tot=[...m.values()].reduce((s,v)=>s+v.k+v.s+v.l,0);
   return {source:'DfT road safety data (STATS19) '+year+(a.area?', '+a.area:', Great Britain'),rows:[...m.entries()].sort((p,q)=>(q[1].k-p[1].k)||(q[1].s-p[1].s)).map(([t,v],i)=>({rank:i+1,roadUser:t,killed:v.k,seriouslyInjured:v.s,slightlyInjured:v.l,casualties:v.k+v.s+v.l,sharePct:tot?Math.round((v.k+v.s+v.l)/tot*1000)/10:null,year}))};}),
 utTool('conditions','Collisions broken down by one factor (speed limit, road type, light, weather, surface, urban or rural, day of week, hour, month) with fatal and serious counts.',{factor:oneOf(Object.keys(FACTOR),'Factor.'),area:opt(str('Local authority or police force.',60)),year:yr},
  async(a,{http})=>{const {year,col}=await pickYear(a.year);const f=await areaFilter(http,a.area);const fld=FACTOR[a.factor];const m=new Map<string,{n:number;fatal:number;serious:number;cas:number}>();
   for(const c of col){if(f&&!f(c))continue;const v0=c.f[fld];if(v0==null||v0===''||v0==='-1')continue;const v=m.get(v0)||{n:0,fatal:0,serious:0,cas:0};v.n++;v.cas+=c.cas;if(c.sev===1)v.fatal++;if(c.sev===2)v.serious++;m.set(v0,v);}
   const lab=(v:string)=>fld==='speed_limit'?v+' mph':fld==='hour'?v+':00':fld==='month'?['January','February','March','April','May','June','July','August','September','October','November','December'][Number(v)-1]||v:(LABELS[fld]?.[v]||'code '+v);
   const ordered=['speed_limit','hour','month','day_of_week'].includes(fld)?[...m.entries()].sort((p,q)=>Number(p[0])-Number(q[0])):[...m.entries()].sort((p,q)=>q[1].n-p[1].n);
   return {source:'DfT road safety data (STATS19) '+year+(a.area?', '+a.area:', Great Britain'),rows:ordered.map(([v,o])=>({[a.factor]:lab(v),collisions:o.n,fatalCollisions:o.fatal,seriousCollisions:o.serious,casualties:o.cas,fatalPer1000:Math.round(o.fatal/o.n*10000)/10,year}))};}),
]};
})();
