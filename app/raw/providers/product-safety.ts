import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Product recalls and safety alerts outside the US (US: cpsc, nhtsa, openfda). Specs: app/raw/sources/product-safety.ts.

const psTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const psRank=(m:Map<string,number>,count:number,key:string,total?:number)=>[...m.entries()].sort((p,q)=>q[1]-p[1]).slice(0,count).map(([k,n],i)=>({rank:i+1,[key]:k,alerts:n,...(total?{share:Math.round(n/total*1000)/10}:{})}));

// Health Canada "Recalls and Safety Alerts" open data (studied 2026-12-03): recalls-rappels.canada.ca/sites/default/files/
// opendata-donneesouvertes/HCRSAMOpenData.json (about 16 MB, about 34,500 entries; refreshed daily; Open Government
// Licence - Canada). One entry per recall or alert from Health Canada, the Canadian Food Inspection Agency and Transport
// Canada: title, product, issue, category, recall class, last updated, archived flag. The "What you should do" text
// (which often names company contact emails and phone numbers) is not returned.
export const healthCanadaRecalls:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://recalls-rappels.canada.ca/sites/default/files/opendata-donneesouvertes/HCRSAMOpenData.json';
const ORG:Record<string,string>={TC:'Transport Canada (vehicles)',CFIA:'Canadian Food Inspection Agency (food)','Consumer product safety':'Health Canada (consumer products)','Medical devices':'Health Canada (medical devices)','Drugs and health products':'Health Canada (drugs and health products)','Marketed health products':'Health Canada (marketed health products)','Controlled substances and cannabis':'Health Canada (controlled substances and cannabis)','Communications and Public Affairs Branch':'Health Canada (public advisories)',HC:'Health Canada'};
type E={id:string;title:string;product:string;issue:string|null;category:string|null;organization:string;recallClass:string|null;updated:string|null;archived:boolean;url:string};
let memo:{at:number;rows:E[]}|null=null;
const load=async():Promise<E[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');
 const p=await d.dumpFile(URL,{maxAgeHours:24,maxMB:80,key:'hc-recalls.json'});const j=JSON.parse((await readFile(p,'utf8')).replace(/^﻿/,''));
 const v=(s:any)=>{const t=String(s??'').trim();return t&&t!=='--'?t:null;};
 const rows:E[]=(j as any[]).map(x=>({id:String(x.NID),title:String(x.Title||'').replace(/\s+/g,' ').trim(),product:String(x.Product||x.Title||'').replace(/\s+/g,' ').trim(),issue:v(x.Issue),category:v(x.Category),organization:ORG[x.Organization]||String(x.Organization||''),recallClass:v(x['Recall class']),updated:v(x['Last updated']),archived:String(x.Archived)==='1',url:String(x.URL||'')})).filter(e=>e.title);
 if(rows.length<20000)throw Error('Health Canada recalls parsed to only '+rows.length+' entries.');memo={at:Date.now(),rows};return rows;};
