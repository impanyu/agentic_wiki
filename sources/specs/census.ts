import type {SourceSpec} from '../spec';
// US Census Bureau API, studied 2026-12-01 (api.census.gov: keyless calls now redirect to missing_key.html). Implementation: app/raw/providers/usgov.ts (census).
export const censusSpec:SourceSpec={
 id:'census',name:'US Census Bureau',publisher:'US Census Bureau',firstHand:true,
 homepage:'https://www.census.gov',docs:'https://www.census.gov/data/developers/guidance/api-user-guide.html',
 terms:{licence:'US government work (public domain)',use:'Any use; the API terms ask to state that the product is not endorsed by the Census Bureau.',attribution:'US Census Bureau'},
 access:{auth:'key',keyEnv:'CENSUS_API_KEY',rateLimit:'With a free key: no published daily limit for normal use. Without a key the API refuses (redirect to missing_key).'},
 updates:'ACS 1-year each September, 5-year each December; decennial counts every 10 years.',
 coverage:'States, counties, places, metro areas, districts: population, income, housing, education, commuting (ACS ~40,000 variables).',
 operations:{
  acs:{means:'ACS variables for every geography of a kind: median household income of every state, population of every metro area.',
   params:{variables:{type:'list',means:'Variable codes.',example:'B01003_001E,B19013_001E',required:true},geography:{type:'string',means:'Geography.',values:['state','county','place','metropolitan statistical area/micropolitan statistical area','congressional district'],required:true},
    within:{type:'string',means:'Parent filter.',example:'state:31'},year:{type:'integer',means:'Survey year.',required:true,example:'2024'},survey:{type:'string',means:'1-year or 5-year.',values:['acs1','acs5']}},
   returns:{shape:'records',fields:[{name:'NAME',means:'Geography name',type:'string'},{name:'(variables)',means:'Each variable as a column: E = estimate, M = margin of error; units per variable (people, USD)',type:'object'},{name:'state',means:'State FIPS',type:'id'}]},
   examples:[{args:{variables:['B19013_001E'],geography:'state',year:2024},finds:'Median household income of every state.'}],
   pitfalls:['1-year data covers areas of 65,000+ people only; use acs5 for small places.','Negative sentinel values (-666666666) mean not available.','Margins of error can exceed differences between neighbours.']},
 },
 check:{operation:'acs',args:{variables:['B01003_001E'],geography:'state',year:2024},expect:{minRows:50,fields:['NAME','B01003_001E']}},
};
