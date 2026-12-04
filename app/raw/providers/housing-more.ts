import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live download): FHFA House Price Index master file www.fhfa.gov/hpi/download/monthly/hpi_master.csv
// (about 17 MB, public domain). Columns hpi_type,hpi_flavor,frequency,level,place_name,place_id,yr,period,index_nsa,
// index_sa. Used here: traditional purchase-only (monthly USA and divisions; quarterly states, divisions and the 100
// largest metros, seasonally adjusted) and traditional all-transactions (quarterly, includes refinance appraisals;
// every state and about 400 metros, back to 1975 for many).

const hsTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const fhfaHpi:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://www.fhfa.gov/hpi/download/monthly/hpi_master.csv';
type Pt={t:string;v:number};type Series={flavor:string;freq:string;level:string;place:string;id:string;pts:Pt[]};
const LEVEL:Record<string,string>={state:'State',metro:'MSA',division:'USA or Census Division'};
let memo:{at:number;s:Map<string,Series>}|null=null;
const load=async()=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.s;const d=await import('@/app/raw/dump');const path=await d.dumpFile(URL,{maxAgeHours:7*24,maxMB:60,key:'fhfa-hpi-master.csv'});const s=new Map<string,Series>();
 for await(const r of d.records(path)){if(r.hpi_type!=='traditional'||(r.hpi_flavor!=='purchase-only'&&r.hpi_flavor!=='all-transactions'))continue;const v=d.num(r.index_sa)??d.num(r.index_nsa);if(v==null)continue;
  const k=r.hpi_flavor+'|'+r.frequency+'|'+r.place_id;let x=s.get(k);if(!x){x={flavor:r.hpi_flavor!,freq:r.frequency!,level:r.level!,place:r.place_name!,id:r.place_id!,pts:[]};s.set(k,x);}
  x.pts.push({t:r.frequency==='monthly'?r.yr+'-'+String(r.period).padStart(2,'0'):r.yr+'-Q'+r.period,v});}
 if(s.size<400)throw Error('FHFA HPI file parsed to only '+s.size+' series.');for(const x of s.values())x.pts.sort((a,b)=>a.t.localeCompare(b.t));memo={at:Date.now(),s};return s;};
const ch=(p:Pt[],back:number)=>p.length>back?Math.round(1000*(p[p.length-1].v/p[p.length-1-back].v-1))/10:null;
const pick=(s:Map<string,Series>,level:string,flavor:string)=>[...s.values()].filter(x=>x.level===LEVEL[level]&&x.flavor===flavor&&x.freq==='quarterly');
return {id:'fhfa_hpi',name:'FHFA House Price Index',description:'The US Federal Housing Finance Agency\'s repeat-sales House Price Index for single-family homes with Fannie Mae or Freddie Mac mortgages: quarterly indexes for every state and about 400 metro areas (many from 1975), a monthly national index, and price changes over one, five and ten years.',tools:[
 hsTool('ranking','States, metro areas or census divisions ranked by house price change over one year (or five or ten).',{level:opt(oneOf(Object.keys(LEVEL),'Geography (default state).')),flavor:opt(oneOf(['purchase-only','all-transactions'],'Index (default purchase-only for states and divisions, all-transactions for metros, which covers about 400 of them).')),over:opt(int('Years of change to rank by: 1 (default), 5 or 10.',1,30)),order:opt(oneOf(['highest','lowest'],'Order (default highest growth).')),query:opt(str('Only places whose name contains this (e.g. CA, Texas).',60)),count:opt(int('How many (default 60, up to 500).',1,500))},
  async a=>{const lv=a.level||'state';const fl=a.flavor||(lv==='metro'?'all-transactions':'purchase-only');let r=pick(await load(),lv,fl);if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>x.place.toLowerCase().includes(t));}
   const latest=r.reduce((m,x)=>x.pts.at(-1)!.t>m?x.pts.at(-1)!.t:m,'');r=r.filter(x=>x.pts.at(-1)!.t===latest);const y=a.over||1;
   const rows=r.map(x=>({place:x.place,placeId:x.id,quarter:latest,index:x.pts.at(-1)!.v,change1yPercent:ch(x.pts,4),change5yPercent:ch(x.pts,20),change10yPercent:ch(x.pts,40),since:x.pts[0].t,k:ch(x.pts,4*y)})).filter(x=>x.k!=null)
    .sort((p,q)=>(a.order==='lowest'?1:-1)*(p.k!-q.k!)).map(({k,...x})=>x);
   return {source:'FHFA House Price Index, '+fl+', '+latest,rows:rows.slice(0,a.count||60).map((x,i)=>({rank:i+1,...x}))};}),
 hsTool('history','One place\'s index over time, with the change over the previous year.',{place:str('State code (e.g. CA), metro name or code (e.g. Austin, 12420) or USA.',80),flavor:opt(oneOf(['purchase-only','all-transactions'],'Index (default purchase-only where it exists).')),period:opt(oneOf(['quarter','year','month'],'Period (default year: the fourth quarter; month only for USA and divisions).')),from:opt(int('From year (default 1991).',1975,2100))},
  async a=>{const s=await load();const t=a.place.trim().toLowerCase();const freq=a.period==='month'?'monthly':'quarterly';const all=[...s.values()].filter(x=>x.freq===freq&&(!a.flavor||x.flavor===a.flavor));
   const usa=t==='usa'||t==='us'||t==='united states';const c=all.filter(x=>usa?x.id==='USA':x.id.toLowerCase()===t||x.place.toLowerCase()===t);const m=c.length?c:all.filter(x=>x.place.toLowerCase().includes(t));
   if(!m.length)throw Error('No FHFA series matches '+a.place);const x=m.find(z=>z.flavor==='purchase-only')||m[0];const step=freq==='monthly'?12:4;
   let rows=x.pts.map((p,i)=>({period:p.t,index:p.v,yearChangePercent:i>=step?Math.round(1000*(p.v/x.pts[i-step].v-1))/10:null}));rows=rows.filter(r=>Number(r.period.slice(0,4))>=(a.from||1991));if((a.period||'year')==='year')rows=rows.filter(r=>r.period.endsWith('Q4')||r.period===x.pts.at(-1)!.t);
   return {source:'FHFA House Price Index, '+x.place+' ('+x.flavor+', '+freq+')',rows};}),
]};
})();