const ORGS=['vehicles','food','consumer','medical','drugs'];
const orgOk=(e:E,o?:string)=>!o||e.organization.toLowerCase().includes(o==='consumer'?'consumer products':o==='medical'?'medical devices':o==='drugs'?'drugs':o==='food'?'food':'vehicles');
const filt=(r:E[],a:any)=>{if(a.organization)r=r.filter(e=>orgOk(e,a.organization));if(a.category){const c=a.category.toLowerCase();r=r.filter(e=>(e.category||'').toLowerCase()===c);}if(a.since)r=r.filter(e=>(e.updated||'')>=a.since);if(a.current)r=r.filter(e=>!e.archived);return r;};
const common={organization:opt(oneOf(ORGS,'Only one publisher area: vehicles (Transport Canada), food (CFIA), consumer products, medical devices, drugs.')),since:opt(str('Only entries last updated on or after this date (YYYY-MM-DD).',10,/^\d{4}(-\d\d(-\d\d)?)?$/))};
return {id:'health_canada_recalls',name:'Canada recalls and safety alerts',description:'Every recall and safety alert published on the Government of Canada\'s Recalls and Safety Alerts site (about 34,500): consumer products, food (CFIA), vehicles (Transport Canada), medical devices, drugs and natural health products, with product, issue, category and recall class.',tools:[
 psTool('categories','Product categories ranked by number of recalls and alerts.',{...common,count:opt(int('How many (default 50).',1,300))},
  async(a)=>{const r=filt(await load(),a);const m=new Map<string,number>();for(const e of r)if(e.category)m.set(e.category,(m.get(e.category)||0)+1);return {source:'Health Canada, Recalls and Safety Alerts',total:r.length,rows:psRank(m,a.count||50,'category',r.length)};}),
 psTool('issues','Issues (hazards: Salmonella, allergens, brakes, airbags, fire hazard…) ranked by number of recalls, optionally in one category.',{...common,category:opt(str('Exact category, e.g. "Food", "Car", "Toys and games".',80)),count:opt(int('How many (default 50).',1,300))},
  async(a)=>{const r=filt(await load(),a);const m=new Map<string,number>();for(const e of r)if(e.issue)m.set(e.issue,(m.get(e.issue)||0)+1);return {source:'Health Canada, Recalls and Safety Alerts',total:r.length,rows:psRank(m,a.count||50,'issue',r.length)};}),
 psTool('search','Recalls and alerts matching words in the title or product, a category, issue or publisher area; newest first.',{query:opt(str('Words in the title or product name.',80)),...common,category:opt(str('Exact category.',80)),issue:opt(str('Issue contains, e.g. "Salmonella", "Airbag".',60)),recallClass:opt(str('Recall class, e.g. "Type I", "Class 1".',20)),current:opt(A.bool('Only entries not archived.')),count:opt(int('How many (default 50).',1,2000))},
  async(a)=>{let r=filt(await load(),a);if(a.query){const t=a.query.toLowerCase();r=r.filter(e=>(e.title+' '+e.product).toLowerCase().includes(t));}if(a.issue){const t=a.issue.toLowerCase();r=r.filter(e=>(e.issue||'').toLowerCase().includes(t));}if(a.recallClass){const t=a.recallClass.toLowerCase();r=r.filter(e=>(e.recallClass||'').toLowerCase().includes(t));}
   r=[...r].sort((p,q)=>(q.updated||'').localeCompare(p.updated||'')||Number(q.id)-Number(p.id));
   return {source:'Health Canada, Recalls and Safety Alerts',total:r.length,rows:r.slice(0,a.count||50).map(e=>({title:e.title,product:e.product,category:e.category,issue:e.issue,recallClass:e.recallClass,organization:e.organization,lastUpdated:e.updated,archived:e.archived?'yes':'no',id:e.id,url:e.url}))};}),
]};
})();

