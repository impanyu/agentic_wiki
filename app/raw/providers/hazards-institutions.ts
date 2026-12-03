import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Storms, credit unions, development projects and public-domain books, studied 2026-12-02 (open files and APIs; live
// calls): NOAA IBTrACS, NOAA SPC tornado database, NCUA call reports, World Bank projects, Gutendex (Project Gutenberg).
// Helpers are scoped inside each source.

export const ibtracs:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const BASINS:Record<string,string>={NA:'North Atlantic',EP:'Eastern North Pacific',WP:'Western North Pacific',NI:'North Indian',SI:'South Indian',SP:'South Pacific',SA:'South Atlantic'};
const URL='https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/csv/ibtracs.since1980.list.v04r01.csv';
type S={sid:string;name:string;season:number;basin:string;wind:number|null;pressure:number|null;start:string;end:string;category:number|null;landfall:boolean;minDist:number|null};
const storms=async(season?:number,basin?:string)=>{const d=await import('@/app/raw/dump');const path=await d.dumpFile(URL,{maxAgeHours:7*24,maxMB:250});const m=new Map<string,S>();let units=true;
 for await(const r of d.records(path)){if(units){units=false;continue;}// the second line holds units
  const season0=Number(r.SEASON);if(season&&season0!==season)continue;if(basin&&r.BASIN!==basin)continue;
  let s=m.get(r.SID!);if(!s){s={sid:r.SID!,name:r.NAME!,season:season0,basin:r.BASIN!,wind:null,pressure:null,start:r.ISO_TIME!,end:r.ISO_TIME!,category:null,landfall:false,minDist:null};m.set(r.SID!,s);}
  const w=d.num((r.USA_WIND||'').trim())??d.num((r.WMO_WIND||'').trim());const p=d.num((r.USA_PRES||'').trim())??d.num((r.WMO_PRES||'').trim());const c=d.num((r.USA_SSHS||'').trim());const dist=d.num((r.DIST2LAND||'').trim());
  if(w!=null&&(s.wind==null||w>s.wind))s.wind=w;if(p!=null&&p>0&&(s.pressure==null||p<s.pressure))s.pressure=p;if(c!=null&&(s.category==null||c>s.category))s.category=c;
  if(dist!=null&&(s.minDist==null||dist<s.minDist))s.minDist=dist;if(dist===0)s.landfall=true;s.end=r.ISO_TIME!;}
 return [...m.values()];};
const row=(s:S)=>({storm:s.name==='NOT_NAMED'?null:s.name,sid:s.sid,season:s.season,basin:BASINS[s.basin]||s.basin,maxWindKt:s.wind,minPressureMb:s.pressure,saffirSimpson:s.category!=null&&s.category>=1?s.category:null,start:s.start.slice(0,10),end:s.end.slice(0,10),madeLandfall:s.landfall});
return {id:'ibtracs',name:'IBTrACS (tropical cyclone best tracks)',description:'NOAA\'s International Best Track Archive: every tropical cyclone (hurricane, typhoon, cyclone) worldwide since 1980 merged from all warning agencies, with peak wind, lowest pressure, Saffir-Simpson category and landfall.',tools:[
 tool('storms','Storms ranked by peak wind or lowest pressure, optionally one season and basin.',{by:oneOf(['wind','pressure'],'Rank by peak sustained wind or lowest central pressure.'),season:opt(int('Season (year).',1980,2100)),basin:opt(oneOf(Object.keys(BASINS),'Basin: NA North Atlantic, EP Eastern Pacific, WP Western Pacific, NI North Indian, SI South Indian, SP South Pacific.')),name:opt(str('Storm name.',40)),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async a=>{let s=await storms(a.season,a.basin);if(a.name)s=s.filter(x=>x.name.toLowerCase()===a.name!.toLowerCase());
   s=s.filter(x=>a.by==='wind'?x.wind!=null:x.pressure!=null).sort((p,q)=>a.by==='wind'?q.wind!-p.wind!||(p.pressure??9999)-(q.pressure??9999):p.pressure!-q.pressure!);
   return {source:'NOAA IBTrACS v04r01 (since 1980)',rows:s.slice(0,a.count||100).map((x,i)=>({rank:i+1,...row(x)}))};}),
 tool('seasons','Storms counted per season (and basin): all, hurricane-strength (64 kt+) and major (96 kt+).',{basin:opt(oneOf(Object.keys(BASINS),'Basin.'))},
  async a=>{const s=await storms(undefined,a.basin);const n=new Map<number,{storms:number;hurricanes:number;major:number}>();
   for(const x of s){if((x.wind??0)<34)continue;const e=n.get(x.season)||{storms:0,hurricanes:0,major:0};e.storms++;if((x.wind??0)>=64)e.hurricanes++;if((x.wind??0)>=96)e.major++;n.set(x.season,e);}
   return {source:'NOAA IBTrACS v04r01',rows:[...n].sort((p,q)=>q[0]-p[0]).map(([season,e])=>({season,basin:a.basin?BASINS[a.basin]:'All basins',namedStorms:e.storms,hurricaneStrength:e.hurricanes,major:e.major}))};}),
]};
})();

