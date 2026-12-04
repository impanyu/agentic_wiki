import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
const cfTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// CFPB Terms of Credit Card Plans survey (studied 2026-12-03): workbooks linked from
// www.consumerfinance.gov/data-research/credit-card-data/terms-credit-card-plans-survey/ (files.consumerfinance.gov/f/
// documents/cfpb_tccp-data_YYYY-MM-DD*.xlsx, about 0.5 MB, twice a year). One sheet, header row with "Institution Name",
// 148 columns: APRs as fractions by credit tier (poor = 619 or less, good = 620-719, great = 720+) with min/median/max,
// intro and balance transfer APRs and lengths, grace period, periodic fees, fees, rewards, features. An APR of 0 where
// the plan does not offer that APR means not reported.
export const cfpbCardTerms:ProviderDef=(()=>{
const {str,int,num,opt,oneOf,bool}=A;
const PAGE='https://www.consumerfinance.gov/data-research/credit-card-data/terms-credit-card-plans-survey/';
const cv=(v:any):any=>v==null?null:v instanceof Date?v.toISOString().slice(0,10):typeof v==='object'?(v.richText?v.richText.map((x:any)=>x.text).join(''):v.result!==undefined?cv(v.result):v.text??null):v;
let memo:{at:number;rows:any[];period:string}|null=null;
const load=async(http:any)=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo;const h=String(await http.text(PAGE,{cacheMs:24*3600_000,timeoutMs:60_000}));
 const links=[...new Set([...h.matchAll(/https:\/\/files\.consumerfinance\.gov\/f\/documents\/cfpb_tccp-data_(\d{4}-\d{2}-\d{2})[^"']*\.xlsx/g)].map(m=>m[1]+'|'+m[0]))].sort().reverse();if(!links.length)throw Error('No survey workbook linked on the CFPB page.');
 const [period,url]=links[0].split('|');const d=await import('@/app/raw/dump');const path=await d.dumpFile(url,{maxAgeHours:30*24,maxMB:20,key:'cfpb-tccp-'+period+'.xlsx'});const ExcelJS=(await import('exceljs')).default;const wb=new ExcelJS.Workbook();await wb.xlsx.readFile(path);const ws=wb.worksheets[0];
 let H:string[]=[];const rows:any[]=[];ws.eachRow((r:any)=>{const v=(r.values as any[]).map(cv);if(!H.length){if(v.includes('Institution Name'))H=v.map(x=>String(x??'').trim());return;}const o:Record<string,any>={};H.forEach((k,i)=>{if(k)o[k]=v[i]??null;});if(o['Institution Name'])rows.push(o);});
 if(rows.length<300)throw Error('CFPB survey parsed to only '+rows.length+' plans.');memo={at:Date.now(),rows,period};return memo;};
const pct=(v:any)=>{const n=Number(v);return v==null||v===''||!Number.isFinite(n)||n<=0?null:Math.round(n*10000)/100;};
const money=(v:any)=>{const n=Number(v);return v==null||v===''||!Number.isFinite(n)?null:n;};
const yes=(v:any)=>v===true||/^(yes|true)$/i.test(String(v??''));
const card=(o:any)=>{const offered=yes(o['Purchase APR Offered?']);const fee=money(o['Annual Fee'])??(money(o['Monthly Fee'])!=null?Math.round(money(o['Monthly Fee'])!*12*100)/100:null);
 return {institution:o['Institution Name'],product:o['Product Name'],top25Issuer:yes(o['Issued by Top 25 Institution'])?'yes':'no',availability:o['Availability of Credit Card Plan'],state:o['State']||o['State (Multiple)']||null,secured:yes(o['Secured Card'])?'yes':'no',targetedCreditTiers:o['Targeted Credit Tiers'],
  purchaseAprMinPercent:offered?pct(o['Purchase APR min']):null,purchaseAprMedianPercent:offered?pct(o['Purchase APR median']):null,purchaseAprMaxPercent:offered?pct(o['Purchase APR max']):null,purchaseAprPoorPercent:offered?pct(o['Purchase APR poor']):null,purchaseAprGoodPercent:offered?pct(o['Purchase APR good']):null,purchaseAprGreatPercent:offered?pct(o['Purchase APR great']):null,variableRateIndex:o['Variable Rate Index'],
  introAprMedianPercent:yes(o['Introductory APR Offered?'])?(pct(o['Intro APR median'])??0):null,introMonths:yes(o['Introductory APR Offered?'])?money(o['Median Length of Introductory APR']):null,balanceTransferAprMedianPercent:yes(o['Balance Transfer Offered?'])?pct(o['Transfer APR median']):null,balanceTransferMonths:yes(o['Balance Transfer Offered?'])?money(o['Median Length of Balance Transfer APR']):null,
  balanceTransferFeePercent:pct(o['Balance Transfer Fee (%)']),cashAdvanceAprMedianPercent:pct(o['Advance APR median']),gracePeriodDays:money(o['Grace Period']),annualFeeUsd:fee??0,foreignTransactionFeePercent:yes(o['Foreign Transaction Fees?'])?(pct(o['Foreign Transaction Fee (%)'])??null):0,lateFeeUsd:money(o['Late Fee ($)']),
  rewards:[o['Rewards'],o['Other Rewards']].filter(Boolean).join('; ')||null,features:o['Card Features'],website:o['Website for Consumer']};};
const median=(a:number[])=>{if(!a.length)return null;const s=[...a].sort((x,z)=>x-z);const m=s.length>>1;return Math.round(100*(s.length%2?s[m]:(s[m-1]+s[m])/2))/100;};
return {id:'cfpb_card_terms',name:'CFPB credit card terms survey',description:'The US Consumer Financial Protection Bureau\'s twice-yearly survey of credit card plans from about 150 banks and credit unions (the 25 largest issuers and a sample of smaller ones): about 650 card plans with purchase APRs by credit tier, introductory and balance transfer offers, annual, foreign transaction and late fees, grace periods and rewards.',tools:[
 cfTool('cards','Credit card plans ranked by lowest APR for a credit tier, lowest fees or longest 0% offer, with filters.',{tier:opt(oneOf(['poor','good','great','median'],'Credit tier whose APR to rank by: poor (score 619 or less), good (620-719), great (720+) or the plan median (default).')),order:opt(oneOf(['lowest_apr','longest_intro','longest_transfer','lowest_annual_fee'],'Order (default lowest_apr).')),institution:opt(str('Bank or credit union name text.',60)),national:opt(bool('Only plans available nationally.')),secured:opt(bool('true for secured cards only, false to leave them out.')),rewards:opt(str('Rewards text (e.g. cashback, travel, points).',40)),noAnnualFee:opt(bool('Only cards without an annual fee.')),noForeignFee:opt(bool('Only cards without foreign transaction fees.')),top25:opt(bool('Only (true) or no (false) top-25 issuers.')),count:opt(int('How many (default 50, up to 800).',1,800))},
  async(a,{http})=>{const m=await load(http);let r=m.rows.map(card);if(a.institution){const t=a.institution.toLowerCase();r=r.filter(x=>String(x.institution).toLowerCase().includes(t));}if(a.national)r=r.filter(x=>/national/i.test(String(x.availability)));if(a.secured!=null)r=r.filter(x=>(x.secured==='yes')===a.secured);
   if(a.rewards){const t=a.rewards.toLowerCase();r=r.filter(x=>String(x.rewards||'').toLowerCase().includes(t));}if(a.noAnnualFee)r=r.filter(x=>!x.annualFeeUsd);if(a.noForeignFee)r=r.filter(x=>x.foreignTransactionFeePercent===0);if(a.top25!=null)r=r.filter(x=>(x.top25Issuer==='yes')===a.top25);
   const o=a.order||'lowest_apr';const k=o==='lowest_apr'?({poor:'purchaseAprPoorPercent',good:'purchaseAprGoodPercent',great:'purchaseAprGreatPercent',median:'purchaseAprMedianPercent'} as any)[a.tier||'median']:o==='longest_intro'?'introMonths':o==='longest_transfer'?'balanceTransferMonths':'annualFeeUsd';
   r=r.filter((x:any)=>x[k]!=null&&(o!=='longest_intro'||x.introAprMedianPercent===0)).sort((x:any,z:any)=>(o.startsWith('longest')?z[k]-x[k]:x[k]-z[k])||((x.purchaseAprMedianPercent??99)-(z.purchaseAprMedianPercent??99)));
   return {source:'CFPB Terms of Credit Card Plans survey, period ending '+m.period,rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 cfTool('issuers','Banks and credit unions by number of surveyed plans, with their median APR and fees.',{count:opt(int('How many (default 50).',1,500))},
  async(a,{http})=>{const m=await load(http);const g=new Map<string,any[]>();for(const x of m.rows.map(card)){const l=g.get(x.institution)||[];l.push(x);g.set(x.institution,l);}
   return {source:'CFPB Terms of Credit Card Plans survey, period ending '+m.period,rows:[...g.entries()].sort((x,z)=>z[1].length-x[1].length||x[0].localeCompare(z[0])).slice(0,a.count||50).map(([k,l],i)=>({rank:i+1,institution:k,top25Issuer:l[0].top25Issuer,plans:l.length,medianPurchaseAprPercent:median(l.map(x=>x.purchaseAprMedianPercent).filter((v):v is number=>v!=null)),plansWithAnnualFee:l.filter(x=>x.annualFeeUsd).length,plansWithRewards:l.filter(x=>x.rewards).length,securedPlans:l.filter(x=>x.secured==='yes').length}))};}),
 cfTool('summary','Median APRs by credit tier and fees, for top-25 issuers against smaller banks and credit unions.',{},
  async(a,{http})=>{const m=await load(http);const all=m.rows.map(card);const grp=(name:string,l:any[])=>({group:name,plans:l.length,medianAprPoorPercent:median(l.map(x=>x.purchaseAprPoorPercent).filter(v=>v!=null)),medianAprGoodPercent:median(l.map(x=>x.purchaseAprGoodPercent).filter(v=>v!=null)),medianAprGreatPercent:median(l.map(x=>x.purchaseAprGreatPercent).filter(v=>v!=null)),medianAprPercent:median(l.map(x=>x.purchaseAprMedianPercent).filter(v=>v!=null)),shareWithAnnualFeePercent:Math.round(1000*l.filter(x=>x.annualFeeUsd).length/Math.max(1,l.length))/10,medianLateFeeUsd:median(l.map(x=>x.lateFeeUsd).filter(v=>v!=null)),shareWithRewardsPercent:Math.round(1000*l.filter(x=>x.rewards).length/Math.max(1,l.length))/10});
   return {source:'CFPB Terms of Credit Card Plans survey, period ending '+m.period,rows:[grp('all plans',all),grp('top 25 issuers',all.filter(x=>x.top25Issuer==='yes')),grp('other banks and credit unions',all.filter(x=>x.top25Issuer!=='yes'))]};}),
]};
})();

// HMDA Data Browser API (studied 2026-12-03): ffiec.cfpb.gov/v2/data-browser-api/view (CFPB/FFIEC, documented at
// ffiec.cfpb.gov/documentation/api/data-browser/). filers?years=&states= lists lenders with the number of loan records
// they reported; aggregations?years=&states=|leis=&actions_taken=&<one more variable> returns count and dollar sum per
// combination (several states in one call are summed, so states are asked one by one); nationwide/aggregations
// without geography. Action codes 1 originated, 2 approved not accepted, 3 denied,
// 4 withdrawn, 5 incomplete, 6 purchased, 7 preapproval denied, 8 preapproval approved not accepted.
export const hmda:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://ffiec.cfpb.gov/v2/data-browser-api/view/';
const DIMS:Record<string,{param:string;values:string[];label?:Record<string,string>}>={
 race:{param:'races',values:['White','Black or African American','Asian','American Indian or Alaska Native','Native Hawaiian or Other Pacific Islander','2 or more minority races','Joint','Race Not Available','Free Form Text Only']},
 ethnicity:{param:'ethnicities',values:['Hispanic or Latino','Not Hispanic or Latino','Joint','Ethnicity Not Available','Free Form Text Only']},
 sex:{param:'sexes',values:['Male','Female','Joint','Sex Not Available']},
 age:{param:'ages',values:['<25','25-34','35-44','45-54','55-64','65-74','>74','8888'],label:{'8888':'not applicable'}},
 loan_type:{param:'loan_types',values:['1','2','3','4'],label:{'1':'conventional','2':'FHA','3':'VA','4':'USDA rural'}},
 loan_purpose:{param:'loan_purposes',values:['1','2','31','32','4','5'],label:{'1':'home purchase','2':'home improvement','31':'refinancing','32':'cash-out refinancing','4':'other','5':'not applicable'}},
 units:{param:'total_units',values:['1','2','3','4','5-24','25-49','50-99','100-149','>149']},
};
const latestYear=async(http:any)=>{const y=new Date().getUTCFullYear();for(const k of [y-1,y-2]){try{const r=await http.json(B+'nationwide/aggregations?years='+k+'&actions_taken=1',{cacheMs:7*24*3600_000,timeoutMs:60_000});if(r.aggregations?.length)return k;}catch{}}return y-2;};
const geo=(a:any)=>a.state?'aggregations?states='+encodeURIComponent(a.state.toUpperCase())+'&':'nationwide/aggregations?';
const sumUp=(agg:any[])=>{const c=(k:string)=>agg.filter(x=>x.actions_taken===k).reduce((s,x)=>s+x.count,0);const amt=agg.filter(x=>x.actions_taken==='1').reduce((s,x)=>s+x.sum,0);const apps=['1','2','3','4','5'].reduce((s,k)=>s+c(k),0);const decided=c('1')+c('2')+c('3');
 return {applications:apps,originated:c('1'),denied:c('3'),withdrawnOrIncomplete:c('4')+c('5'),denialRatePercent:decided?Math.round(1000*c('3')/decided)/10:null,averageLoanUsd:c('1')?Math.round(amt/c('1')):null,originatedVolumeUsdMillions:Math.round(amt/1e6),purchasedLoans:c('6')};};
return {id:'hmda',name:'HMDA mortgage lending data',description:'Home Mortgage Disclosure Act data from the CFPB and FFIEC: every US mortgage application reported by about 5,000 lenders each year (about 12 million records), aggregated here into lender rankings, each lender\'s originations and denial rate, and outcomes by state, race, ethnicity, sex, age, loan type and purpose.',tools:[
 cfTool('lenders','Mortgage lenders ranked by number of loan records reported (applications and purchased loans) in a year, nationally or in a state.',{year:opt(int('Year (default latest published).',2018,2100)),state:opt(str('Two-letter state code.',2)),query:opt(str('Lender name text.',60)),count:opt(int('How many (default 50, up to 5000).',1,5000))},
  async(a,{http})=>{const y=a.year||await latestYear(http);const r=await http.json(B+'filers?years='+y+(a.state?'&states='+encodeURIComponent(a.state.toUpperCase()):''),{cacheMs:7*24*3600_000,timeoutMs:120_000});let l=(r.institutions||[]) as any[];if(a.query){const t=a.query.toLowerCase();l=l.filter(x=>String(x.name).toLowerCase().includes(t));}
   l=[...l].sort((x,z)=>z.count-x.count);return {source:'HMDA '+y+(a.state?', '+a.state.toUpperCase():', nationwide')+' (CFPB/FFIEC)',rows:l.slice(0,a.count||50).map((x,i)=>({rank:i+1,lender:x.name,lei:x.lei,loanRecords:x.count,year:y}))};}),
 cfTool('lender','One lender\'s applications, originations, denial rate and average loan in a year.',{lender:str('Lender name text or 20-character LEI (e.g. Rocket Mortgage, Wells Fargo).',80),year:opt(int('Year (default latest).',2018,2100))},
  async(a,{http})=>{const y=a.year||await latestYear(http);let lei=a.lender.trim().toUpperCase();let name=lei;if(!/^[A-Z0-9]{20}$/.test(lei)){const r=await http.json(B+'filers?years='+y,{cacheMs:7*24*3600_000,timeoutMs:120_000});const t=a.lender.toLowerCase();const m=((r.institutions||[]) as any[]).filter(x=>String(x.name).toLowerCase().includes(t)).sort((x,z)=>z.count-x.count)[0];if(!m)throw Error('No HMDA filer in '+y+' matches '+a.lender);lei=m.lei;name=m.name;}
   const g=await http.json(B+'aggregations?years='+y+'&leis='+lei+'&actions_taken=1,2,3,4,5,6,7,8',{cacheMs:7*24*3600_000,timeoutMs:120_000});return {source:'HMDA '+y+' (CFPB/FFIEC)',rows:[{lender:name,lei,year:y,...sumUp(g.aggregations||[])}]};}),
 cfTool('outcomes','Applications, originations, denial rate and average loan split by a borrower or loan attribute, nationally or in a state.',{by:oneOf(Object.keys(DIMS),'Split by.'),state:opt(str('Two-letter state code (default nationwide).',2)),year:opt(int('Year (default latest).',2018,2100))},
  async(a,{http})=>{const y=a.year||await latestYear(http);const d=DIMS[a.by];const g=await http.json(B+geo(a)+'years='+y+'&actions_taken=1,2,3,4,5,6&'+d.param+'='+d.values.map(encodeURIComponent).join(','),{cacheMs:7*24*3600_000,timeoutMs:120_000});const agg=(g.aggregations||[]) as any[];
   return {source:'HMDA '+y+(a.state?', '+a.state.toUpperCase():', nationwide')+' (CFPB/FFIEC)',rows:d.values.map(v=>({[a.by]:d.label?.[v]||v,...sumUp(agg.filter(x=>x[d.param]===v))})).filter(x=>x.applications+x.purchasedLoans>0)};}),
 cfTool('states','States ranked by mortgage originations, with denial rate and average loan.',{year:opt(int('Year (default latest).',2018,2100))},
  async(a,{http})=>{const y=a.year||await latestYear(http);const ST='AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR'.split(' ');const rows:any[]=[];
   for(const st of ST){const g=await http.json(B+'aggregations?years='+y+'&states='+st+'&actions_taken=1,2,3,4,5',{cacheMs:7*24*3600_000,timeoutMs:120_000});rows.push({state:st,...sumUp(g.aggregations||[])});}
   return {source:'HMDA '+y+' (CFPB/FFIEC)',rows:rows.sort((x,z)=>z.originated-x.originated).map((x,i)=>({rank:i+1,...x}))};}),
]};
})();

// FDIC National Rates and Rate Caps (studied 2026-12-03): monthly archive workbook
// www.fdic.gov/resources/bankers/national-rates/documents/archive-revised-rule.xlsx (about 50 KB; one sheet per year since
// April 2021; row 3 publication dates and row 4 measures in groups of five columns: National Rate, National Rate plus 75
// bps, Treasury Yield, Treasury Yield - Rate Cap Adjusted, National Rate Cap; product rows Savings, Interest Checking,
// Money Market, 1 to 60 month CDs). National rates are averages over all branches of banks and credit unions.
export const fdicNationalRates:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const URL='https://www.fdic.gov/resources/bankers/national-rates/documents/archive-revised-rule.xlsx';
const MEAS:Record<string,string>={'National Rate':'nationalRate','Treasury Yield':'treasuryYield','National Rate Cap':'rateCap'};
type P={date:string;product:string;nationalRate?:number;treasuryYield?:number;rateCap?:number};
let memo:{at:number;rows:P[]}|null=null;
const load=async()=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const path=await d.dumpFile(URL,{maxAgeHours:7*24,maxMB:10,key:'fdic-national-rates.xlsx'});const ExcelJS=(await import('exceljs')).default;const wb=new ExcelJS.Workbook();await wb.xlsx.readFile(path);
 const cv=(v:any):any=>v&&typeof v==='object'&&!(v instanceof Date)?(v.result??v.text??null):v;const m=new Map<string,P>();
 for(const ws of wb.worksheets){const dates=(ws.getRow(3).values as any[]).map(cv),meas=(ws.getRow(4).values as any[]).map(cv);
  ws.eachRow((r:any,i:number)=>{if(i<5)return;const v=(r.values as any[]).map(cv);const prod=String(v[1]??'').replace(/\s*<\s*100M$/i,'').trim();if(!prod||!v.some((x:any,j:number)=>j>1&&typeof x==='number'))return;
   v.forEach((x:any,j:number)=>{const k=MEAS[String(meas[j]??'').trim()];const dt=dates[j] instanceof Date?dates[j].toISOString().slice(0,10):null;if(!k||!dt||typeof x!=='number')return;const key=dt+'|'+prod;const p=m.get(key)||{date:dt,product:prod};(p as any)[k]=Math.round(x*100)/100;m.set(key,p);});});}
 const rows=[...m.values()].sort((x,z)=>x.date.localeCompare(z.date));if(rows.length<300)throw Error('FDIC national rates parsed to only '+rows.length+' values.');memo={at:Date.now(),rows};return rows;};
const PRODS=['Savings','Interest Checking','Money Market','1 month CD','3 month CD','6 month CD','12 month CD','24 month CD','36 month CD','48 month CD','60 month CD'];
return {id:'fdic_national_rates',name:'FDIC national deposit rates',description:'The FDIC\'s monthly national average interest rates paid on US deposits (savings, interest checking, money market and certificates of deposit from 1 to 60 months), with the matching Treasury yields and the rate caps that apply to less-than-well-capitalized banks, since April 2021.',tools:[
 cfTool('latest','Latest national average deposit rates by product, with the Treasury yield and the rate a year earlier.',{},
  async()=>{const r=await load();const last=r[r.length-1].date;const ago=[...new Set(r.map(x=>x.date))].filter(d=>d<=new Date(Date.parse(last)-350*86400_000).toISOString().slice(0,10)).pop();
   return {source:'FDIC National Rates and Rate Caps, published '+last,rows:r.filter(x=>x.date===last).map(x=>({product:x.product,date:x.date,nationalRatePercent:x.nationalRate??null,treasuryYieldPercent:x.treasuryYield??null,rateCapPercent:x.rateCap??null,yearAgoPercent:r.find(z=>z.date===ago&&z.product===x.product)?.nationalRate??null}))};}),
 cfTool('history','Monthly national average rate of one deposit product with the Treasury yield.',{product:opt(oneOf(PRODS,'Product (default Savings).')),from:opt(int('From year (default 2021).',2021,2100))},
  async a=>{const p=a.product||'Savings';const r=(await load()).filter(x=>x.product.toLowerCase()===p.toLowerCase()&&Number(x.date.slice(0,4))>=(a.from||2021));if(!r.length)throw Error('No FDIC rates for '+p);
   return {source:'FDIC National Rates and Rate Caps, '+p,rows:r.map(x=>({date:x.date,nationalRatePercent:x.nationalRate??null,treasuryYieldPercent:x.treasuryYield??null,rateCapPercent:x.rateCap??null}))};}),
]};
})();

// US Treasury daily par yield curve (studied 2026-12-03): the rates site moved to static files listed in
// home.treasury.gov/api/rates/manifest.json; archives at /resource-center/data-chart-center/interest-rates/
// daily-treasury-rate-archives/par-yield-curve-rates-1990-2023.csv (about 0.5 MB) and par-yield-curve-rates-YYYY.csv for
// 2024 on (header Date,"1 Mo","1.5 Month",...,"30 Yr"; dates MM/DD/YYYY, newest first).
export const treasuryYields:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const B='https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rate-archives/par-yield-curve-rates-';
const MAT:Record<string,string>={'1 mo':'1m','1.5 month':'1.5m','2 mo':'2m','3 mo':'3m','4 mo':'4m','6 mo':'6m','1 yr':'1y','2 yr':'2y','3 yr':'3y','5 yr':'5y','7 yr':'7y','10 yr':'10y','20 yr':'20y','30 yr':'30y'};
const ORDER=Object.values(MAT);
type Day={date:string;y:Record<string,number>};
let memo:{at:number;rows:Day[]}|null=null;
const parse=(t:string)=>{const lines=t.trim().split(/\r?\n/);const h=lines[0].split(',').map(x=>x.replace(/"/g,'').trim().toLowerCase());return lines.slice(1).map(l=>{const f=l.split(',');const m=/^(\d\d)\/(\d\d)\/(\d{4})$/.exec(f[0]);if(!m)return null;const y:Record<string,number>={};h.forEach((k,i)=>{const key=MAT[k];if(key&&f[i]!==''&&f[i]!=null&&Number.isFinite(Number(f[i])))y[key]=Number(f[i]);});return {date:m[3]+'-'+m[1]+'-'+m[2],y};}).filter(Boolean) as Day[];};
const load=async(http:any)=>{if(memo&&Date.now()-memo.at<3*3600_000)return memo.rows;const cur=new Date().getUTCFullYear();const files=['1990-2023'];for(let y=2024;y<=cur;y++)files.push(String(y));const m=new Map<string,Day>();
 for(const f of files){try{const t=String(await http.text(B+f+'.csv',{cacheMs:f===String(cur)?3*3600_000:30*24*3600_000,timeoutMs:60_000}));for(const d of parse(t))m.set(d.date,d);}catch(e){if(f==='1990-2023'||f===String(cur-1))throw e;}}
 const rows=[...m.values()].sort((x,z)=>x.date.localeCompare(z.date));if(rows.length<8000)throw Error('Treasury yields parsed to only '+rows.length+' days.');memo={at:Date.now(),rows};return rows;};
const near=(r:Day[],date:string)=>{let best:Day|null=null;for(const d of r){if(d.date<=date)best=d;else break;}return best;};
const r2=(x:number)=>Math.round(x*100)/100;
return {id:'treasury_yields',name:'US Treasury yield curve',description:'The US Treasury\'s daily par yield curve rates (constant maturity yields on Treasury securities from 1 month to 30 years) since 1990, with the latest curve against a month and a year earlier, histories of any maturity, and periods when the curve was inverted.',tools:[
 cfTool('curve','The yield curve on the latest day (or a given date), with the curve a month and a year earlier.',{date:opt(A.str('Date YYYY-MM-DD (default latest).',10))},
  async(a,{http})=>{const r=await load(http);const d=a.date?near(r,a.date):r[r.length-1];if(!d)throw Error('No Treasury yields on or before '+a.date);const m1=near(r,new Date(Date.parse(d.date)-30*86400_000).toISOString().slice(0,10)),y1=near(r,new Date(Date.parse(d.date)-365*86400_000).toISOString().slice(0,10));
   return {source:'US Treasury daily par yield curve, '+d.date,rows:ORDER.filter(k=>d.y[k]!=null).map(k=>({maturity:k,date:d.date,yieldPercent:d.y[k],monthAgoPercent:m1?.y[k]??null,yearAgoPercent:y1?.y[k]??null}))};}),
 cfTool('history','Yield of one maturity (or the 10-year minus 2-year or 3-month spread) by day, month or year.',{maturity:opt(oneOf([...ORDER,'10y-2y','10y-3m'],'Maturity or spread (default 10y).')),period:opt(oneOf(['day','month','year'],'Period (default month: monthly averages).')),from:opt(int('From year (default 2000).',1990,2100))},
  async(a,{http})=>{const k=a.maturity||'10y';const val=(d:Day)=>k==='10y-2y'?(d.y['10y']!=null&&d.y['2y']!=null?d.y['10y']-d.y['2y']:null):k==='10y-3m'?(d.y['10y']!=null&&d.y['3m']!=null?d.y['10y']-d.y['3m']:null):d.y[k]??null;
   const r=(await load(http)).filter(d=>Number(d.date.slice(0,4))>=(a.from||2000)).map(d=>({date:d.date,v:val(d)})).filter(x=>x.v!=null) as {date:string;v:number}[];const p=a.period||'month';
   if(p==='day')return {source:'US Treasury par yield curve, '+k,rows:r.map(x=>({date:x.date,yieldPercent:r2(x.v)}))};
   const g=new Map<string,{s:number;n:number;min:number;max:number}>();for(const x of r){const key=p==='year'?x.date.slice(0,4):x.date.slice(0,7);const o=g.get(key)||{s:0,n:0,min:Infinity,max:-Infinity};o.s+=x.v;o.n++;o.min=Math.min(o.min,x.v);o.max=Math.max(o.max,x.v);g.set(key,o);}
   return {source:'US Treasury par yield curve, '+k+', '+p+'ly averages of daily values',rows:[...g.entries()].map(([key,o])=>({[p]:key,averagePercent:r2(o.s/o.n),lowPercent:r2(o.min),highPercent:r2(o.max),days:o.n}))};}),
 cfTool('inversions','Periods when the 10-year yield was below the 2-year (or 3-month) yield, longest first or by date.',{spread:opt(oneOf(['10y-2y','10y-3m'],'Spread (default 10y-2y).')),minDays:opt(int('Ignore inversions shorter than this many trading days (default 5).',1,1000)),order:opt(oneOf(['longest','date'],'Order (default date).'))},
  async(a,{http})=>{const short=a.spread==='10y-3m'?'3m':'2y';const r=(await load(http)).filter(d=>d.y['10y']!=null&&d.y[short]!=null);const out:any[]=[];let cur:any=null;
   for(const d of r){const s=d.y['10y']-d.y[short];if(s<0){if(!cur)cur={start:d.date,end:d.date,tradingDays:0,deepestPercent:s,deepestDate:d.date};cur.end=d.date;cur.tradingDays++;if(s<cur.deepestPercent){cur.deepestPercent=s;cur.deepestDate=d.date;}}else if(cur){out.push(cur);cur=null;}}if(cur)out.push({...cur,ongoing:'yes'});
   let rows=out.filter(x=>x.tradingDays>=(a.minDays||5)).map(x=>({...x,deepestPercent:r2(x.deepestPercent),ongoing:x.ongoing||'no'}));if(a.order==='longest')rows=rows.sort((x,z)=>z.tradingDays-x.tradingDays);
   return {source:'US Treasury par yield curve, 10-year minus '+(short==='3m'?'3-month':'2-year')+' since 1990',rows};}),
]};
})();

// Lobbying Disclosure Act filings (studied 2026-12-03): lda.gov/api/v1 (the Senate site lda.senate.gov moved there;
// documented at lda.gov/api/redoc/v1/). filings/?filing_year=&filing_period=&client_name=&registrant_name=
// &filing_specific_lobbying_issues= (text search; there is no issue-code filter)&filing_amount_reported_min= (25 per page
// whatever page_size asks). Anonymous clients get about 15 requests a minute (HTTP 429 "Request was throttled"); a free
// key (env LDA_API_KEY, sent as Authorization: Token) raises the limit, so requests are spaced 4 seconds apart. Each quarterly
// report gives income (outside firm) or expenses (organisation lobbying for itself); amendments (types 1A-4A) restate a
// quarter, so one value is kept per registrant, client, year and quarter (the latest posted). Some filers report
// impossible outside-firm income (e.g. $20 million a quarter from a self-declared nation); outside-firm reports above
// $5 million a quarter are left out of rankings unless asked for.
export const ldaLobbying:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://lda.gov/api/v1/';
const fetchAll=async(http:any,env:(n:string)=>string|undefined,q:URLSearchParams,maxPages:number)=>{const key=env('LDA_API_KEY');const out:any[]=[];let u:string|null=B+'filings/?'+q;for(let p=0;u&&p<maxPages;p++){const r:any=await http.json(u,{cacheMs:7*24*3600_000,timeoutMs:90_000,...(key?{headers:{Authorization:'Token '+key}}:{})});out.push(...(r.results||[]));u=r.next||null;}return out;};
const dedup=(rows:any[])=>{const m=new Map<string,any>();for(const f of rows){if(!/^(Q[1-4]|[1-4]A|[1-4]T|[1-4]@|[1-4]AT|MM|M|Y)?/.test(f.filing_type||''))continue;const amt=f.income!=null?Number(f.income):f.expenses!=null?Number(f.expenses):null;if(amt==null)continue;
 const k=f.registrant?.id+'|'+f.client?.id+'|'+f.filing_year+'|'+f.filing_period;const o=m.get(k);if(!o||String(f.dt_posted)>String(o.dt_posted))m.set(k,{...f,amount:amt});}return [...m.values()];};
const row=(f:any)=>({year:f.filing_year,quarter:f.filing_period_display||f.filing_period,client:f.client?.name,registrant:f.registrant?.name,selfFiled:f.client?.name&&f.registrant?.name&&f.client.name.toUpperCase()===f.registrant.name.toUpperCase()?'yes':'no',amountUsd:f.amount,issues:[...new Set((f.lobbying_activities||[]).map((x:any)=>x.general_issue_code_display||x.general_issue_code))].join(', '),posted:String(f.dt_posted||'').slice(0,10),url:f.filing_document_url});
return {id:'lda_lobbying',name:'US federal lobbying disclosures (LDA)',description:'Quarterly reports filed under the US Lobbying Disclosure Act (about 85,000 filings a year): who lobbies Congress and federal agencies, for which client, on which issues, and how much is spent, with the biggest spenders of a year and any client\'s or firm\'s filings.',tools:[
 cfTool('top_clients','Organisations ranked by federal lobbying spending in a year, counting quarterly reports of at least a minimum amount.',{year:opt(int('Year (default last full year).',1999,2100)),minQuarterlyUsd:opt(int('Only quarterly reports of at least this amount (default 1,000,000; lower values need many more requests).',100000,100000000)),includeUnusual:opt(A.bool('Keep outside-firm reports above $5 million a quarter, which are almost always filing errors (default false).')),count:opt(int('How many (default 50).',1,500))},
  async(a,{http,env})=>{const y=a.year||new Date().getUTCFullYear()-1;const min=Math.max(250000,a.minQuarterlyUsd||1000000);const f=dedup(await fetchAll(http,env,new URLSearchParams({filing_year:String(y),filing_amount_reported_min:String(min)}),min>=1000000?60:120));
   const unusual=(x:any)=>row(x).selfFiled==='no'&&x.income!=null&&x.amount>5_000_000;const m=new Map<string,{t:number;q:number;firms:Set<string>;self:boolean}>();for(const x of f){if(!a.includeUnusual&&unusual(x))continue;const k=x.client?.name||'';const o=m.get(k)||{t:0,q:0,firms:new Set<string>(),self:false};o.t+=x.amount;o.q++;o.firms.add(x.registrant?.name);if(row(x).selfFiled==='yes')o.self=true;m.set(k,o);}
   return {source:'Lobbying Disclosure Act filings '+y+' (lda.gov), quarterly reports of $'+min.toLocaleString('en-US')+' or more',rows:[...m.entries()].sort((x,z)=>z[1].t-x[1].t).slice(0,a.count||50).map(([k,o],i)=>({rank:i+1,client:k,spendingUsd:Math.round(o.t),quarterlyReports:o.q,filers:[...o.firms].slice(0,5).join('; '),lobbiesInHouse:o.self?'yes':'no'}))};}),
 cfTool('filings','Lobbying reports matching a client, a lobbying firm or an issue, newest first, with yearly totals when one client or firm is asked.',{client:opt(str('Client name text (e.g. Meta, Pfizer, National Association of Realtors).',80)),registrant:opt(str('Lobbying firm or filer name text.',80)),issue:opt(str('Text in the specific issues lobbied on (e.g. artificial intelligence, tariffs, H.R. 1).',80)),year:opt(int('Year (default all years).',1999,2100)),quarter:opt(oneOf(['first_quarter','second_quarter','third_quarter','fourth_quarter'],'Quarter.')),totals:opt(A.bool('Return totals per year instead of single reports.')),count:opt(int('How many reports (default 50, up to 500).',1,500))},
  async(a,{http,env})=>{if(!a.client&&!a.registrant&&!a.issue)throw Error('Give a client, a registrant or issue text.');const q=new URLSearchParams({ordering:'-dt_posted'});if(a.client)q.set('client_name',a.client);if(a.registrant)q.set('registrant_name',a.registrant);if(a.issue)q.set('filing_specific_lobbying_issues',a.issue);if(a.year)q.set('filing_year',String(a.year));if(a.quarter)q.set('filing_period',a.quarter);
   const f=dedup(await fetchAll(http,env,q,a.totals?20:Math.ceil((a.count||50)/25)+1)).sort((x,z)=>String(z.filing_year+z.filing_period).localeCompare(String(x.filing_year+x.filing_period)));
   if(a.totals){const m=new Map<number,{t:number;n:number}>();for(const x of f){const o=m.get(x.filing_year)||{t:0,n:0};o.t+=x.amount;o.n++;m.set(x.filing_year,o);}return {source:'Lobbying Disclosure Act filings (lda.gov), yearly totals',rows:[...m.entries()].sort((x,z)=>z[0]-x[0]).map(([y,o])=>({year:y,spendingUsd:Math.round(o.t),reports:o.n}))};}
   return {source:'Lobbying Disclosure Act filings (lda.gov)',rows:f.slice(0,a.count||50).map(row)};}),
]};
})();

// Federal Register API (studied 2026-12-03): www.federalregister.gov/api/v1 (Office of the Federal Register and GPO,
// documented at www.federalregister.gov/developers/documentation/api/v1, no key). documents.json with conditions[term],
// conditions[type][] (RULE, PRORULE, NOTICE, PRESDOCU), conditions[agencies][], conditions[publication_date][gte|lte|year],
// conditions[presidential_document_type], conditions[signing_date][gte|lte], fields[], order (newest, oldest, relevance),
// per_page up to 1000 (only 10,000 results are reachable); documents/facets/{agency|topic|yearly|monthly} for counts.
// Square brackets must be sent literally (encoded) in the query.
export const federalRegister:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://www.federalregister.gov/api/v1/';
const TYPES:Record<string,string>={rule:'RULE',proposed_rule:'PRORULE',notice:'NOTICE',presidential:'PRESDOCU'};
const cond=(a:any)=>{const q=new URLSearchParams();if(a.query)q.append('conditions[term]',a.query);if(a.type)q.append('conditions[type][]',TYPES[a.type]);if(a.agency)q.append('conditions[agencies][]',a.agency);if(a.from)q.append('conditions[publication_date][gte]',a.from);if(a.to)q.append('conditions[publication_date][lte]',a.to);if(a.significant)q.append('conditions[significant]','1');return q;};
const TERMS=[['Bill Clinton','william-j-clinton','1993-01-20','2001-01-19'],['George W. Bush','george-w-bush','2001-01-20','2009-01-19'],['Barack Obama','barack-obama','2009-01-20','2017-01-19'],['Donald Trump (first term)','donald-trump','2017-01-20','2021-01-19'],['Joe Biden','joe-biden','2021-01-20','2025-01-19'],['Donald Trump (second term)','donald-trump','2025-01-20','2029-01-19']];
const PDT=['executive_order','memorandum','proclamation','determination','notice','presidential_order'];
return {id:'federal_register',name:'US Federal Register',description:'The daily journal of the US government since 1994: final rules, proposed rules, agency notices and presidential documents (executive orders, proclamations, memoranda), searchable by text, agency and date, with counts by agency, topic and year, and executive orders by president.',tools:[
 cfTool('documents','Federal Register documents matching text, type, agency or dates, newest first or by relevance.',{query:opt(str('Full-text search (e.g. artificial intelligence, PFAS, tariff).',120)),type:opt(oneOf(Object.keys(TYPES),'Document type.')),agency:opt(str('Agency slug (e.g. environmental-protection-agency, federal-aviation-administration, securities-and-exchange-commission).',80)),from:opt(str('Published on or after (YYYY-MM-DD).',10)),to:opt(str('Published on or before (YYYY-MM-DD).',10)),significant:opt(A.bool('Only rules deemed significant under Executive Order 12866.')),order:opt(oneOf(['newest','oldest','relevance'],'Order (default newest, relevance when searching text).')),count:opt(int('How many (default 50, up to 1000).',1,1000))},
  async(a,{http})=>{const q=cond(a);q.set('per_page',String(a.count||50));q.set('order',a.order||(a.query?'relevance':'newest'));for(const f of ['title','type','abstract','document_number','publication_date','agencies','significant','html_url','effective_on','comments_close_on','executive_order_number','signing_date'])q.append('fields[]',f);
   const r=await http.json(B+'documents.json?'+q,{cacheMs:6*3600_000,timeoutMs:60_000});return {source:'Federal Register ('+(r.count??0)+' matching documents)',rows:(r.results||[]).map((x:any)=>({title:x.title,type:x.type,published:x.publication_date,agencies:(x.agencies||[]).map((g:any)=>g.name||g.raw_name).join('; '),documentNumber:x.document_number,significant:x.significant==null?null:x.significant?'yes':'no',effective:x.effective_on??null,commentsClose:x.comments_close_on??null,executiveOrderNumber:x.executive_order_number??null,signed:x.signing_date??null,abstract:x.abstract?String(x.abstract).slice(0,400):null,url:x.html_url}))};}),
 cfTool('counts','Number of documents by agency, topic, year or month for a search, ranked or in time order.',{by:oneOf(['agency','topic','yearly','monthly'],'Count by.'),query:opt(str('Full-text search.',120)),type:opt(oneOf(Object.keys(TYPES),'Document type.')),agency:opt(str('Agency slug.',80)),from:opt(str('Published on or after (YYYY-MM-DD).',10)),to:opt(str('Published on or before.',10)),count:opt(int('How many (default all).',1,1000))},
  async(a,{http})=>{const r=await http.json(B+'documents/facets/'+a.by+'?'+cond(a),{cacheMs:24*3600_000,timeoutMs:60_000});let rows=Object.entries(r||{}).map(([k,v]:[string,any])=>({key:k,name:v.name,documents:v.count}));
   rows=a.by==='yearly'||a.by==='monthly'?rows.sort((x,z)=>x.key.localeCompare(z.key)).map(x=>({period:x.name,documents:x.documents})) as any:rows.sort((x,z)=>z.documents-x.documents).map((x,i)=>({rank:i+1,[a.by]:x.name,slug:x.key,documents:x.documents}));
   return {source:'Federal Register document counts by '+a.by,rows:rows.slice(0,a.count||1000)};}),
 cfTool('presidential','Executive orders (or other presidential documents) counted per presidential term since 1993, or listed for one president.',{documentType:opt(oneOf(PDT,'Presidential document type (default executive_order).')),president:opt(oneOf(['william-j-clinton','george-w-bush','barack-obama','donald-trump','joe-biden'],'List this president\'s documents instead of counting.')),count:opt(int('How many when listing (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const t=a.documentType||'executive_order';if(a.president){const q=new URLSearchParams({'conditions[presidential_document_type]':t,'conditions[president]':a.president,per_page:String(a.count||100),order:'newest'});for(const f of ['title','executive_order_number','signing_date','publication_date','html_url','document_number'])q.append('fields[]',f);
    const r=await http.json(B+'documents.json?'+q,{cacheMs:24*3600_000,timeoutMs:60_000});return {source:'Federal Register, '+t.replace('_',' ')+'s of '+a.president+' ('+r.count+')',rows:(r.results||[]).map((x:any)=>({number:x.executive_order_number??null,title:x.title,signed:x.signing_date??null,published:x.publication_date,url:x.html_url}))};}
   const rows:any[]=[];for(const [name,slug,s,e] of TERMS){if(s>new Date().toISOString().slice(0,10))continue;const q=new URLSearchParams({'conditions[presidential_document_type]':t,'conditions[president]':slug,'conditions[signing_date][gte]':s,'conditions[signing_date][lte]':e,per_page:'1'});q.append('fields[]','document_number');
    const r=await http.json(B+'documents.json?'+q,{cacheMs:24*3600_000,timeoutMs:60_000});const days=Math.max(1,(Math.min(Date.now(),Date.parse(e))-Date.parse(s))/86400_000);rows.push({president:name,from:s,to:e>new Date().toISOString().slice(0,10)?null:e,documents:r.count??0,perYear:Math.round(10*(r.count??0)*365.25/days)/10});}
   return {source:'Federal Register, '+t.replace('_',' ')+'s by presidential term (by signing date)',rows};}),
]};
})();

