import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-02 (live download): IMLS Public Libraries Survey, administrative-entity public-use file (latest
// fiscal year zip found on the survey page). Negative codes (-1, -3, -4, -9) mean not reported / suppressed.

const lbTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const imlsLibraries:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const PAGE='https://www.imls.gov/research-evaluation/surveys/public-libraries-survey-pls';
const M:Record<string,{col:string;means:string}>={visits:{col:'VISITS',means:'Visits'},circulation:{col:'TOTCIR',means:'Total circulation (physical and electronic)'},physicalCirculation:{col:'PHYSCIR',means:'Physical circulation'},electronicCirculation:{col:'ELMATCIR',means:'Electronic circulation'},
 operatingExpenditure:{col:'TOTOPEXP',means:'Operating expenditure (USD)'},collectionExpenditure:{col:'TOTEXPCO',means:'Collection expenditure (USD)'},staff:{col:'TOTSTAFF',means:'Paid staff (FTE)'},librarians:{col:'LIBRARIA',means:'Librarians (FTE)'},books:{col:'BKVOL',means:'Print volumes'},
 registeredUsers:{col:'REGBOR',means:'Registered users'},programs:{col:'TOTPRO',means:'Programs'},programAttendance:{col:'TOTATTEN',means:'Program attendance'},branches:{col:'BRANLIB',means:'Branch libraries'},computerSessions:{col:'PITUSR',means:'Public computer sessions'},wifiSessions:{col:'WIFISESS',means:'Wi-Fi sessions'},hoursOpen:{col:'HRS_OPEN',means:'Hours open (all outlets)'}};
type L={state:string;name:string;city:string;county:string;id:string;pop:number|null;v:Record<string,number|null>;lat:number|null;lon:number|null};
let cache:{at:number;year:string;v:L[]}|null=null;
const load=async(http:any)=>{if(cache&&Date.now()-cache.at<24*3600_000)return cache;const html=await http.text(PAGE,{cacheMs:24*3600_000}) as string;
 const m=html.match(/\/sites\/default\/files\/[\w-]+\/pls_fy(\d{4})_csv\.zip/i);if(!m)throw new Error('IMLS: no PLS CSV link on the survey page');
 const d=await import('@/app/raw/dump');const path=await d.dumpFile('https://www.imls.gov'+m[0],{maxAgeHours:30*24,maxMB:120,key:'imls-pls-'+m[1]+'.zip'});
 const val=(x:string|null)=>{const n=d.num(x);return n==null||n<0?null:n;};const v:L[]=[];
 for await(const r of d.records(path,{zipEntry:'pls_fy'+m[1]!.slice(2)+'_ae*'}))v.push({state:r.STABR!,name:r.LIBNAME!,city:r.CITY||'',county:r.CNTY||'',id:r.FSCSKEY!,pop:val(r.POPU_LSA),v:Object.fromEntries(Object.entries(M).map(([k,c])=>[k,val(r[c.col]??null)])),lat:d.num(r.LATITUDE),lon:d.num(r.LONGITUD)});
 cache={at:Date.now(),year:m[1]!,v};return cache;};
const KEYS=Object.keys(M);
const title=(s:string)=>s.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());
return {id:'imls_libraries',name:'IMLS Public Libraries Survey',description:'The US Institute of Museum and Library Services\' annual census of about 9,200 public library systems: population served, visits, circulation (print and e-books), programs and attendance, staff, collections, budgets, computer and Wi-Fi use.',tools:[
 lbTool('libraries','US public library systems ranked by a measure, in total or per person served.',{metric:oneOf(KEYS,'Measure.'),perCapita:opt(A.bool('Divide by population of the legal service area.')),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),minPopulation:opt(int('Only systems serving at least this many people (default 0; 25000 is sensible with perCapita).',0,20000000)),count:opt(int('How many (default 100, up to 10000).',1,10000))},
  async(a,{http})=>{const c=await load(http);const k=a.metric;const rows=c.v.filter(l=>(!a.state||l.state===a.state)&&(l.pop??0)>=(a.minPopulation||0)&&l.v[k]!=null&&(!a.perCapita||(l.pop||0)>0))
   .map(l=>({l,s:a.perCapita?l.v[k]!/l.pop!:l.v[k]!})).sort((p,q)=>q.s-p.s).slice(0,a.count||100);
   return {source:'IMLS Public Libraries Survey FY'+c.year+' ('+M[k]!.means+(a.perCapita?' per person':'')+')',rows:rows.map(({l,s},i)=>({rank:i+1,library:title(l.name),city:title(l.city),county:title(l.county),state:l.state,populationServed:l.pop,value:a.perCapita?Math.round(s*100)/100:s,visits:l.v.visits,circulation:l.v.circulation,operatingExpenditure:l.v.operatingExpenditure,branches:l.v.branches,staff:l.v.staff,id:l.id,lat:l.lat,lon:l.lon}))};}),
 lbTool('states','States ranked by a library measure, in total or per person.',{metric:oneOf(KEYS,'Measure.'),perCapita:opt(A.bool('Per person served (default true).'))},
  async(a,{http})=>{const c=await load(http);const g=new Map<string,{pop:number;v:number;n:number}>();for(const l of c.v){const x=g.get(l.state)||{pop:0,v:0,n:0};x.n++;x.pop+=l.pop||0;x.v+=l.v[a.metric]||0;g.set(l.state,x);}
   const per=a.perCapita!==false;const rows=[...g.entries()].map(([s,x])=>({state:s,libraries:x.n,populationServed:x.pop,total:Math.round(x.v),perPerson:x.pop?Math.round(x.v/x.pop*100)/100:null})).sort((p,q)=>per?(q.perPerson??0)-(p.perPerson??0):q.total-p.total);
   return {source:'IMLS Public Libraries Survey FY'+c.year+' ('+M[a.metric]!.means+')',rows:rows.map((r,i)=>({rank:i+1,...r}))};}),
 lbTool('library','Every reported measure for libraries whose name matches.',{name:str('Library name text (e.g. New York Public, Seattle).',120),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/))},
  async(a,{http})=>{const c=await load(http);const q=a.name.toUpperCase();const rows=c.v.filter(l=>l.name.includes(q)&&(!a.state||l.state===a.state)).slice(0,50);
   return {source:'IMLS Public Libraries Survey FY'+c.year,rows:rows.map(l=>({library:title(l.name),city:title(l.city),state:l.state,populationServed:l.pop,...l.v,id:l.id}))};}),
]};
})();