export const spcTornadoes:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
// The file name carries the last complete year: read it from the data page.
const load=async()=>{const d=await import('@/app/raw/dump');
 const page=await fetch('https://www.spc.noaa.gov/wcm/',{headers:{'User-Agent':'rankwiki-bot/1.0 (+https://rankwiki.aisoup.net)'},signal:AbortSignal.timeout(60_000)}).then(r=>r.ok?r.text():'').catch(()=>'');
 const f=page.match(/data\/1950-\d{4}_actual_tornadoes\.csv/)?.[0]||'data/1950-2025_actual_tornadoes.csv';
 const path=await d.dumpFile('https://www.spc.noaa.gov/wcm/'+f,{maxAgeHours:30*24,maxMB:50,key:'spc-tornadoes.csv'});const rows:Record<string,string|null>[]=[];for await(const r of d.records(path))rows.push(r);return {d,rows};};
const filters={state:opt(str('Starting state (two letters).',2,/^[A-Z]{2}$/)),from:opt(int('From year.',1950,2100)),to:opt(int('To year.',1950,2100)),minMagnitude:opt(int('Minimum (E)F scale 0–5.',0,5))};
const keep=(r:any,a:any)=>(!a.state||r.st===a.state)&&(!a.from||Number(r.yr)>=a.from)&&(!a.to||Number(r.yr)<=a.to)&&(a.minMagnitude==null||Number(r.mag)>=a.minMagnitude);
return {id:'spc_tornadoes',name:'NOAA SPC tornado database',description:'Every recorded US tornado since 1950 (73,000+) from NOAA\'s Storm Prediction Center: date, state, (E)F rating, deaths, injuries, path length and width, start and end points.',tools:[
 tool('tornadoes','Tornadoes ranked by deaths, injuries, path length, width or rating, with filters.',{by:oneOf(['fatalities','injuries','length','width','magnitude'],'Rank by.'),...filters,count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async a=>{const {d,rows}=await load();const col:Record<string,string>={fatalities:'fat',injuries:'inj',length:'len',width:'wid',magnitude:'mag'};
   const out=rows.filter(r=>keep(r,a)).sort((p,q)=>Number(q[col[a.by]])-Number(p[col[a.by]])||Number(q.fat)-Number(p.fat)).slice(0,a.count||100);
   return {source:'NOAA SPC Severe Weather Database',rows:out.map((r,i)=>({rank:i+1,date:r.date,time:r.time,state:r.st,magnitude:Number(r.mag)<0?null:Number(r.mag),fatalities:d.num(r.fat),injuries:d.num(r.inj),lengthMiles:d.num(r.len),widthYards:d.num(r.wid),startLat:d.num(r.slat),startLon:d.num(r.slon),endLat:d.num(r.elat)||null,endLon:d.num(r.elon)||null,statesCrossed:d.num(r.ns)}))};}),
 tool('counts','Tornadoes, deaths and injuries counted by year, state, month or rating, with filters.',{by:oneOf(['year','state','month','magnitude'],'Count by.'),...filters},
  async a=>{const {rows}=await load();const col:Record<string,string>={year:'yr',state:'st',month:'mo',magnitude:'mag'};const n=new Map<string,{t:number;f:number;i:number}>();
   for(const r of rows){if(!keep(r,a))continue;const k=String(r[col[a.by]]);const e=n.get(k)||{t:0,f:0,i:0};e.t++;e.f+=Number(r.fat)||0;e.i+=Number(r.inj)||0;n.set(k,e);}
   const out=[...n].map(([k,e])=>({[a.by]:a.by==='magnitude'&&k==='-9'?'unknown':k,tornadoes:e.t,fatalities:e.f,injuries:e.i})) as any[];
   out.sort((p,q)=>a.by==='state'?q.tornadoes-p.tornadoes:String(q[a.by]).localeCompare(String(p[a.by]),undefined,{numeric:true}));
   return {source:'NOAA SPC Severe Weather Database',rows:out};}),
]};
})();

