import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Crypto finance and software security, studied 2026-12-02 (open APIs and feeds; live calls): DefiLlama, NVD (NIST),
// CISA Known Exploited Vulnerabilities. Helpers scoped inside each.

export const defillama:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'defillama',name:'DefiLlama',description:'Open dashboard of decentralised finance: total value locked (TVL) of 9,000+ protocols and every chain, protocol fees and revenue, DEX volumes, stablecoin supply.',tools:[
 tool('protocols','Protocols ranked by TVL, optionally of a category or chain.',{category:opt(str('Category as DefiLlama writes it (Lending, Dexs, Liquid Staking, CEX, Bridge, Yield, RWA…).',60)),chain:opt(str('Only protocols on this chain (Ethereum, Solana…).',60)),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async(a,{http})=>{const r=await http.json('https://api.llama.fi/protocols',{cacheMs:6*3600_000,timeoutMs:90_000}) as any[];
   const rows=(r||[]).filter(p=>(!a.category||String(p.category).toLowerCase()===a.category.toLowerCase())&&(!a.chain||(p.chains||[]).some((c:string)=>c.toLowerCase()===a.chain.toLowerCase())))
    .map(p=>({name:p.name,slug:p.slug,category:p.category,tvlUsd:a.chain?(p.chainTvls?.[Object.keys(p.chainTvls||{}).find(k=>k.toLowerCase()===a.chain.toLowerCase())||'']??null):p.tvl,change1dPct:p.change_1d??null,change7dPct:p.change_7d??null,chains:(p.chains||[]).length,symbol:p.symbol&&p.symbol!=='-'?p.symbol:null,listed:p.listedAt?new Date(p.listedAt*1000).toISOString().slice(0,10):null,url:p.url||null,twitter:p.twitter||null}))
    .filter(p=>typeof p.tvlUsd==='number').sort((p,q)=>Number(q.tvlUsd)-Number(p.tvlUsd));
   return {source:'DefiLlama',rows:rows.slice(0,a.count||100)};}),
 tool('chains','Every chain ranked by TVL.',{},
  async(_a,{http})=>{const r=await http.json('https://api.llama.fi/v2/chains',{cacheMs:6*3600_000}) as any[];
   return {source:'DefiLlama',rows:(r||[]).map(c=>({chain:c.name,tvlUsd:c.tvl,token:c.tokenSymbol||null,chainId:c.chainId??null,coingecko:c.gecko_id||null})).sort((p,q)=>q.tvlUsd-p.tvlUsd)};}),
 tool('revenue','Protocols ranked by fees, revenue or DEX volume over 24 hours, 7 or 30 days or a year.',{of:oneOf(['fees','revenue','dexs'],'Fees paid by users, revenue kept by the protocol, or DEX trading volume.'),period:opt(oneOf(['24h','7d','30d','1y'],'Period (default 30d).')),count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async(a,{http})=>{const url='https://api.llama.fi/overview/'+(a.of==='dexs'?'dexs':'fees')+'?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true'+(a.of==='revenue'?'&dataType=dailyRevenue':'');
   const r=await http.json(url,{cacheMs:6*3600_000,timeoutMs:90_000}) as any;const k='total'+(a.period||'30d');
   const rows=(r.protocols||[]).filter((p:any)=>typeof p[k]==='number').map((p:any)=>({name:p.displayName||p.name,slug:p.slug,category:p.category,valueUsd:p[k],period:a.period||'30d',chains:(p.chains||[]).join(', ')})).sort((p:any,q:any)=>q.valueUsd-p.valueUsd);
   return {source:'DefiLlama '+a.of,rows:rows.slice(0,a.count||100)};}),
 tool('stablecoins','Stablecoins ranked by circulating supply.',{},
  async(_a,{http})=>{const r=await http.json('https://stablecoins.llama.fi/stablecoins',{cacheMs:6*3600_000}) as any;
   const v=(o:any)=>o?Object.values(o).reduce((s:number,x)=>s+Number(x||0),0) as number:null;
   return {source:'DefiLlama stablecoins',rows:(r.peggedAssets||[]).map((s:any)=>({name:s.name,symbol:s.symbol,peg:s.pegType,mechanism:s.pegMechanism,circulating:v(s.circulating),circulatingMonthAgo:v(s.circulatingPrevMonth),chains:(s.chains||[]).length,price:s.price??null})).sort((p:any,q:any)=>Number(q.circulating)-Number(p.circulating))};}),
]};
})();

