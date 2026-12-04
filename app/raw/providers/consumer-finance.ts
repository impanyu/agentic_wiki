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
