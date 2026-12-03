import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/weather-live.ts.

export const nwsAlertsSpec:SourceSpec={
 id:'nws_alerts',name:'National Weather Service active alerts',publisher:'US National Weather Service (NOAA)',firstHand:true,homepage:'https://www.weather.gov/alerts',docs:'https://www.weather.gov/documentation/services-web-api',
 terms:{licence:'US government work (public domain)',use:'Free to reuse.',attribution:'National Weather Service'},access:{auth:'none',notes:'api.weather.gov /alerts/active and /alerts/active/count; a User-Agent identifying the caller is required.'},
 updates:'Live; alerts appear within a minute of issue.',coverage:'Every warning, watch, advisory and statement in effect for US states, territories, coastal and offshore marine zones and the Great Lakes.',
 operations:{
  active:{means:'Alerts in effect now, most severe first.',params:{state:{type:'string',means:'Two-letter state or marine area code.'},event:{type:'string',means:'Event name text.'},severity:{type:'string',means:'Severity.',values:['Extreme','Severe','Moderate','Minor','Unknown']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'event',means:'Alert type',type:'string'},{name:'severity',means:'Severity',type:'string'},{name:'urgency',means:'Urgency',type:'string'},{name:'certainty',means:'Certainty',type:'string'},{name:'area',means:'Areas covered',type:'string'},{name:'sender',means:'Issuing forecast office',type:'string'},{name:'effective',means:'In effect from',type:'date'},{name:'expires',means:'Expires',type:'date'},{name:'headline',means:'Headline',type:'string'},{name:'id',means:'Alert id',type:'id'}]},
   examples:[{args:{state:'TX'},finds:'Flash Flood Warnings for east Texas counties.'}],pitfalls:['A live snapshot; history is not kept.','One storm can produce many alerts (one per zone set).']},
  states:{means:'States and marine areas ranked by alerts in effect.',params:{},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'area',means:'State or marine area code',type:'id'},{name:'name',means:'Name',type:'string'},{name:'marine',means:'Marine area, true or false',type:'string'},{name:'alerts',means:'Alerts in effect',type:'number'}]},
   examples:[{args:{},finds:'Alaskan waters usually lead (marine advisories).'}],pitfalls:['Marine areas are counted separately from states.']},
  events:{means:'Alert types ranked by count in effect.',params:{state:{type:'string',means:'Two-letter code.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'event',means:'Alert type',type:'string'},{name:'alerts',means:'In effect',type:'number'},{name:'severity',means:'Typical severity',type:'string'},{name:'offices',means:'Issuing offices',type:'number'}]},
   examples:[{args:{},finds:'Small Craft Advisory and Gale Warning most common in winter.'}],pitfalls:[]},
 },
 check:{operation:'events',args:{},expect:{minRows:1,fields:['event','alerts']}},
};

export const swpcSpec:SourceSpec={
 id:'swpc',name:'NOAA Space Weather Prediction Center',publisher:'NOAA Space Weather Prediction Center',firstHand:true,homepage:'https://www.swpc.noaa.gov',docs:'https://services.swpc.noaa.gov/',
 terms:{licence:'US government work (public domain)',use:'Free to reuse.',attribution:'NOAA Space Weather Prediction Center'},access:{auth:'none',notes:'Static JSON products under services.swpc.noaa.gov (products/ and json/).'},
 updates:'K index every 3 hours, flares within minutes, sunspot numbers monthly.',coverage:'Planetary K index (last 7 days and 3-day forecast), GOES X-ray flares of the last 7 days, current NOAA R/S/G scales with 3-day outlook, monthly sunspot number since 1749 and 10.7 cm flux since 1947.',
 operations:{
  kp:{means:'Planetary K index every 3 hours.',params:{forecastOnly:{type:'boolean',means:'Only predicted values.'}},
   returns:{shape:'series',fields:[{name:'time',means:'Start of the 3-hour period (UTC)',type:'date'},{name:'kp',means:'K index 0-9',type:'number'},{name:'status',means:'observed, estimated or predicted',type:'string'},{name:'stormScale',means:'Geomagnetic storm level (G1-G5) if any',type:'string'}]},
   examples:[{args:{},finds:'Mostly 0-3 on quiet days; 5 or more is a geomagnetic storm.'}],pitfalls:[]},
  flares:{means:'Solar X-ray flares of the last 7 days, strongest first.',params:{count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'peakClass',means:'Peak X-ray class (A, B, C, M, X)',type:'string'},{name:'peakTime',means:'Peak time',type:'date'},{name:'begin',means:'Start',type:'date'},{name:'end',means:'End',type:'date'},{name:'peakFlux',means:'Peak 1-8 Å flux',unit:'W/m²',type:'number'},{name:'satellite',means:'GOES satellite',type:'string'}]},
   examples:[{args:{},finds:'A few M-class flares in an active week.'}],pitfalls:['Only 7 days are kept.']},
  scales:{means:'Current NOAA space weather scales and outlook.',params:{},
   returns:{shape:'records',fields:[{name:'when',means:'Period',type:'string'},{name:'date',means:'Date',type:'date'},{name:'radioBlackout',means:'Radio blackout level R0-R5',type:'string'},{name:'radioBlackoutMinorChance',means:'Chance of R1-R2',unit:'%',type:'number'},{name:'radioBlackoutMajorChance',means:'Chance of R3 or more',unit:'%',type:'number'},{name:'radiationStorm',means:'Solar radiation storm level S0-S5',type:'string'},{name:'radiationStormChance',means:'Chance of S1 or more',unit:'%',type:'number'},{name:'geomagneticStorm',means:'Geomagnetic storm level G0-G5',type:'string'}]},
   examples:[{args:{},finds:'R0/S0/G0 now with a 25% chance of minor radio blackouts.'}],pitfalls:['Past and current rows give levels; forecast rows give chances.']},
  sunspots:{means:'Monthly or yearly sunspot number since 1749.',params:{yearly:{type:'boolean',means:'Yearly averages.'},from:{type:'integer',means:'From year.'}},
   returns:{shape:'series',fields:[{name:'month',means:'Month YYYY-MM',type:'string'},{name:'year',means:'Year (yearly)',type:'number'},{name:'sunspotNumber',means:'Sunspot number (SILSO v2)',type:'number'},{name:'smoothedSunspotNumber',means:'13-month smoothed',type:'number'},{name:'radioFlux',means:'10.7 cm solar radio flux',unit:'sfu',type:'number'},{name:'months',means:'Months averaged',type:'number'}]},
   examples:[{args:{yearly:true},finds:'Roughly 11-year cycles; cycle 25 peaked around 2024-25.'}],pitfalls:['Smoothed values lag six months.']},
 },
 check:{operation:'sunspots',args:{yearly:true},expect:{minRows:250,fields:['year','sunspotNumber']}},
};

