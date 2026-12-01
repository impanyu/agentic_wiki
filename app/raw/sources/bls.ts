import type {SourceSpec} from '../spec';
// BLS, studied 2026-12-01 (api.bls.gov/publicAPI v1/v2 timeseries GET; live calls). Implementation: app/raw/providers/usgov.ts (bls).
export const blsSpec:SourceSpec={
 id:'bls',name:'US Bureau of Labor Statistics',publisher:'US Bureau of Labor Statistics',firstHand:true,
 homepage:'https://www.bls.gov',docs:'https://www.bls.gov/developers/',
 terms:{licence:'US government work (public domain)',use:'Any use.',attribution:'US Bureau of Labor Statistics'},
 access:{auth:'key',keyEnv:'BLS_API_KEY',rateLimit:'Without a key (v1): 25 queries a day, 10 years per series. With a free key (v2): 500 queries a day, 20 years, 50 series per query.',notes:'Series ids encode everything: LASST310000000000003 = LAUS, state 31 (Nebraska), measure 03 (unemployment rate). Survey prefixes: LA (local unemployment), OE (occupational wages), CU (CPI), CE (national payrolls), SM (state payrolls).'},
 updates:'Monthly (LAUS, CPI, CES) or yearly (OEWS); the newest month is marked preliminary and revised.',
 coverage:'US national, state, metro and county labour statistics.',
 operations:{
  series:{means:'Values of given series ids: unemployment rate of every state, median wage of an occupation.',
   params:{ids:{type:'list',means:'Series ids.',example:'LASST310000000000003',required:true},latestOnly:{type:'string',means:'Only the latest value.',values:['yes','no']}},
   returns:{shape:'records',fields:[{name:'series',means:'Series id',type:'id'},{name:'year',means:'Year',type:'number'},{name:'period',means:'M01–M12 month, M13 annual average, A01 annual',type:'string'},{name:'value',means:'Value in the series\' unit (rates in %, wages in USD)',type:'number'},{name:'preliminary',means:'Marked preliminary',type:'string'}]},
   examples:[{args:{ids:['LASST310000000000003','LASST060000000000003']},finds:'Unemployment rates of Nebraska and California, latest month.'}],
   pitfalls:['Without a key only 25 calls a day: register a free key (BLS_API_KEY).','State FIPS codes are inside the id (LASST + 2-digit FIPS + zeros + measure).','Preliminary values are revised next month.']},
 },
 check:{operation:'series',args:{ids:['LASST310000000000003']},expect:{minRows:1,fields:['series','year','value']}},
};