// UK Office for Product Safety and Standards (studied 2026-12-03): "Product safety alerts, reports and recalls" finder
// on GOV.UK, read through the GOV.UK search API www.gov.uk/api/search.json?filter_format=product_safety_alert_report_recall
// (about 3,900 documents since 2021; pages of up to 1,000; Open Government Licence v3.0). Each has title, link, alert
// type, product category, risk level, measures and alert date. Read at most every 12 hours.
export const ukProductSafety:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://www.gov.uk/api/search.json?filter_format=product_safety_alert_report_recall&order=-public_timestamp&fields=title,link,public_timestamp,description,product_alert_type,product_category,product_risk_level,product_measure_type,product_recall_alert_date&count=1000&start=';
type E={title:string;product:string;type:string;category:string;risk:string;measures:string[];date:string|null;description:string;url:string};
let memo:{at:number;rows:E[]}|null=null;
const lab=(s:any)=>String(s||'').replace(/-/g,' ').replace(/^./,c=>c.toUpperCase());
const load=async(http:any):Promise<E[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;const rows:E[]=[];
 for(let s=0;s<20000;s+=1000){const j=await http.json(B+s,{cacheMs:12*3600_000,timeoutMs:60_000});const res:any[]=j.results||[];
  for(const x of res){const t=String(x.title||'').trim();rows.push({title:t,product:t.replace(/^(Product (Recall|Safety Alert|Safety Report|Report)|Recall|Alert)\s*:\s*/i,'').replace(/\s*\([^)]*\)\s*$/,'').trim(),type:lab(x.product_alert_type)||'Not stated',category:lab(x.product_category)||'Not stated',risk:lab(x.product_risk_level)||'Not provided',measures:(x.product_measure_type||[]).map(lab),date:x.product_recall_alert_date||String(x.public_timestamp||'').slice(0,10)||null,description:String(x.description||'').trim(),url:'https://www.gov.uk'+x.link});}
  if(res.length<1000||s+1000>=Number(j.total||0))break;}
 if(rows.length<3000)throw Error('UK product safety finder returned only '+rows.length+' documents.');memo={at:Date.now(),rows};return rows;};
const TYPES=['product-recall','product-safety-alert','product-safety-report'];
const filt=(r:E[],a:any)=>{if(a.type){const t=lab(a.type).toLowerCase();r=r.filter(e=>e.type.toLowerCase()===t);}if(a.category){const c=a.category.toLowerCase().replace(/-/g,' ');r=r.filter(e=>e.category.toLowerCase().includes(c));}if(a.risk){const c=a.risk.toLowerCase();r=r.filter(e=>e.risk.toLowerCase().startsWith(c));}if(a.since)r=r.filter(e=>(e.date||'')>=a.since);return r;};
const common={type:opt(oneOf(TYPES,'Only recalls, safety alerts or safety reports.')),risk:opt(oneOf(['serious','high','medium','low','not provided'],'Risk level.')),since:opt(str('Only from this date (YYYY-MM-DD).',10,/^\d{4}(-\d\d(-\d\d)?)?$/))};
return {id:'uk_product_safety',name:'UK product safety alerts, reports and recalls (OPSS)',description:'Every product safety alert, report and recall published by the UK Office for Product Safety and Standards on GOV.UK since 2021 (about 3,900): product, category (electrical appliances, toys, cosmetics, childcare articles…), risk level, measures taken and date.',tools:[
 psTool('categories','Product categories ranked by recalls and alerts, with how many were serious risk.',{...common,count:opt(int('How many (default 50).',1,100))},
  async(a,{http})=>{const r=filt(await load(http),a);const m=new Map<string,{n:number;serious:number;latest:string}>();for(const e of r){const o=m.get(e.category)||{n:0,serious:0,latest:''};o.n++;if(e.risk==='Serious')o.serious++;if((e.date||'')>o.latest)o.latest=e.date||'';m.set(e.category,o);}
   return {source:'UK Office for Product Safety and Standards (GOV.UK)',total:r.length,rows:[...m.entries()].sort((p,q)=>q[1].n-p[1].n).slice(0,a.count||50).map(([c,o],i)=>({rank:i+1,category:c,alerts:o.n,serious:o.serious,share:Math.round(o.n/r.length*1000)/10,latest:o.latest||null}))};}),
 psTool('by_year','Recalls, alerts and reports per year.',{category:opt(str('Category contains, e.g. "electrical", "toys", "cosmetics".',80))},
  async(a,{http})=>{const r=filt(await load(http),a);const m=new Map<string,Record<string,number>>();for(const e of r){if(!e.date)continue;const y=e.date.slice(0,4);const o=m.get(y)||{total:0,recalls:0,alerts:0,reports:0,serious:0};o.total++;if(/recall/i.test(e.type))o.recalls++;else if(/alert/i.test(e.type))o.alerts++;else o.reports++;if(e.risk==='Serious')o.serious++;m.set(y,o);}
   return {source:'UK Office for Product Safety and Standards (GOV.UK)',rows:[...m.entries()].sort((p,q)=>p[0].localeCompare(q[0])).map(([y,o])=>({year:Number(y),...o}))};}),
 psTool('search','Recalls and alerts matching words in the title or description, a category, type or risk level; newest first.',{query:opt(str('Words in the title or description (brand, product).',80)),category:opt(str('Category contains.',80)),...common,count:opt(int('How many (default 50).',1,4000))},
  async(a,{http})=>{let r=filt(await load(http),a);if(a.query){const t=a.query.toLowerCase();r=r.filter(e=>(e.title+' '+e.description).toLowerCase().includes(t));}r=[...r].sort((p,q)=>(q.date||'').localeCompare(p.date||''));
   return {source:'UK Office for Product Safety and Standards (GOV.UK)',total:r.length,rows:r.slice(0,a.count||50).map(e=>({product:e.product,type:e.type,category:e.category,risk:e.risk,date:e.date,measures:e.measures.join(', ')||null,description:e.description,url:e.url}))};}),
]};
})();

