import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Scholarly publishing: retractions and open-access journals. Specs: app/raw/sources/scholarly.ts.

const scTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// Retraction Watch database (studied 2026-12-03): api.labs.crossref.org/data/retractionwatch, the full CSV (about
// 74,000 notices, 68 MB) that Crossref publishes since acquiring the database in 2023; openly available with credit to
// Retraction Watch and Crossref. Read at most weekly and kept as compact rows in memory.
export const retractionWatch:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
type R={title:string;journal:string;publisher:string;countries:string[];reasons:string[];subjects:string[];nature:string;type:string;retracted:string|null;published:string|null;doi:string;retractionDoi:string;institution:string;authors:string};
let memo:{at:number;rows:R[]}|null=null;
const dt=(s:string)=>{const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s||'');return m?m[3]+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0'):null;};
const split=(s:string)=>String(s||'').split(';').map(x=>x.trim().replace(/^\+/,'')).filter(Boolean);
const load=async():Promise<R[]>=>{if(memo&&Date.now()-memo.at<24*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const {csvRows}=await import('@/app/raw/formats');
 const path=await d.dumpFile('https://api.labs.crossref.org/data/retractionwatch',{maxAgeHours:168,maxMB:400,key:'retractionwatch.csv'});
 const rows=csvRows(await readFile(path,'utf8')).map(x=>({title:x.Title,journal:x.Journal,publisher:x.Publisher,countries:[...new Set(split(x.Country))],reasons:split(x.Reason),subjects:split(x.Subject),nature:x.RetractionNature,type:x.ArticleType,retracted:dt(x.RetractionDate),published:dt(x.OriginalPaperDate),doi:x.OriginalPaperDOI,retractionDoi:x.RetractionDOI,institution:split(x.Institution)[0]||'',authors:x.Author}));
 if(rows.length<50000)throw Error('Retraction Watch file parsed to only '+rows.length+' notices.');memo={at:Date.now(),rows};return rows;};
const filt=(r:R[],a:any)=>{let x=r.filter(n=>n.nature===(a.nature||'Retraction'));if(a.since)x=x.filter(n=>(n.retracted||'')>=String(a.since));if(a.until)x=x.filter(n=>n.retracted&&n.retracted.slice(0,4)<=String(a.until));if(a.country){const c=a.country.toLowerCase();x=x.filter(n=>n.countries.some(k=>k.toLowerCase()===c));}if(a.publisher){const p=a.publisher.toLowerCase();x=x.filter(n=>n.publisher.toLowerCase().includes(p));}return x;};
const NAT=['Retraction','Expression of concern','Correction','Reinstatement'];
const common={nature:opt(oneOf(NAT,'Notice kind (default Retraction).')),since:opt(int('Retracted in or after this year.',1900,2100)),until:opt(int('Retracted in or before this year.',1900,2100)),country:opt(str('Author country (e.g. China, United States, India).',40)),publisher:opt(str('Publisher text (e.g. Elsevier, Hindawi, IEEE).',60))};
const rank=(m:Map<string,number>,label:string,count?:number)=>[...m.entries()].sort((p,q)=>q[1]-p[1]).slice(0,count||50).map(([k,n],i)=>({rank:i+1,[label]:k,notices:n}));
return {id:'retraction_watch',name:'Retraction Watch database',description:'The Retraction Watch database, published openly by Crossref: about 74,000 retractions, expressions of concern and corrections of scholarly papers since the 1920s, with journal, publisher, author countries, institution, subject, reasons (misconduct, paper mills, fake peer review, errors...), and original and retraction dates and DOIs.',tools:[
 scTool('rank','Countries, publishers, journals, reasons or subjects ranked by number of notices.',{by:oneOf(['country','publisher','journal','reason','subject'],'What to rank.'),...common,count:opt(int('How many (default 50).',1,1000))},
  async(a)=>{const m=new Map<string,number>();for(const n of filt(await load(),a)){const keys=a.by==='country'?n.countries:a.by==='reason'?n.reasons:a.by==='subject'?n.subjects:[a.by==='journal'?n.journal:n.publisher];for(const k of keys)if(k)m.set(k,(m.get(k)||0)+1);}
   return {source:'Retraction Watch database (Crossref), '+(a.nature||'Retraction').toLowerCase()+' notices by '+a.by,rows:rank(m,a.by,a.count)};}),
 scTool('by_year','Notices per year of retraction, with the share for paper-mill, fake peer review and misconduct reasons.',{...common},
  async(a)=>{const m=new Map<string,{n:number;pm:number;pr:number;mis:number}>();for(const n of filt(await load(),a)){if(!n.retracted)continue;const y=n.retracted.slice(0,4);const o=m.get(y)||{n:0,pm:0,pr:0,mis:0};o.n++;const r=n.reasons.join('|');if(/Paper Mill/i.test(r))o.pm++;if(/Peer Review/i.test(r))o.pr++;if(/Misconduct|Falsification|Fabrication|Plagiarism/i.test(r))o.mis++;m.set(y,o);}
   return {source:'Retraction Watch database (Crossref)',rows:[...m.entries()].sort((p,q)=>p[0].localeCompare(q[0])).map(([y,o])=>({year:Number(y),notices:o.n,paperMill:o.pm,peerReviewIssues:o.pr,misconductOrPlagiarism:o.mis}))};}),
 scTool('notices','Individual notices, newest first, matching title, journal, author or institution text.',{query:opt(str('Text in title, journal, authors or institution.',100)),...common,count:opt(int('How many (default 50).',1,1000))},
  async(a)=>{let r=filt(await load(),a);if(a.query){const t=a.query.toLowerCase();r=r.filter(n=>(n.title+' '+n.journal+' '+n.authors+' '+n.institution).toLowerCase().includes(t));}r=[...r].sort((x,z)=>String(z.retracted).localeCompare(String(x.retracted)));
   return {source:'Retraction Watch database (Crossref)',rows:r.slice(0,a.count||50).map(n=>({retracted:n.retracted,title:n.title,journal:n.journal,publisher:n.publisher,countries:n.countries.join(', '),institution:n.institution||null,reasons:n.reasons.join('; '),published:n.published,doi:n.doi?'https://doi.org/'+n.doi:null,retractionNotice:n.retractionDoi&&n.retractionDoi!=='unavailable'?'https://doi.org/'+n.retractionDoi:null}))};}),
]};
})();

