import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Infectious disease surveillance. Specs: app/raw/sources/disease-surveillance.ts.

const erTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// ECDC European Respiratory Virus Surveillance Summary (ERVISS) weekly data (studied 2026-12-03): the CSVs ECDC
// publishes in github.com/EU-ECDC/Respiratory_viruses_weekly_data (EUPL-1.2), read from raw.githubusercontent.com:
// ILIARIRates.csv (influenza-like and acute respiratory illness consultation rates), SARIRates.csv (severe acute
// respiratory infection rates), sentinelTestsDetectionsPositivity.csv (primary-care sentinel tests, detections and
// positivity for influenza, RSV and SARS-CoV-2, with influenza subtypes) and variants.csv (SARS-CoV-2 variant shares
// from GISAID). Long format: survtype, countryname, yearweek (ISO "2026-W47"), indicator, age, value. 30 EU/EEA
// countries plus the EU/EEA aggregate, weekly since 2021-W40. Files are 0.6-4 MB, read at most every 12 hours.
export const ecdcErviss:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://raw.githubusercontent.com/EU-ECDC/Respiratory_viruses_weekly_data/main/data/';
type Row=Record<string,string>;
const memo=new Map<string,{at:number;rows:Row[]}>();
const load=async(f:string):Promise<Row[]>=>{const m=memo.get(f);if(m&&Date.now()-m.at<12*3600_000)return m.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const {csvRows}=await import('@/app/raw/formats');
 const p=await d.dumpFile(B+f,{maxAgeHours:12,maxMB:40,key:'erviss-'+f});const rows=csvRows(await readFile(p,'utf8')) as Row[];if(rows.length<1000||!('yearweek' in rows[0]))throw Error('ERVISS '+f+' not as expected.');memo.set(f,{at:Date.now(),rows});return rows;};
const PATH=['Influenza','RSV','SARS-CoV-2'];
const nm=(x:string)=>Number(x);
// One record per country-week: positivity and detections per pathogen, ILI / ARI / SARI rates (all ages).
type W={country:string;week:string;pos:Record<string,number>;det:Record<string,number>;tests:Record<string,number>;ili:number|null;ari:number|null;sari:number|null};
const weeks=async()=>{const m=new Map<string,W>();const get=(c:string,w:string)=>{const k=c+'|'+w;let o=m.get(k);if(!o){o={country:c,week:w,pos:{},det:{},tests:{},ili:null,ari:null,sari:null};m.set(k,o);}return o;};
 for(const x of await load('sentinelTestsDetectionsPositivity.csv')){if(x.age!=='total'||!PATH.includes(x.pathogen))continue;if(x.pathogen==='Influenza'?x.pathogensubtype!=='total':x.pathogentype!==x.pathogen)continue;const o=get(x.countryname,x.yearweek);
  if(x.indicator==='positivity')o.pos[x.pathogen]=nm(x.value);else if(x.indicator==='detections')o.det[x.pathogen]=nm(x.value);else if(x.indicator==='tests')o.tests[x.pathogen]=nm(x.value);}
 for(const x of await load('ILIARIRates.csv')){if(x.age!=='total')continue;const o=get(x.countryname,x.yearweek);if(x.indicator==='ILIconsultationrate')o.ili=nm(x.value);else if(x.indicator==='ARIconsultationrate')o.ari=nm(x.value);}
 for(const x of await load('SARIRates.csv')){if(x.age!=='total'||x.indicator!=='SARIrate')continue;get(x.countryname,x.yearweek).sari=nm(x.value);}
 return [...m.values()];};
