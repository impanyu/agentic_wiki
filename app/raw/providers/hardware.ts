import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): SPEC CPU2017 published results. Every accepted result is listed on one page
// (www.spec.org/cpu2017/results/cpu2017.html, about 39 MB, four tables: FP rate, FP speed, INT rate, INT speed);
// /cgi-bin/ is disallowed by robots.txt so the search interface is not used. The processor is not a column: it is
// parsed from the system name ("ThinkSystem SR665 V3 (3.30 GHz, AMD EPYC 9575F)"), which works for 99.9% of rows.

const hwTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const specCpu:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://www.spec.org/cpu2017/results/cpu2017.html';
const SUITES:Record<string,string>={int_rate:'CINT2017_rate',fp_rate:'CFP2017_rate',int_speed:'CINT2017_speed',fp_speed:'CFP2017_speed'};
type Row={suite:string;sponsor:string;system:string;processor:string|null;cores:number|null;chips:number|null;threadsPerCore:number|null;copies:number|null;base:number|null;peak:number|null;energyBase:number|null;published:string|null;url:string|null};
const PAT=/((?:Intel(?:\(R\))? (?:Xeon|Core|Pentium|Celeron|Atom))[^,()]*?|AMD (?:EPYC|Ryzen|Opteron|Threadripper)[^,()]*?|Ampere[^,()]*?|NVIDIA Grace[^,()]*?|Hygon[^,()]*?|Kunpeng[^,()]*?|Phytium[^,()]*?|(?:Fujitsu |Oracle )?SPARC[^,()]*?|IBM POWER[^,()]*?|A64FX|Cobalt[^,()]*?|Graviton[^,()]*?|Axion[^,()]*?)(?=\s*(?:,|\)|\(|\d\.\d+ ?GHz|$))/;
const normCpu=(s:string)=>s.replace(/\((?:R|TM)\)/gi,'').replace(/\b\d+ ?-Core\b/i,'').replace(/\b(?:CPU|Processor)\b/gi,'').replace(/@.*$/,'').replace(/\s+/g,' ').trim();
const strip=(s:string)=>s.replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
const n=(s?:string)=>{if(s==null)return null;const v=Number(strip(s));return Number.isFinite(v)&&strip(s)!==''?v:null;};
let memo:{at:number;rows:Row[]}|null=null;
const load=async():Promise<Row[]>=>{if(memo&&Date.now()-memo.at<24*3600_000)return memo.rows;
 const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const path=await d.dumpFile(URL,{maxAgeHours:7*24,maxMB:200,key:'spec-cpu2017.html'});
 const html=await readFile(path,'utf8');const rows:Row[]=[];
 const parts=html.split(/<h2><a name="/).slice(1);
 for(const p of parts){const suite=Object.entries(SUITES).find(([,v])=>p.startsWith(v))?.[0];if(!suite)continue;
  for(const tr of p.split(/<tr[ >]/).slice(1)){const cell=(c:string)=>{const m=new RegExp('<td class="'+c+'">([\\s\\S]*?)</td>').exec(tr);return m?m[1]:undefined;};
   const hm=cell('hw_model');if(hm==null)continue;const sys=strip(hm.split(/<br/)[0]);const href=/href="([^"]+\.html)"/.exec(hm)?.[1];const pm=PAT.exec(sys);
   rows.push({suite,sponsor:strip(cell('test_sponsor')||''),system:sys,processor:pm?normCpu(pm[1]):null,cores:n(cell('hw_ncores')),chips:n(cell('hw_nchips')),threadsPerCore:n(cell('hw_nthreadspercore')),copies:n(cell('base_copies')),base:n(cell('basemean')),peak:n(cell('peakmean')),energyBase:n(cell('baseenergymean')),
    published:href?(/res(\d{4})(q\d)/.exec(href)||[]).slice(1).join('').toUpperCase()||null:null,url:href?'https://www.spec.org/cpu2017/results/'+href:null});}}
 if(rows.length<20000)throw Error('SPEC CPU2017 results page parsed to only '+rows.length+' rows.');
 memo={at:Date.now(),rows};return rows;};