// Directory of Open Access Journals (studied 2026-12-03): doaj.org/csv, the daily CSV of every listed journal (about
// 23,700, 26 MB). Journal metadata CC0; robots.txt allows /csv (only /search and account pages are disallowed). Read
// at most daily.
export const doaj:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
let memo:{at:number;rows:any[]}|null=null;
const usd=(s:string)=>{const m=/(\d[\d,.]*)\s*USD/.exec(s||'');return m?Number(m[1].replace(/,/g,'')):null;};
const load=async()=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const {csvRows}=await import('@/app/raw/formats');
 const path=await d.dumpFile('https://doaj.org/csv',{maxAgeHours:24,maxMB:200,key:'doaj-journals.csv'});
 const rows=csvRows(await readFile(path,'utf8')).map(x=>({journal:x['Journal title'],publisher:x.Publisher,country:x['Country of publisher'],subjects:x.Subjects,languages:x['Languages in which the journal accepts manuscripts'],license:x['Journal license'],apc:x.APC==='Yes'?'yes':'no',apcAmount:x['APC amount']||null,apcUSD:usd(x['APC amount']),weeksToPublication:Number(x['Average number of weeks between article submission and publication'])||null,review:x['Review process'],articles:Number(x['Number of Article Records'])||0,openSince:Number(x['When did the journal start to publish all content using an open license?'])||null,added:String(x['Added on Date']||'').slice(0,10)||null,issn:x['Journal EISSN (online version)']||x['Journal ISSN (print version)']||null,url:x['URL in DOAJ']||x['Journal URL']}));
 if(rows.length<15000)throw Error('DOAJ CSV parsed to only '+rows.length+' journals.');memo={at:Date.now(),rows};return rows;};