const out=(o:W)=>({country:o.country,week:o.week,influenzaPositivityPct:o.pos.Influenza??null,rsvPositivityPct:o.pos.RSV??null,covidPositivityPct:o.pos['SARS-CoV-2']??null,influenzaDetections:o.det.Influenza??null,rsvDetections:o.det.RSV??null,covidDetections:o.det['SARS-CoV-2']??null,influenzaTests:o.tests.Influenza??null,rsvTests:o.tests.RSV??null,covidTests:o.tests['SARS-CoV-2']??null,iliRate:o.ili,ariRate:o.ari,sariRate:o.sari});
const BY:Record<string,(o:W)=>number|null>={influenza_positivity:o=>o.pos.Influenza??null,rsv_positivity:o=>o.pos.RSV??null,covid_positivity:o=>o.pos['SARS-CoV-2']??null,ili_rate:o=>o.ili,ari_rate:o=>o.ari,sari_rate:o=>o.sari};
const season=(w:string)=>{const y=+w.slice(0,4),k=+w.slice(6);return k>=40?y+'/'+String(y+1).slice(2):(y-1)+'/'+String(y).slice(2);};
return {id:'ecdc_erviss',name:'ECDC respiratory virus surveillance (ERVISS)',description:'The European Centre for Disease Prevention and Control\'s weekly European Respiratory Virus Surveillance Summary for 30 EU/EEA countries since autumn 2021: primary-care sentinel test positivity and detections for influenza, RSV and SARS-CoV-2, influenza-like and acute respiratory illness consultation rates, severe acute respiratory infection rates, influenza subtypes and SARS-CoV-2 variant shares.',tools:[
 erTool('countries','Countries ranked for one week (default latest) by test positivity or consultation rate.',{by:opt(oneOf(Object.keys(BY),'Measure (default influenza_positivity).')),minTests:opt(int('For positivity: only countries with at least this many tests of that pathogen that week (default 20).',0,100000)),week:opt(str('ISO week, e.g. 2026-W47 (default latest reported).',8,/^\d{4}-W\d{2}$/))},
  async(a,{})=>{const all=await weeks();const f=BY[a.by||'influenza_positivity'];const wk=a.week||all.filter(o=>f(o)!=null).map(o=>o.week).sort().pop();
   const pk=/^(\w+)_positivity$/.exec(a.by||'influenza_positivity');const pt=pk?({influenza:'Influenza',rsv:'RSV',covid:'SARS-CoV-2'} as Record<string,string>)[pk[1]]:null;
   const r=all.filter(o=>o.week===wk&&f(o)!=null&&(!pt||(o.tests[pt]??0)>=(a.minTests??20))).sort((p,q)=>(f(q) as number)-(f(p) as number));
   return {source:'ECDC ERVISS, week '+wk+', ranked by '+(a.by||'influenza_positivity').replace(/_/g,' '),rows:r.map((o,i)=>({rank:i+1,...out(o)}))};}),
 erTool('history','Weekly positivity, detections and consultation rates for one country or the EU/EEA.',{country:opt(str('Country name (default EU/EEA).',40)),from:opt(str('From ISO week (default 52 weeks back).',8,/^\d{4}-W\d{2}$/))},
  async(a,{})=>{const c=(a.country||'EU/EEA').toLowerCase();const r=(await weeks()).filter(o=>o.country.toLowerCase()===c).sort((p,q)=>p.week.localeCompare(q.week));if(!r.length)throw Error('No ERVISS data for "'+a.country+'". Use an EU/EEA country name in English (e.g. Czechia, Netherlands) or EU/EEA.');
   const from=a.from||r[Math.max(0,r.length-52)].week;return {source:'ECDC ERVISS weekly data, '+r[0].country,rows:r.filter(o=>o.week>=from).map(out)};}),
 erTool('season_peaks','Countries ranked by their peak weekly test positivity in one season (week 40 to week 39).',{pathogen:opt(oneOf(PATH,'Pathogen (default Influenza).')),season:opt(str('Season, e.g. 2025/26 (default current).',7,/^\d{4}\/\d{2}$/))},
  async(a,{})=>{const p=a.pathogen||'Influenza';const all=(await weeks()).filter(o=>o.pos[p]!=null&&(o.tests[p]??99)>=20);const s=a.season||season(all.map(o=>o.week).sort().pop()!);const m=new Map<string,W>();
   for(const o of all){if(season(o.week)!==s)continue;const b=m.get(o.country);if(!b||o.pos[p]>b.pos[p])m.set(o.country,o);}
   return {source:'ECDC ERVISS sentinel positivity, '+p+', season '+s+' (weeks with at least 20 tests)',rows:[...m.values()].sort((x,z)=>z.pos[p]-x.pos[p]).map((o,i)=>({rank:i+1,country:o.country,peakPositivityPct:o.pos[p],peakWeek:o.week,detectionsThatWeek:o.det[p]??null,testsThatWeek:o.tests[p]??null}))};}),
 erTool('flu_subtypes','Influenza detections by type and subtype in sentinel samples for one season.',{country:opt(str('Country name (default EU/EEA).',40)),season:opt(str('Season, e.g. 2025/26 (default current).',7,/^\d{4}\/\d{2}$/))},
  async(a,{})=>{const c=(a.country||'EU/EEA').toLowerCase();const r=(await load('sentinelTestsDetectionsPositivity.csv')).filter(x=>x.pathogen==='Influenza'&&x.indicator==='detections'&&x.pathogensubtype!=='total'&&x.countryname.toLowerCase()===c);
   const s=a.season||season(r.map(x=>x.yearweek).sort().pop()||'2026-W40');const m=new Map<string,{type:string;n:number}>();for(const x of r){if(season(x.yearweek)!==s)continue;const k=x.pathogensubtype;const o=m.get(k)||{type:x.pathogentype,n:0};o.n+=nm(x.value);m.set(k,o);}
   const tot=[...m.values()].reduce((p,o)=>p+o.n,0);return {source:'ECDC ERVISS sentinel influenza detections, '+(a.country||'EU/EEA')+', season '+s,rows:[...m.entries()].sort((p,q)=>q[1].n-p[1].n).map(([k,o],i)=>({rank:i+1,type:o.type,subtype:k,detections:o.n,sharePct:tot?Math.round(1000*o.n/tot)/10:null}))};}),
 erTool('variants','SARS-CoV-2 variant shares (GISAID sequences) in one week: all reporting countries pooled, or one country.',{country:opt(str('Country name (default all countries pooled).',40)),week:opt(str('ISO week (default latest with at least 30 sequences).',8,/^\d{4}-W\d{2}$/)),count:opt(int('How many (default 15).',1,100))},
  async(a,{})=>{let r=(await load('variants.csv')).filter(x=>x.datasource==='GISAID'&&x.indicator==='detections');if(a.country){const c=a.country.toLowerCase();r=r.filter(x=>x.countryname.toLowerCase()===c);if(!r.length)throw Error('No ERVISS variant data for "'+a.country+'".');}
   const tot=new Map<string,number>();for(const x of r)tot.set(x.yearweek,(tot.get(x.yearweek)||0)+nm(x.value));const wk=a.week||[...tot.entries()].filter(([,n])=>n>=30).map(([w])=>w).sort().pop()||[...tot.keys()].sort().pop();
   const m=new Map<string,number>();for(const x of r)if(x.yearweek===wk)m.set(x.variant,(m.get(x.variant)||0)+nm(x.value));const n=[...m.values()].reduce((p,q)=>p+q,0);
   return {source:'ECDC ERVISS SARS-CoV-2 variants (GISAID), '+(a.country||'all reporting countries')+', week '+wk+' ('+n+' sequences)',rows:[...m.entries()].sort((p,q)=>q[1]-p[1]).slice(0,a.count||15).map(([v,k],i)=>({rank:i+1,variant:v,sequences:k,sharePct:n?Math.round(1000*k/n)/10:null}))};}),
]};
})();
