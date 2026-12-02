import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Charities and non-profits, studied 2026-12-02 (open bulk files and APIs; live calls): IRS Exempt Organizations Business
// Master File, ProPublica Nonprofit Explorer (IRS Form 990 data), Charity Commission for England and Wales register.

export const irsEo:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
// The Business Master File comes in four regional files; a state's file is smaller (eo_xx.csv).
const files=(state?:string)=>state?['https://www.irs.gov/pub/irs-soi/eo_'+state.toLowerCase()+'.csv']:[1,2,3,4].map(i=>'https://www.irs.gov/pub/irs-soi/eo'+i+'.csv');
return {id:'irs_eo',name:'IRS Exempt Organizations Business Master File',description:'Every US tax-exempt organisation registered with the IRS (~1.9 million: charities, foundations, associations, unions, clubs) with EIN, subsection, NTEE activity code, ruling year and latest reported assets, income and revenue.',tools:[
 tool('organizations','Organisations ranked by latest revenue, assets or income, optionally of a state, NTEE code prefix, 501(c) subsection or name words.',{by:A.oneOf(['revenue','assets','income'],'Rank by.'),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),ntee:opt(str('NTEE code prefix: a letter (B education, E health, T philanthropy…) or more, e.g. "B43" (universities).',4,/^[A-Z][0-9A-Z]{0,3}$/)),subsection:opt(str('501(c) subsection, two digits ("03" charities, "04" social welfare, "05" unions, "06" business leagues).',2,/^\d{2}$/)),name:opt(str('Name words.',100)),count:opt(int('How many (default 200, up to 10000).',1,10000))},
  async a=>{const d=await import('@/app/raw/dump');const col={revenue:'REVENUE_AMT',assets:'ASSET_AMT',income:'INCOME_AMT'}[a.by as string]!;const want=a.name?.toUpperCase();
   const top:any[]=[];const n=a.count||200;let floor=-1;
   for(const url of files(a.state)){const path=await d.dumpFile(url,{maxAgeHours:30*24,maxMB:400});
    for await(const r of d.records(path)){if(a.ntee&&!String(r.NTEE_CD||'').startsWith(a.ntee))continue;if(a.subsection&&r.SUBSECTION!==a.subsection)continue;if(want&&!String(r.NAME).includes(want))continue;
     const v=d.num(r[col]);if(v==null||v<=floor)continue;
     top.push({ein:r.EIN,name:r.NAME,city:r.CITY,state:r.STATE,subsection:r.SUBSECTION,ntee:r.NTEE_CD||null,ruling:r.RULING?String(r.RULING).slice(0,4):null,taxPeriod:r.TAX_PERIOD||null,revenueUsd:d.num(r.REVENUE_AMT),assetsUsd:d.num(r.ASSET_AMT),incomeUsd:d.num(r.INCOME_AMT)});
     if(top.length>n*4){top.sort((p,q)=>q[a.by+'Usd']-p[a.by+'Usd']);top.length=n;floor=top[n-1][a.by+'Usd'];}}}
   top.sort((p,q)=>q[a.by+'Usd']-p[a.by+'Usd']);return {source:'IRS EO BMF',rows:top.slice(0,n)};}),
]};
})();

