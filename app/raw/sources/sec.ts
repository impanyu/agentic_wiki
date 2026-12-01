import type {SourceSpec} from '../spec';
// SEC EDGAR XBRL APIs, studied 2026-12-01 (data.sec.gov frames and companyconcept; live calls). Implementation: app/raw/providers/usgov.ts (sec).
export const secSpec:SourceSpec={
 id:'sec',name:'SEC EDGAR financial data',publisher:'US Securities and Exchange Commission (values as filed by each company)',firstHand:true,
 homepage:'https://www.sec.gov/edgar',docs:'https://www.sec.gov/search-filings/edgar-application-programming-interfaces',
 terms:{licence:'US government work (public domain); filings are public records',use:'Any use. SEC fair-access policy: at most 10 requests a second and a User-Agent naming the organisation and a contact email.',attribution:'US SEC EDGAR'},
 access:{auth:'none',keyEnv:'SEC_USER_AGENT',rateLimit:'10 requests a second per address.',notes:'SEC_USER_AGENT should be "Organisation contact@domain" (fair-access policy); without it the site\'s default User-Agent is sent.'},
 updates:'Within minutes of each filing; frames are rebuilt continuously.',
 coverage:'~10,000 US-listed companies and foreign filers using XBRL (2009 onward).',
 operations:{
  frame:{means:'One reported concept for every filer in a period: the largest US companies by revenue in 2024, by total assets at the end of 2024.',
   params:{concept:{type:'string',means:'XBRL concept.',example:'RevenueFromContractWithCustomerExcludingAssessedTax',required:true},taxonomy:{type:'string',means:'Taxonomy.',values:['us-gaap','ifrs-full','dei']},
    unit:{type:'string',means:'Unit.',example:'USD'},period:{type:'string',means:'CY2024, CY2024Q4 or CY2024Q4I.',example:'CY2024',required:true},count:{type:'integer',means:'How many, largest first.'}},
   returns:{shape:'records',fields:[{name:'cik',means:'SEC company id',type:'id'},{name:'company',means:'Company name as filed',type:'string'},{name:'location',means:'Business location (US-CA, or country)',type:'string'},
    {name:'start',means:'Period start (duration concepts)',type:'date'},{name:'end',means:'Period end',type:'date'},{name:'value',means:'Reported value',unit:'the unit asked (USD)',type:'number'},{name:'filing',means:'Accession number of the filing',type:'id'}]},
   examples:[{args:{concept:'RevenueFromContractWithCustomerExcludingAssessedTax',period:'CY2024'},finds:'Revenue of every filer for calendar 2024 (fiscal years mapped to the nearest calendar year).'},{args:{concept:'Assets',period:'CY2024Q4I'},finds:'Total assets at the end of 2024.'}],
   pitfalls:['Companies tag revenue differently: Revenues, RevenueFromContractWithCustomerExcludingAssessedTax, SalesRevenueNet — combine the concepts per company.','Fiscal years are mapped to the nearest calendar period (Walmart FY ending Jan 2025 = CY2024).','Foreign filers use ifrs-full and their own currency.','Only XBRL filers: private companies and most non-US firms are absent.']},
  company:{means:'One company\'s history of a concept.',params:{cik:{type:'integer',means:'CIK.',required:true,example:'320193'},concept:{type:'string',means:'Concept.',required:true},taxonomy:{type:'string',means:'Taxonomy.',values:['us-gaap','ifrs-full','dei']}},
   returns:{shape:'records',fields:[{name:'period',means:'Calendar frame (CY2024, CY2024Q2)',type:'string'},{name:'value',means:'Value',type:'number'},{name:'form',means:'Form (10-K, 10-Q)',type:'string'}]},
   examples:[{args:{cik:320193,concept:'NetIncomeLoss'},finds:'Apple\'s net income by year and quarter.'}]},
 },
 check:{operation:'company',args:{cik:320193,concept:'Assets'},expect:{minRows:10,fields:['period','value','form']}},
};
