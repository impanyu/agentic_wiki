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