export const propublicaNonprofits:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://projects.propublica.org/nonprofits/api/v2/';
return {id:'propublica_nonprofits',name:'ProPublica Nonprofit Explorer',description:'ProPublica\'s database of US non-profits\' IRS Form 990 filings since 2001: revenue, expenses, assets, contributions, programme revenue and executive pay share per year.',tools:[
 tool('search','Organisations by name words, optionally of a state, NTEE major group (1–10) or 501(c) subsection.',{query:str('Name words.',100),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),nteeGroup:opt(int('NTEE major group: 1 arts, 2 education, 3 environment, 4 health, 5 human services, 6 international, 7 public benefit, 8 religion, 9 mutual benefit, 10 unknown.',1,10)),subsection:opt(int('501(c) subsection (3 charities…).',2,92))},
  async(a,{http})=>{const p=new URLSearchParams({q:a.query});if(a.state)p.set('state[id]',a.state);if(a.nteeGroup)p.set('ntee[id]',String(a.nteeGroup));if(a.subsection)p.set('c_code[id]',String(a.subsection));
   const r=await http.json(API+'search.json?'+p,{cacheMs:7*24*3600_000}) as any;
   return {total:r.total_results,source:'ProPublica Nonprofit Explorer',rows:(r.organizations||[]).map((o:any)=>({ein:o.strein,name:o.name,subName:o.sub_name||null,city:o.city,state:o.state,ntee:o.ntee_code||null,subsection:o.subseccd??null}))};}),
 tool('filings','One organisation\'s Form 990 financials, year by year.',{ein:str('EIN (9 digits, dash optional).',10,/^\d{2}-?\d{7}$/)},
  async(a,{http})=>{const r=await http.json(API+'organizations/'+a.ein.replace('-','')+'.json',{cacheMs:7*24*3600_000}) as any;const o=r.organization||{};
   return {source:'ProPublica Nonprofit Explorer (IRS Form 990)',rows:(r.filings_with_data||[]).map((f:any)=>({name:o.name,ein:o.ein,taxYear:f.tax_prd_yr,periodEnd:String(f.tax_prd),form:['990','990-EZ','990-PF'][f.formtype]||String(f.formtype),revenueUsd:f.totrevenue??null,expensesUsd:f.totfuncexpns??null,assetsUsd:f.totassetsend??null,liabilitiesUsd:f.totliabend??null,contributionsUsd:f.totcntrbgfts??null,programRevenueUsd:f.totprgmrevnue??null,officerPayPct:f.pct_compnsatncurrofcr??null,pdf:f.pdf_url||null}))};}),
]};
})();

export const ukCharities:ProviderDef=(()=>{
const {str,int,opt,bool}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const URL='https://ccewuksprdoneregsadata1.blob.core.windows.net/data/txt/publicextract.charity.zip';
const day=(v:any)=>v?String(v).slice(0,10):null;
return {id:'uk_charities',name:'Charity Commission register (England and Wales)',description:'The register of every charity in England and Wales (~170,000 registered, 230,000 removed): number, name, status, registration and removal dates, latest income and expenditure, company number, activities.',tools:[
 tool('charities','Charities ranked by latest income (or by name words), registered only unless asked.',{name:opt(str('Name words.',100)),removed:opt(bool('Include removed charities.')),count:opt(int('How many (default 200, up to 10000).',1,10000))},
  async a=>{const d=await import('@/app/raw/dump');const path=await d.dumpFile(URL,{maxAgeHours:7*24,maxMB:200});const want=a.name?.toUpperCase();const rows:any[]=[];
   for await(const r of d.records(path,{sep:'\t',zipEntry:'publicextract.charity.txt'})){if(r.linked_charity_number!=='0')continue;if(!a.removed&&r.charity_registration_status!=='Registered')continue;if(want&&!String(r.charity_name).toUpperCase().includes(want))continue;
    rows.push({number:r.registered_charity_number,name:r.charity_name,status:r.charity_registration_status,type:r.charity_type||null,registered:day(r.date_of_registration),removed:day(r.date_of_removal),incomeGbp:d.num(r.latest_income),expenditureGbp:d.num(r.latest_expenditure),yearEnd:day(r.latest_acc_fin_period_end_date),companyNumber:r.charity_company_registration_number||null,web:r.charity_contact_web||null,activities:r.charity_activities?String(r.charity_activities).slice(0,300):null});}
   rows.sort((p,q)=>Number(q.incomeGbp??-1)-Number(p.incomeGbp??-1));return {source:'Charity Commission register extract',rows:rows.slice(0,a.count||200)};}),
]};
})();
