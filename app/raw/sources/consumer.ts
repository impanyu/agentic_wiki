import type {SourceSpec} from '../spec';
// Consumer protection, studied 2026-12-02 (live calls). Implementation: app/raw/providers/consumer.ts.

export const cfpbComplaintsSpec:SourceSpec={
 id:'cfpb_complaints',name:'CFPB Consumer Complaint Database',publisher:'US Consumer Financial Protection Bureau',firstHand:true,homepage:'https://www.consumerfinance.gov/data-research/consumer-complaints/',docs:'https://cfpb.github.io/api/ccdb/api.html',
 terms:{licence:'US government work (public domain)',use:'Free reuse; the CFPB does not verify complaints.'},access:{auth:'none',notes:'Elasticsearch-backed search API with facets by company, product, issue and state.'},
 updates:'Daily.',coverage:'Complaints about consumer financial products since December 2011 (8M+), published after the company responds or 15 days pass.',
 operations:{
  counts:{means:'Complaints counted by company, product, issue or state.',params:{by:{type:'string',means:'Count by.',values:['company','product','issue','state'],required:true},from:{type:'string',means:'Received from (YYYY-MM-DD).'},to:{type:'string',means:'Received to (YYYY-MM-DD).'},product:{type:'string',means:'Product.',example:'Mortgage'},company:{type:'string',means:'Company.'},state:{type:'string',means:'State.'},count:{type:'integer',means:'How many groups.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'complaints',means:'Complaints',type:'number'},{name:'topSubProduct',means:'Most common sub-product',type:'string'},{name:'topSubIssue',means:'Most common sub-issue',type:'string'}]},
   examples:[{args:{by:'company',product:'Credit card',from:'2025-01-01',to:'2025-12-31'},finds:'Capital One, Citibank…'}],pitfalls:['Complaint counts grow with company size: compare per customer or per account where possible.','Credit-reporting complaints (Equifax, TransUnion, Experian) dominate totals, partly through mass-filed disputes.','Complaints are not verified findings of wrongdoing.']},
  complaints:{means:'The newest complaints matching filters.',params:{company:{type:'string',means:'Company.'},product:{type:'string',means:'Product.'},state:{type:'string',means:'State.'},from:{type:'string',means:'From date.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Complaint id',type:'id'},{name:'received',means:'Date received',type:'date'},{name:'company',means:'Company',type:'string'},{name:'product',means:'Product',type:'string'},{name:'issue',means:'Issue',type:'string'},{name:'response',means:'Company response',type:'string'},{name:'timely',means:'Timely response',type:'string'}]},examples:[{args:{company:'WELLS FARGO & COMPANY'},finds:'Its newest complaints.'}]},
 },
 check:{operation:'counts',args:{by:'product',from:'2025-01-01',to:'2025-12-31'},expect:{minRows:5,fields:['product','complaints']}},
};