const med=(v:number[])=>{if(!v.length)return null;const s=[...v].sort((a,b)=>a-b);return s[Math.floor(s.length/2)];};
return {id:'doaj',name:'Directory of Open Access Journals',description:'The Directory of Open Access Journals (DOAJ): about 23,700 vetted open-access journals with publisher, country, subjects, languages, licence, article processing charge (APC) and its amount, peer-review type, weeks from submission to publication, articles indexed and date added.',tools:[
 scTool('journals','Journals ranked by articles indexed, APC, speed or newest, with filters.',{country:opt(str('Publisher country (e.g. Indonesia, United Kingdom, Brazil).',40)),subject:opt(str('Subject text (e.g. Medicine, Agriculture, Computer science).',60)),apc:opt(oneOf(['yes','no'],'Charges an APC or not.')),query:opt(str('Title or publisher text.',60)),order:opt(oneOf(['articles','apc','fastest','newest'],'Order (default articles).')),count:opt(int('How many (default 50).',1,2000))},
  async(a)=>{let r=await load();if(a.country){const c=a.country.toLowerCase();r=r.filter((x:any)=>x.country.toLowerCase().startsWith(c));}if(a.subject){const t=a.subject.toLowerCase();r=r.filter((x:any)=>x.subjects.toLowerCase().includes(t));}if(a.apc)r=r.filter((x:any)=>x.apc===a.apc);if(a.query){const t=a.query.toLowerCase();r=r.filter((x:any)=>(x.journal+' '+x.publisher).toLowerCase().includes(t));}
   const o=a.order||'articles';if(o==='apc')r=r.filter((x:any)=>x.apcUSD!=null);if(o==='fastest')r=r.filter((x:any)=>x.weeksToPublication);r=[...r].sort((x:any,z:any)=>o==='apc'?z.apcUSD-x.apcUSD:o==='fastest'?x.weeksToPublication-z.weeksToPublication:o==='newest'?String(z.added).localeCompare(String(x.added)):z.articles-x.articles);
   return {source:'Directory of Open Access Journals',rows:r.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...x}))};}),
 scTool('countries','Publisher countries ranked by journals, with the share charging APCs and the median USD APC.',{count:opt(int('How many (default 50).',1,300))},
  async(a)=>{const m=new Map<string,any[]>();for(const x of await load())m.set(x.country,[...(m.get(x.country)||[]),x]);
   return {source:'Directory of Open Access Journals',rows:[...m.entries()].sort((p,q)=>q[1].length-p[1].length).slice(0,a.count||50).map(([c,v],i)=>({rank:i+1,country:c,journals:v.length,withApcPercent:Math.round(1000*v.filter((x:any)=>x.apc==='yes').length/v.length)/10,medianApcUSD:med(v.map((x:any)=>x.apcUSD).filter((n:any)=>n!=null)),articles:v.reduce((s:number,x:any)=>s+x.articles,0)}))};}),
 scTool('publishers','Publishers ranked by journals in DOAJ.',{count:opt(int('How many (default 50).',1,1000))},
  async(a)=>{const m=new Map<string,{n:number;art:number;c:string;apc:number}>();for(const x of await load()){const o=m.get(x.publisher)||{n:0,art:0,c:x.country,apc:0};o.n++;o.art+=x.articles;if(x.apc==='yes')o.apc++;m.set(x.publisher,o);}
   return {source:'Directory of Open Access Journals',rows:[...m.entries()].sort((p,q)=>q[1].n-p[1].n).slice(0,a.count||50).map(([p,o],i)=>({rank:i+1,publisher:p,country:o.c,journals:o.n,withApc:o.apc,articles:o.art}))};}),
]};
})();