// EU Safety Gate (studied 2026-12-03): the European Commission's rapid alert system for dangerous non-food products.
// List of weekly reports: ec.europa.eu/safety-gate-alerts/api/download/weeklyReport/list/xml/en (about 1,130 reports since
// 2005, one each Friday); each report: .../weeklyReport/detail/xml/{id}?language=en (about 250 KB, 30-90 alerts with
// category, product, brand, model, risk type, danger, measures, notifying country, country of origin, risk level). These
// are the documented XML downloads listed on data.europa.eu; the site's internal JSON API is not used. Reuse under the
// Commission's reuse policy (CC BY 4.0). Past reports are kept 30 days, the newest 12 hours.
export const euSafetyGate:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const LIST='https://ec.europa.eu/safety-gate-alerts/api/download/weeklyReport/list/xml/en';
type W={id:string;ref:string;date:string;url:string};
type N={caseNumber:string;date:string|null;week:string;category:string|null;product:string|null;brand:string|null;name:string|null;model:string|null;riskType:string|null;danger:string|null;measures:string|null;notifyingCountry:string|null;origin:string|null;type:string|null;level:string|null;url:string|null};
const reports=new Map<string,N[]>();
const cd=(s:string|undefined)=>{if(s==null)return null;const t=s.replace(/^\s*<!\[CDATA\[/,'').replace(/\]\]>\s*$/,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/\s+/g,' ').trim();return t||null;};
const tag=(b:string,t:string)=>{const m=new RegExp('<'+t+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+t+'>').exec(b);return cd(m?.[1]);};
const list=async(http:any):Promise<W[]>=>{const x:string=await http.text(LIST,{cacheMs:12*3600_000,timeoutMs:60_000});
 const w=[...x.matchAll(/<weeklyReport>([\s\S]*?)<\/weeklyReport>/g)].map(m=>{const b=m[1];const u=cd(tag(b,'URL')||'')||'';const d=/^(\d\d)\/(\d\d)\/(\d{4})$/.exec(tag(b,'publicationDate')||'');return {id:(/detail\/xml\/(\d+)/.exec(u)||[])[1]||'',ref:tag(b,'reference')||'',date:d?d[3]+'-'+d[2]+'-'+d[1]:'',url:u};}).filter(r=>r.id&&r.date);
 if(w.length<500)throw Error('Safety Gate report list parsed to only '+w.length+' reports.');return w.sort((p,q)=>q.date.localeCompare(p.date));};