export const nvd:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'nvd',name:'NVD (National Vulnerability Database)',description:'NIST\'s National Vulnerability Database: every published CVE (300,000+) with description, CVSS severity and score, weakness (CWE) and dates.',tools:[
 tool('cves','CVEs by keyword, severity and publication window (at most 120 days), or one CVE id.',{keyword:opt(str('Words in the description (e.g. "openssl").',100)),cve:opt(str('A CVE id.',20,/^CVE-\d{4}-\d{4,}$/)),severity:opt(oneOf(['LOW','MEDIUM','HIGH','CRITICAL'],'CVSS v3 severity.')),from:opt(str('Published from YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/)),to:opt(str('Published until YYYY-MM-DD (within 120 days of from).',10,/^\d{4}-\d{2}-\d{2}$/)),count:opt(int('How many (default 200, up to 2000).',1,2000))},
  async(a,{http})=>{const p=new URLSearchParams({resultsPerPage:String(a.count||200)});if(a.keyword)p.set('keywordSearch',a.keyword);if(a.cve)p.set('cveId',a.cve);if(a.severity)p.set('cvssV3Severity',a.severity);
   if(a.from||a.to){const from=a.from||new Date(Date.parse(a.to)-119*864e5).toISOString().slice(0,10);const to=a.to||new Date(Math.min(Date.now(),Date.parse(from)+119*864e5)).toISOString().slice(0,10);p.set('pubStartDate',from+'T00:00:00.000');p.set('pubEndDate',to+'T23:59:59.999');}
   const r=await http.json('https://services.nvd.nist.gov/rest/json/cves/2.0?'+p,{cacheMs:24*3600_000,timeoutMs:90_000}) as any;
   return {total:r.totalResults,source:'NVD',rows:(r.vulnerabilities||[]).map((v:any)=>{const c=v.cve;const m=c.metrics?.cvssMetricV31?.[0]||c.metrics?.cvssMetricV30?.[0]||c.metrics?.cvssMetricV40?.[0];
    return {cve:c.id,published:String(c.published).slice(0,10),status:c.vulnStatus,severity:m?.cvssData?.baseSeverity||null,score:m?.cvssData?.baseScore??null,cwe:(c.weaknesses||[]).flatMap((w:any)=>w.description.map((d:any)=>d.value)).filter((x:string)=>x.startsWith('CWE')).join(',')||null,description:(c.descriptions||[]).find((d:any)=>d.lang==='en')?.value?.slice(0,500)||null,knownExploited:!!c.cisaExploitAdd};})};}),
]};
})();