export const ncua:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const quarterUrl=async(quarter?:string)=>{if(quarter)return 'https://ncua.gov/files/publications/analysis/call-report-data-'+quarter+'.zip';
 const page=await fetch('https://ncua.gov/analysis/credit-union-corporate-call-report-data/quarterly-data',{headers:{'User-Agent':'rankwiki-bot/1.0 (+https://rankwiki.aisoup.net)'},signal:AbortSignal.timeout(60_000)}).then(r=>r.ok?r.text():'').catch(()=>'');
 const q=[...page.matchAll(/call-report-data-(\d{4}-\d{2})\.zip/g)].map(m=>m[1]).sort().pop();if(!q)throw Error('NCUA quarterly data page did not list a file.');return 'https://ncua.gov/files/publications/analysis/call-report-data-'+q+'.zip';};
const FIELDS:Record<string,{file:string;acct:string;means:string}>={assets:{file:'FS220.txt',acct:'ACCT_010',means:'Total assets'},deposits:{file:'FS220.txt',acct:'ACCT_018',means:'Shares and deposits'},loans:{file:'FS220.txt',acct:'ACCT_025B',means:'Loans and leases'},members:{file:'FS220.txt',acct:'ACCT_083',means:'Members'},netIncome:{file:'FS220A.txt',acct:'ACCT_661A',means:'Net income year to date'},netWorth:{file:'FS220A.txt',acct:'ACCT_997',means:'Net worth'}};
return {id:'ncua',name:'NCUA credit union call reports',description:'Quarterly call reports of every federally insured US credit union (~4,400) from the National Credit Union Administration: assets, deposits, loans, members, net income and net worth.',tools:[
 tool('credit_unions','Credit unions ranked by a call-report figure, optionally one state or name.',{by:oneOf(Object.keys(FIELDS),'Rank by.'),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),name:opt(str('Name contains.',80)),quarter:opt(str('Quarter end YYYY-MM (03, 06, 09, 12; default the latest).',7,/^\d{4}-(03|06|09|12)$/)),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async a=>{const d=await import('@/app/raw/dump');const url=await quarterUrl(a.quarter);const path=await d.dumpFile(url,{maxAgeHours:90*24,maxMB:60});
   const info=new Map<string,Record<string,string|null>>();for await(const r of d.records(path,{zipEntry:'FOICU.txt'}))info.set(String(r.CU_NUMBER),r);
   const fig=new Map<string,Record<string,number|null>>();
   // Column names differ in case between files (ACCT_010, Acct_661A).
   for(const file of ['FS220.txt','FS220A.txt'])for await(const r0 of d.records(path,{zipEntry:file})){const r=Object.fromEntries(Object.entries(r0).map(([k,v])=>[k.toUpperCase(),v]));const e=fig.get(String(r.CU_NUMBER))||{};
    for(const [k,f] of Object.entries(FIELDS))if(f.file===file)e[k]=d.num(r[f.acct]);fig.set(String(r.CU_NUMBER),e);}
   const rows:any[]=[];for(const [cu,e] of fig){const i=info.get(cu);if(!i)continue;if(a.state&&i.STATE!==a.state)continue;if(a.name&&!String(i.CU_NAME).toLowerCase().includes(a.name.toLowerCase()))continue;
    rows.push({creditUnion:i.CU_NAME,charter:cu,city:i.CITY,state:i.STATE,opened:d.num(i.YEAR_OPENED),assetsUsd:e.assets??null,depositsUsd:e.deposits??null,loansUsd:e.loans??null,members:e.members??null,netIncomeYtdUsd:e.netIncome??null,netWorthUsd:e.netWorth??null,quarter:String(i.CYCLE_DATE||'').split(' ')[0]});}
   const key:Record<string,string>={assets:'assetsUsd',deposits:'depositsUsd',loans:'loansUsd',members:'members',netIncome:'netIncomeYtdUsd',netWorth:'netWorthUsd'};
   rows.sort((p,q)=>(q[key[a.by]]??-Infinity)-(p[key[a.by]]??-Infinity));
   return {source:'NCUA call report data '+url.match(/\d{4}-\d{2}/)?.[0],rows:rows.slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}))};}),
]};
})();