// USDA ERS Food Price Outlook (studied 2026-12-03): CSVs linked from www.ers.usda.gov/data-products/food-price-outlook
// (links carry a changing ?v= version, so they are read from the page). changes-in-consumer|producer-price-indexes-
// YYYY-through-YYYY.csv: hierarchy columns Top-level..Disaggregate, Attribute (recent changes, forecast interval for this
// and next year), Unit, Value. annual-percent-changes-in-selected-consumer|producer-price-indexes-1974-through-YYYY.csv:
// item, year, percent change. The producer outlook has one item column ("Producer Price Index item") instead of the
// hierarchy. Updated monthly around the 25th.
export const usdaFoodPrices:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const PAGE='https://www.ers.usda.gov/data-products/food-price-outlook';
const links=async(http:any)=>{const h=String(await http.text(PAGE,{cacheMs:24*3600_000,timeoutMs:60_000}));const get=(re:RegExp)=>{const m=re.exec(h);if(!m)throw Error('ERS food price outlook page has no link matching '+re);return 'https://www.ers.usda.gov'+m[0].replace(/&amp;/g,'&');};
 return {cpiOutlook:get(/\/media\/\d+\/changes-in-consumer-price-indexes-[^"']*\.csv[^"']*/),ppiOutlook:get(/\/media\/\d+\/changes-in-producer-price-indexes-[^"']*\.csv[^"']*/),cpiHist:get(/\/media\/\d+\/annual-percent-changes-in-selected-consumer-price-indexes-[^"']*\.csv[^"']*/),ppiHist:get(/\/media\/\d+\/annual-percent-changes-in-selected-producer-price-indexes-[^"']*\.csv[^"']*/)};};
const csv=async(http:any,u:string)=>{const f=await import('@/app/raw/formats');return f.csvRows(String(await http.text(u,{cacheMs:24*3600_000,timeoutMs:60_000})).replace(/^﻿/,''));};
return {id:'usda_food_prices',name:'USDA food price outlook',description:'The USDA Economic Research Service\'s monthly Food Price Outlook: forecasts of US retail food price inflation (consumer price indexes for about 20 food groups such as beef, eggs, dairy, fresh fruit and food away from home) and of farm and wholesale prices (producer price indexes) for this year and next, with yearly changes since 1974.',tools:[
 cfTool('outlook','Forecast price change this year and next for each food group, with recent changes and the 20-year average.',{level:opt(oneOf(['consumer','producer'],'Retail (consumer, default) or farm and wholesale (producer) prices.')),order:opt(oneOf(['tree','highest','lowest'],'Order: food-group tree (default) or by forecast for the later year.'))},
  async(a,{http})=>{const L=await links(http);const r=await csv(http,a.level==='producer'?L.ppiOutlook:L.cpiOutlook);const m=new Map<string,any>();
   for(const x of r){const path=(x['Producer Price Index item']?[x['Producer Price Index item']]:[x['Top-level'],x['Aggregate'],x['Mid-level'],x['Low-level'],x['Disaggregate']]).filter(Boolean);const item=path[path.length-1]||'';const o=m.get(path.join('>'))||{item,group:path.length>1?path[path.length-2]:null,level:path.length};const at=String(x.Attribute||'');const v=x.Value===''?null:Number(x.Value);
    let k:string|null=null;let y:RegExpExecArray|null;if(/^Relative importance/i.test(at))k='weightPercent';else if(/^Month-to-month/i.test(at))k='lastMonthChangePercent';else if(/^(Year-over-year )?\w+ \d{4} to \w+ \d{4}$/.test(at))k='yearOnYearChangePercent';else if(/^Year-to-date/i.test(at))k='yearToDateChangePercent';else if((y=/^Annual (\d{4})/.exec(at)))k='actual'+y[1]+'Percent';else if(/^20-year/i.test(at))k='twentyYearAveragePercent';else if((y=/^(Lower bound|Midpoint|Upper bound) of forecast interval (\d{4})/i.exec(at)))k=(y[1].startsWith('Mid')?'forecast':y[1].startsWith('Low')?'forecastLow':'forecastHigh')+y[2]+'Percent';
    if(k)o[k]=v;m.set(path.join('>'),o);}
   let rows=[...m.values()];const fk=Object.keys(rows[0]||{}).filter(k=>/^forecast\d{4}Percent$/.test(k)).sort().pop();if(a.order&&a.order!=='tree'&&fk)rows=rows.sort((x,z)=>(a.order==='lowest'?1:-1)*((x[fk]??-99)-(z[fk]??-99)));
   return {source:'USDA ERS Food Price Outlook, '+(a.level==='producer'?'producer':'consumer')+' price indexes',rows};}),
 cfTool('history','Yearly percent change of one food price index since 1974.',{item:opt(str('Item (default All food; e.g. Eggs, Beef and veal, Food away from home, Fresh vegetables).',60)),level:opt(oneOf(['consumer','producer'],'Consumer (default) or producer prices.')),from:opt(int('From year (default 1974).',1974,2100))},
  async(a,{http})=>{const L=await links(http);const r=await csv(http,a.level==='producer'?L.ppiHist:L.cpiHist);const ik=Object.keys(r[0]||{}).find(k=>/item/i.test(k))||'';const t=(a.item||'All food').toLowerCase();
   const names=[...new Set(r.map(x=>x[ik]))];const name=names.find(n=>n.toLowerCase()===t)||names.find(n=>n.toLowerCase().includes(t));if(!name)throw Error('No ERS price index named '+a.item+'. Items: '+names.join(', '));
   return {source:'USDA ERS, annual percent change, '+name,rows:r.filter(x=>x[ik]===name&&Number(x.Year)>=(a.from||1974)).map(x=>({year:Number(x.Year),changePercent:x['Percent change']===''?null:Number(x['Percent change'])}))};}),
]};
})();