const report=async(http:any,w:W,newest:boolean):Promise<N[]>=>{const k=w.id+(newest?'n':'');const hit=reports.get(k);if(hit)return hit;
 const x:string=await http.text(w.url,{cacheMs:(newest?12:30*24)*3600_000,timeoutMs:60_000});
 const rows=[...x.matchAll(/<notifications\b[^>]*>([\s\S]*?)<\/notifications>/g)].map(m=>{const b=m[1];const d=/^(\d\d)-(\d\d)-(\d{4})$/.exec(tag(b,'publicationDate')||'');
  return {caseNumber:tag(b,'caseNumber')||'',date:d?d[3]+'-'+d[2]+'-'+d[1]:w.date,week:w.ref.replace(/^Report-/,''),category:tag(b,'category'),product:tag(b,'product'),brand:tag(b,'brand'),name:tag(b,'name'),model:tag(b,'type_numberOfModel'),riskType:tag(b,'riskType'),danger:tag(b,'danger'),measures:(tag(b,'measures')||'').replace(/([^\s;])(?=(Type of economic operator|Category of measure|Date of entry into force))/g,'$1; ')||null,notifyingCountry:tag(b,'notifyingCountry'),origin:tag(b,'countryOfOrigin'),type:tag(b,'type'),level:tag(b,'level'),url:tag(b,'reference')};});
 if(!newest)reports.set(k,rows);return rows;};
const load=async(http:any,a:any):Promise<{rows:N[];from:string;to:string;reports:number}>=>{const w=(await list(http)).slice(0,a.weeks||26);const rows:N[]=[];
 for(let i=0;i<w.length;i++)rows.push(...await report(http,w[i],i<2));
 let r=rows;if(a.category){const c=a.category.toLowerCase();r=r.filter(e=>(e.category||'').toLowerCase().includes(c));}if(a.riskType){const c=a.riskType.toLowerCase();r=r.filter(e=>(e.riskType||'').toLowerCase().includes(c));}if(a.origin){const c=a.origin.toLowerCase();r=r.filter(e=>(e.origin||'').toLowerCase().includes(c));}if(a.notifyingCountry){const c=a.notifyingCountry.toLowerCase();r=r.filter(e=>(e.notifyingCountry||'').toLowerCase().includes(c));}if(a.level)r=r.filter(e=>(e.level||'').toLowerCase().startsWith(a.level));
 return {rows:r,from:w[w.length-1]?.date||'',to:w[0]?.date||'',reports:w.length};};
