import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Listings and records, studied 2026-12-02 (open files and APIs; live calls): US-listed securities (Nasdaq Trader),
// weather station records and climate normals (Meteostat), chess ratings (FIDE rating list, lichess).
// Helpers are scoped inside each source.

export const nasdaqSymbols:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const EX:Record<string,string>={Q:'NASDAQ',N:'NYSE',A:'NYSE American',P:'NYSE Arca',Z:'Cboe BZX',V:'IEX'};
return {id:'nasdaq_symbols',name:'Nasdaq Trader symbol directory',description:'Every security listed on US exchanges (Nasdaq, NYSE, NYSE American, NYSE Arca, Cboe BZX, IEX): symbol, name, exchange, ETF flag — the universe of US-listed companies and funds, refreshed daily.',tools:[
 tool('securities','Listed securities filtered by exchange, ETF or not, and words in the name.',{exchange:opt(oneOf(Object.values(EX),'Exchange.')),etf:opt(A.bool('ETFs only (true) or no ETFs (false).')),query:opt(str('Words in the security name.',100)),count:opt(int('How many (default 1000, up to 15000).',1,15000))},
  async a=>{const d=await import('@/app/raw/dump');const rows:Record<string,unknown>[]=[];const want=a.count||1000;const w=(a.query||'').toLowerCase().split(/\s+/).filter(Boolean);
   const files:[string,(r:Record<string,string|null>)=>Record<string,unknown>][]=[
    ['https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqlisted.txt',r=>({symbol:r.Symbol,name:r['Security Name'],exchange:'NASDAQ',tier:r['Market Category'],etf:r.ETF==='Y',test:r['Test Issue']==='Y',financialStatus:r['Financial Status']})],
    ['https://www.nasdaqtrader.com/dynamic/SymDir/otherlisted.txt',r=>({symbol:r['ACT Symbol'],name:r['Security Name'],exchange:EX[String(r.Exchange)]||r.Exchange,tier:null,etf:r.ETF==='Y',test:r['Test Issue']==='Y',financialStatus:null})]];
   for(const [url,map] of files){const path=await d.dumpFile(url,{maxAgeHours:24,maxMB:20});
    for await(const r of d.records(path,{sep:'|'})){if(String(r[Object.keys(r)[0]]||'').startsWith('File Creation Time'))continue;const x=map(r);if(x.test)continue;
     if(a.exchange&&x.exchange!==a.exchange)continue;if(a.etf!=null&&x.etf!==a.etf)continue;if(w.length&&!w.every((t:string)=>String(x.name).toLowerCase().includes(t)))continue;
     delete x.test;rows.push(x);if(rows.length>=want)break;}
    if(rows.length>=want)break;}
   return {source:'Nasdaq Trader symbol directory',rows};}),
]};
})();

export const meteostat:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const B='https://bulk.meteostat.net/v2/';
const csv=async(kind:string,station:string,columns:string[])=>{const d=await import('@/app/raw/dump');const path=await d.dumpFile(B+kind+'/'+station+'.csv.gz',{maxAgeHours:kind==='normals'?30*24:24,maxMB:60});
 const rows:Record<string,unknown>[]=[];for await(const r of d.records(path,{gzip:true,columns}))rows.push(Object.fromEntries(Object.entries(r).map(([k,v])=>[k,k==='date'?v:d.num(v)])));return rows;};