const match=(r:Row,t?:string)=>{if(!t)return true;const q=t.toLowerCase();return (r.processor||'').toLowerCase().includes(q)||r.system.toLowerCase().includes(q)||r.sponsor.toLowerCase().includes(q);};
return {id:'spec_cpu',name:'SPEC CPU2017 benchmark results',description:'Every result published by the Standard Performance Evaluation Corporation for SPEC CPU2017, the industry benchmark of processor, memory and compiler performance: about 41,000 audited results for servers, workstations and PCs from all major vendors since 2017, in four suites (integer and floating point, rate = throughput and speed = single task).',tools:[
 hwTool('results','Published results ranked by score.',{suite:opt(oneOf(Object.keys(SUITES),'Suite (default int_rate).')),query:opt(str('Text in processor, system or sponsor (e.g. EPYC 9965, Dell, Xeon 6980P).',80)),chips:opt(int('Only systems with this many processor chips.',1,64)),by:opt(oneOf(['base','peak','perCore'],'Order by base score (default), peak, or base per core.')),count:opt(int('How many (default 50, up to 1000).',1,1000))},
  async(a)=>{const s=a.suite||'int_rate';let r=(await load()).filter(x=>x.suite===s&&x.base!=null&&match(x,a.query)&&(!a.chips||x.chips===a.chips));
   const k=(x:Row)=>a.by==='peak'?(x.peak??-1):a.by==='perCore'?(x.cores?x.base!/x.cores:-1):x.base!;r.sort((x,z)=>k(z)-k(x));
   return {source:'SPEC CPU2017 published results, '+SUITES[s],rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,processor:x.processor,system:x.system,sponsor:x.sponsor,chips:x.chips,cores:x.cores,threadsPerCore:x.threadsPerCore,base:x.base,peak:x.peak,basePerCore:x.cores?Math.round(1000*x.base!/x.cores)/1000:null,published:x.published,url:x.url}))};}),
 hwTool('processors','Processors ranked by their best published score per chip (rate suites) or best score (speed suites).',{suite:opt(oneOf(Object.keys(SUITES),'Suite (default int_rate).')),query:opt(str('Text in the processor name (e.g. EPYC, Xeon Platinum, Ryzen).',60)),since:opt(int('Only results published from this year.',2017,2100)),count:opt(int('How many (default 50, up to 700).',1,700))},
  async(a)=>{const s=a.suite||'int_rate';const rate=s.endsWith('rate');const m=new Map<string,{best:number;row:Row;n:number;sponsors:Set<string>}>();
   for(const x of await load()){if(x.suite!==s||!x.processor||x.base==null||!x.chips)continue;if(a.query&&!x.processor.toLowerCase().includes(a.query.toLowerCase()))continue;if(a.since&&(!x.published||Number(x.published.slice(0,4))<a.since))continue;
    const v=rate?x.base/x.chips:x.base;const o=m.get(x.processor)||{best:-1,row:x,n:0,sponsors:new Set<string>()};o.n++;o.sponsors.add(x.sponsor);if(v>o.best){o.best=v;o.row=x;}m.set(x.processor,o);}
   const e=[...m.entries()].sort((x,z)=>z[1].best-x[1].best).slice(0,a.count||50);
   return {source:'SPEC CPU2017 published results, '+SUITES[s]+(rate?' (best base score per chip)':' (best base score)'),rows:e.map(([p,o],i)=>({rank:i+1,processor:p,bestBase:Math.round(o.best*100)/100,coresPerChip:o.row.cores&&o.row.chips?Math.round(o.row.cores/o.row.chips):null,bestSystem:o.row.system,bestSponsor:o.row.sponsor,results:o.n,vendors:o.sponsors.size,bestPublished:o.row.published,url:o.row.url}))};}),
 hwTool('sponsors','Test sponsors (vendors) ranked by number of published results.',{suite:opt(oneOf(Object.keys(SUITES),'Suite (default all).'))},
  async(a)=>{const m=new Map<string,{n:number;best:number}>();for(const x of await load()){if(a.suite&&x.suite!==a.suite)continue;const o=m.get(x.sponsor)||{n:0,best:0};o.n++;m.set(x.sponsor,o);}
   const e=[...m.entries()].sort((x,z)=>z[1].n-x[1].n);return {source:'SPEC CPU2017 published results'+(a.suite?', '+SUITES[a.suite]:''),rows:e.map(([k,o],i)=>({rank:i+1,sponsor:k,results:o.n}))};}),
]};
})();

