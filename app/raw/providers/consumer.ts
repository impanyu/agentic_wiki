import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Consumer protection, studied 2026-12-02 (open API; live calls): the CFPB Consumer Complaint Database.

export const cfpbComplaints:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://www.consumerfinance.gov/data-research/consumer-complaints/search/api/v1/';
return {id:'cfpb_complaints',name:'CFPB Consumer Complaint Database',description:'Every complaint about a US financial company sent to the Consumer Financial Protection Bureau since 2011 (8M+): companies, products (credit reports, mortgages, credit cards, debt collection…), issues, states and how companies responded.',tools:[
 tool('counts','Complaints counted by company, product, issue or state over a period, with filters.',{by:oneOf(['company','product','issue','state'],'Count by.'),from:opt(str('Received on or after (YYYY-MM-DD).',10,/^\d{4}-\d{2}-\d{2}$/)),to:opt(str('Received on or before (YYYY-MM-DD).',10,/^\d{4}-\d{2}-\d{2}$/)),product:opt(str('Product as the CFPB names it (e.g. "Mortgage", "Credit card", "Debt collection", "Checking or savings account").',80)),company:opt(str('Company as the CFPB names it (e.g. "WELLS FARGO & COMPANY").',120)),state:opt(str('Consumer\'s state (two letters).',2,/^[A-Z]{2}$/)),count:opt(int('How many groups (default 100, up to 3000).',1,3000))},
  async(a,{http})=>{const p=new URLSearchParams({size:'0'});if(a.from)p.set('date_received_min',a.from);if(a.to)p.set('date_received_max',a.to);if(a.product)p.set('product',a.product);if(a.company)p.set('company',a.company);if(a.state)p.set('state',a.state);
   const r=await http.json(API+'?'+p,{cacheMs:24*3600_000,timeoutMs:90_000}) as any;const agg=r.aggregations?.[a.by]?.[a.by]?.buckets||[];
   // Product and issue facets ignore their own filter (they are post-filter facets): apply it here.
   const rows=agg.filter((b:any)=>!(a.by==='product'&&a.product&&b.key!==a.product)).map((b:any)=>({[a.by]:b.key,complaints:b.doc_count,...(b['sub_product.raw']?{topSubProduct:b['sub_product.raw'].buckets?.[0]?.key||null}:{}),...(b['sub_issue.raw']?{topSubIssue:b['sub_issue.raw'].buckets?.[0]?.key||null}:{})}));
   rows.sort((p:any,q:any)=>q.complaints-p.complaints);
   return {source:'CFPB Consumer Complaint Database',total:r.hits?.total?.value??null,rows:rows.slice(0,a.count||100).map((x:any,i:number)=>({rank:i+1,...x}))};}),
 tool('complaints','The newest complaints matching filters (no narratives).',{company:opt(str('Company.',120)),product:opt(str('Product.',80)),state:opt(str('State.',2,/^[A-Z]{2}$/)),from:opt(str('From date.',10,/^\d{4}-\d{2}-\d{2}$/)),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const p=new URLSearchParams({size:String(a.count||100),no_aggs:'true',sort:'created_date_desc'});if(a.from)p.set('date_received_min',a.from);if(a.product)p.set('product',a.product);if(a.company)p.set('company',a.company);if(a.state)p.set('state',a.state);
   const r=await http.json(API+'?'+p,{cacheMs:24*3600_000,timeoutMs:90_000}) as any;
   return {source:'CFPB Consumer Complaint Database',rows:(r.hits?.hits||[]).map((h:any)=>{const s=h._source;return {id:s.complaint_id,received:String(s.date_received||'').slice(0,10),company:s.company,product:s.product,subProduct:s.sub_product||null,issue:s.issue,subIssue:s.sub_issue||null,state:s.state||null,response:s.company_response||null,timely:s.timely||null,submittedVia:s.submitted_via||null};})};}),
]};
})();