return {id:'meteostat',name:'Meteostat',description:'Weather and climate records of ~16,000 stations worldwide (national weather services via NOAA, DWD and others): daily and monthly observations and 1961–1990/1991–2020 climate normals.',tools:[
 tool('stations','Weather stations by country, region or name.',{country:opt(str('Country (ISO2).',2,/^[A-Z]{2}$/)),region:opt(str('Region / state code, e.g. "CA".',10)),name:opt(str('Words in the station name.',80)),count:opt(int('How many (default 200, up to 5000).',1,5000))},
  async a=>{const d=await import('@/app/raw/dump');const {readFileSync}=await import('node:fs');const {gunzipSync}=await import('node:zlib');
   const all=JSON.parse(gunzipSync(readFileSync(await d.dumpFile(B+'stations/lite.json.gz',{maxAgeHours:7*24,maxMB:20}))).toString('utf8')) as any[];const w=(a.name||'').toLowerCase();
   return {total:all.length,rows:all.filter(s=>(!a.country||s.country===a.country)&&(!a.region||s.region===a.region)&&(!w||String(s.name?.en||'').toLowerCase().includes(w))).slice(0,a.count||200)
    .map(s=>({id:s.id,name:s.name?.en,country:s.country,region:s.region,wmo:s.identifiers?.wmo||null,icao:s.identifiers?.icao||null,lat:s.location?.latitude,lon:s.location?.longitude,elevationM:s.location?.elevation,dailyFrom:s.inventory?.daily?.start||null,dailyTo:s.inventory?.daily?.end||null,normals:s.inventory?.normals?.end||null}))};}),
 tool('normals','A station\'s climate normals by month (each reference period it has).',{station:str('Station id.',10,/^[A-Za-z0-9]+$/)},
  async a=>({source:'Meteostat normals '+a.station,rows:await csv('normals',a.station,['start','end','month','tmin','tmax','prcp','wspd','pres','tsun'])})),
 tool('monthly','A station\'s monthly observations.',{station:str('Station id.',10,/^[A-Za-z0-9]+$/),fromYear:opt(int('From year.',1800,2100))},
  async a=>({source:'Meteostat monthly '+a.station,rows:(await csv('monthly',a.station,['year','month','tavg','tmin','tmax','prcp','wspd','pres','tsun'])).filter(r=>!a.fromYear||Number(r.year)>=a.fromYear!)})),
 tool('daily','A station\'s daily observations between two dates.',{station:str('Station id.',10,/^[A-Za-z0-9]+$/),from:str('From date YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/),to:opt(str('To date YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/))},
  async a=>({source:'Meteostat daily '+a.station,rows:(await csv('daily',a.station,['date','tavg','tmin','tmax','prcp','snow','wdir','wspd','wpgt','pres','tsun'])).filter(r=>String(r.date)>=a.from&&(!a.to||String(r.date)<=a.to!))})),
]};
})();

