import type {SourceSpec} from '../spec';
// US federal finance and internet infrastructure, studied 2026-12-02 (live calls). Implementation: app/raw/providers/usfiscal.ts.

export const fiscaldataSpec:SourceSpec={
 id:'fiscaldata',name:'US Treasury Fiscal Data',publisher:'US Department of the Treasury, Bureau of the Fiscal Service',firstHand:true,homepage:'https://fiscaldata.treasury.gov',docs:'https://fiscaldata.treasury.gov/api-documentation/',
 terms:{licence:'US government work (public domain)',use:'Any use.'},access:{auth:'none',rateLimit:'Not stated; up to 10,000 rows a page.'},
 updates:'Daily to yearly per table.',coverage:'56 datasets, 180+ tables: national debt, Monthly Treasury Statement, Daily Treasury Statement, interest rates and expense, exchange rates, savings bonds, gold reserve.',country:'US',
 operations:{
  tables:{means:'Tables matching words, with endpoint, coverage and fields.',params:{query:{type:'string',means:'Words.',example:'debt'}},
   returns:{shape:'records',fields:[{name:'endpoint',means:'Endpoint (pass to data)',type:'id'},{name:'dataset',means:'Dataset',type:'string'},{name:'table',means:'Table',type:'string'},{name:'frequency',means:'Update frequency',type:'string'},{name:'from',means:'Earliest date',type:'date'},{name:'to',means:'Latest date',type:'date'},{name:'rows',means:'Row count',type:'number'},{name:'row',means:'What a row is',type:'string'},{name:'fields',means:'Fields (label, type)',type:'string'}]},
   examples:[{args:{query:'exchange rates'},finds:'Treasury Reporting Rates of Exchange.'}]},
  data:{means:'Rows of a table, newest first.',params:{endpoint:{type:'string',means:'Endpoint.',required:true,example:'/v2/accounting/od/debt_to_penny'},filter:{type:'string',means:'Filters field:op:value, comma-separated.',example:'record_date:gte:2025-01-01'},fields:{type:'string',means:'Fields.'},count:{type:'integer',means:'How many (default 100).'}},
   returns:{shape:'records',fields:[{name:'record_date',means:'Record date',type:'date'},{name:'(fields)',means:'The table\'s fields; labels and types in columns; amounts in US dollars',type:'object'}]},
   examples:[{args:{endpoint:'/v2/accounting/od/debt_to_penny',count:1},finds:'Today\'s total public debt outstanding.'}]},
 },
 check:{operation:'data',args:{endpoint:'/v2/accounting/od/debt_to_penny',count:3},expect:{minRows:3,fields:['record_date','tot_pub_debt_out_amt']}},
};
export const usaspendingSpec:SourceSpec={
 id:'usaspending',name:'USAspending',publisher:'US Department of the Treasury (DATA Act reporting by federal agencies)',firstHand:true,homepage:'https://www.usaspending.gov',docs:'https://api.usaspending.gov/docs/endpoints',
 terms:{licence:'US government work (public domain)',use:'Any use.'},access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Daily (agencies report monthly).',coverage:'Federal awards since FY2008: contracts, grants, loans, direct payments.',country:'US',
 operations:{
  top:{means:'Award spending of a fiscal year grouped by a category, largest first.',params:{by:{type:'string',means:'Group by.',values:['awarding_agency','awarding_subagency','recipient','state_territory','country','naics','psc','cfda','federal_account'],required:true},fiscalYear:{type:'integer',means:'Fiscal year.',required:true,example:'2025'},awardType:{type:'string',means:'Award type.',values:['contracts','grants','loans','direct_payments','all']},count:{type:'integer',means:'How many (default 100, up to 1000).'}},
   returns:{shape:'records',fields:[{name:'name',means:'Agency, recipient, state, industry or program',type:'string'},{name:'code',means:'Its code (agency abbreviation, DUNS, NAICS…)',type:'id'},{name:'id',means:'USAspending id',type:'id'},{name:'uei',means:'Recipient Unique Entity ID',type:'id'},{name:'amountUsd',means:'Obligated amount',type:'number',unit:'US$'},{name:'outlaysUsd',means:'Outlays (when given)',type:'number',unit:'US$'}]},
   examples:[{args:{by:'recipient',fiscalYear:2025,awardType:'contracts'},finds:'The largest federal contractors in FY2025 (Lockheed Martin first).'}],pitfalls:['"MULTIPLE RECIPIENTS" aggregates small or redacted awards: leave it out of company rankings.','Obligations, not outlays: money committed in the year.']},
 },
 check:{operation:'top',args:{by:'awarding_agency',fiscalYear:2025,count:5},expect:{minRows:5,fields:['name','amountUsd']}},
};
export const peeringdbSpec:SourceSpec={
 id:'peeringdb',name:'PeeringDB',publisher:'PeeringDB (non-profit; records maintained by each network and facility)',firstHand:true,homepage:'https://www.peeringdb.com',docs:'https://docs.peeringdb.com/api_specs/',
 terms:{licence:'PeeringDB Acceptable Use Policy (free use of public data)',use:'Reuse with attribution.'},access:{auth:'none',rateLimit:'Anonymous: 20 requests a minute.'},
 updates:'Live.',coverage:'1,300+ internet exchanges, 5,000+ data centres, 30,000+ networks worldwide.',
 operations:{
  exchanges:{means:'Internet exchanges by member networks.',params:{country:{type:'string',means:'ISO2.',example:'DE'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'id',means:'PeeringDB id',type:'id'},{name:'name',means:'Name',type:'string'},{name:'longName',means:'Long name',type:'string'},{name:'city',means:'City',type:'string'},{name:'country',means:'ISO2',type:'string'},{name:'continent',means:'Continent',type:'string'},{name:'networks',means:'Member networks',type:'number'},{name:'facilities',means:'Facilities present',type:'number'},{name:'ipv6',means:'IPv6 supported',type:'string'},{name:'website',means:'Website',type:'url'},{name:'status',means:'Status',type:'string'}]},
   examples:[{args:{count:20},finds:'The 20 largest exchanges (IX.br São Paulo, DE-CIX Frankfurt…).'}],pitfalls:['Members, not traffic: traffic volumes are on each exchange\'s own site.']},
  facilities:{means:'Data centres by connected networks.',params:{country:{type:'string',means:'ISO2.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Id',type:'id'},{name:'name',means:'Facility',type:'string'},{name:'operator',means:'Operator',type:'string'},{name:'city',means:'City',type:'string'},{name:'country',means:'ISO2',type:'string'},{name:'networks',means:'Networks present',type:'number'},{name:'exchanges',means:'Exchanges present',type:'number'},{name:'lat',means:'Latitude',type:'number'},{name:'lon',means:'Longitude',type:'number'},{name:'website',means:'Website',type:'url'}]},
   examples:[{args:{country:'DE'},finds:'German data centres, Frankfurt first.'}]},
  networks:{means:'Networks by name, AS number or type, most exchanges first.',params:{query:{type:'string',means:'Name words.'},asn:{type:'integer',means:'AS number.'},type:{type:'string',means:'Network type.',values:['NSP','Content','Cable/DSL/ISP','Enterprise','Educational/Research','Non-Profit','Route Server','Network Services','Route Collector','Government']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Id',type:'id'},{name:'name',means:'Network',type:'string'},{name:'asn',means:'AS number',type:'id'},{name:'type',means:'Type',type:'string'},{name:'scope',means:'Geographic scope',type:'string'},{name:'traffic',means:'Self-reported traffic band',type:'string'},{name:'prefixesV4',means:'IPv4 prefixes announced (max)',type:'number'},{name:'exchanges',means:'Exchange connections',type:'number'},{name:'facilities',means:'Facilities present',type:'number'},{name:'policy',means:'Peering policy',type:'string'},{name:'website',means:'Website',type:'url'}]},
   examples:[{args:{type:'Content',count:20},finds:'Content networks at the most exchanges (Cloudflare first).'}]},
 },
 check:{operation:'exchanges',args:{count:5},expect:{minRows:5,fields:['name','networks']}},
};
