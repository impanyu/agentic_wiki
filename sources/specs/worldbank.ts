import type {SourceSpec} from '../spec';
// World Bank Open Data, studied 2026-11-30 (api.worldbank.org/v2; live calls).
export const worldbankSpec:SourceSpec={
 id:'worldbank',name:'World Bank Open Data',publisher:'The World Bank',firstHand:false,
 copyOf:'A compiler: each indicator names its original publisher (sourceOrganization) — population from the UN World Population Prospects, health from WHO, labour from ILO, money from the IMF; national accounts from the World Bank itself. For one indicator, the original may be fresher.',
 homepage:'https://data.worldbank.org',docs:'https://datahelpdesk.worldbank.org/knowledgebase/topics/125589',
 terms:{licence:'CC BY 4.0',use:'Any use with attribution.',attribution:'World Bank, World Development Indicators'},
 access:{auth:'none',rateLimit:'No published limit; be gentle (one call per indicator, per_page up to 20,000 returns every country in one page).',
  notes:'71 databases are served; the tool reads the World Development Indicators (source 2, ~1,500 series). Countries and aggregates (regions, income groups) come mixed: the tool drops aggregates unless asked.'},
 updates:'WDI: several releases a year (lastupdated in the response); most series are annual with a 1–2 year lag.',
 coverage:'217 economies (and ~50 aggregates), annual from 1960; coverage varies by indicator and country.',
 operations:{
  indicator:{means:'One indicator for every country (or some): each country\'s most recent value, a given year, or a year range as a time series.',
   params:{
    indicator:{type:'string',means:'WDI indicator code.',example:'SP.POP.TOTL',required:true},
    countries:{type:'list',means:'ISO3 or ISO2 codes; all countries when left out.',example:'CHN,IND'},
    year:{type:'integer',means:'One year.',example:'2023'},
    years:{type:'string',means:'A year range "from:to" (at most 70 years) for a time series.',example:'2000:2024'},
    includeAggregates:{type:'boolean',means:'Keep regions and income groups (default no).'},
   },
   returns:{shape:'records',fields:[
    {name:'name',means:'Country name (World Bank spelling)',type:'string'},
    {name:'iso3',means:'ISO 3166-1 alpha-3 code',type:'id'},
    {name:'value',means:'The indicator\'s value, in the unit its name states (e.g. "(current US$)", "(% of GDP)", "(km²)")',type:'number'},
    {name:'year',means:'The year of the value',type:'number'},
   ]},
   examples:[
    {args:{indicator:'SP.POP.TOTL'},finds:'Every country\'s latest population.'},
    {args:{indicator:'NY.GDP.MKTP.CD',years:'2000:2024',countries:['CHN','IND']},finds:'GDP in current US$ for China and India over 25 years.'},
   ],
   pitfalls:['The unit is in the indicator name, not in a unit field (empty for most series): read it from the name.','Without a year, each country\'s "most recent" value may be from different years: store each value with its own year.','Codes change: old series are retired (EN.ATM.CO2E.KT replaced by EN.GHG.CO2.MT.CE.AR5); search_indicators finds the current code.','Values are rounded copies of the original publisher\'s; for population and health prefer the original when the exact figure matters.']},
  search_indicators:{means:'Find indicator codes by words in their name, code or definition.',
   params:{query:{type:'string',means:'Keywords (all must match).',example:'renewable electricity',required:true},count:{type:'integer',means:'How many (up to 50).'}},
   returns:{shape:'records',fields:[{name:'id',means:'Indicator code',type:'id'},{name:'name',means:'Indicator name, with its unit',type:'string'},{name:'unit',means:'Unit field (often empty: the name states the unit)',type:'string'}]},
   examples:[{args:{query:'military expenditure gdp'},finds:'MS.MIL.XPND.GD.ZS (military expenditure, % of GDP).'}]},
 },
 check:{operation:'indicator',args:{indicator:'SP.POP.TOTL',countries:['CHN','IND','USA']},expect:{minRows:3,fields:['name','iso3','value','year']}},
};
