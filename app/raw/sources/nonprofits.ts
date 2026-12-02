import type {SourceSpec} from '../spec';
// Charities and non-profits, studied 2026-12-02 (live calls). Implementation: app/raw/providers/nonprofits.ts.

export const irsEoSpec:SourceSpec={
 id:'irs_eo',name:'IRS Exempt Organizations Business Master File',publisher:'US Internal Revenue Service (Statistics of Income)',firstHand:true,homepage:'https://www.irs.gov/charities-non-profits/exempt-organizations-business-master-file-extract-eo-bmf',docs:'https://www.irs.gov/pub/irs-soi/eo_info.pdf',
 terms:{licence:'US government work (public domain)',use:'Free reuse.'},access:{auth:'none',notes:'Four regional CSV files (or one per state), read monthly.'},
 updates:'Monthly.',coverage:'Every organisation recognised as tax-exempt by the IRS (~1.9 million), with the financials of its latest return.',
 operations:{
  organizations:{means:'Organisations ranked by latest revenue, assets or income, filtered by state, NTEE prefix, subsection or name.',params:{by:{type:'string',means:'Rank by.',values:['revenue','assets','income'],required:true},state:{type:'string',means:'State.',example:'NE'},ntee:{type:'string',means:'NTEE code prefix.',example:'B43'},subsection:{type:'string',means:'501(c) subsection (two digits).',example:'03'},name:{type:'string',means:'Name words.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'ein',means:'EIN',type:'id'},{name:'name',means:'Name',type:'string'},{name:'city',means:'City',type:'string'},{name:'state',means:'State',type:'string'},{name:'subsection',means:'501(c) subsection',type:'string'},{name:'ntee',means:'NTEE activity code',type:'id'},{name:'ruling',means:'Year exemption was granted',type:'string'},{name:'taxPeriod',means:'Latest return period (YYYYMM)',type:'string'},{name:'revenueUsd',means:'Revenue (latest Form 990 line 12)',type:'number',unit:'USD'},{name:'assetsUsd',means:'Total assets',type:'number',unit:'USD'},{name:'incomeUsd',means:'Gross income (gross receipts)',type:'number',unit:'USD'}]},
   examples:[{args:{by:'assets',ntee:'B43'},finds:'Stanford ($68.7B assets), Yale…'}],pitfalls:['Churches and government units are not required to file: no financials (or absent).','Figures come from each organisation\'s latest return: years differ between rows (taxPeriod).','NTEE codes are missing for some organisations.']},
 },
 check:{operation:'organizations',args:{by:'revenue',state:'NE',count:5},expect:{minRows:5,fields:['name','revenueUsd']}},
};
export const propublicaNonprofitsSpec:SourceSpec={
 id:'propublica_nonprofits',name:'ProPublica Nonprofit Explorer',publisher:'ProPublica (from IRS Form 990 e-files)',firstHand:false,copyOf:'IRS Form 990 filings',homepage:'https://projects.propublica.org/nonprofits/',docs:'https://projects.propublica.org/nonprofits/api',
 terms:{licence:'Free API (ProPublica Data Store terms); the underlying IRS data is public domain',use:'Facts with attribution.',attribution:'ProPublica Nonprofit Explorer'},access:{auth:'none'},
 updates:'As the IRS releases e-filed returns (monthly).',coverage:'1.8M+ organisations; Form 990, 990-EZ and 990-PF financials since 2001.',
 operations:{
  search:{means:'Organisations by name words, with state, NTEE group or subsection filters.',params:{query:{type:'string',means:'Name words.',required:true,example:'red cross'},state:{type:'string',means:'State.'},nteeGroup:{type:'integer',means:'NTEE major group 1–10.'},subsection:{type:'integer',means:'501(c) subsection.'}},
   returns:{shape:'records',fields:[{name:'ein',means:'EIN',type:'id'},{name:'name',means:'Name',type:'string'},{name:'subName',means:'Secondary name',type:'string'},{name:'city',means:'City',type:'string'},{name:'state',means:'State',type:'string'},{name:'ntee',means:'NTEE code',type:'id'},{name:'subsection',means:'501(c) subsection',type:'number'}]},
   examples:[{args:{query:'red cross',state:'DC'},finds:'American National Red Cross, EIN 53-0196605.'}],pitfalls:['Search only: no ranking by revenue (use irs_eo to rank, then filings for history).']},
  filings:{means:'One organisation\'s Form 990 financials year by year.',params:{ein:{type:'string',means:'EIN.',required:true,example:'53-0196605'}},
   returns:{shape:'records',fields:[{name:'name',means:'Name',type:'string'},{name:'ein',means:'EIN',type:'id'},{name:'taxYear',means:'Tax year',type:'number'},{name:'periodEnd',means:'Period end (YYYYMM)',type:'string'},{name:'form',means:'990, 990-EZ or 990-PF',type:'string'},{name:'revenueUsd',means:'Total revenue',type:'number',unit:'USD'},{name:'expensesUsd',means:'Total functional expenses',type:'number',unit:'USD'},{name:'assetsUsd',means:'Total assets (year end)',type:'number',unit:'USD'},{name:'liabilitiesUsd',means:'Total liabilities',type:'number',unit:'USD'},{name:'contributionsUsd',means:'Contributions and grants',type:'number',unit:'USD'},{name:'programRevenueUsd',means:'Programme service revenue',type:'number',unit:'USD'},{name:'officerPayPct',means:'Officer compensation share of expenses',type:'number'},{name:'pdf',means:'The return as filed',type:'url'}]},
   examples:[{args:{ein:'53-0196605'},finds:'Red Cross revenue $3.8B (FY2024).'}]},
 },
 check:{operation:'filings',args:{ein:'53-0196605'},expect:{minRows:5,fields:['taxYear','revenueUsd']}},
};
export const ukCharitiesSpec:SourceSpec={
 id:'uk_charities',name:'Charity Commission register (England and Wales)',publisher:'Charity Commission for England and Wales',firstHand:true,homepage:'https://register-of-charities.charitycommission.gov.uk',docs:'https://register-of-charities.charitycommission.gov.uk/register/full-register-download',
 terms:{licence:'Open Government Licence v3.0',use:'Free reuse with attribution.',attribution:'Contains public sector information licensed under the Open Government Licence v3.0.'},access:{auth:'none',notes:'Daily register extract (zipped tab-separated file), read weekly.'},
 updates:'Daily.',coverage:'Every charity registered in England and Wales since 1960s (~170,000 registered, ~230,000 removed); Scotland and Northern Ireland have their own registers.',
 operations:{
  charities:{means:'Charities ranked by latest income, optionally by name words or including removed ones.',params:{name:{type:'string',means:'Name words.',example:'oxfam'},removed:{type:'boolean',means:'Include removed charities.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'number',means:'Registered charity number',type:'id'},{name:'name',means:'Name',type:'string'},{name:'status',means:'Registered or Removed',type:'string'},{name:'type',means:'Charity type (charitable company, CIO, trust…)',type:'string'},{name:'registered',means:'Registered',type:'date'},{name:'removed',means:'Removed',type:'date'},{name:'incomeGbp',means:'Latest annual income',type:'number',unit:'GBP'},{name:'expenditureGbp',means:'Latest annual expenditure',type:'number',unit:'GBP'},{name:'yearEnd',means:'Financial year end of the latest accounts',type:'date'},{name:'companyNumber',means:'Companies House number',type:'id'},{name:'web',means:'Website',type:'url'},{name:'activities',means:'Activities (first 300 characters)',type:'string'}]},
   examples:[{args:{},finds:'Nuffield Health, Wellcome Trust (income ranking).'}],pitfalls:['Income years differ between charities (yearEnd).','Large endowments (Wellcome) report investment income, not size: assets are not in this extract.']},
 },
 check:{operation:'charities',args:{name:'oxfam',count:3},expect:{minRows:1,fields:['name','incomeGbp']}},
};
