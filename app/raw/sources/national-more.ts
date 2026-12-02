import type {SourceSpec} from '../spec';
// More national statistics offices and central banks, studied 2026-12-02 (live calls). Implementation:
// app/raw/providers/national-more.ts.
const gov='Official statistics: free reuse with attribution';

export const datosArSpec:SourceSpec={
 id:'datos_ar',name:'Argentina time series (datos.gob.ar)',publisher:'Government of Argentina (Secretaría de Innovación Pública), for INDEC, BCRA and ministries',firstHand:true,homepage:'https://datos.gob.ar/series',docs:'https://datosgobar.github.io/series-tiempo-ar-api/',
 terms:{licence:'CC BY 4.0',use:gov+'.',attribution:'The source named in each series (INDEC, BCRA, ministries), via datos.gob.ar'},
 access:{auth:'none',rateLimit:'Not stated; one call a second.'},
 updates:'Per series (daily to yearly).',coverage:'30,000+ official series of Argentina: activity (EMAE), prices (CPI), labour, trade, public finance, money, by province.',country:'AR',languages:['es'],
 operations:{
  search:{means:'Series whose title or description matches words.',params:{query:{type:'string',means:'Words in Spanish.',required:true,example:'inflacion'},count:{type:'integer',means:'How many (default 20, up to 100).'}},
   returns:{shape:'records',fields:[{name:'id',means:'Series id (pass to series)',type:'id'},{name:'title',means:'Description',type:'string'},{name:'units',means:'Units',type:'string'},{name:'frequency',means:'ISO 8601 frequency (R/P1M monthly)',type:'string'},{name:'from',means:'First date',type:'date'},{name:'to',means:'Last date',type:'date'},{name:'dataset',means:'Dataset',type:'string'},{name:'source',means:'Producer',type:'string'}]},
   examples:[{args:{query:'desocupacion'},finds:'Unemployment rate series (EPH, INDEC).'}],pitfalls:['Search in Spanish; several series may measure the same thing at different bases or sources — prefer INDEC\'s.']},
  series:{means:'Values of up to 40 series, one row per series and date.',params:{ids:{type:'string',means:'Series ids, comma-separated.',required:true,example:'143.3_NO_PR_2004_A_21'},last:{type:'integer',means:'Latest N values (default 120).'},from:{type:'string',means:'From date YYYY-MM-DD (instead of last).',example:'2020-01-01'}},
   returns:{shape:'records',fields:[{name:'series',means:'Series id',type:'id'},{name:'title',means:'Series description',type:'string'},{name:'units',means:'Units',type:'string'},{name:'date',means:'Period start date',type:'date'},{name:'value',means:'Value in units',type:'number'}]},
   examples:[{args:{ids:'143.3_NO_PR_2004_A_21',last:12},finds:'Monthly economic activity estimator (EMAE), last 12 months.'}]},
 },
 check:{operation:'series',args:{ids:'143.3_NO_PR_2004_A_21',last:3},expect:{minRows:3,fields:['date','value']}},
};
export const bcbSpec:SourceSpec={
 id:'bcb',name:'Banco Central do Brasil (SGS)',publisher:'Banco Central do Brasil',firstHand:true,homepage:'https://www3.bcb.gov.br/sgspub',docs:'https://dadosabertos.bcb.gov.br/dataset/20542-saldo-da-carteira-de-credito-com-recursos-livres---total/resource/6e2b0c97-afab-4790-b8aa-b9542923cf88',
 terms:{licence:'Open data (Brazilian open government licence, free reuse with source)',use:gov+'.',attribution:'Source: Banco Central do Brasil'},
 access:{auth:'none',rateLimit:'Daily series: at most 10 years per call; the latest-N endpoint returns at most 20 values.'},
 updates:'Daily to monthly.',coverage:'Thousands of series: Selic and interest rates, exchange rates, IPCA and other price indices, credit, money, external accounts, public finance.',country:'BR',languages:['pt'],
 operations:{
  series:{means:'Values of one SGS series: the latest N, or a date range.',params:{code:{type:'integer',means:'SGS code (433 IPCA monthly %, 432 Selic target % a year, 1 USD/BRL sell rate, 4380 monthly GDP R$ million).',required:true,example:'433'},last:{type:'integer',means:'Latest N values (default 20, up to 20).'},from:{type:'string',means:'From date YYYY-MM-DD.',example:'2024-01-01'},to:{type:'string',means:'To date YYYY-MM-DD.'}},
   returns:{shape:'records',fields:[{name:'series',means:'SGS code',type:'id'},{name:'date',means:'Date (period start for monthly series)',type:'date'},{name:'endDate',means:'Period end, when the series has one',type:'date'},{name:'value',means:'Value in the series\' unit (see the SGS catalogue)',type:'number'}]},
   examples:[{args:{code:433,from:'2024-01-01'},finds:'Monthly IPCA inflation since 2024.'}],pitfalls:['Units are not returned: they are in the SGS catalogue (433 is % per month, not an index).']},
 },
 check:{operation:'series',args:{code:433,last:3},expect:{minRows:3,fields:['date','value']}},
};
export const singstatSpec:SourceSpec={
 id:'singstat',name:'SingStat Table Builder (Singapore)',publisher:'Singapore Department of Statistics',firstHand:true,homepage:'https://tablebuilder.singstat.gov.sg',docs:'https://tablebuilder.singstat.gov.sg/view-api/for-developers',
 terms:{licence:'Singapore Open Data Licence v1.0',use:gov+'.',attribution:'Source: Singapore Department of Statistics'},
 access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Per table (monthly to yearly).',coverage:'2,000+ tables: population, national accounts, prices, trade, labour, households, business.',country:'SG',languages:['en'],
 operations:{
  search:{means:'Tables whose title or topic matches words.',params:{query:{type:'string',means:'Words.',required:true,example:'population'}},
   returns:{shape:'records',fields:[{name:'id',means:'Table id (pass to table)',type:'id'},{name:'title',means:'Title (frequency at the end)',type:'string'},{name:'theme',means:'Theme',type:'string'},{name:'subject',means:'Subject',type:'string'},{name:'topic',means:'Topic',type:'string'},{name:'type',means:'time series or cross-section',type:'string'}]},
   examples:[{args:{query:'population'},finds:'M810001 Indicators on Population and related tables.'}]},
  table:{means:'A table\'s series and values, one row per series and period.',params:{table:{type:'string',means:'Table id.',required:true,example:'M810001'},last:{type:'integer',means:'Latest N periods per series (default all).'}},
   returns:{shape:'records',fields:[{name:'series',means:'Row title (the series)',type:'string'},{name:'unit',means:'Unit of measure',type:'string'},{name:'period',means:'Period (2025, 2025 Q3, 2025 Nov)',type:'string'},{name:'value',means:'Value',type:'number'}]},
   examples:[{args:{table:'M810001',last:5},finds:'Total, resident and citizen population, last 5 years.'}],pitfalls:['Series are indented sub-rows of each other (Total / Male / Female): read the row titles before summing.']},
 },
 check:{operation:'table',args:{table:'M810001',last:1},expect:{minRows:5,fields:['series','value']}},
};
export const bojSpec:SourceSpec={
 id:'boj',name:'Bank of Japan time-series data',publisher:'Bank of Japan',firstHand:true,homepage:'https://www.stat-search.boj.or.jp',docs:'https://www.stat-search.boj.or.jp/info/api_manual_en.pdf',
 terms:{licence:'Free reuse with source (Bank of Japan terms of use)',use:gov+'.',attribution:'Source: Bank of Japan'},
 access:{auth:'none',rateLimit:'Up to 250 series a call; long answers continue by NEXTPOSITION.'},
 updates:'Daily (markets) to quarterly (Tankan, flow of funds).',coverage:'Japan: interest and call rates, FX, monetary base, money stock, deposits and loans, corporate and services price indices, Tankan, balance of payments, flow of funds.',country:'JP',languages:['en','ja'],
 operations:{
  series:{means:'The series of a database, filtered by words in their name.',params:{db:{type:'string',means:'Database code.',values:['IR01','IR02','IR04','FM01','FM02','FM08','FM09','MD01','MD02','MD10','PR01','PR02','PR03','CO','BP01','FF','BS01','BS02','PS01','LA01','DER','OB01'],required:true,example:'FM08'},query:{type:'string',means:'Words in the series name.',example:'dollar'}},
   returns:{shape:'records',fields:[{name:'code',means:'Series code (pass to data)',type:'id'},{name:'name',means:'Series name',type:'string'},{name:'unit',means:'Unit',type:'string'},{name:'frequency',means:'DAILY, MONTHLY, QUARTERLY…',type:'string'},{name:'category',means:'Category',type:'string'},{name:'from',means:'First date (YYYYMMDD)',type:'string'},{name:'to',means:'Last date',type:'string'},{name:'updated',means:'Last update',type:'string'}]},
   examples:[{args:{db:'FM08',query:'dollar spot'},finds:'USD/JPY spot rate series.'}],pitfalls:['PR01, PR03, CO, BP01, FF hold tens of thousands of series: always filter with words.']},
  data:{means:'Values of up to 250 series of one database, one row per series and date.',params:{db:{type:'string',means:'Database code.',values:['IR01','IR02','IR04','FM01','FM02','FM08','FM09','MD01','MD02','MD10','PR01','PR02','PR03','CO','BP01','FF','BS01','BS02','PS01','LA01','DER','OB01'],required:true},codes:{type:'string',means:'Series codes, comma-separated.',required:true,example:'STRDCLUCON'},from:{type:'string',means:'From period in the series\' frequency: YYYYMM (daily, monthly), YYYYQQ (quarterly), YYYY (yearly); default the whole series.',example:'202401'}},
   returns:{shape:'records',fields:[{name:'series',means:'Series code',type:'id'},{name:'name',means:'Series name',type:'string'},{name:'unit',means:'Unit',type:'string'},{name:'date',means:'Date (YYYYMMDD, YYYYMM or YYYYQQ by frequency)',type:'string'},{name:'value',means:'Value in unit',type:'number'}]},
   examples:[{args:{db:'FM01',codes:'STRDCLUCON',from:'202601'},finds:'Daily uncollateralized overnight call rate since January 2026.'}],pitfalls:['The start period must match the series\' frequency ("2026" is refused for a daily series: give 202601).']},
 },
 check:{operation:'data',args:{db:'FM01',codes:'STRDCLUCON'},expect:{minRows:1,fields:['date','value']}},
};
export const inePtSpec:SourceSpec={
 id:'ine_pt',name:'Statistics Portugal (INE)',publisher:'Instituto Nacional de Estatística (Portugal)',firstHand:true,homepage:'https://www.ine.pt',docs:'https://www.ine.pt/xportal/xmain?xpid=INE&xpgid=ine_api',
 terms:{licence:'Free reuse with source (INE terms, CC BY 4.0 equivalent)',use:gov+'.',attribution:'Source: Statistics Portugal'},
 access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Per indicator (monthly to decennial).',coverage:'Thousands of indicators of Portugal: population, census, economy, labour, health, justice, tourism, by NUTS region and municipality.',country:'PT',languages:['pt','en'],
 operations:{
  updated:{means:'Indicators released recently (INE\'s latest-releases catalogue, ~300), filtered by words.',params:{query:{type:'string',means:'Words (English themes; titles are often Portuguese).',example:'population'}},
   returns:{shape:'records',fields:[{name:'code',means:'Indicator code (pass to indicator)',type:'id'},{name:'title',means:'Title',type:'string'},{name:'description',means:'Breakdown and periodicity',type:'string'},{name:'theme',means:'Theme',type:'string'},{name:'subtheme',means:'Subtheme',type:'string'},{name:'lastPeriod',means:'Latest period code',type:'string'},{name:'lowestGeo',means:'Finest geography',type:'string'},{name:'periodicity',means:'Periodicity',type:'string'}]},
   examples:[{args:{query:'population'},finds:'Recently updated population indicators.'}],pitfalls:['Only recent releases are listed: indicators not updated lately need their code from INE\'s site.']},
  indicator:{means:'Values of an indicator for every geography and breakdown, latest period or a given one.',params:{code:{type:'string',means:'Indicator code (7 digits).',required:true,example:'0008074'},period:{type:'string',means:'Period code (S7A2024 = year 2024); default the latest.',example:'S7A2024'}},
   returns:{shape:'records',fields:[{name:'period',means:'Period',type:'string'},{name:'geoCode',means:'Geography code (NUTS/municipality)',type:'id'},{name:'geo',means:'Geography name',type:'string'},{name:'dim_2…',means:'Each breakdown\'s label (sex, age, category)',type:'string'},{name:'value',means:'Value (decimal comma converted)',type:'number'},{name:'flag',means:'Conventional sign (provisional, confidential)',type:'string'}]},
   examples:[{args:{code:'0008074'},finds:'Crime rate by municipality and category, latest year.'}]},
 },
 check:{operation:'updated',args:{},expect:{minRows:10,fields:['code','title']}},
};
export const cbsIlSpec:SourceSpec={
 id:'cbs_il',name:'Israel Central Bureau of Statistics',publisher:'Central Bureau of Statistics (Israel)',firstHand:true,homepage:'https://www.cbs.gov.il',docs:'https://www.cbs.gov.il/en/Pages/Api.aspx',
 terms:{licence:'Free reuse with source (CBS terms)',use:gov+'.',attribution:'Source: Israel Central Bureau of Statistics'},
 access:{auth:'none',rateLimit:'Not stated; 100 series a page.'},
 updates:'Monthly to yearly.',coverage:'Israel\'s official time series: population, prices, labour, industry, trade, tourism, construction, standard of living.',country:'IL',languages:['he','en'],
 operations:{
  catalog:{means:'Walk the subject tree; leaves hold series.',params:{path:{type:'string',means:'Subject path, comma-separated ("" for the top).',example:'2,1'}},
   returns:{shape:'records',fields:[{name:'path',means:'Path (pass to catalog or data)',type:'id'},{name:'name',means:'Subject name',type:'string'}]},
   examples:[{args:{path:'2'},finds:'Population subjects (population groups, births, households…).'}]},
  data:{means:'The series under a path (or given series ids) with their latest observations.',params:{path:{type:'string',means:'Subject path.',example:'2,1,1,1'},series:{type:'string',means:'Series ids, comma-separated (instead of path).',example:'3700'},last:{type:'integer',means:'Latest N observations (default 12).'}},
   returns:{shape:'records',fields:[{name:'series',means:'Series id',type:'id'},{name:'name',means:'The subject path of the series, joined by ›',type:'string'},{name:'unit',means:'Unit and calculation (Thousands; Index 2023=100)',type:'string'},{name:'data',means:'Original or seasonally adjusted',type:'string'},{name:'frequency',means:'Year, Month, Quarter',type:'string'},{name:'period',means:'Period (YYYY-MM)',type:'string'},{name:'value',means:'Value',type:'number'}]},
   examples:[{args:{path:'2,1,1,1',last:1},finds:'Population at end of period by population group.'}]},
 },
 check:{operation:'catalog',args:{},expect:{minRows:5,fields:['path','name']}},
};
export const jpDashboardSpec:SourceSpec={
 id:'jp_dashboard',name:'Japan Statistics Dashboard',publisher:'Statistics Bureau of Japan (Ministry of Internal Affairs and Communications)',firstHand:true,homepage:'https://dashboard.e-stat.go.jp/en/',docs:'https://dashboard.e-stat.go.jp/en/static/api',
 terms:{licence:'Government of Japan Standard Terms of Use (compatible with CC BY 4.0)',use:gov+'.',attribution:'Source: Statistics Dashboard (Statistics Bureau of Japan)'},
 access:{auth:'none',rateLimit:'Not stated.'},
 updates:'As each statistic is released (monthly to yearly).',coverage:'~6,000 indicators for Japan, its 47 prefectures and some other countries: population, labour, prices, economy, housing, health, education.',country:'JP',languages:['ja','en'],
 operations:{
  indicators:{means:'Indicators whose name matches a word.',params:{query:{type:'string',means:'A word (English).',required:true,example:'unemployment'}},
   returns:{shape:'records',fields:[{name:'code',means:'Indicator code (19 digits; pass to data)',type:'id'},{name:'name',means:'Indicator name',type:'string'},{name:'unit',means:'Unit (when given)',type:'string'},{name:'cycle',means:'Cycle',type:'string'},{name:'definition',means:'Definition of its components',type:'string'}]},
   examples:[{args:{query:'population'},finds:'Total population and its breakdowns.'}],pitfalls:['One word at a time; names carry the breakdown in brackets ("Both sexes").']},
  data:{means:'Values of an indicator for Japan, its prefectures or other countries.',params:{indicator:{type:'string',means:'Indicator code.',required:true,example:'0201010000000010000'},level:{type:'string',means:'Regional level.',values:['national','prefectures','countries'],required:true},fromYear:{type:'integer',means:'From year.'}},
   returns:{shape:'records',fields:[{name:'region',means:'Japan, prefecture or country',type:'string'},{name:'regionCode',means:'Region code (prefecture 01000–47000)',type:'id'},{name:'time',means:'Period code (2024CY00 calendar year; 2024MM06 month…)',type:'string'},{name:'year',means:'Year',type:'number'},{name:'value',means:'Value',type:'number'},{name:'provisional',means:'Provisional figure',type:'string'},{name:'unitCode',means:'Unit code (090 persons, 001 percent…) — read the unit from the indicator\'s name and definition',type:'id'}]},
   examples:[{args:{indicator:'0201010000000010000',level:'prefectures',fromYear:2024},finds:'Population of the 47 prefectures in 2024 and later.'}],pitfalls:['Monthly and yearly values can both come back: filter on time.']},
 },
 check:{operation:'data',args:{indicator:'0201010000000010000',level:'national',fromYear:2023},expect:{minRows:1,fields:['region','value']}},
};
export const datagovmySpec:SourceSpec={
 id:'datagovmy',name:'data.gov.my (Malaysia)',publisher:'Government of Malaysia (Department of Statistics Malaysia and ministries)',firstHand:true,homepage:'https://data.gov.my',docs:'https://developer.data.gov.my',
 terms:{licence:'CC BY 4.0',use:gov+'.',attribution:'Source: data.gov.my (and the agency in each dataset\'s source)'},
 access:{auth:'none',rateLimit:'4 requests a minute without a token.'},
 updates:'Per dataset (daily to yearly).',coverage:'~370 datasets: population, prices, labour, trade, health, transport, by state, district and parliamentary seat.',country:'MY',languages:['en','ms'],
 operations:{
  datasets:{means:'Catalogue datasets whose id contains all the words.',params:{query:{type:'string',means:'Words.',example:'population'}},
   returns:{shape:'records',fields:[{name:'id',means:'Dataset id (pass to meta, data)',type:'id'}]},examples:[{args:{query:'cpi'},finds:'Consumer price index datasets.'}]},
  meta:{means:'A dataset\'s description, fields with meanings, frequency, geography and source.',params:{id:{type:'string',means:'Dataset id.',required:true,example:'population_malaysia'}},
   returns:{shape:'records',fields:[{name:'name',means:'Column name',type:'string'},{name:'title',means:'Column title',type:'string'},{name:'meaning',means:'What the column holds (type, categories, unit)',type:'string'}]},
   examples:[{args:{id:'population_malaysia'},finds:'Its columns: date, sex, age, ethnicity, population (thousands).'}]},
  data:{means:'Rows, filtered by column values and dates, newest first.',params:{id:{type:'string',means:'Dataset id.',required:true},filter:{type:'string',means:'Filters "value@column" joined by commas.',example:'both@sex,overall@age,overall@ethnicity'},from:{type:'string',means:'From date YYYY-MM-DD.'},count:{type:'integer',means:'How many (default 1000, up to 10000).'}},
   returns:{shape:'records',fields:[{name:'(columns)',means:'The dataset\'s columns as described by meta',type:'object'}]},
   examples:[{args:{id:'population_malaysia',filter:'both@sex,overall@age,overall@ethnicity'},finds:'Malaysia\'s total population by year (thousands).'}],pitfalls:['Read meta for units: population is in thousands.','Filters are value@column, not column=value.']},
 },
 check:{operation:'data',args:{id:'population_malaysia',filter:'both@sex,overall@age,overall@ethnicity',count:3},expect:{minRows:3,fields:['date','population']}},
};
export const cbrSpec:SourceSpec={
 id:'cbr',name:'Bank of Russia exchange rates',publisher:'Central Bank of the Russian Federation',firstHand:true,homepage:'https://www.cbr.ru/eng/',docs:'https://www.cbr.ru/development/SXML/',
 terms:{licence:'Free use with attribution (Bank of Russia terms)',use:gov+'.'},access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Daily (business days).',coverage:'Official rouble rates of ~45 currencies since 1992.',country:'RU',languages:['ru','en'],
 operations:{
  rates:{means:'Every currency\'s official rate on a date.',params:{date:{type:'string',means:'Date YYYY-MM-DD (default today).',example:'2026-11-03'}},
   returns:{shape:'records',fields:[{name:'id',means:'Bank of Russia currency id (pass to history)',type:'id'},{name:'code',means:'ISO currency code',type:'id'},{name:'name',means:'Currency',type:'string'},{name:'nominal',means:'Units the rate is quoted for',type:'number'},{name:'rubPerNominal',means:'Roubles per nominal units',type:'number',unit:'RUB'},{name:'rubPerUnit',means:'Roubles per one unit',type:'number',unit:'RUB'},{name:'date',means:'Rate date',type:'date'}]},
   examples:[{args:{},finds:'Today\'s official rates.'}]},
  history:{means:'One currency\'s rate over a period.',params:{currency:{type:'string',means:'Currency id.',required:true,example:'R01235'},from:{type:'string',means:'From YYYY-MM-DD.',required:true},to:{type:'string',means:'To YYYY-MM-DD.',required:true}},
   returns:{shape:'records',fields:[{name:'date',means:'Date',type:'date'},{name:'nominal',means:'Nominal',type:'number'},{name:'rubPerUnit',means:'Roubles per unit',type:'number',unit:'RUB'}]},
   examples:[{args:{currency:'R01235',from:'2026-01-01',to:'2026-06-30'},finds:'USD/RUB in the first half of 2026.'}]},
 },
 check:{operation:'rates',args:{},expect:{minRows:20,fields:['code','rubPerUnit']}},
};
