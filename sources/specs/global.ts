import type {SourceSpec} from '../spec';
// Global compilations, studied 2026-12-02 (live calls). Implementation: app/raw/providers/global.ts.

export const owidSpec:SourceSpec={
 id:'owid',name:'Our World in Data',publisher:'Our World in Data (Global Change Data Lab, University of Oxford)',firstHand:false,copyOf:'The original producers named in each column\'s sources (UN, World Bank, WHO, IEA, Energy Institute, HMD…), processed by OWID',
 homepage:'https://ourworldindata.org',docs:'https://docs.owid.io/projects/etl/api/',
 terms:{licence:'CC BY 4.0 (OWID\'s work); third-party data keep their own terms (stated per column)',use:'Free reuse with attribution to OWID and the original sources.',attribution:'Our World in Data and the sources in each column\'s citation'},
 access:{auth:'none',rateLimit:'Not stated; files are cached on a CDN.'},
 updates:'Per chart (lastUpdated and nextUpdate in the metadata).',coverage:'~12,800 charts: countries, regions and the world by year (some by day): health, population, energy, emissions, economy, education, food, technology, conflict.',
 operations:{
  charts:{means:'Charts whose name (slug) contains all the words.',params:{query:{type:'string',means:'Words.',required:true,example:'co2 per capita'}},
   returns:{shape:'records',fields:[{name:'chart',means:'Chart slug (pass to chart)',type:'id'},{name:'url',means:'Chart page',type:'url'}]},
   examples:[{args:{query:'life expectancy'},finds:'life-expectancy and related charts.'}],pitfalls:['Slugs are English words joined by "-": search with the indicator\'s usual words.']},
  chart:{means:'A chart\'s data, one row per entity and year, with each column\'s unit, description and sources.',
   params:{chart:{type:'string',means:'Chart slug.',required:true,example:'life-expectancy'},entities:{type:'string',means:'Only these entities (names or ISO3), comma-separated.',example:'USA,FRA'},fromYear:{type:'integer',means:'From year.'},toYear:{type:'integer',means:'To year.'},latest:{type:'boolean',means:'Only each entity\'s latest year.'}},
   returns:{shape:'records',fields:[{name:'entity',means:'Country, region or aggregate name',type:'string'},{name:'code',means:'ISO3 code (OWID_* for aggregates, empty for regions)',type:'id'},{name:'year',means:'Year (or day for daily charts)',type:'number'},{name:'(columns)',means:'The chart\'s indicators by short name; their unit, description and sources are in columns',type:'number'}]},
   examples:[{args:{chart:'life-expectancy',latest:true},finds:'Each country\'s latest life expectancy (years).'}],pitfalls:['Aggregates (World, Africa, High-income countries) are rows too: drop rows without an ISO3 code or with OWID_ codes when ranking countries.','A copy: cite the original producer from columns.sources, and prefer that producer\'s own studied source for its latest figures.']},
 },
 check:{operation:'chart',args:{chart:'life-expectancy',latest:true},expect:{minRows:150,fields:['entity','year']}},
};
export const comtradeSpec:SourceSpec={
 id:'comtrade',name:'UN Comtrade',publisher:'United Nations Statistics Division (data reported by national customs and statistics offices)',firstHand:true,homepage:'https://comtradeplus.un.org',docs:'https://comtradedeveloper.un.org',
 terms:{licence:'UN Comtrade terms: free use of the public API with attribution; bulk and high-volume use needs a subscription',use:'Free reuse with attribution.',attribution:'Source: UN Comtrade'},
 access:{auth:'none',rateLimit:'Public preview: 500 rows a call, about one call a second; a free key raises limits.'},
 updates:'As countries report (annual data 6–18 months after the year).',coverage:'~200 reporting countries, HS commodities to 6 digits, annual and monthly, since 1962 (HS since 1988).',
 operations:{
  codes:{means:'Country or HS commodity codes, filtered by words or a code prefix.',params:{list:{type:'string',means:'Which list.',values:['reporters','partners','hs'],required:true},query:{type:'string',means:'Words or code prefix.',example:'germany'}},
   returns:{shape:'records',fields:[{name:'code',means:'Code (M49 numeric for countries, HS code)',type:'id'},{name:'text',means:'Name',type:'string'},{name:'iso3',means:'ISO3 (countries)',type:'id'}]},
   examples:[{args:{list:'hs',query:'8703'},finds:'Passenger car headings.'}]},
  trade:{means:'Trade values of reporters with partners, by commodity and period (≤500 rows).',
   params:{reporter:{type:'string',means:'Reporter M49 code(s).',required:true,example:'842'},period:{type:'string',means:'Year(s) or months (YYYYMM).',required:true,example:'2023'},flow:{type:'string',means:'X, M, RX, RM.',values:['X','M','RX','RM'],required:true},partner:{type:'string',means:'Partner code(s); 0 World.',example:'156'},commodity:{type:'string',means:'HS code(s) or TOTAL.',example:'87'},frequency:{type:'string',means:'A or M.',values:['A','M']}},
   returns:{shape:'records',fields:[{name:'period',means:'Year or YYYYMM',type:'string'},{name:'reporter',means:'Reporter',type:'string'},{name:'reporterIso',means:'Reporter ISO3',type:'id'},{name:'partner',means:'Partner',type:'string'},{name:'partnerIso',means:'Partner ISO3',type:'id'},{name:'flow',means:'Export / Import',type:'string'},{name:'commodity',means:'HS code',type:'id'},{name:'commodityName',means:'Commodity',type:'string'},{name:'valueUsd',means:'Trade value',type:'number',unit:'US$'},{name:'netWeightKg',means:'Net weight',type:'number',unit:'kg'},{name:'quantity',means:'Quantity',type:'number'},{name:'quantityUnit',means:'Quantity unit',type:'string'}]},
   examples:[{args:{reporter:'842',period:'2023',flow:'X',partner:'156',commodity:'87'},finds:'US exports of vehicles to China in 2023 (US$ 8.1 bn).'}],pitfalls:['Exports reported by A to B rarely equal imports reported by B from A (CIF/FOB, timing, re-exports): say whose report a figure is.','Partner 0 is World; omit nothing — a missing row means not reported.']},
 },
 check:{operation:'trade',args:{reporter:'842',period:'2023',flow:'X'},expect:{minRows:1,fields:['valueUsd']}},
};
export const imfDatamapperSpec:SourceSpec={
 id:'imf_datamapper',name:'IMF DataMapper',publisher:'International Monetary Fund',firstHand:true,homepage:'https://www.imf.org/external/datamapper',docs:'https://www.imf.org/external/datamapper/api/help',
 terms:{licence:'IMF terms: free use with attribution',use:'Free reuse with attribution.',attribution:'Source: IMF, World Economic Outlook (edition)'},
 access:{auth:'none',rateLimit:'Not stated.',notes:'The API returns the whole indicator; countries and years are filtered locally.'},
 updates:'WEO in April and October; other datasets yearly.',coverage:'~190 countries and aggregates, 1980 to five years ahead (projections included): GDP, growth, inflation, unemployment, debt, balances.',
 operations:{
  indicators:{means:'Indicators matching words.',params:{query:{type:'string',means:'Words.',example:'unemployment'}},
   returns:{shape:'records',fields:[{name:'id',means:'Indicator id (pass to values)',type:'id'},{name:'label',means:'Label',type:'string'},{name:'unit',means:'Unit',type:'string'},{name:'dataset',means:'Dataset (WEO, FM…)',type:'string'},{name:'source',means:'Source edition',type:'string'},{name:'description',means:'Definition',type:'string'}]},
   examples:[{args:{query:'gdp per capita'},finds:'NGDPDPC (current US$) and PPP variants.'}]},
  values:{means:'An indicator\'s values, one row per country and year.',params:{indicator:{type:'string',means:'Indicator id.',required:true,example:'LUR'},countries:{type:'string',means:'ISO3 codes, comma-separated.',example:'USA,DEU'},years:{type:'string',means:'Years, comma-separated.',example:'2024,2025'}},
   returns:{shape:'records',fields:[{name:'country',means:'ISO3 code (or IMF group code)',type:'id'},{name:'year',means:'Year',type:'number'},{name:'value',means:'Value in the indicator\'s unit',type:'number'}]},
   examples:[{args:{indicator:'NGDPDPC',years:'2025'},finds:'GDP per capita of every country in 2025.'}],pitfalls:['Years after the latest actual are IMF projections: store the WEO edition and never present a projection as an outcome.']},
 },
 check:{operation:'values',args:{indicator:'LUR',countries:'USA',years:'2024'},expect:{minRows:1,fields:['country','value']}},
};
