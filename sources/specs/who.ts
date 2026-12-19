import type {SourceSpec} from '../spec';
// WHO GHO, studied 2026-12-01 (ghoapi.azureedge.net OData; live calls). Implementation: app/raw/providers/who.ts.
export const whoSpec:SourceSpec={
 id:'who',name:'WHO Global Health Observatory',publisher:'World Health Organization',firstHand:true,
 homepage:'https://www.who.int/data/gho',docs:'https://www.who.int/data/gho/info/gho-odata-api',
 terms:{licence:'CC BY-NC-SA 3.0 IGO (WHO default for data)',use:'Non-commercial use with attribution; commercial reuse needs WHO permission (or use the same series via the World Bank, CC BY 4.0, where they are republished).',attribution:'World Health Organization, Global Health Observatory'},
 access:{auth:'none',rateLimit:'No published limit.',notes:'OData: /api/<code>?$filter=...; SpatialDimType COUNTRY/REGION/WORLDBANKINCOMEGROUP mixed; Dim1 is sex for most series (SEX_BTSX both). The OData API is announced to be replaced by a new WHO data portal API: watch the live check.'},
 updates:'Per indicator (most yearly; the Date field gives each value\'s update time).',
 coverage:'~2,000 health indicators for 194 member states and regions, mostly 2000 onward.',
 operations:{
  indicator:{means:'One WHO indicator for every country: life expectancy, healthy life expectancy, mortality rates, prevalence.',
   params:{indicator:{type:'string',means:'GHO code.',example:'WHOSIS_000001',required:true},countries:{type:'list',means:'ISO3 codes.'},year:{type:'integer',means:'One year.'},
    sex:{type:'string',means:'Sex dimension.',values:['both','male','female','any']},latestOnly:{type:'string',means:'Keep each country\'s latest year.',values:['yes','no']}},
   returns:{shape:'records',fields:[{name:'iso3',means:'Country ISO3',type:'id'},{name:'year',means:'Year',type:'number'},{name:'value',means:'Value in the unit the indicator name states',type:'number'},
    {name:'low',means:'Lower uncertainty bound',type:'number'},{name:'high',means:'Upper uncertainty bound',type:'number'},{name:'sex',means:'Sex code',type:'string'}]},
   examples:[{args:{indicator:'WHOSIS_000001'},finds:'Life expectancy at birth, both sexes, latest year for every country.'}],
   pitfalls:['Non-commercial licence: see terms.','Many series have extra dimensions (age group, cause) in dim1/dim2: filter them before ranking.','The unit is in the indicator name.']},
  search_indicators:{means:'Find indicator codes by words in the name.',params:{query:{type:'string',means:'Words.',example:'life expectancy',required:true}},
   returns:{shape:'records',fields:[{name:'code',means:'GHO code',type:'id'},{name:'name',means:'Indicator name with unit',type:'string'}]},
   examples:[{args:{query:'obesity'},finds:'Obesity prevalence codes.'}]},
 },
 check:{operation:'indicator',args:{indicator:'WHOSIS_000001',countries:['JPN','USA','NGA']},expect:{minRows:3,fields:['iso3','year','value']}},
};