export const cisaKev:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const load=async(http:any)=>(await http.json('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json',{cacheMs:12*3600_000,timeoutMs:60_000}) as any).vulnerabilities||[];
return {id:'cisa_kev',name:'CISA Known Exploited Vulnerabilities',description:'The US Cybersecurity and Infrastructure Security Agency\'s catalogue of vulnerabilities exploited in the wild (~1,400), with vendor, product, date added and ransomware use.',tools:[
 tool('vulnerabilities','Catalogue entries, newest first, optionally of a vendor or added since a date.',{vendor:opt(str('Vendor contains (Microsoft, Apple…).',60)),since:opt(str('Added since YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/)),count:opt(int('How many (default 200, up to 5000).',1,5000))},
  async(a,{http})=>{const rows=(await load(http)).filter((v:any)=>(!a.vendor||v.vendorProject.toLowerCase().includes(a.vendor.toLowerCase()))&&(!a.since||v.dateAdded>=a.since))
   .sort((p:any,q:any)=>q.dateAdded.localeCompare(p.dateAdded)).slice(0,a.count||200)
   .map((v:any)=>({cve:v.cveID,vendor:v.vendorProject,product:v.product,name:v.vulnerabilityName,added:v.dateAdded,due:v.dueDate,ransomware:v.knownRansomwareCampaignUse==='Known',cwes:(v.cwes||[]).join(',')||null}));
   return {source:'CISA KEV',rows};}),
 tool('vendors','Vendors (or products) ranked by how many of their vulnerabilities are known to be exploited.',{by:opt(A.oneOf(['vendor','product'],'Count by (default vendor).'))},
  async(a,{http})=>{const n=new Map<string,{n:number;r:number;last:string}>();for(const v of await load(http)){const k=a.by==='product'?v.vendorProject+' '+v.product:v.vendorProject;const e=n.get(k)||{n:0,r:0,last:''};e.n++;if(v.knownRansomwareCampaignUse==='Known')e.r++;if(v.dateAdded>e.last)e.last=v.dateAdded;n.set(k,e);}
   return {source:'CISA KEV',rows:[...n].sort((p,q)=>q[1].n-p[1].n).map(([k,e])=>({[a.by||'vendor']:k,exploited:e.n,usedByRansomware:e.r,lastAdded:e.last}))};}),
]};
})();

export const sipri:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const SHEETS:Record<string,{sheet:RegExp;unit:string}>={constant_usd:{sheet:/^Constant/,unit:'USD millions, constant prices of the base year'},current_usd:{sheet:/^Current US/,unit:'USD millions, current prices'},share_gdp:{sheet:/^Share of GDP/,unit:'% of GDP'},per_capita:{sheet:/^Per capita/,unit:'current USD per person'},share_govt:{sheet:/^Share of Govt/,unit:'% of general government spending'}};
// The workbook's name changes with each release: read the link from the database page.
const load=async(measure:string)=>{const d=await import('@/app/raw/dump');
 const page=await fetch('https://www.sipri.org/databases/milex',{headers:{'User-Agent':'rankwiki-bot/1.0 (+https://rankwiki.aisoup.net)'},signal:AbortSignal.timeout(60_000)}).then(r=>r.ok?r.text():'').catch(()=>'');
 const href=page.match(/(?:https?:)?\/\/www\.sipri\.org\/sites\/default\/files\/SIPRI-Milex-data-[^"]+\.xlsx/)?.[0];
 const path=await d.dumpFile(href?'https:'+href.replace(/^https?:/,''):'https://www.sipri.org/sites/default/files/SIPRI-Milex-data-1949-2025_v1.2.xlsx',{maxAgeHours:30*24,maxMB:20,key:'sipri-milex.xlsx'});
 const ExcelJS=(await import('exceljs')).default;const wb=new ExcelJS.Workbook();await wb.xlsx.readFile(path);
 const ws=wb.worksheets.find(w=>SHEETS[measure].sheet.test(w.name));if(!ws)throw Error('SIPRI workbook has no sheet for '+measure);
 const v=(c:any)=>c&&typeof c==='object'?(c.result??c.text??c.richText?.map((t:any)=>t.text).join('')??null):c;
 let years:number[]=[];let yearCol=0;const out:{country:string;year:number;value:number}[]=[];
 ws.eachRow({includeEmpty:false},r=>{const cells=(r.values as unknown[]).slice(1).map(v);
  if(!years.length){if(cells[0]==='Country'){yearCol=cells.findIndex(c=>typeof c==='number'&&c>1900);years=cells.slice(yearCol) as number[];}return;}
  const country=String(cells[0]??'').trim();if(!country)return;
  // Shares are stored as fractions (0.034 = 3.4%).
  const k=/^share/.test(measure)?100:1;years.forEach((y,i)=>{const x=cells[yearCol+i];if(typeof x==='number'&&Number.isFinite(x))out.push({country,year:y,value:Math.round(x*k*1000)/1000});});});
 const title=String(v(ws.getRow(1).getCell(1).value)||'').replace(/\s+©.*$/,'').trim();const base=title.match(/constant \((\d{4})\)/)?.[1];
 return {rows:out,title,unit:base?SHEETS[measure].unit.replace('the base year',base):SHEETS[measure].unit};};
const measure=oneOf(Object.keys(SHEETS),'constant_usd (USD m at constant prices, for trends), current_usd (USD m, that year\'s prices), share_gdp (% of GDP), per_capita (USD per person), share_govt (% of government spending).');
return {id:'sipri',name:'SIPRI Military Expenditure Database',description:'The Stockholm International Peace Research Institute\'s military spending of 170+ countries since 1949, in US dollars (current and constant), per person, and as a share of GDP and of government spending.',tools:[
 tool('ranking','Every country\'s military spending for a year, highest first.',{measure,year:int('Year.',1949,2100)},
  async a=>{const t=await load(a.measure);const rows=t.rows.filter(r=>r.year===a.year).sort((p,q)=>q.value-p.value);
   if(!rows.length)throw Error('No SIPRI figures for '+a.year+' (latest: '+Math.max(...t.rows.map(r=>r.year))+').');
   return {source:t.title,unit:t.unit,rows:rows.map((r,i)=>({rank:i+1,country:r.country,year:r.year,value:r.value,unit:t.unit}))};}),
 tool('series','A country\'s military spending over the years.',{measure,country:str('Country as SIPRI names it (e.g. "United States of America", "China", "UK").',80),from:opt(int('From year.',1949,2100))},
  async a=>{const t=await load(a.measure);const c=a.country.toLowerCase();
   const rows=t.rows.filter(r=>r.country.toLowerCase().replace(/[†‡§¶‖\d\s]+$/,'')===c||r.country.toLowerCase().startsWith(c)).filter(r=>!a.from||r.year>=a.from);
   return {source:t.title,unit:t.unit,rows:rows.map(r=>({country:r.country,year:r.year,value:r.value,unit:t.unit}))};}),
]};
})();

export const bankOfCanada:ProviderDef=(()=>{
const {str,opt,int}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://www.bankofcanada.ca/valet/';
const match=(q:string|undefined,...t:string[])=>{const w=(q||'').toLowerCase().split(/\s+/).filter(Boolean);const s=t.join(' ').toLowerCase();return w.every(x=>s.includes(x));};
const obs=(r:any)=>{const det=r.seriesDetail||{};const rows:any[]=[];for(const o of r.observations||[]){const d=o.d;for(const [k,v] of Object.entries(o)){if(k==='d')continue;const x=Number((v as any)?.v);rows.push({series:k,label:det[k]?.label||k,date:d,value:Number.isFinite(x)?x:null,unit:det[k]?.metadata?.unit||null});}}return rows;};
return {id:'bank_of_canada',name:'Bank of Canada Valet',description:'The Bank of Canada\'s open data API: 16,000+ series — exchange rates, policy and market interest rates, bond yields, commodity price index, money and credit, banking and survey data.',tools:[
 tool('series','Series whose label or description contains the words.',{query:str('Words, e.g. "exchange rate euro", "5 year bond yield", "commodity price index".',120),count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async(a,{http})=>{const r=await http.json(API+'lists/series/json',{cacheMs:24*3600_000,timeoutMs:90_000}) as any;const rows=Object.entries(r.series||{}).filter(([k,v]:any)=>match(a.query,k,v.label,v.description)).map(([k,v]:any)=>({series:k,label:v.label,description:v.description}));
   return {source:'Bank of Canada Valet',total:rows.length,rows:rows.slice(0,a.count||100)};}),
 tool('groups','Series groups (tables) whose label contains the words.',{query:opt(str('Words.',120))},
  async(a,{http})=>{const r=await http.json(API+'lists/groups/json',{cacheMs:24*3600_000}) as any;return {source:'Bank of Canada Valet',rows:Object.entries(r.groups||{}).filter(([k,v]:any)=>match(a.query,k,v.label,v.description)).map(([k,v]:any)=>({group:k,label:v.label,description:v.description}))};}),
 tool('observations','Observations of named series, or of every series in a group, between dates.',{series:opt(A.list('Series ids (e.g. "FXUSDCAD", "V39079").',30,40)),group:opt(str('Group id instead of series (e.g. "FX_RATES_DAILY").',60,/^[A-Za-z0-9_.]+$/)),from:opt(str('Start date YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/)),to:opt(str('End date YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/)),recent:opt(int('Only the latest n observations instead of dates.',1,10000))},
  async(a,{http})=>{if(!a.series?.length&&!a.group)throw Error('Give series or a group.');const p=new URLSearchParams();if(a.recent)p.set('recent',String(a.recent));else{if(a.from)p.set('start_date',a.from);if(a.to)p.set('end_date',a.to);}
   const path=a.group?'observations/group/'+encodeURIComponent(a.group)+'/json':'observations/'+a.series.map(encodeURIComponent).join(',')+'/json';
   const r=await http.json(API+path+'?'+p,{cacheMs:6*3600_000,timeoutMs:90_000}) as any;return {source:'Bank of Canada Valet',rows:obs(r)};}),
]};
})();

export const irsSoi:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const URL=(y:number,kind:'cy'|'zp')=>'https://www.irs.gov/pub/irs-soi/'+String(y).slice(2)+(kind==='cy'?'incyallnoagi':'zpallnoagi')+'.csv';
const cache=new Map<string,{at:number;rows:any[]}>();
const load=async(y:number,kind:'cy'|'zp')=>{const k=y+kind;const c=cache.get(k);if(c&&Date.now()-c.at<6*3600_000)return c.rows;const d=await import('@/app/raw/dump');
 let path:string;try{path=await d.dumpFile(URL(y,kind),{maxAgeHours:30*24,maxMB:200,key:'irs-soi-'+k+'.csv'});}catch{throw Error('IRS SOI has no '+(kind==='cy'?'county':'ZIP code')+' file for tax year '+y+' (published about two years after the year).');}
 const rows:any[]=[];for await(const r0 of d.records(path)){const r:any={};for(const key in r0)r[key.toUpperCase()]=r0[key];const n=(x:string)=>Number(r[x])||0;const N1=n('N1');
  rows.push({state:r.STATE,stateFips:r.STATEFIPS,code:kind==='cy'?r.COUNTYFIPS:r.ZIPCODE,name:kind==='cy'?r.COUNTYNAME:null,returns:N1,people:n('N2'),totalAgi:n('A00100')*1000,avgAgi:N1?Math.round(n('A00100')*1000/N1):null,avgWages:n('N00200')?Math.round(n('A00200')*1000/n('N00200')):null,avgCapitalGains:N1?Math.round(n('A01000')*1000/N1):null,avgDividends:N1?Math.round(n('A00600')*1000/N1):null,avgTax:N1?Math.round(n('A10300')*1000/N1):null,eitcShare:N1?Math.round(n('N59660')/N1*1000)/10:null,elderlyShare:N1?Math.round(n('ELDERLY')/N1*1000)/10:null});}
 cache.set(k,{at:Date.now(),rows});return rows;};
const BY=['avgAgi','totalAgi','returns','avgWages','avgCapitalGains','avgDividends','avgTax','eitcShare'];
const F={year:int('Tax year (2011 or later; about two years behind).',2011,2100),by:oneOf(BY,'Rank by (averages are per tax return).'),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),order:opt(oneOf(['high','low'],'Highest (default) or lowest first.')),count:opt(int('How many (default 100, up to 40000).',1,40000))};
const rank=(rows:any[],a:any)=>rows.filter(r=>r[a.by]!=null).sort((p,q)=>a.order==='low'?p[a.by]-q[a.by]:q[a.by]-p[a.by]).slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}));
return {id:'irs_soi',name:'IRS Statistics of Income (income by county and ZIP code)',description:'The IRS\'s individual income tax statistics by state, county and ZIP code: returns, adjusted gross income, wages, capital gains, dividends, tax and earned-income credit — from every individual tax return filed.',tools:[
 tool('states','States ranked by an income measure.',{year:F.year,by:F.by,order:F.order},
  async a=>({source:'IRS SOI county data, tax year '+a.year,rows:rank((await load(a.year,'cy')).filter(r=>r.code==='000'||r.code==='0').map(r=>({...r,name:r.name||r.state})),{...a,count:60})})),
 tool('counties','Counties ranked by an income measure, optionally within a state.',{...F,minReturns:opt(int('Only counties with at least this many returns (default 1000).',0,10000000))},
  async a=>({source:'IRS SOI county data, tax year '+a.year,rows:rank((await load(a.year,'cy')).filter(r=>r.code!=='000'&&r.code!=='0'&&(!a.state||r.state===a.state)&&r.returns>=(a.minReturns??1000)),a)})),
 tool('zips','ZIP codes ranked by an income measure, optionally within a state.',{...F,minReturns:opt(int('Only ZIP codes with at least this many returns (default 1000).',0,10000000))},
  async a=>({source:'IRS SOI ZIP code data, tax year '+a.year,rows:rank((await load(a.year,'zp')).filter(r=>r.code!=='00000'&&r.code!=='99999'&&(!a.state||r.state===a.state)&&r.returns>=(a.minReturns??1000)),a)})),
]};
})();
