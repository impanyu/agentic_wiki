import type {SourceSpec} from '../spec';
// National statistics offices, studied 2026-12-01 (live calls). Implementation: app/raw/providers/national.ts.
const gov='Official statistics: free reuse with attribution';
export const pxwebSpec:SourceSpec={
 id:'pxweb',name:'Nordic and Swiss statistics (PxWeb)',publisher:'Statistics Sweden, Statistics Norway, Statistics Finland, Swiss Federal Statistical Office',firstHand:true,
 homepage:'https://www.scb.se/en/services/open-data-api/',docs:'https://www.scb.se/en/services/open-data-api/api-for-the-statistical-database/',
 terms:{licence:'CC0 (Sweden), NLOD/CC BY 4.0 (Norway), CC BY 4.0 (Finland, Switzerland)',use:gov+'.',attribution:'The office named in source'},
 access:{auth:'none',rateLimit:'SCB 30 calls per 10 s; SSB 30 a minute; answers up to ~150,000 cells per call.',notes:'Tables are queried by POST with a selection per variable; values come back as JSON-stat.'},
 updates:'Per table (monthly to yearly).',coverage:'Thousands of tables per office, down to municipalities.',
 operations:{
  browse:{means:'Walk the table tree, or read a table\'s variables and value codes.',params:{country:{type:'string',means:'Office.',values:['SE','NO','FI','CH'],required:true},path:{type:'string',means:'Folder or table path.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Folder or table id',type:'id'},{name:'type',means:'folder or table',type:'string'},{name:'text',means:'Title',type:'string'}]},examples:[{args:{country:'NO',path:'07459'},finds:'Variables of Norway\'s population table.'}]},
  data:{means:'Values of a table for selected codes.',params:{country:{type:'string',means:'Office.',required:true},table:{type:'string',means:'Table path.',required:true},selection:{type:'string',means:'JSON: variable → codes, "*" or "top:N".',required:true}},
   returns:{shape:'records',fields:[{name:'(variables)',means:'Each variable\'s label, with _code',type:'object'},{name:'value',means:'Value in the table\'s unit',type:'number'}]},
   examples:[{args:{country:'NO',table:'07459',selection:'{"Region":["0"],"Tid":["top:1"]}'},finds:'Norway\'s population, latest year.'}],
   pitfalls:['Unselected variables are eliminated (totals) where allowed, or the call fails: select every variable that cannot be eliminated.','Region codes are national (municipality numbers).']},
 },
 check:{operation:'data',args:{country:'NO',table:'07459',selection:'{"Region":["0"],"Tid":["top:2"]}'},expect:{minRows:2,fields:['Region','value']}},
};
export const csoSpec:SourceSpec={
 id:'cso',name:'Central Statistics Office Ireland',publisher:'Central Statistics Office (Ireland)',firstHand:true,homepage:'https://data.cso.ie',docs:'https://data.cso.ie/api',
 terms:{licence:'CC BY 4.0',use:gov+'.',attribution:'CSO Ireland'},access:{auth:'none',rateLimit:'No published limit.'},updates:'Per table.',coverage:'All CSO PxStat tables (population, labour, prices, housing, by county).',
 operations:{table:{means:'A whole table by code.',params:{table:{type:'string',means:'Table code.',required:true,example:'PEA01'}},
  returns:{shape:'records',fields:[{name:'(dimensions)',means:'Each dimension\'s label, with _code',type:'object'},{name:'unit',means:'Unit (Thousand, Number, %)',type:'string'},{name:'value',means:'Value',type:'number'}]},
  examples:[{args:{table:'PEA01'},finds:'Population estimates by age and sex since 1950.'}],pitfalls:['Units such as "Thousand" are per statistic: scale before storing.']}},
 check:{operation:'table',args:{table:'PEA01'},expect:{minRows:100,fields:['STATISTIC','value']}},
};
export const ibgeSpec:SourceSpec={
 id:'ibge',name:'IBGE (Brazil)',publisher:'Instituto Brasileiro de Geografia e Estatística',firstHand:true,homepage:'https://sidra.ibge.gov.br',docs:'https://servicodados.ibge.gov.br/api/docs/agregados?versao=3',
 terms:{licence:'Free reuse with source citation (Brazilian open data policy)',use:gov+'.',attribution:'IBGE'},access:{auth:'none',rateLimit:'No published limit; municipal queries are large (5,570 units).',notes:'Names are in Portuguese.'},
 updates:'Per aggregate (yearly estimates, quarterly GDP, census).',coverage:'Brazil: country, 5 regions, 27 states, 5,570 municipalities.',
 operations:{
  search:{means:'Find aggregate tables by Portuguese words.',params:{query:{type:'string',means:'Words.',required:true,example:'população'}},returns:{shape:'records',fields:[{name:'id',means:'Aggregate id',type:'id'},{name:'name',means:'Name (Portuguese)',type:'string'}]},examples:[{args:{query:'PIB'},finds:'GDP tables.'}]},
  metadata:{means:'An aggregate\'s variables, units, classifications and levels.',params:{aggregate:{type:'integer',means:'Aggregate id.',required:true}},returns:{shape:'record',fields:[{name:'variables',means:'Variables with units',type:'list'}]},examples:[{args:{aggregate:6579},finds:'Population estimate variables.'}]},
  data:{means:'A variable for every unit of a level.',params:{aggregate:{type:'integer',means:'Aggregate.',required:true},variable:{type:'integer',means:'Variable.',required:true},periods:{type:'string',means:'Periods (-1 latest).'},level:{type:'string',means:'Level.',values:['N1','N2','N3','N6','N7'],required:true},classification:{type:'string',means:'Classification filter.'}},
   returns:{shape:'records',fields:[{name:'id',means:'IBGE territorial code',type:'id'},{name:'name',means:'Unit name',type:'string'},{name:'period',means:'Period',type:'string'},{name:'value',means:'Value',type:'number'},{name:'unit',means:'Unit (Portuguese)',type:'string'}]},
   examples:[{args:{aggregate:6579,variable:9324,level:'N3'},finds:'Estimated population of every state, latest year.'}],pitfalls:['Missing values are "-", "..", "X" (raw keeps them; value is null).']},
 },
 check:{operation:'data',args:{aggregate:6579,variable:9324,level:'N3'},expect:{minRows:27,fields:['id','name','value']}},
};
export const inseeSpec:SourceSpec={
 id:'insee',name:'INSEE (France)',publisher:'Institut national de la statistique et des études économiques',firstHand:true,homepage:'https://catalogue-donnees.insee.fr',docs:'https://portail-api.insee.fr',
 terms:{licence:'Licence Ouverte / Open Licence 2.0 (Etalab)',use:gov+'.',attribution:'INSEE'},access:{auth:'none',rateLimit:'Melodi: 30 calls a minute without an account.'},
 updates:'Per dataset.',coverage:'France: country, regions, départements, communes.',
 operations:{
  search:{means:'Find datasets.',params:{query:{type:'string',means:'Words.',required:true}},returns:{shape:'records',fields:[{name:'id',means:'Dataset id',type:'id'},{name:'title',means:'Title',type:'string'}]},examples:[{args:{query:'population'},finds:'Population datasets.'}]},
  dimensions:{means:'A dataset\'s dimensions and codes.',params:{dataset:{type:'string',means:'Dataset.',required:true},dimension:{type:'string',means:'Only this dimension.'}},returns:{shape:'records',fields:[{name:'dimension',means:'Dimension code',type:'id'},{name:'values',means:'Codes with labels',type:'list'}]},examples:[{args:{dataset:'DS_ESTIMATION_POPULATION',dimension:'GEO'},finds:'Geography codes.'}]},
  data:{means:'Observations filtered by codes.',params:{dataset:{type:'string',means:'Dataset.',required:true},filters:{type:'string',means:'JSON dimension → codes.'},count:{type:'integer',means:'Max rows.'}},
   returns:{shape:'records',fields:[{name:'GEO',means:'Geography code (versioned, e.g. 2026-FRANCE-F)',type:'id'},{name:'TIME_PERIOD',means:'Period',type:'string'},{name:'value',means:'Value',type:'number'}]},
   examples:[{args:{dataset:'DS_ESTIMATION_POPULATION',filters:'{"GEO":"2026-FRANCE-F","SEX":"_T","AGE":"_T"}'},finds:'France population by year.'}],pitfalls:['Geography codes carry a vintage prefix.','Rows are not sorted by period.']},
 },
 check:{operation:'data',args:{dataset:'DS_ESTIMATION_POPULATION',filters:'{"GEO":"2026-FRANCE-F","SEX":"_T","AGE":"_T"}',count:5},expect:{minRows:1,fields:['GEO','TIME_PERIOD','value']}},
};
export const cbsSpec:SourceSpec={
 id:'cbs',name:'CBS (Netherlands)',publisher:'Centraal Bureau voor de Statistiek',firstHand:true,homepage:'https://opendata.cbs.nl',docs:'https://www.cbs.nl/en-gb/our-services/open-data',
 terms:{licence:'CC BY 4.0',use:gov+'.',attribution:'CBS'},access:{auth:'none',rateLimit:'10,000 rows per call (OData v3).'},updates:'Per table.',coverage:'Netherlands: ~5,000 tables, ~700 in English, down to municipalities and neighbourhoods.',
 operations:{
  search:{means:'Find English tables.',params:{query:{type:'string',means:'Words.',required:true}},returns:{shape:'records',fields:[{name:'id',means:'Table id',type:'id'},{name:'title',means:'Title',type:'string'}]},examples:[{args:{query:'population'},finds:'Population tables.'}]},
  properties:{means:'A table\'s columns with units.',params:{table:{type:'string',means:'Table.',required:true}},returns:{shape:'records',fields:[{name:'key',means:'Column key',type:'id'},{name:'unit',means:'Unit',type:'string'}]},examples:[{args:{table:'37296eng'},finds:'Population columns.'}]},
  data:{means:'Rows of a table.',params:{table:{type:'string',means:'Table.',required:true},filter:{type:'string',means:'OData filter.'},select:{type:'string',means:'Columns.'},count:{type:'integer',means:'Max rows.'}},
   returns:{shape:'records',fields:[{name:'Periods',means:'Period code (2024JJ00 = year 2024)',type:'string'},{name:'(columns)',means:'Measures and dimension codes',type:'object'}]},
   examples:[{args:{table:'37296eng',select:'Periods,TotalPopulation_1'},finds:'Population by year since 1950.'}],pitfalls:['Period codes: JJ year, KW quarter, MM month.','Region codes: GM municipality, PV province.']},
 },
 check:{operation:'data',args:{table:'37296eng',count:3,select:'Periods,TotalPopulation_1'},expect:{minRows:3,fields:['Periods','TotalPopulation_1']}},
};
export const onsSpec:SourceSpec={
 id:'ons',name:'ONS (United Kingdom)',publisher:'Office for National Statistics',firstHand:true,homepage:'https://www.ons.gov.uk',docs:'https://developer.ons.gov.uk',
 terms:{licence:'Open Government Licence v3.0',use:gov+'.',attribution:'Office for National Statistics'},access:{auth:'none',rateLimit:'120 calls per 10 s.'},updates:'Per release.',coverage:'UK time series (~60,000).',
 operations:{
  search:{means:'Find series by words.',params:{query:{type:'string',means:'Words.',required:true}},returns:{shape:'records',fields:[{name:'cdid',means:'Series id',type:'id'},{name:'uri',means:'Series URI',type:'string'},{name:'title',means:'Title',type:'string'}]},examples:[{args:{query:'unemployment rate'},finds:'MGSX and related series.'}]},
  timeseries:{means:'One series\' values.',params:{uri:{type:'string',means:'Series URI.',required:true},frequency:{type:'string',means:'Frequency.',values:['years','quarters','months']}},
   returns:{shape:'records',fields:[{name:'period',means:'Period',type:'string'},{name:'value',means:'Value in the series unit (unit field)',type:'number'}]},examples:[{args:{uri:'/economy/grossdomesticproductgdp/timeseries/abmi/pn2'},finds:'UK real GDP by year (£ million).'}],
   pitfalls:['The same CDID exists in several datasets: keep the dataset in the URI.']},
 },
 check:{operation:'timeseries',args:{uri:'/economy/grossdomesticproductgdp/timeseries/abmi/pn2'},expect:{minRows:50,fields:['period','value']}},
};
export const statcanSpec:SourceSpec={
 id:'statcan',name:'Statistics Canada',publisher:'Statistics Canada',firstHand:true,homepage:'https://www150.statcan.gc.ca',docs:'https://www.statcan.gc.ca/en/developers/wds/user-guide',
 terms:{licence:'Statistics Canada Open Licence',use:gov+'.',attribution:'Statistics Canada'},access:{auth:'none',rateLimit:'25 requests a second per address; calls are POST.'},updates:'Per table (daily releases at 8:30 ET).',coverage:'~8,000 tables, Canada and provinces.',
 operations:{
  vectors:{means:'Latest values of series by vector id.',params:{vectors:{type:'list',means:'Vector ids.',required:true,example:'1'},latestN:{type:'integer',means:'Periods.'}},returns:{shape:'records',fields:[{name:'vector',means:'Vector id',type:'id'},{name:'period',means:'Reference period',type:'date'},{name:'value',means:'Value (scale by scalarFactor: 3 = thousands, 6 = millions)',type:'number'}]},
   examples:[{args:{vectors:['1'],latestN:4},finds:'Canada population, last four quarters.'}],pitfalls:['scalarFactor scales the value.']},
  table:{means:'A table\'s dimensions and members.',params:{table:{type:'integer',means:'Product id.',required:true}},returns:{shape:'record',fields:[{name:'dimensions',means:'Dimensions with members',type:'list'}]},examples:[{args:{table:17100009},finds:'Quarterly population table.'}]},
 },
 check:{operation:'vectors',args:{vectors:['1'],latestN:2},expect:{minRows:2,fields:['vector','period','value']}},
};
export const unsdgSpec:SourceSpec={
 id:'unsdg',name:'UN SDG Global Database',publisher:'United Nations Statistics Division (compiling custodian agencies: World Bank, WHO, UNESCO, FAO…)',firstHand:false,
 copyOf:'The global database compiles each series from its custodian agency (named in each series\' metadata); for one series the custodian\'s own database may be fresher.',
 homepage:'https://unstats.un.org/sdgs/dataportal',docs:'https://unstats.un.org/sdgapi/swagger/',
 terms:{licence:'UN data terms: free reuse with attribution',use:'Any use with attribution.',attribution:'UN SDG Global Database'},access:{auth:'none',rateLimit:'No published limit.'},updates:'Quarterly releases.',coverage:'~700 series, every country and region (M49 codes).',
 operations:{
  series:{means:'Find series codes.',params:{query:{type:'string',means:'Words.',required:true}},returns:{shape:'records',fields:[{name:'code',means:'Series code',type:'id'},{name:'description',means:'Description with unit',type:'string'}]},examples:[{args:{query:'electricity'},finds:'Access to electricity series.'}]},
  data:{means:'One series for every country.',params:{series:{type:'string',means:'Series code.',required:true},area:{type:'integer',means:'M49 code.'},year:{type:'integer',means:'Year.'}},
   returns:{shape:'records',fields:[{name:'m49',means:'M49 area code',type:'id'},{name:'area',means:'Area name',type:'string'},{name:'year',means:'Year',type:'number'},{name:'value',means:'Value',type:'number'},{name:'unit',means:'Unit',type:'string'}]},
   examples:[{args:{series:'SI_POV_DAY1'},finds:'Extreme poverty share, every country.'}],pitfalls:['Areas mix countries and regions: keep M49 country codes.','Disaggregations (Sex, Age, Location) multiply rows: filter totals.']},
 },
 check:{operation:'data',args:{series:'SI_POV_DAY1',area:356},expect:{minRows:5,fields:['m49','year','value']}},
};
export const mospiSpec:SourceSpec={
 id:'mospi',name:'MOSPI (India)',publisher:'Ministry of Statistics and Programme Implementation, Government of India',firstHand:true,homepage:'https://www.mospi.gov.in',docs:'https://api.mospi.gov.in',
 terms:{licence:'Government Open Data License – India',use:gov+'.',attribution:'MOSPI, Government of India'},access:{auth:'none',rateLimit:'No published limit; pages of up to 1,000.',notes:'Each product has its own required filters; errors say which are missing.'},
 updates:'Monthly (CPI, IIP, WPI), quarterly and yearly (national accounts).',coverage:'India: all-India and states.',
 operations:{data:{means:'Records of a MOSPI product: GDP by industry, CPI inflation by state, industrial production.',
  params:{endpoint:{type:'string',means:'Product and method.',values:['nas/getNASData','cpi/getCPIIndex','iip/getIIPAnnual','iip/getIIPMonthly','wpi/getWpiRecords','asi/getASIData','plfs/getData','energy/getEnergyRecords'],required:true},params:{type:'string',means:'JSON filters.'},count:{type:'integer',means:'Max records.'}},
  returns:{shape:'records',fields:[{name:'year',means:'Year (fiscal "2025-26" for national accounts)',type:'string'},{name:'(measures)',means:'index, inflation, current_price, constant_price…; unit given in unit (" Crore" = 10 million rupees)',type:'object'}]},
  examples:[{args:{endpoint:'cpi/getCPIIndex',params:'{"year":2025}'},finds:'CPI and inflation by state and sector for 2025.'}],
  pitfalls:['National accounts values are in crore rupees (1 crore = 10,000,000).','Fiscal years run April–March.','Revisions (advance, provisional, revised estimates) appear as separate rows.']}},
 check:{operation:'data',args:{endpoint:'iip/getIIPAnnual',count:5},expect:{minRows:5,fields:['year','index']}},
};