// Steam Hardware & Software Survey (studied 2026-12-03): public HTML pages store.steampowered.com/hwsurvey/ (13
// categories with every answer, latest month and change) and /hwsurvey/videocard/ (every GPU model, last five
// months). robots.txt does not disallow /hwsurvey/. Pages are fetched at most every 12 hours.
export const steamSurvey:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://store.steampowered.com/hwsurvey/';
const ent=(s:string)=>s.replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim();
const pct=(s?:string)=>s==null?null:Number(s.replace('%',''));
const page=async(http:any,path:string,platform?:string)=>String(await http.text(B+path+(platform?'?platform='+platform:''),{cacheMs:12*3600_000,timeoutMs:60_000})).replace(/<!--[\s\S]*?-->/g,'');
const month=(s:string)=>(/Survey: ([A-Za-z]+ \d{4})/.exec(s)||[])[1]||null;
const categories=(s:string)=>{const out:{category:string;item:string;percent:number|null;change:number|null}[]=[];let cat='';
 const re=/<div class="stats_col_left">([^<]+)<\/div>|<nobr>([\s\S]*?)<\/nobr><\/div>\s*<div class="stats_col_right data_row">([\d.]+)%<\/div>\s*<div class="stats_col_right2 data_row"><span[^>]*>([-+]?[\d.]+)%/g;let m;
 while((m=re.exec(s))){if(m[1]!=null){const c=ent(m[1]);if(c)cat=c;continue;}if(cat)out.push({category:cat,item:ent(m[2]),percent:pct(m[3]),change:pct(m[4])});}
 return out;};
