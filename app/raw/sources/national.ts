import type {SourceSpec} from '../spec';
// National statistics offices, studied 2026-12-01 (live calls). Implementation: app/raw/providers/national.ts.
const gov='Official statistics: free reuse with attribution';
export const pxwebSpec:SourceSpec={
 id:'pxweb',name:'National statistics offices on PxWeb (Nordic, Baltic, Swiss, Slovenian, Philippine)',publisher:'Statistics Sweden, Statistics Norway, Statistics Finland, Swiss Federal Statistical Office, Statistics Estonia, Central Statistical Bureau of Latvia, Statistical Office of Slovenia, Statistics Iceland, Philippine Statistics Authority',firstHand:true,
 homepage:'https://www.scb.se/en/services/open-data-api/',docs:'https://www.scb.se/en/services/open-data-api/api-for-the-statistical-database/',
 terms:{licence:'CC0 (Sweden), NLOD/CC BY 4.0 (Norway), CC BY 4.0 (Finland, Switzerland, Estonia, Latvia, Slovenia, Iceland); PSA open data terms (Philippines)',use:gov+'.',attribution:'The office named in source'},
 access:{auth:'none',rateLimit:'SCB 30 calls per 10 s; SSB 30 a minute; Statistics Iceland answers 429 when called fast; answers up to ~150,000 cells per call.',notes:'Tables are queried by POST with a selection per variable; values come back as JSON-stat.'},
 updates:'Per table (monthly to yearly).',coverage:'Thousands of tables per office, down to municipalities: Sweden, Norway, Finland, Switzerland, Estonia, Latvia, Slovenia, Iceland, the Philippines (down to provinces); also IRENA (renewable capacity, generation and costs for every country) and UNECE (56 member states). Variable codes are in each office\'s language (Slovenia, Iceland), labels mostly in English.',
 operations:{
  browse:{means:'Walk the table tree, or read a table\'s variables and value codes.',params:{country:{type:'string',means:'Office.',values:['SE','NO','FI','CH','EE','LV','SI','IS','PH','IRENA','UNECE'],required:true},path:{type:'string',means:'Folder or table path.'}},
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

export const statbankSpec:SourceSpec={
 id:'statbank',name:'Statistics Denmark (StatBank)',publisher:'Statistics Denmark (Danmarks Statistik)',firstHand:true,homepage:'https://www.statbank.dk',docs:'https://www.dst.dk/en/Statistik/brug-statistikken/muligheder-i-statistikbanken/api',
 terms:{licence:'Free reuse with source (Statistics Denmark terms, equivalent to CC BY 4.0)',use:gov+'.',attribution:'Source: Statistics Denmark'},
 access:{auth:'none',rateLimit:'Not stated; answers up to 1,000,000 cells.',notes:'Variable ids are in Danish (OMRÅDE, KØN, ALDER, Tid); labels come in English with lang=en.'},
 updates:'Per table (monthly to yearly).',coverage:'2,000+ tables: population, labour, prices, business, housing, education, by municipality and region.',country:'DK',languages:['da','en'],
 operations:{
  search:{means:'Tables whose title matches words.',params:{query:{type:'string',means:'Words (English).',required:true,example:'population'}},
   returns:{shape:'records',fields:[{name:'id',means:'Table id (pass to table, data)',type:'id'},{name:'title',means:'Title',type:'string'},{name:'unit',means:'Unit',type:'string'},{name:'updated',means:'Last update',type:'date'},{name:'firstPeriod',means:'First period',type:'string'},{name:'latestPeriod',means:'Latest period',type:'string'},{name:'variables',means:'Variable names',type:'list'}]},
   examples:[{args:{query:'population'},finds:'FOLK1A (population on the first day of the quarter) and related tables.'}]},
  table:{means:'A table\'s variables with their value codes.',params:{table:{type:'string',means:'Table id.',required:true,example:'FOLK1A'}},
   returns:{shape:'record',fields:[{name:'variables',means:'id (for data), text, time, count and up to 400 values (code, text)',type:'list'}]},examples:[{args:{table:'FOLK1A'},finds:'OMRÅDE (105 regions), KØN, ALDER, CIVILSTAND, Tid.'}]},
  data:{means:'Values of a table for chosen codes of each variable (left-out variables are totals).',params:{table:{type:'string',means:'Table id.',required:true},selection:{type:'string',means:'JSON object: variable id → codes or "*"; time also ">=2020K1" or "(N)" for the latest N.',required:true,example:'{"OMRÅDE":["*"],"Tid":["(1)"]}'}},
   returns:{shape:'records',fields:[{name:'(variable)',means:'Each variable\'s label, with <variable>_code',type:'string'},{name:'Tid',means:'Period (2026Q4; code 2026K4)',type:'string'},{name:'value',means:'Value in the table\'s unit',type:'number'}]},
   examples:[{args:{table:'FOLK1A',selection:'{"OMRÅDE":["*"],"Tid":["(1)"]}'},finds:'Population of every region and municipality, latest quarter.'}],pitfalls:['Quarter codes use K (2026K4), months M.']},
 },
 check:{operation:'search',args:{query:'population'},expect:{minRows:1,fields:['id','title']}},
};
export const bdlSpec:SourceSpec={
 id:'bdl',name:'Statistics Poland — Local Data Bank (BDL)',publisher:'Statistics Poland (GUS)',firstHand:true,homepage:'https://bdl.stat.gov.pl',docs:'https://api.stat.gov.pl/Home/BdlApi',
 terms:{licence:'CC BY 4.0',use:gov+'.',attribution:'Source: Statistics Poland, Local Data Bank'},
 access:{auth:'none',rateLimit:'Anonymous: 5 calls a second, 100 per 15 minutes, 1,000 per 12 hours (a free key raises it).'},
 updates:'Yearly (most variables), some quarterly.',coverage:'40,000+ variables for Poland, its 16 voivodeships, 380 powiats and 2,477 gminas, since 1995.',country:'PL',languages:['pl','en'],
 operations:{
  variables:{means:'Variables whose name matches words; the name joins the breakdown levels (n1…n5).',params:{query:{type:'string',means:'Words (English).',required:true,example:'population total'},count:{type:'integer',means:'How many (default 50, up to 100).'}},
   returns:{shape:'records',fields:[{name:'id',means:'Variable id (pass to data)',type:'id'},{name:'subject',means:'Subject id',type:'id'},{name:'name',means:'Name with its breakdown',type:'string'},{name:'level',means:'Lowest territorial level it is published at',type:'number'},{name:'unit',means:'Measure unit',type:'string'}]},
   examples:[{args:{query:'population total'},finds:'Population variables.'}],pitfalls:['Names are terse: read the breakdown (sex, age, place) before choosing; 72305 is total population.']},
  data:{means:'Values of a variable for every unit of a territorial level.',params:{variable:{type:'integer',means:'Variable id.',required:true,example:'72305'},level:{type:'string',means:'Territorial level.',values:['0','1','2','3','4','5','6'],required:true,example:'2'},years:{type:'string',means:'Years, comma-separated (default the latest).',example:'2020,2023'}},
   returns:{shape:'records',fields:[{name:'unitId',means:'TERYT-based unit id (12 digits)',type:'id'},{name:'unit',means:'Unit name (voivodeships in capitals)',type:'string'},{name:'year',means:'Year',type:'number'},{name:'value',means:'Value in the variable\'s unit',type:'number'},{name:'attribute',means:'1 = normal value; other codes flag estimates or confidentiality',type:'number'}]},
   examples:[{args:{variable:72305,level:'2',years:'2023'},finds:'Population of the 16 voivodeships in 2023.'}],pitfalls:['Level 6 (gminas) is ~2,500 units: 25 pages, which uses much of the anonymous 15-minute allowance.']},
 },
 check:{operation:'data',args:{variable:72305,level:'2',years:'2023'},expect:{minRows:16,fields:['unit','value']}},
};
export const ineEsSpec:SourceSpec={
 id:'ine_es',name:'INE Spain',publisher:'Instituto Nacional de Estadística (Spain)',firstHand:true,homepage:'https://www.ine.es',docs:'https://www.ine.es/dyngs/DataLab/en/manual.html?cid=45',
 terms:{licence:'Free reuse with source (INE terms, CC BY 4.0 equivalent)',use:gov+'.',attribution:'Source: INE'},
 access:{auth:'none',rateLimit:'Not stated.',notes:'The firewall refuses user agents containing "bot"; the provider identifies as RankWiki/1.0.'},
 updates:'Per operation (monthly CPI, quarterly labour survey, yearly population).',coverage:'166 statistical operations: prices, population, labour, national accounts, tourism, housing, by autonomous community, province and municipality.',country:'ES',languages:['es','en'],
 operations:{
  operations:{means:'INE\'s statistical operations, by words in their name.',params:{query:{type:'string',means:'Words (English).',example:'consumer price'}},
   returns:{shape:'records',fields:[{name:'id',means:'Operation id',type:'id'},{name:'code',means:'Operation code (pass to tables)',type:'id'},{name:'name',means:'Name',type:'string'}]},examples:[{args:{query:'consumer price'},finds:'IPC (CPI) and IPCA (HICP).'}]},
  tables:{means:'The tables of an operation.',params:{operation:{type:'string',means:'Operation code or id.',required:true,example:'IPC'}},
   returns:{shape:'records',fields:[{name:'id',means:'Table id (pass to data)',type:'id'},{name:'name',means:'Title',type:'string'},{name:'from',means:'First year',type:'string'},{name:'updated',means:'Last modified',type:'string'}]},examples:[{args:{operation:'IPC'},finds:'CPI tables (national, by group, by community).'}]},
  data:{means:'Every series of a table with its latest observations.',params:{table:{type:'integer',means:'Table id.',required:true,example:'50902'},last:{type:'integer',means:'Latest observations per series (default 1, up to 60).'}},
   returns:{shape:'records',fields:[{name:'series',means:'Series code',type:'id'},{name:'name',means:'Series name: its breakdown joined by ". " (place. item. measure)',type:'string'},{name:'year',means:'Year',type:'number'},{name:'period',means:'Period number within the year (month, quarter)',type:'number'},{name:'date',means:'Reference date',type:'date'},{name:'value',means:'Value',type:'number'},{name:'secret',means:'true when suppressed',type:'string'}]},
   examples:[{args:{table:50902,last:12},finds:'National CPI index and rates, last 12 months.'}],pitfalls:['Split name on ". " to get the breakdown; units are in the series metadata (FK_Unidad).']},
 },
 check:{operation:'operations',args:{query:'price'},expect:{minRows:1,fields:['code','name']}},
};
