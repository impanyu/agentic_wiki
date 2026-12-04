import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Courts and judges. Specs: app/raw/sources/courts.ts.

const ctTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// Federal Judicial Center, Biographical Directory of Article III Federal Judges (studied 2026-12-03):
// www.fjc.gov/sites/default/files/history/judges.csv (about 5.5 MB, one row per judge, about 4,100 judges since 1789, up
// to six appointments each, current to the latest commission). US government work, public domain. robots.txt asks a
// 30-second crawl delay; the file is read at most daily. Birth and death dates and places are not returned.
export const fjcJudges:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://www.fjc.gov/sites/default/files/history/judges.csv';
type P={jid:string;name:string;gender:string;race:string;courtType:string;court:string;title:string;president:string;party:string;aba:string|null;nominated:string|null;confirmed:string|null;commissioned:string|null;vote:string|null;ayes:number|null;nays:number|null;senior:string|null;ended:string|null;endReason:string|null};
let memo:{at:number;rows:P[]}|null=null;
const v=(s:any)=>{const t=String(s??'').trim();return t?t:null;};
const load=async():Promise<P[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const {csvRows}=await import('@/app/raw/formats');
 const p=await d.dumpFile(URL,{maxAgeHours:24,maxMB:40,key:'fjc-judges'});const rows:P[]=[];
 for(const x of csvRows((await readFile(p,'utf8')).replace(/^﻿/,''))){const name=[x['First Name'],x['Middle Name'],x['Last Name']].map(s=>String(s||'').trim()).filter(Boolean).join(' ')+(v(x.Suffix)?' '+x.Suffix.trim():'');
  for(let i=1;i<=6;i++){const g=(k:string)=>v(x[k+' ('+i+')']);const court=g('Court Name');if(!court)continue;const an=/(\d+)\s*\/\s*(\d+)/.exec(g('Ayes/Nays')||'');
   rows.push({jid:x.jid,name,gender:x.Gender||'',race:x['Race or Ethnicity']||'',courtType:g('Court Type')||'',court,title:g('Appointment Title')||'',president:g('Appointing President')||'',party:g('Party of Appointing President')||'',aba:g('ABA Rating'),nominated:g('Nomination Date'),confirmed:g('Confirmation Date'),commissioned:g('Commission Date'),vote:g('Senate Vote Type'),ayes:an?+an[1]:null,nays:an?+an[2]:null,senior:g('Senior Status Date'),ended:g('Termination Date'),endReason:g('Termination')});}}
 if(rows.length<4000)throw Error('FJC judges file parsed to only '+rows.length+' appointments.');memo={at:Date.now(),rows};return rows;};
const days=(a:string|null,b:string|null)=>a&&b?Math.round((Date.parse(b)-Date.parse(a))/864e5):null;
const kind=(t:string)=>t==='Supreme Court'?'supreme':t==='U.S. Court of Appeals'?'appeals':t==='U.S. District Court'?'district':'other';
const active=(p:P)=>!p.ended&&!p.senior;
const pick=(r:P[],a:any)=>{if(a.president){const t=a.president.toLowerCase();r=r.filter(p=>p.president.toLowerCase().includes(t));}if(a.court){const t=a.court.toLowerCase();r=r.filter(p=>p.court.toLowerCase().includes(t));}if(a.level)r=r.filter(p=>kind(p.courtType)===a.level);
 if(a.from)r=r.filter(p=>p.commissioned&&+p.commissioned.slice(0,4)>=a.from);if(a.to)r=r.filter(p=>p.commissioned&&+p.commissioned.slice(0,4)<=a.to);if(a.status==='active')r=r.filter(active);if(a.status==='senior')r=r.filter(p=>!p.ended&&!!p.senior);return r;};