export const worldbankProjects:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const FL='id,project_name,countryshortname,countrycode,regionname,totalcommamt,totalamt,idacommamt,ibrdcommamt,boardapprovaldate,closingdate,status,lendinginstr,sector1,impagency';
const all=async(http:any)=>{const out:any[]=[];for(let os=0;os<40000;os+=1000){const r=await http.json('https://search.worldbank.org/api/v2/projects?'+new URLSearchParams({format:'json',rows:'1000',os:String(os),fl:FL}),{cacheMs:7*24*3600_000,timeoutMs:90_000}) as any;
 const p=Object.values(r.projects||{});out.push(...p);if(p.length<1000)break;}return out;};
const usd=(v:any)=>{const n=Number(String(v??'').replace(/,/g,''));return Number.isFinite(n)?n:null;};
return {id:'worldbank_projects',name:'World Bank projects',description:'Every World Bank (IBRD/IDA) lending project since 1947 (~23,000): country, commitment amount, approval and closing dates, status, lending instrument, sector and implementing agency.',tools:[
 tool('projects','Projects ranked by commitment (or newest), filtered by country, region, status, years or words.',{by:oneOf(['commitment','newest'],'Order.'),country:opt(str('Country (ISO2 code or name words).',60)),region:opt(str('Region words (e.g. "Africa", "South Asia").',60)),status:opt(oneOf(['Active','Closed','Pipeline','Dropped'],'Status.')),from:opt(int('Approved in or after this year.',1947,2100)),to:opt(int('Approved in or before this year.',1947,2100)),query:opt(str('Words in the project name.',100)),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async(a,{http})=>{const c=a.country?.toLowerCase();const rows=(await all(http)).filter((p:any)=>{const y=Number(String(p.boardapprovaldate||'').slice(0,4));
    return (!c||(c.length===2?(p.countrycode||[]).some((x:string)=>x.toLowerCase()===c):String(p.countryshortname||'').toLowerCase().includes(c)))&&(!a.region||String(p.regionname||'').toLowerCase().includes(a.region.toLowerCase()))&&(!a.status||p.status===a.status)&&(!a.from||y>=a.from)&&(!a.to||(y&&y<=a.to))&&(!a.query||String(p.project_name||'').toLowerCase().includes(a.query.toLowerCase()));})
    .map((p:any)=>({project:p.project_name,id:p.id,country:p.countryshortname||null,region:p.regionname||null,commitmentUsd:usd(p.totalcommamt),ibrdUsd:usd(p.ibrdcommamt),idaUsd:usd(p.idacommamt),approved:String(p.boardapprovaldate||'').slice(0,10)||null,closing:String(p.closingdate||'').slice(0,10)||null,status:p.status||null,instrument:p.lendinginstr||null,sector:p.sector1?.Name||null,agency:p.impagency||null,url:'https://projects.worldbank.org/en/projects-operations/project-detail/'+p.id}));
   rows.sort((p:any,q:any)=>a.by==='newest'?String(q.approved).localeCompare(String(p.approved)):(q.commitmentUsd??0)-(p.commitmentUsd??0));
   return {source:'World Bank Projects API',rows:rows.slice(0,a.count||100).map((r:any,i:number)=>({rank:i+1,...r}))};}),
 tool('totals','Commitments summed by country, region, year, sector or instrument, optionally filtered.',{by:oneOf(['country','region','year','sector','instrument'],'Group by.'),status:opt(oneOf(['Active','Closed','Pipeline','Dropped'],'Status.')),from:opt(int('From year.',1947,2100)),to:opt(int('To year.',1947,2100))},
  async(a,{http})=>{const n=new Map<string,{n:number;usd:number}>();
   for(const p of await all(http) as any[]){const y=Number(String(p.boardapprovaldate||'').slice(0,4));if(a.status&&p.status!==a.status)continue;if(a.from&&y<a.from)continue;if(a.to&&(!y||y>a.to))continue;
    const k=a.by==='country'?p.countryshortname:a.by==='region'?p.regionname:a.by==='year'?(y?String(y):''):a.by==='sector'?p.sector1?.Name:p.lendinginstr;if(!k)continue;
    const e=n.get(k)||{n:0,usd:0};e.n++;e.usd+=usd(p.totalcommamt)||0;n.set(k,e);}
   const rows=[...n].map(([k,e])=>({[a.by]:k,projects:e.n,commitmentUsd:e.usd})) as any[];rows.sort((p,q)=>a.by==='year'?Number(q.year)-Number(p.year):q.commitmentUsd-p.commitmentUsd);
   return {source:'World Bank Projects API',rows};}),
]};
})();