export const fide:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const FILES:Record<string,string>={standard:'standard_rating_list',rapid:'rapid_rating_list',blitz:'blitz_rating_list'};
return {id:'fide',name:'FIDE rating lists',description:'The official FIDE rating lists (monthly): every rated chess player (~580,000 standard) with federation, sex, titles, rating, games and birth year.',tools:[
 tool('players','Rated players filtered by federation, sex, title and activity, highest rated first.',{list:oneOf(Object.keys(FILES),'Rating list.'),federation:opt(str('FIDE federation code (USA, IND, NOR, CHN…).',3,/^[A-Z]{3}$/)),sex:opt(oneOf(['M','F'],'Sex.')),title:opt(str('Title (GM, IM, WGM…).',4,/^[A-Z]+$/)),active:opt(A.bool('Only active players (no "i" inactive flag).')),name:opt(str('Words in the name ("Surname, Given").',80)),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async(a,{http})=>{const d=await import('@/app/raw/dump');const {readFileSync}=await import('node:fs');const JSZip=(await import('jszip')).default;
   // FIDE refuses connections from some cloud networks: then the Internet Archive's latest copy of the same file.
   const url='https://ratings.fide.com/download/'+FILES[a.list]+'.zip';let path:string,via='FIDE';
   const reachable=await fetch('https://ratings.fide.com/',{method:'HEAD',signal:AbortSignal.timeout(15_000)}).then(()=>true,()=>false);
   if(reachable)path=await d.dumpFile(url,{maxAgeHours:7*24,maxMB:60});
   else{const w=await http.json('https://archive.org/wayback/available?url='+encodeURIComponent(url.replace('https://','')),{cacheMs:24*3600_000}) as any;const ts=w.archived_snapshots?.closest?.timestamp;
    if(!ts)throw Error('FIDE is unreachable from here and the Internet Archive has no copy of the list.');
    path=await d.dumpFile('https://web.archive.org/web/'+ts+'id_/'+url,{maxAgeHours:7*24,maxMB:60});via='Internet Archive copy of '+ts.slice(0,8);}
   const z=await JSZip.loadAsync(readFileSync(path));const f=Object.values(z.files).find(x=>x.name.endsWith('.txt'));if(!f)throw Error('No list in the FIDE file.');
   const text=await f.async('string');const nl=text.indexOf('\n');const head=text.slice(0,nl);
   // Fixed-width columns: each starts where its header word starts; the rating column is named after the month (DEC26).
   const names=[...head.matchAll(/ID Number|\S+/g)].map(m=>({name:m[0],at:m.index!}));const cols=names.map((c,i)=>({...c,end:names[i+1]?.at??10_000}));
   const ratingCol=cols.find(c=>/^[A-Z]{3}\d{2}$/.test(c.name));const get=(line:string,n:string)=>{const c=cols.find(x=>x.name===n);return c?line.slice(c.at,c.end).trim():'';};
   const w=(a.name||'').toLowerCase();const rows:Record<string,unknown>[]=[];
   for(const line of text.slice(nl+1).split('\n')){if(!line.trim())continue;const flag=get(line,'Flag');
    if(a.federation&&get(line,'Fed')!==a.federation)continue;if(a.sex&&get(line,'Sex')!==a.sex)continue;if(a.title&&get(line,'Tit')!==a.title&&get(line,'WTit')!==a.title)continue;if(a.active&&flag.includes('i'))continue;if(w&&!get(line,'Name').toLowerCase().includes(w))continue;
    rows.push({fideId:get(line,'ID Number'),name:get(line,'Name'),federation:get(line,'Fed'),sex:get(line,'Sex'),title:get(line,'Tit')||null,womenTitle:get(line,'WTit')||null,rating:Number(ratingCol?line.slice(ratingCol.at,ratingCol.end).trim():0)||null,games:Number(get(line,'Gms'))||0,kFactor:Number(get(line,'K'))||null,birthYear:Number(get(line,'B-day'))||null,inactive:flag.includes('i')});}
   rows.sort((x,y)=>Number(y.rating||0)-Number(x.rating||0));
   return {title:'FIDE '+a.list+' rating list '+(ratingCol?.name||''),source:'FIDE rating list ('+(ratingCol?.name||'')+', via '+via+')',rows:rows.slice(0,a.count||100)};}),
]};
})();

export const lichess:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const PERF=['bullet','blitz','rapid','classical','ultraBullet','chess960','crazyhouse','antichess','atomic','horde','kingOfTheHill','racingKings','threeCheck'];
return {id:'lichess',name:'Lichess',description:'Lichess, the free open-source chess server: leaderboards per time control and public player profiles (ratings, games played).',tools:[
 tool('leaderboard','The top players of a time control (up to 200).',{perf:oneOf(PERF,'Time control or variant.'),count:opt(int('How many (default 100, up to 200).',1,200))},
  async(a,{http})=>{const r=await http.json('https://lichess.org/api/player/top/'+(a.count||100)+'/'+a.perf,{cacheMs:6*3600_000}) as any;
   return {source:'Lichess leaderboard '+a.perf,rows:(r.users||[]).map((u:any,i:number)=>({rank:i+1,id:u.id,username:u.username,title:u.title||null,rating:u.perfs?.[a.perf]?.rating,progress:u.perfs?.[a.perf]?.progress}))};}),
 tool('players','Public profiles of up to 50 players.',{ids:str('Usernames, comma-separated.',1200,/^[A-Za-z0-9_,-]+$/)},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];
   for(const id of a.ids.split(',').filter(Boolean).slice(0,50)){const u=await http.json('https://lichess.org/api/user/'+id,{cacheMs:6*3600_000}).catch(()=>null) as any;if(!u)continue;
    rows.push({id:u.id,username:u.username,title:u.title||null,country:u.profile?.flag||null,created:u.createdAt?new Date(u.createdAt).toISOString().slice(0,10):null,games:u.count?.all,blitz:u.perfs?.blitz?.rating??null,rapid:u.perfs?.rapid?.rating??null,classical:u.perfs?.classical?.rating??null,bullet:u.perfs?.bullet?.rating??null});}
   return {source:'Lichess',rows};}),
]};
})();