const gpus=(s:string,section='ALL VIDEO CARDS')=>{const i=s.indexOf('>'+section+'<');if(i<0)return {months:[] as string[],rows:[] as any[]};const j=s.indexOf('col_header">',i+section.length+20);const nxt=s.slice(j).search(/substats_col_left col_header">/);const blk=s.slice(i,nxt<0?undefined:j+nxt);
 const months=[...blk.matchAll(/col_header">(?:<strong>)?([A-Z]{3})(?:<\/strong>)?</g)].map(m=>m[1]);
 const rows=[...blk.matchAll(/<div class="substats_row[^"]*">([\s\S]*?)<br clear="left" \/>/g)].map(m=>{const r=m[1];const name=ent((/<span>([\s\S]*?)<\/span><\/div><\/div>/.exec(r)||/substats_col_left">([\s\S]*?)<\/div>/.exec(r)||[])[1]||'');
  const vals=[...r.matchAll(/substats_col_month(?:_last_pct)?">(?:<strong>)?([-\d.]+)%/g)].map(x=>Number(x[1]));const ch=/substats_col_month_last_chg">\s*<span[^>]*>([-+]?[\d.]+)%/.exec(r);const vendor=(/hws_([a-z]+)\.png/.exec(r)||[])[1]||null;
  return {name,vendor,vals,change:ch?Number(ch[1]):null};}).filter(x=>x.name&&x.vals.length);
 return {months,rows};};
const PLAT=['combined','pc','mac','linux'];
const CHARTS=['PC Video card usage by mfg','DX10/11/12 Systems','PC Processor usage by manufacturer','PC Number of CPUs per computer','Mac Hardware ownership','VR Headsets'];
const chart=(s:string,name:string)=>{const i=s.indexOf('graph_title">'+name+'<');if(i<0)return null;const blk=s.slice(i,i+200_000);const range=(/chartRange">([^<]+)</.exec(blk)||[])[1]||'';const m=/series = (\[[\s\S]*?\]);\s*ChartPlot/.exec(blk);if(!m)return null;
 return {range,series:(JSON.parse(m[1]) as any[]).map(x=>({label:String(x.label),values:(x.data as any[]).map(d=>Number(d[1]))}))};};
return {id:'steam_hwsurvey',name:'Steam Hardware & Software Survey',description:'Valve\'s monthly survey of the hardware and software on computers running Steam (tens of millions of gamers): share of every graphics card model, operating system, RAM size, display resolution, CPU count and speed, VRAM, language and VR headset, with the change from the previous month.',tools:[
 hwTool('gpus','Graphics card models ranked by share of Steam computers, with the last five months.',{section:opt(oneOf(['all','directx12','directx11'],'Which list (default all video cards).')),query:opt(str('Text in the card name (e.g. RTX 50, Radeon, Laptop).',60)),count:opt(int('How many (default 100).',1,500))},
  async(a,{http})=>{const s=await page(http,'videocard/');const sec=a.section==='directx12'?'DIRECTX 12 GPUS':a.section==='directx11'?'DIRECTX 11 GPUS':'ALL VIDEO CARDS';const g=gpus(s,sec);let r=g.rows;if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>x.name.toLowerCase().includes(t));}
   const last=g.months[g.months.length-1]||'latest';
   return {source:'Steam Hardware & Software Survey '+(month(s)||'')+', '+sec.toLowerCase()+' (months '+g.months.join(', ')+')',rows:r.slice(0,a.count||100).map((x,i)=>({rank:i+1,gpu:x.name,vendor:x.vendor,share:x.vals[x.vals.length-1],change:x.change,shareMonthsAgo4:x.vals.length>=5?x.vals[0]:null,latestMonth:last}))};}),
 hwTool('category','All answers in one survey category ranked by share (e.g. OS Version, System RAM, Primary Display Resolution, VRAM, Language, VR Headsets).',{category:opt(str('Category name (default lists the categories).',60)),platform:opt(oneOf(PLAT,'Platform (default combined).'))},
  async(a,{http})=>{const s=await page(http,'',a.platform);const all=categories(s);const m=month(s);
   if(!a.category){const c=new Map<string,number>();for(const x of all)c.set(x.category,(c.get(x.category)||0)+1);return {source:'Steam Hardware & Software Survey '+(m||''),rows:[...c.entries()].map(([k,v])=>({category:k,answers:v}))};}
   const t=a.category.toLowerCase();const cat=[...new Set(all.map(x=>x.category))].find(c=>c.toLowerCase()===t)||[...new Set(all.map(x=>x.category))].find(c=>c.toLowerCase().includes(t));if(!cat)throw Error('No survey category matches '+a.category);
   const r=all.filter(x=>x.category===cat).sort((x,z)=>(z.percent??0)-(x.percent??0));
   return {source:'Steam Hardware & Software Survey '+(m||'')+', '+cat+(a.platform?' ('+a.platform+')':''),rows:r.map((x,i)=>({rank:i+1,item:x.item,share:x.percent,change:x.change}))};}),
 hwTool('trends','Monthly share over the last 18 months for one survey chart: VR headsets, GPU and CPU makers, CPU count, DirectX level or Mac models.',{chart:opt(oneOf(CHARTS,'Chart (default VR Headsets).'))},
  async(a,{http})=>{const s=await page(http,'');const name=a.chart||'VR Headsets';const c=chart(s,name);if(!c)throw Error('Chart '+name+' not found on the survey page.');
   const rows=c.series.map(x=>{const v=x.values;return {item:x.label,share:v[v.length-1]??null,previousMonth:v.length>1?v[v.length-2]:null,yearAgo:v.length>12?v[v.length-13]:null,peak:Math.max(...v),months:v.length};}).sort((x,z)=>(z.share??0)-(x.share??0));
   return {source:'Steam Hardware & Software Survey, '+name+' ('+c.range+')',rows:rows.map((x,i)=>({rank:i+1,...x}))};}),
]};
})();