const LEVELS=['supreme','appeals','district','other'];
const SRC='Federal Judicial Center, Biographical Directory of Article III Federal Judges';
return {id:'fjc_judges',name:'US federal judges (FJC)',description:'The Federal Judicial Center\'s directory of every Article III federal judge since 1789 (about 4,100 judges, 4,750 appointments): court, appointing president and party, ABA rating, nomination and confirmation dates, Senate vote, senior status and how service ended. Ranks presidents by appointments and confirmation speed, and courts by judges.',tools:[
 ctTool('presidents','Presidents ranked by judicial appointments, by court level, with women\'s share, diversity, confirmation time and roll-call votes.',{from:opt(int('Commissioned from year.',1789,2100)),level:opt(oneOf(LEVELS,'Only one court level.'))},
  async(a)=>{const r=pick(await load(),a);const m=new Map<string,P[]>();for(const p of r){const k=p.president||'(none)';const l=m.get(k)||[];l.push(p);m.set(k,l);}
   return {source:SRC,rows:[...m.entries()].map(([k,l])=>{const ds=l.map(p=>days(p.nominated,p.confirmed)).filter((x):x is number=>x!=null&&x>=0).sort((x,y)=>x-y);const first=l.map(p=>p.commissioned).filter(Boolean).sort()[0]||null;
    return {president:k,party:l[0].party||null,appointments:l.length,supreme:l.filter(p=>kind(p.courtType)==='supreme').length,appeals:l.filter(p=>kind(p.courtType)==='appeals').length,district:l.filter(p=>kind(p.courtType)==='district').length,
     womenShare:Math.round(1000*l.filter(p=>p.gender==='Female').length/l.length)/10,nonWhiteShare:Math.round(1000*l.filter(p=>p.race&&p.race!=='White'&&p.race!=='Not Yet Available').length/l.length)/10,
     medianDaysToConfirm:ds.length?ds[Math.floor(ds.length/2)]:null,rollCallShare:Math.round(1000*l.filter(p=>p.vote==='Roll Call').length/l.length)/10,abaNotQualified:l.filter(p=>/^Not Qualified/.test(p.aba||'')).length,stillActive:l.filter(active).length,firstCommission:first};})
    .sort((x,y)=>y.appointments-x.appointments).map((x,i)=>({rank:i+1,...x}))};}),
 ctTool('courts','Courts ranked by active judges (or by all appointments ever).',{level:opt(oneOf(LEVELS,'Only one court level.')),order:opt(oneOf(['active','all_time'],'Rank by active judges (default) or all appointments since 1789.')),count:opt(int('How many (default 50).',1,250))},
  async(a)=>{const r=pick(await load(),a);const m=new Map<string,{t:string;all:number;act:number;sen:number;d:number;rep:number;last:string|null}>();for(const p of r){const o=m.get(p.court)||{t:p.courtType,all:0,act:0,sen:0,d:0,rep:0,last:null};o.all++;if(active(p)){o.act++;if(p.party==='Democratic')o.d++;else if(p.party==='Republican')o.rep++;}else if(!p.ended&&p.senior)o.sen++;if(p.commissioned&&(!o.last||p.commissioned>o.last))o.last=p.commissioned;m.set(p.court,o);}
   const by=a.order==='all_time'?'all':'act';
   return {source:SRC,rows:[...m.entries()].sort((x,y)=>(y[1] as any)[by]-(x[1] as any)[by]||y[1].all-x[1].all).slice(0,a.count||50).map(([k,o],i)=>({rank:i+1,court:k,level:kind(o.t),activeJudges:o.act,seniorJudges:o.sen,activeByDemocrats:o.d,activeByRepublicans:o.rep,appointmentsAllTime:o.all,latestCommission:o.last}))};}),
 ctTool('by_year','Appointments commissioned per year, with median days from nomination to confirmation.',{president:opt(str('Appointing president text (e.g. Trump, Biden).',40)),level:opt(oneOf(LEVELS,'Only one court level.')),from:opt(int('From year (default 1900).',1789,2100))},
  async(a)=>{const r=pick(await load(),{...a,from:a.from??1900});const m=new Map<number,P[]>();for(const p of r){if(!p.commissioned)continue;const y=+p.commissioned.slice(0,4);const l=m.get(y)||[];l.push(p);m.set(y,l);}
   return {source:SRC,rows:[...m.entries()].sort((x,y)=>x[0]-y[0]).map(([y,l])=>{const ds=l.map(p=>days(p.nominated,p.confirmed)).filter((x):x is number=>x!=null&&x>=0).sort((p,q)=>p-q);return {year:y,appointments:l.length,supreme:l.filter(p=>kind(p.courtType)==='supreme').length,appeals:l.filter(p=>kind(p.courtType)==='appeals').length,district:l.filter(p=>kind(p.courtType)==='district').length,medianDaysToConfirm:ds.length?ds[Math.floor(ds.length/2)]:null};})};}),
 ctTool('appointments','Individual appointments filtered by president, court, level, years or status.',{query:opt(str('Judge name text.',60)),president:opt(str('Appointing president text.',40)),court:opt(str('Court name text (e.g. Ninth Circuit, Southern District of New York).',80)),level:opt(oneOf(LEVELS,'Court level.')),from:opt(int('Commissioned from year.',1789,2100)),to:opt(int('Commissioned to year.',1789,2100)),status:opt(oneOf(['any','active','senior'],'Service status (default any).')),order:opt(oneOf(['newest','oldest','slowest_confirmation','closest_vote'],'Order (default newest commission).')),count:opt(int('How many (default 50).',1,5000))},
  async(a)=>{let r=pick(await load(),a);if(a.query){const t=a.query.toLowerCase();r=r.filter(p=>p.name.toLowerCase().includes(t));}const o=a.order||'newest';
   const margin=(p:P)=>p.ayes!=null&&p.nays!=null?p.ayes-p.nays:1e9;
   r=[...r].sort((p,q)=>o==='oldest'?(p.commissioned||'9').localeCompare(q.commissioned||'9'):o==='slowest_confirmation'?(days(q.nominated,q.confirmed)??-1)-(days(p.nominated,p.confirmed)??-1):o==='closest_vote'?margin(p)-margin(q):(q.commissioned||'').localeCompare(p.commissioned||''));
   return {source:SRC,rows:r.slice(0,a.count||50).map(p=>({judge:p.name,court:p.court,level:kind(p.courtType),title:p.title,president:p.president,party:p.party,abaRating:p.aba,nominated:p.nominated,confirmed:p.confirmed,daysToConfirm:days(p.nominated,p.confirmed),senateVote:p.vote,ayes:p.ayes,nays:p.nays,commissioned:p.commissioned,seniorStatus:p.senior,serviceEnded:p.ended,endReason:p.endReason,gender:p.gender||null,fjcId:p.jid}))};}),
]};
})();
