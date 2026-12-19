import type {SourceSpec} from '../spec';
// CMS Provider Data Catalog, studied 2026-12-01 (data.cms.gov/provider-data DKAN datastore query API; live calls). Implementation: app/raw/providers/open-data.ts (cms).
export const cmsSpec:SourceSpec={
 id:'cms',name:'CMS provider data',publisher:'US Centers for Medicare & Medicaid Services',firstHand:true,
 homepage:'https://data.cms.gov/provider-data/',docs:'https://data.cms.gov/provider-data/docs',
 terms:{licence:'US government work (public domain)',use:'Any use.',attribution:'Centers for Medicare & Medicaid Services'},
 access:{auth:'none',rateLimit:'No published limit; pages of 500. Requests without a User-Agent are refused by the CDN.'},
 updates:'Monthly or quarterly per dataset (nextUpdateDate in each dataset\'s metadata).',
 coverage:'~100 datasets: hospitals (general information with overall star rating), doctors and clinicians (~2.7 M rows), nursing homes, dialysis, home health, hospice.',
 operations:{
  dataset:{means:'Rows of a provider dataset filtered by columns: Nebraska hospitals with their star rating, clinicians of a specialty in a state.',
   params:{dataset:{type:'string',means:'Dataset id.',required:true,example:'xubh-q36u'},conditions:{type:'list',means:'column=value conditions.',example:'state=NE'},sort:{type:'string',means:'Sort column.'},desc:{type:'string',means:'Descending.',values:['yes','no']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',paging:'500 a page',fields:[{name:'facility_id',means:'CMS certification number (hospitals)',type:'id'},{name:'facility_name',means:'Name',type:'string'},{name:'state',means:'State',type:'string'},
    {name:'hospital_overall_rating',means:'Overall star rating (hospitals; "Not Available" when too few measures)',unit:'stars (1–5)',type:'string'},{name:'(columns)',means:'Dataset-specific columns',type:'object'}]},
   examples:[{args:{dataset:'xubh-q36u',conditions:['state=NE']},finds:'Every Nebraska hospital with type, ownership and star rating.'}],
   pitfalls:['Values are text, including numbers and "Not Available".','Ratings cover Medicare quality measures only.']},
 },
 check:{operation:'dataset',args:{dataset:'xubh-q36u',conditions:['state=NE'],count:10},expect:{minRows:10,fields:['facility_id','facility_name','state']}},
};