export const gutendex:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'gutendex',name:'Project Gutenberg (via Gutendex)',description:'Project Gutenberg\'s 75,000+ free public-domain e-books with their download counts of the last 30 days, authors, languages and subjects — the most read classics.',tools:[
 tool('books','Books by popularity (downloads in the last 30 days), optionally by words, language, topic or author era.',{query:opt(str('Words in title or author.',100)),language:opt(str('Language codes, comma-separated (e.g. "en", "fr,de").',30,/^[a-z,]+$/)),topic:opt(str('Words in subjects or bookshelves (e.g. "science fiction").',60)),authorBornAfter:opt(int('Author born in or after this year.',-3000,2100)),authorBornBefore:opt(int('Author born in or before this year.',-3000,2100)),count:opt(int('How many (default 96, up to 640).',1,640))},
  async(a,{http})=>{const rows:any[]=[];const want=a.count||96;
   for(let page=1;rows.length<want&&page<=20;page++){const p=new URLSearchParams({sort:'popular',page:String(page)});if(a.query)p.set('search',a.query);if(a.language)p.set('languages',a.language);if(a.topic)p.set('topic',a.topic);
    if(a.authorBornAfter!=null)p.set('author_year_start',String(a.authorBornAfter));if(a.authorBornBefore!=null)p.set('author_year_end',String(a.authorBornBefore));
    const r=await http.json('https://gutendex.com/books/?'+p,{cacheMs:7*24*3600_000,timeoutMs:60_000}) as any;
    rows.push(...(r.results||[]).map((b:any)=>({title:b.title,authors:(b.authors||[]).map((x:any)=>x.name).join('; '),authorBorn:b.authors?.[0]?.birth_year??null,authorDied:b.authors?.[0]?.death_year??null,downloads30d:b.download_count,languages:(b.languages||[]).join(','),subjects:(b.subjects||[]).slice(0,5).join('; '),gutenbergId:b.id,url:'https://www.gutenberg.org/ebooks/'+b.id})));if(!r.next)break;}
   return {source:'Gutendex (Project Gutenberg catalogue)',rows:rows.slice(0,want).map((r,i)=>({rank:i+1,...r}))};}),
]};
})();

export const eada:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://ope.ed.gov/athletics/api/dataFiles/';
const cache=new Map<string,{at:number;rows:any[]}>();
const sheet=async(http:any,year:number,which:'inst'|'sport')=>{const key=year+which;const c=cache.get(key);if(c&&Date.now()-c.at<6*3600_000)return c.rows;
 const list=await http.json(API+'fileList',{cacheMs:24*3600_000}) as any[];const f=(list||[]).find(x=>x.Year===year&&!/combined/i.test(x.FileName));if(!f)throw Error('No EADA file for academic year '+(year-1)+'-'+year+'.');
 const d=await import('@/app/raw/dump');const path=await d.dumpFile(API+'file?fileName='+encodeURIComponent(f.FileName),{maxAgeHours:30*24,maxMB:200,key:'eada-'+year+'.zip'});
 const JSZip=(await import('jszip')).default;const z=await JSZip.loadAsync(await (await import('fs/promises')).readFile(path));
 const e=Object.values(z.files).find(x=>(which==='inst'?/instlevel\.xlsx$/i:/schools\.xlsx$/i).test(x.name));if(!e)throw Error('EADA '+year+' has no '+(which==='inst'?'institution':'sport')+'-level .xlsx (older years ship .xls).');
 const rows=await d.tableFromBytes(await e.async('uint8array'),{name:e.name});cache.set(key,{at:Date.now(),rows});return rows;};