const weeks=opt(int('How many recent weekly reports to read (default 26 = about six months; up to 260). Each report is one request the first time.',1,260));
const common={category:opt(str('Category contains, e.g. "Toys", "Cosmetics", "Electrical appliances", "Motor vehicles".',80)),riskType:opt(str('Risk type contains, e.g. "Chemical", "Choking", "Electric shock", "Injuries".',60)),origin:opt(str('Country of origin contains, e.g. "China".',60)),notifyingCountry:opt(str('Notifying country contains, e.g. "Germany".',60)),level:opt(oneOf(['serious','high','medium','low','other'],'Risk level.'))};
const BY:Record<string,keyof N>={category:'category',origin:'origin',notifyingCountry:'notifyingCountry',riskType:'riskType',brand:'brand',product:'product',level:'level'};
return {id:'eu_safety_gate',name:'EU Safety Gate (dangerous non-food products)',description:'The European Commission\'s Safety Gate rapid alert system: weekly reports of dangerous non-food consumer and professional products found in the EU/EEA since 2005 (toys, cosmetics, electrical appliances, motor vehicles, jewellery…), with brand, model, risk type, danger, measures, notifying country and country of origin.',tools:[
 psTool('ranking','Alerts counted and ranked by category, country of origin, notifying country, risk type, brand, product or risk level over recent weekly reports.',{by:oneOf(Object.keys(BY),'Group by.'),weeks,...common,count:opt(int('How many (default 50).',1,500))},
  async(a,{http})=>{const {rows,from,to,reports}=await load(http,a);const k=BY[a.by]!;const m=new Map<string,number>();for(const e of rows){const v=e[k];if(!v)continue;for(const p of (k==='riskType'?String(v).split(/\s*,\s*/):[String(v)]))m.set(p,(m.get(p)||0)+1);}
   return {source:'European Commission, Safety Gate weekly reports '+from+' to '+to+' ('+reports+' reports)',total:rows.length,rows:psRank(m,a.count||50,a.by,rows.length)};}),
 psTool('weeks','Weekly reports with their number of alerts (newest first).',{weeks},
  async(a,{http})=>{const w=(await list(http)).slice(0,a.weeks||26);const out=[];for(let i=0;i<w.length;i++){const r=await report(http,w[i],i<2);out.push({report:w[i].ref,date:w[i].date,alerts:r.length,serious:r.filter(e=>/^serious/i.test(e.level||'')).length,url:w[i].url});}return {source:'European Commission, Safety Gate',rows:out};}),
 psTool('search','Alerts matching words in the product, brand, name, model or danger text, newest first.',{query:opt(str('Words (brand, product, model, substance).',80)),weeks,...common,count:opt(int('How many (default 50).',1,5000))},
  async(a,{http})=>{let {rows}=await load(http,a);if(a.query){const t=a.query.toLowerCase();rows=rows.filter(e=>[e.product,e.brand,e.name,e.model,e.danger].join(' ').toLowerCase().includes(t));}rows=[...rows].sort((p,q)=>(q.date||'').localeCompare(p.date||''));
   return {source:'European Commission, Safety Gate',total:rows.length,rows:rows.slice(0,a.count||50).map(e=>({caseNumber:e.caseNumber,date:e.date,category:e.category,product:e.product,brand:e.brand,name:e.name,model:e.model,riskType:e.riskType,level:e.level,danger:e.danger,measures:e.measures,notifyingCountry:e.notifyingCountry,origin:e.origin,userType:e.type,url:e.url}))};}),
]};
})();

// UK Food Standards Agency food alerts API (studied 2026-12-03): data.food.gov.uk/food-alerts/id?_limit=5000 returns
// every alert since January 2018 (about 1,400; 2.7 MB) in one call: allergy alerts (AA), product recall information
// notices (PRIN) and food alerts for action (FAFA), with reporting business, products, allergens, pathogen risk and
// nations. Open Government Licence v3.0. Updates to an alert are separate entries ("...-update-1"). Read every 12 hours.
export const fsaFoodAlerts:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://data.food.gov.uk/food-alerts/id?_limit=5000';
const TYPE:Record<string,string>={AA:'Allergy alert',PRIN:'Product recall',FAFA:'Food alert for action'};
type E={id:string;title:string;type:string;business:string|null;date:string;products:string[];allergens:string[];pathogens:string[];risk:string|null;nations:string[];update:boolean;url:string};
let memo:{at:number;rows:E[]}|null=null;
const lbl=(x:any)=>Array.isArray(x?.label)?x.label[0]:x?.label||(typeof x==='string'?x:null);
const load=async(http:any):Promise<E[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;const j=await http.json(URL,{cacheMs:12*3600_000,timeoutMs:120_000});
 const rows:E[]=(j.items||[]).map((x:any)=>{const t=(x.type||[]).map((s:string)=>s.split('/').pop()).find((s:string)=>TYPE[s])||'';const pr:any[]=x.problem||[];
  return {id:String(x.notation||''),title:String(x.title||'').trim(),type:TYPE[t]||'Alert',business:x.reportingBusiness?.commonName?String(x.reportingBusiness.commonName).replace(/^Update \d+\s*-\s*/i,'').trim():null,date:String(x.created||'').slice(0,10),products:(x.productDetails||[]).map((p:any)=>String(p.productName||'').trim()).filter(Boolean),
   allergens:[...new Set(pr.flatMap(p=>(p.allergen||[]).map(lbl)).filter(Boolean))] as string[],pathogens:[...new Set(pr.flatMap(p=>[].concat(p.pathogenRisk||[]).map(lbl)).filter(Boolean))] as string[],risk:pr.map(p=>String(p.riskStatement||'').replace(/\s+/g,' ').trim()).filter(Boolean).join(' ')||null,nations:[...new Set((x.country||[]).map(lbl).filter(Boolean))] as string[],update:/-update-\d+$/i.test(String(x.notation||'')),url:String(x.alertURL||'')};});
 if(rows.length<1000)throw Error('FSA food alerts returned only '+rows.length+' alerts.');memo={at:Date.now(),rows};return rows;};