const ST=['AK','AZ','CA','CO','ID','MT','NV','NM','OR','SD','UT','WA','WY'];
export const snotelSpec:SourceSpec={
 id:'snotel',name:'NRCS SNOTEL snowpack network',publisher:'USDA Natural Resources Conservation Service (National Water and Climate Center)',firstHand:true,homepage:'https://www.nrcs.usda.gov/resources/data-and-reports/snow-and-climate-monitoring-snotel',docs:'https://wcc.sc.egov.usda.gov/awdbRestApi/swagger-ui/index.html',
 terms:{licence:'US government work (public domain)',use:'Free to reuse.',attribution:'USDA NRCS National Water and Climate Center'},access:{auth:'none',notes:'AWDB REST API: /stations and /data; at most 1000 station-elements per call; medians (centralTendencyType=MEDIAN) only work for one state at a time.'},
 updates:'Hourly; daily values close at midnight local time.',coverage:'About 920 active SNOTEL stations in 13 western states and Alaska, many with daily records since about 1980: snow water equivalent, snow depth, and 1991-2020 medians for each date.',
 operations:{
  stations:{means:'Stations with location and elevation.',params:{state:{type:'string',means:'State.',values:ST},query:{type:'string',means:'Text in station name.'}},
   returns:{shape:'records',fields:[{name:'station',means:'Station',type:'string'},{name:'triplet',means:'Station triplet id',type:'id'},{name:'state',means:'State',type:'string'},{name:'county',means:'County',type:'string'},{name:'elevationFt',means:'Elevation',unit:'ft',type:'number'},{name:'lat',means:'Latitude',type:'number'},{name:'lon',means:'Longitude',type:'number'},{name:'since',means:'Record start',type:'date'}]},
   examples:[{args:{state:'CO'},finds:'About 118 Colorado stations.'}],pitfalls:[]},
  snowpack:{means:'Stations ranked by current snow water equivalent or depth, with median for the date.',params:{state:{type:'string',means:'State.',values:ST},element:{type:'string',means:'Element.',values:['swe','depth']},by:{type:'string',means:'Order.',values:['amount','percentOfMedian']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'station',means:'Station',type:'string'},{name:'state',means:'State',type:'string'},{name:'elevationFt',means:'Elevation',unit:'ft',type:'number'},{name:'date',means:'Date of value',type:'date'},{name:'inches',means:'Snow water equivalent or depth',unit:'in',type:'number'},{name:'medianInches',means:'1991-2020 median for the date',unit:'in',type:'number'},{name:'percentOfMedian',means:'Percent of median',unit:'%',type:'number'},{name:'medianPeakInches',means:'Median seasonal peak',unit:'in',type:'number'},{name:'triplet',means:'Station id',type:'id'}]},
   examples:[{args:{state:'CO'},finds:'High San Juan stations such as Beartown lead in early December.'}],pitfalls:['Percent of median is unstable early in the season; stations with a median under 1 inch are ranked last when ordering by it.','Newer stations have no median.']},
  states:{means:'States ranked by snowpack percent of median.',params:{},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'state',means:'State',type:'string'},{name:'stations',means:'Stations with a median',type:'number'},{name:'averageSweInches',means:'Average snow water equivalent',unit:'in',type:'number'},{name:'percentOfMedian',means:'Sum of SWE over sum of medians',unit:'%',type:'number'}]},
   examples:[{args:{},finds:'California and Nevada above 160% after an early storm.'}],pitfalls:['NRCS publishes basin-weighted figures that differ slightly.']},
  history:{means:'One station\'s yearly peak and April 1 snow water equivalent, or daily values for a water year.',params:{station:{type:'string',means:'Station name or triplet.',required:true},waterYear:{type:'integer',means:'Water year for daily values.'}},
   returns:{shape:'series',fields:[{name:'waterYear',means:'Water year (Oct-Sep)',type:'number'},{name:'peakSweInches',means:'Peak SWE',unit:'in',type:'number'},{name:'peakDate',means:'Date of peak',type:'date'},{name:'april1SweInches',means:'April 1 SWE',unit:'in',type:'number'},{name:'daysReported',means:'Days with data',type:'number'},{name:'date',means:'Day (daily mode)',type:'date'},{name:'sweInches',means:'SWE (daily mode)',unit:'in',type:'number'}]},
   examples:[{args:{station:'Berthoud Summit'},finds:'Peaks of about 15-30 inches since 1979.'}],pitfalls:['Years with fewer than 60 days of data are left out.']},
 },
 check:{operation:'stations',args:{},expect:{minRows:800,fields:['station','elevationFt']}},
};