const n=(v:any)=>v==null||v===''?null:Number(v);
const base=(r:any)=>({institution:r.institution_name,unitid:n(r.unitid),city:r.city_txt,state:r.state_cd,classification:r.classification_name||r.ClassificationOther||null,enrollment:n(r.EFTotalCount)});
const F={year:int('Academic year by its end (2025 = 2024-25).',2016,2100),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),classification:opt(str('Classification contains (e.g. "Division I-FBS", "Division II", "NAIA", "NJCAA").',60))};
const filt=(rows:any[],a:any)=>rows.filter(r=>(!a.state||r.state_cd===a.state)&&(!a.classification||String(r.classification_name||r.ClassificationOther||'').toLowerCase().includes(a.classification.toLowerCase())));
const INST:Record<string,string>={revenue:'GRND_TOTAL_REVENUE',expenses:'GRND_TOTAL_EXPENSE',studentAid:'STUDENTAID_TOTAL',recruiting:'RECRUITEXP_TOTAL',athletes:'participants',headCoachSalaryMen:'HDCOACH_SALARY_MEN',headCoachSalaryWomen:'HDCOACH_SALARY_WOMEN'};
return {id:'eada',name:'Equity in Athletics (US college sports finances)',description:'The US Department of Education\'s Equity in Athletics data: every college with intercollegiate sports and federal aid (~2,000) reports its athletic revenue and expenses, student aid, recruiting, coaches\' salaries and athletes by sex — for the whole department and for each sport.',tools:[
 tool('programs','Colleges ranked by athletic revenue, expenses, student aid, recruiting spending, athletes or average head-coach salary, filtered by state or classification (e.g. NCAA Division I-FBS).',{...F,by:oneOf(Object.keys(INST),'Rank by.'),count:opt(int('How many (default 100, up to 3000).',1,3000))},
  async(a,{http})=>{const rows=filt(await sheet(http,a.year,'inst'),a).map(r=>({...base(r),revenue:n(r.GRND_TOTAL_REVENUE),expenses:n(r.GRND_TOTAL_EXPENSE),studentAid:n(r.STUDENTAID_TOTAL),recruiting:n(r.RECRUITEXP_TOTAL),athletesMen:n(r.UNDUP_CT_PARTIC_MEN),athletesWomen:n(r.UNDUP_CT_PARTIC_WOMEN),athletes:(n(r.UNDUP_CT_PARTIC_MEN)||0)+(n(r.UNDUP_CT_PARTIC_WOMEN)||0),headCoachSalaryMen:n(r.HDCOACH_SALARY_MEN),headCoachSalaryWomen:n(r.HDCOACH_SALARY_WOMEN)}));
   const k=a.by;return {source:'Equity in Athletics Data, '+(a.year-1)+'-'+String(a.year).slice(2),rows:rows.filter((r:any)=>r[k]!=null).sort((p:any,q:any)=>q[k]-p[k]).slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}))};}),
 tool('sports','One sport\'s programs ranked by revenue, expenses or athletes (e.g. Football, Basketball, Ice Hockey), or every sport of one college.',{...F,sport:opt(str('Sport as EADA names it (Football, Basketball, Baseball, Soccer, Track and Field, Outdoor, Volleyball, Ice Hockey, Rowing…).',60)),institution:opt(str('College name contains.',100)),by:oneOf(['revenue','expenses','athletes'],'Rank by.'),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async(a,{http})=>{if(!a.sport&&!a.institution)throw Error('Give a sport or an institution.');
   const rows=filt(await sheet(http,a.year,'sport'),a).filter(r=>(!a.sport||String(r.Sports).toLowerCase()===a.sport.toLowerCase())&&(!a.institution||String(r.institution_name).toLowerCase().includes(a.institution.toLowerCase())))
    .map(r=>({...base(r),sport:r.Sports,revenue:n(r.TOTAL_REVENUE_ALL),expenses:n(r.TOTAL_EXPENSE_ALL),revenueMen:n(r.REVENUE_MENALL),revenueWomen:n(r.REVENUE_WOMENALL),expensesMen:n(r.EXPENSE_MENALL),expensesWomen:n(r.EXPENSE_WOMENALL),athletesMen:n(r.SUM_PARTIC_MEN),athletesWomen:n(r.SUM_PARTIC_WOMEN),athletes:(n(r.SUM_PARTIC_MEN)||0)+(n(r.SUM_PARTIC_WOMEN)||0)}));
   const k=a.by;return {source:'Equity in Athletics Data, '+(a.year-1)+'-'+String(a.year).slice(2)+' (by sport)',rows:rows.filter((r:any)=>r[k]!=null).sort((p:any,q:any)=>q[k]-p[k]).slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}))};}),
]};
})();
