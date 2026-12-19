import type {SourceSpec} from '../spec';
// Housing prices and aircraft, studied 2026-12-02 (live calls). Implementation: app/raw/providers/housing-aviation.ts.

export const zillowSpec:SourceSpec={
 id:'zillow',name:'Zillow Home Value Index',publisher:'Zillow Research',firstHand:true,homepage:'https://www.zillow.com/research/data/',docs:'https://www.zillow.com/research/methodology-neural-zhvi-32128/',
 terms:{licence:'Zillow Research data terms: free use with attribution',use:'Reuse with attribution ("Zillow Home Value Index").'},access:{auth:'none',rateLimit:'Files, read weekly.'},
 updates:'Monthly (mid-month).',coverage:'US: ~900 metros, 50 states, ~3,000 counties, ~20,000 cities, monthly since 2000.',country:'US',
 operations:{
  values:{means:'Typical home values of every place at a level for the latest months, largest markets first.',params:{level:{type:'string',means:'Geography.',values:['metro','state','city','county'],required:true},state:{type:'string',means:'Only this state.',example:'CA'},months:{type:'integer',means:'Latest N months (default 1).'},count:{type:'integer',means:'How many places (default 300).'}},
   returns:{shape:'records',fields:[{name:'place',means:'Place',type:'string'},{name:'type',means:'country, msa, state, county, city',type:'string'},{name:'state',means:'State',type:'string'},{name:'metro',means:'Metro (cities, counties)',type:'string'},{name:'sizeRank',means:'Zillow size rank (0 = USA)',type:'number'},{name:'month',means:'Month',type:'string'},{name:'typicalValueUsd',means:'Typical home value (35th–65th percentile, smoothed, seasonally adjusted)',type:'number',unit:'US$'}]},
   examples:[{args:{level:'metro',count:100},finds:'Typical home value in the 100 largest metros.'}],pitfalls:['The first metro row is the United States as a whole.','A typical value, not a median sale price.']},
 },
 check:{operation:'values',args:{level:'state',count:5},expect:{minRows:5,fields:['place','typicalValueUsd']}},
};
export const ukhpiSpec:SourceSpec={
 id:'ukhpi',name:'UK House Price Index',publisher:'HM Land Registry with ONS, Registers of Scotland and Land & Property Services NI',firstHand:true,homepage:'https://landregistry.data.gov.uk/app/ukhpi',docs:'https://landregistry.data.gov.uk/app/qonsole',
 terms:{licence:'Open Government Licence v3.0',use:'Free reuse with attribution.'},access:{auth:'none',rateLimit:'Not stated; one SPARQL query per call.'},
 updates:'Monthly (about two months behind).',coverage:'UK countries, regions, counties and local authorities, monthly since 1995.',country:'GB',
 operations:{
  regions:{means:'Average price of every region and local authority for a month, highest first.',params:{month:{type:'string',means:'Month YYYY-MM.',required:true,example:'2026-06'},name:{type:'string',means:'Words in the region name.',example:'manchester'}},
   returns:{shape:'records',fields:[{name:'region',means:'Region or local authority',type:'string'},{name:'regionUri',means:'Region URI',type:'id'},{name:'month',means:'Month',type:'string'},{name:'averagePriceGbp',means:'Average price (hedonic index)',type:'number',unit:'GBP'},{name:'annualChangePct',means:'Change over 12 months',type:'number',unit:'%'},{name:'salesVolume',means:'Sales recorded (revised later)',type:'number'}]},
   examples:[{args:{month:'2026-06'},finds:'Every UK area\'s average price in June 2026 (Kensington and Chelsea first).'}],pitfalls:['Areas of several levels are mixed (England, London, Camden): filter by the level you rank.','Recent months are revised.']},
 },
 check:{operation:'regions',args:{month:'2025-06',name:'manchester'},expect:{minRows:1,fields:['region','averagePriceGbp']}},
};
export const openskyAircraftSpec:SourceSpec={
 id:'opensky_aircraft',name:'OpenSky aircraft database',publisher:'OpenSky Network (non-profit), from ADS-B observations and public registers',firstHand:false,copyOf:'National aircraft registers and ADS-B receivers, compiled by OpenSky',homepage:'https://opensky-network.org/data/aircraft',docs:'https://opensky-network.org/data/aircraft',
 terms:{licence:'OpenSky data terms: non-commercial research use; cite OpenSky',use:'Non-commercial use with citation.'},access:{auth:'none',rateLimit:'One 108 MB file, read monthly.'},
 updates:'Occasional snapshots (2025-08).',coverage:'~600,000 aircraft seen by the OpenSky network.',
 operations:{
  fleets:{means:'Aircraft counted by operator, type, manufacturer or model.',params:{by:{type:'string',means:'Count by.',values:['operator','typecode','manufacturer','model'],required:true},country:{type:'string',means:'Registration country.'},manufacturer:{type:'string',means:'Manufacturer contains.',example:'Airbus'},count:{type:'integer',means:'How many groups.'}},
   returns:{shape:'records',fields:[{name:'(group)',means:'The operator, type code, manufacturer or model',type:'string'},{name:'aircraft',means:'Aircraft counted',type:'number'}]},
   examples:[{args:{by:'typecode',manufacturer:'Airbus'},finds:'Airbus types by aircraft seen (A320 first).'}],pitfalls:['Operator names are not normalised and many aircraft lack one: fleets are undercounts (Delta 819 vs ~980 actual). Use as a cross-check, not the figure.']},
  aircraft:{means:'Aircraft of an operator, type or registration.',params:{operator:{type:'string',means:'Operator contains.'},typecode:{type:'string',means:'ICAO type code.',example:'A388'},registration:{type:'string',means:'Registration.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'icao24',means:'Mode S address',type:'id'},{name:'registration',means:'Registration',type:'id'},{name:'typecode',means:'ICAO type',type:'id'},{name:'manufacturer',means:'Manufacturer',type:'string'},{name:'model',means:'Model',type:'string'},{name:'operator',means:'Operator',type:'string'},{name:'owner',means:'Owner',type:'string'},{name:'country',means:'Registration country',type:'string'},{name:'built',means:'Build date',type:'date'},{name:'firstFlight',means:'First flight',type:'date'},{name:'engines',means:'Engines',type:'string'}]},
   examples:[{args:{typecode:'A388'},finds:'A380s seen with their operators.'}]},
 },
 check:{operation:'aircraft',args:{typecode:'A388',count:5},expect:{minRows:5,fields:['registration']}},
};
