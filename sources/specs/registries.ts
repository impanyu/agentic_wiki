import type {SourceSpec} from '../spec';
// National company registries, studied 2026-12-02 (live calls). Implementation: app/raw/providers/registries.ts.

export const brregSpec:SourceSpec={
 id:'brreg',name:'Brønnøysund Register (Norway)',publisher:'Brønnøysund Register Centre (Brønnøysundregistrene)',firstHand:true,homepage:'https://www.brreg.no',docs:'https://data.brreg.no/enhetsregisteret/api/dokumentasjon/en/index.html',
 terms:{licence:'Norwegian Licence for Open Government Data (NLOD 2.0)',use:'Free reuse with attribution.'},access:{auth:'none',rateLimit:'Not stated; 100 a page, 10,000 results a query.'},
 updates:'Daily.',coverage:'Every Norwegian company and organisation (~1.2M).',country:'NO',languages:['no'],
 operations:{
  entities:{means:'Entities by name, legal form, industry or size; largest by employees when no name.',params:{name:{type:'string',means:'Name words.',example:'equinor'},form:{type:'string',means:'Legal form code (AS, ASA, ENK…).',example:'ASA'},industry:{type:'string',means:'NACE code prefix.',example:'06'},minEmployees:{type:'integer',means:'Minimum employees.'},count:{type:'integer',means:'How many (default 100, up to 1000).'}},
   returns:{shape:'records',fields:[{name:'orgNumber',means:'Organisation number',type:'id'},{name:'name',means:'Name',type:'string'},{name:'form',means:'Legal form',type:'string'},{name:'industry',means:'NACE code',type:'id'},{name:'industryName',means:'Industry (Norwegian)',type:'string'},{name:'employees',means:'Employees registered (this entity only)',type:'number'},{name:'municipality',means:'Municipality',type:'string'},{name:'founded',means:'Founding date',type:'date'},{name:'registered',means:'Registration date',type:'date'},{name:'inGroup',means:'Part of a group',type:'string'},{name:'sector',means:'Institutional sector',type:'string'},{name:'website',means:'Website',type:'url'},{name:'bankrupt',means:'In bankruptcy',type:'string'}]},
   examples:[{args:{form:'ASA'},finds:'Public limited companies, largest first (Equinor).'}],pitfalls:['Employees count the entity alone, not its group.','Without a form filter, municipalities and hospitals rank first.']},
 },
 check:{operation:'entities',args:{form:'ASA',count:3},expect:{minRows:3,fields:['name','employees']}},
};
export const frEntreprisesSpec:SourceSpec={
 id:'fr_entreprises',name:'Annuaire des entreprises (France)',publisher:'French government (DINUM), from INSEE SIRENE, INPI RNE and published accounts',firstHand:true,homepage:'https://annuaire-entreprises.data.gouv.fr',docs:'https://recherche-entreprises.api.gouv.fr/docs/',
 terms:{licence:'Licence Ouverte / Etalab 2.0',use:'Free reuse with attribution.'},access:{auth:'none',rateLimit:'7 requests a second; 25 a page.'},
 updates:'Daily.',coverage:'Every French company (~30M units, ~15M active); revenue and net income where accounts are published.',country:'FR',languages:['fr'],
 operations:{
  companies:{means:'Companies by name, or by size category and activity section (then sorted by latest published revenue).',params:{query:{type:'string',means:'Name, SIREN or words.',example:'airbus'},size:{type:'string',means:'Size category.',values:['GE','ETI','PME']},section:{type:'string',means:'NAF section letter.',example:'C'},department:{type:'string',means:'Département code.',example:'75'},count:{type:'integer',means:'How many (default 100, up to 500).'}},
   returns:{shape:'records',fields:[{name:'siren',means:'SIREN',type:'id'},{name:'name',means:'Name',type:'string'},{name:'activity',means:'NAF code',type:'id'},{name:'section',means:'NAF section',type:'string'},{name:'size',means:'GE / ETI / PME',type:'string'},{name:'headcountBand',means:'INSEE headcount band code (53 = 10,000+)',type:'string'},{name:'created',means:'Creation date',type:'date'},{name:'active',means:'Active',type:'string'},{name:'city',means:'Head office town',type:'string'},{name:'department',means:'Head office département',type:'string'},{name:'revenueEur',means:'Revenue (chiffre d\'affaires), latest published',type:'number',unit:'EUR'},{name:'netIncomeEur',means:'Net income, latest published',type:'number',unit:'EUR'},{name:'accountsYear',means:'Year of those accounts',type:'number'}]},
   examples:[{args:{size:'GE',section:'C',count:50},finds:'The largest French manufacturers by published revenue.'}],pitfalls:['Revenue is the legal entity\'s, not the group\'s; many large groups do not publish accounts (null).','Size listings are read up to 2,500 companies before sorting.']},
 },
 check:{operation:'companies',args:{query:'airbus',count:2},expect:{minRows:1,fields:['siren','name']}},
};
export const prhFiSpec:SourceSpec={
 id:'prh_fi',name:'Finnish Trade Register (PRH / YTJ)',publisher:'Finnish Patent and Registration Office (PRH) and Tax Administration',firstHand:true,homepage:'https://www.ytj.fi',docs:'https://avoindata.prh.fi/en/ytj/swagger-ui',
 terms:{licence:'CC BY 4.0',use:'Free reuse with attribution.'},access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Daily.',coverage:'Every Finnish company and business.',country:'FI',languages:['fi','sv','en'],
 operations:{
  companies:{means:'Companies by name, optionally town or business line.',params:{name:{type:'string',means:'Name words.',required:true,example:'nokia oyj'},location:{type:'string',means:'Town.'},businessLine:{type:'string',means:'TOL 2008 code.'},count:{type:'integer',means:'How many (default 50, up to 100).'}},
   returns:{shape:'records',fields:[{name:'businessId',means:'Business ID (Y-tunnus)',type:'id'},{name:'name',means:'Current name',type:'string'},{name:'form',means:'Legal form',type:'string'},{name:'businessLine',means:'TOL code',type:'id'},{name:'businessLineName',means:'Main business line',type:'string'},{name:'registered',means:'Registration date',type:'date'},{name:'town',means:'Town',type:'string'},{name:'website',means:'Website',type:'url'},{name:'active',means:'Active',type:'string'}]},
   examples:[{args:{name:'nokia oyj'},finds:'Nokia Oyj (0112038-9).'}],pitfalls:['Name search also matches former names: check the current name.']},
 },
 check:{operation:'companies',args:{name:'nokia oyj',count:2},expect:{minRows:1,fields:['businessId','name']}},
};
export const aresCzSpec:SourceSpec={
 id:'ares_cz',name:'ARES (Czech Republic)',publisher:'Ministry of Finance of the Czech Republic',firstHand:true,homepage:'https://ares.gov.cz',docs:'https://ares.gov.cz/swagger-ui/',
 terms:{licence:'Open data (Czech open data terms)',use:'Free reuse.'},access:{auth:'none',rateLimit:'500 requests a minute.'},
 updates:'Daily.',coverage:'Every Czech business (companies and sole traders).',country:'CZ',languages:['cs'],
 operations:{
  subjects:{means:'Businesses by name or IČO.',params:{name:{type:'string',means:'Name words.',example:'skoda auto'},ico:{type:'string',means:'IČO.'},count:{type:'integer',means:'How many (default 50, up to 100).'}},
   returns:{shape:'records',fields:[{name:'ico',means:'IČO',type:'id'},{name:'name',means:'Name',type:'string'},{name:'legalForm',means:'Legal form code (121 = a.s., 112 = s.r.o.)',type:'id'},{name:'founded',means:'Founded',type:'date'},{name:'dissolved',means:'Dissolved',type:'date'},{name:'region',means:'Region',type:'string'},{name:'town',means:'Town',type:'string'},{name:'address',means:'Address',type:'string'},{name:'nace',means:'NACE codes',type:'string'}]},
   examples:[{args:{name:'skoda auto'},finds:'Škoda Auto a.s. (00177041).'}]},
 },
 check:{operation:'subjects',args:{name:'skoda auto',count:2},expect:{minRows:1,fields:['ico','name']}},
};
export const ariregisterSpec:SourceSpec={
 id:'ariregister',name:'e-Business Register (Estonia)',publisher:'Centre of Registers and Information Systems (RIK), Estonia',firstHand:true,homepage:'https://ariregister.rik.ee',docs:'https://avaandmed.ariregister.rik.ee/et/avaandmete-allalaadimine',
 terms:{licence:'Open data (CC BY 4.0 per the Estonian open data policy)',use:'Free reuse with attribution.'},access:{auth:'none',notes:'Zipped CSV files: the company list daily, the annual-report files monthly (renamed each month; the links are read from the download page).'},
 updates:'Companies daily; annual reports monthly.',coverage:'Every Estonian company and organisation (~380,000 active), and every annual report filed since financial year 2019.',
 operations:{
  companies:{means:'Companies by name words or registry code.',params:{name:{type:'string',means:'Name words.',example:'bolt'},code:{type:'string',means:'Registry code.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'code',means:'Registry code',type:'id'},{name:'name',means:'Name',type:'string'},{name:'legalForm',means:'Legal form (Osaühing = private limited, Aktsiaselts = public limited…)',type:'string'},{name:'status',means:'Status (Registrisse kantud = registered, Likvideerimisel = in liquidation, Pankrotis = bankrupt)',type:'string'},{name:'registered',means:'Registered',type:'date'},{name:'vat',means:'VAT number',type:'id'},{name:'address',means:'Address',type:'string'},{name:'link',means:'Register page',type:'url'}]},
   examples:[{args:{name:'bolt'},finds:'Bolt companies.'}]},
  revenue:{means:'Companies ranked by annual-report sales revenue for a year.',params:{year:{type:'integer',means:'Financial year.',required:true,example:'2024'},activity:{type:'string',means:'EMTAK prefix of the main activity.',example:'62'},consolidated:{type:'boolean',means:'Consolidated group reports.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'code',means:'Registry code',type:'id'},{name:'name',means:'Name',type:'string'},{name:'legalForm',means:'Legal form',type:'string'},{name:'mainActivity',means:'EMTAK code of the main activity',type:'id'},{name:'revenueEur',means:'Sales revenue',type:'number',unit:'EUR'},{name:'year',means:'Financial year',type:'number'},{name:'consolidated',means:'Group report',type:'string'},{name:'reportId',means:'Report id',type:'id'}]},
   examples:[{args:{year:2024},finds:'Bolt Operations (€1.12B), Selver…'}],pitfalls:['Single-company reports: a group\'s parent may show little revenue; use consolidated for groups.','The latest year fills in through the following summer (reports are due six months after year end).']},
 },
 check:{operation:'companies',args:{code:'14532901'},expect:{minRows:1,fields:['name']}},
};
export const companiesHouseSpec:SourceSpec={
 id:'companies_house',name:'Companies House (UK company register)',publisher:'Companies House (UK government)',firstHand:true,homepage:'https://www.gov.uk/government/organisations/companies-house',docs:'https://download.companieshouse.gov.uk/en_output.html',
 terms:{licence:'Open Government Licence v3.0',use:'Free reuse with attribution.',attribution:'Contains Companies House data, Open Government Licence v3.0'},
 access:{auth:'none',notes:'One ~470 MB zip of the whole live register, renamed daily; read weekly and scanned in full per call (~30 s). The live REST API needs a key and is not used.'},
 updates:'Daily snapshot (read weekly).',coverage:'Every company on the UK register that is not yet dissolved (~5.6 million): limited companies, PLCs, LLPs, limited partnerships, royal charter and overseas companies. No officers, owners or financial figures.',
 operations:{
  companies:{means:'Companies matching filters, oldest (or newest) first.',params:{name:{type:'string',means:'Words all in the name.'},sic:{type:'string',means:'SIC 2007 code or prefix.',example:'62'},postcode:{type:'string',means:'Registered-office postcode prefix.',example:'CB2'},town:{type:'string',means:'Post town.',example:'LEEDS'},status:{type:'string',means:'Status.',example:'Active'},category:{type:'string',means:'Category contains.',example:'Public Limited'},from:{type:'integer',means:'Incorporated from year.'},to:{type:'integer',means:'Incorporated up to year.'},newest:{type:'boolean',means:'Newest first.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'company',means:'Registered name',type:'string'},{name:'number',means:'Company number',type:'id'},{name:'category',means:'Company type',type:'string'},{name:'status',means:'Status',type:'string'},{name:'incorporated',means:'Incorporation date',type:'date'},{name:'town',means:'Registered-office post town',type:'string'},{name:'postcode',means:'Registered-office postcode',type:'string'},{name:'sic',means:'SIC 2007 codes with descriptions',type:'string'},{name:'accounts',means:'Accounts category (MICRO ENTITY, SMALL, FULL, GROUP, DORMANT…)',type:'string'},{name:'lastAccounts',means:'Date of the last accounts',type:'date'},{name:'charges',means:'Mortgages/charges registered',type:'number'},{name:'previousName',means:'Most recent former name',type:'string'},{name:'url',means:'Register page',type:'url'}]},
   examples:[{args:{name:'tesco',category:'Public Limited'},finds:'TESCO PLC (00445790, 1947).'}],pitfalls:['The registered office is often an accountant\'s or agent\'s address, not where the business operates.','Accounts category hints at size (GROUP, FULL) but carries no turnover.','Dissolved companies are not in the snapshot.']},
  counts:{means:'Companies counted by SIC code, incorporation year, post town, postcode area, category, status or accounts category, with the same filters.',params:{by:{type:'string',means:'Count by.',values:['sic','year','town','postcode_area','category','status','accounts'],required:true},name:{type:'string',means:'Words all in the name.'},sic:{type:'string',means:'SIC prefix.'},postcode:{type:'string',means:'Postcode prefix.'},town:{type:'string',means:'Post town.'},status:{type:'string',means:'Status.'},category:{type:'string',means:'Category contains.'},from:{type:'integer',means:'Incorporated from year.'},to:{type:'integer',means:'Incorporated up to year.'},count:{type:'integer',means:'How many groups.'}},
   returns:{shape:'records',fields:[{name:'companies',means:'Companies',type:'number'}]},examples:[{args:{by:'sic'},finds:'68209 property letting (478,000) first.'}],pitfalls:['A company with several SIC codes counts once under each.','Years count only companies still on the register, so older years are undercounted.']},
 },
 check:{operation:'counts',args:{by:'category',count:5},expect:{minRows:5,fields:['companies']}},
};
export const h1bEmployersSpec:SourceSpec={
 id:'h1b_employers',name:'USCIS H-1B Employer Data Hub',publisher:'US Citizenship and Immigration Services',firstHand:true,homepage:'https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub',docs:'https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub/understanding-our-h-1b-employer-data-hub',
 terms:{licence:'US federal government data (public domain)',use:'Free to reuse.',attribution:'USCIS H-1B Employer Data Hub'},access:{auth:'none',notes:'One CSV per fiscal year (2009–2023) on the archive page; later years only in the interactive (Tableau) hub.'},
 updates:'Archived (FY2023 partial); the interactive hub is updated quarterly.',coverage:'Every H-1B petitioner with a first decision in the fiscal year: ~60,000 employers a year.',
 operations:{
  employers:{means:'Employers ranked by new approvals, all approvals or denials.',params:{year:{type:'integer',means:'Fiscal year (2009–2023).',required:true},by:{type:'string',means:'Rank by.',values:['initial','total','denials'],required:true},state:{type:'string',means:'Employer state.'},industry:{type:'string',means:'Two-digit NAICS.',example:'54'},name:{type:'string',means:'Employer name contains.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'employer',means:'Employer (petitioner)',type:'string'},{name:'state',means:'State',type:'string'},{name:'city',means:'City',type:'string'},{name:'industry',means:'NAICS sector',type:'string'},{name:'initialApprovals',means:'New employment approved (first H-1B with this employer)',type:'number'},{name:'continuingApprovals',means:'Extensions, amendments, transfers approved',type:'number'},{name:'totalApprovals',means:'All approvals',type:'number'},{name:'totalDenials',means:'All denials',type:'number'},{name:'denialRate',means:'Denials over decisions',type:'number',unit:'%'}]},
   examples:[{args:{year:2022,by:'initial'},finds:'Amazon (4,036), Infosys, Tata, Cognizant, Google first.'}],pitfalls:['The FY2023 file is partial (about a quarter of the year, archived when the hub moved): use 2022 or earlier for full years.','Counts petitions decided, not people or visas issued; one person can have several petitions.','Employer names are as filed: variants of one company are merged only when they differ by punctuation or a suffix (Inc, LLC…).','Location is the employer\'s address, not where the worker works.']},
  totals:{means:'Approvals summed by state or industry.',params:{year:{type:'integer',means:'Fiscal year.',required:true},by:{type:'string',means:'Group by.',values:['state','industry'],required:true},state:{type:'string',means:'State.'},industry:{type:'string',means:'NAICS.'}},
   returns:{shape:'records',fields:[{name:'employers',means:'Employers',type:'number'},{name:'initialApprovals',means:'New approvals',type:'number'},{name:'continuingApprovals',means:'Continuing approvals',type:'number'},{name:'denials',means:'Denials',type:'number'}]},examples:[{args:{year:2022,by:'state'},finds:'California (25,000 new approvals), Texas, New Jersey lead.'}]},
 },
 check:{operation:'employers',args:{year:2022,by:'initial',count:20},expect:{minRows:20,fields:['employer','initialApprovals']}},
};