const TYPES=['allergy','recall','action'];
const filt=(r:E[],a:any)=>{if(!a.includeUpdates)r=r.filter(e=>!e.update);if(a.type)r=r.filter(e=>e.type===(a.type==='allergy'?TYPE.AA:a.type==='recall'?TYPE.PRIN:TYPE.FAFA));if(a.since)r=r.filter(e=>e.date>=a.since);if(a.allergen){const c=a.allergen.toLowerCase();r=r.filter(e=>e.allergens.some(x=>x.toLowerCase().includes(c)));}return r;};
const common={type:opt(oneOf(TYPES,'Allergy alerts, product recalls or food alerts for action.')),since:opt(str('Only from this date (YYYY-MM-DD).',10,/^\d{4}(-\d\d(-\d\d)?)?$/)),includeUpdates:opt(A.bool('Count updates to an alert as separate alerts (default no).'))};
const BY=['business','allergen','pathogen','year'];
return {id:'fsa_food_alerts',name:'UK Food Standards Agency food alerts',description:'Every food allergy alert, product recall and food alert for action issued by the UK Food Standards Agency since 2018 (about 1,200 alerts plus updates): business, products, undeclared allergens (milk, gluten, peanuts…), pathogen (Salmonella, Listeria…) and date.',tools:[
 psTool('ranking','Alerts counted and ranked by business (retailer or producer), allergen, pathogen or year.',{by:oneOf(BY,'Group by.'),...common,allergen:opt(str('Only alerts for this allergen, e.g. "peanuts".',60)),count:opt(int('How many (default 50).',1,500))},
  async(a,{http})=>{const r=filt(await load(http),a);const m=new Map<string,number>();for(const e of r){const ks=a.by==='business'?(e.business?[e.business]:[]):a.by==='allergen'?e.allergens:a.by==='pathogen'?e.pathogens:[e.date.slice(0,4)];for(const k of ks)m.set(k,(m.get(k)||0)+1);}
   const rows=a.by==='year'?[...m.entries()].sort((p,q)=>p[0].localeCompare(q[0])).map(([k,n])=>({year:Number(k),alerts:n})):psRank(m,a.count||50,a.by,r.length);
   return {source:'UK Food Standards Agency food alerts',total:r.length,rows};}),
 psTool('search','Alerts matching words in the title, business or products, newest first.',{query:opt(str('Words (business, product, allergen).',80)),...common,allergen:opt(str('Allergen contains.',60)),count:opt(int('How many (default 50).',1,2000))},
  async(a,{http})=>{let r=filt(await load(http),a);if(a.query){const t=a.query.toLowerCase();r=r.filter(e=>[e.title,e.business||'',...e.products].join(' ').toLowerCase().includes(t));}r=[...r].sort((p,q)=>q.date.localeCompare(p.date)||q.id.localeCompare(p.id));
   return {source:'UK Food Standards Agency food alerts',total:r.length,rows:r.slice(0,a.count||50).map(e=>({title:e.title,type:e.type,business:e.business,date:e.date,products:e.products.join('; ')||null,allergens:e.allergens.join(', ')||null,pathogens:e.pathogens.join(', ')||null,nations:e.nations.join(', ')||null,risk:e.risk,id:e.id,url:e.url}))};}),
]};
})();
