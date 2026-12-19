import type {SourceSpec} from '../spec';
// Countries, studied 2026-12-01: assembled from the World Bank country list and latest WDI values, flags from flagcdn.com. Implementation: app/public-data/sources.ts (countries).
export const countriesSpec:SourceSpec={
 id:'countries',name:'Countries',publisher:'The World Bank (country list and indicators); Flagpedia (flagcdn.com flags)',firstHand:false,
 copyOf:'A convenience view of World Bank country metadata (region, income level, capital, coordinates) and its latest population and area; for figures that rank, read the original series (worldbank, UN, national offices).',
 homepage:'https://data.worldbank.org/country',docs:'https://datahelpdesk.worldbank.org/knowledgebase/articles/898590',
 terms:{licence:'CC BY 4.0 (World Bank); flags public domain',use:'Any use with attribution.',attribution:'World Bank'},
 access:{auth:'none',rateLimit:'Cached a day.'},
 updates:'With World Bank releases.',
 coverage:'217 economies (countries and territories), no aggregates.',
 operations:{
  list:{means:'Every country with codes, region, income level, capital, coordinates, latest population and area, flag URLs.',params:{region:{type:'string',means:'Region substring.',example:'Europe'},incomeLevel:{type:'string',means:'Income level substring.',example:'High income'}},
   returns:{shape:'records',fields:[{name:'name',means:'World Bank name',type:'string'},{name:'iso2',means:'ISO2',type:'id'},{name:'iso3',means:'ISO3',type:'id'},{name:'region',means:'World Bank region',type:'string'},
    {name:'population',means:'Latest population',unit:'people',type:'number'},{name:'areaKm2',means:'Surface area',unit:'km²',type:'number'},{name:'flag',means:'Flag PNG URL',type:'url'}]},
   examples:[{args:{region:'Sub-Saharan Africa'},finds:'African countries south of the Sahara.'}],
   pitfalls:['Territories (Greenland, Hong Kong, Puerto Rico) are economies here, not sovereign states.']},
  country:{means:'One country by code or name.',params:{query:{type:'string',means:'Code or name.',required:true,example:'FR'}},
   returns:{shape:'record',fields:[{name:'name',means:'Name',type:'string'},{name:'iso3',means:'ISO3',type:'id'},{name:'capital',means:'Capital city',type:'string'}]},examples:[{args:{query:'France'},finds:'France\'s record.'}]},
 },
 check:{operation:'list',args:{region:'North America'},expect:{minRows:2,fields:['name','iso2','iso3','population']}},
};
