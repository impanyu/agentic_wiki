import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/climate-indicators.ts.

const GAS=['co2','ch4','n2o','sf6','co2_mauna_loa'];
export const noaaGhgSpec:SourceSpec={
 id:'noaa_ghg',name:'NOAA greenhouse gas trends',publisher:'NOAA Global Monitoring Laboratory',firstHand:true,homepage:'https://gml.noaa.gov/ccgg/trends/',docs:'https://gml.noaa.gov/ccgg/trends/gl_data.html',
 terms:{licence:'US government work, public domain',use:'Free to use; NOAA asks users to cite the data and contact them for publications.',attribution:'NOAA Global Monitoring Laboratory (Lan, Thoning and Dlugokencky)'},access:{auth:'none',notes:'CSV files under gml.noaa.gov/webdata/ccgg/trends/{gas}/; read at most daily.'},
 updates:'Monthly, with a lag of a few months for global means.',coverage:'Global monthly mean CO2 since 1979, CH4 since 1983, SF6 since 1997, N2O since 2001; Mauna Loa CO2 since March 1958.',
 operations:{
  latest:{means:'Latest monthly level of each gas with year-on-year change.',params:{},returns:{shape:'records',fields:[{name:'gas',means:'Gas',type:'string'},{name:'key',means:'Key',type:'id'},{name:'unit',means:'ppm, ppb or ppt',type:'string'},{name:'month',means:'Latest month',type:'string'},{name:'level',means:'Monthly mean',type:'number'},{name:'yearAgo',means:'Same month a year earlier',type:'number'},{name:'changeOverYear',means:'Change over the year',type:'number'},{name:'lastFullYear',means:'Latest complete year',type:'number'},{name:'lastFullYearMean',means:'Its mean',type:'number'},{name:'lastFullYearGrowth',means:'Its growth over the year before',type:'number'},{name:'since',means:'First year of the record',type:'number'}]},
   examples:[{args:{},finds:'Global CO2 about 425 ppm in 2025, growing about 2.8 ppm a year.'}],pitfalls:['Monthly values swing seasonally; compare the same month or annual means.']},
  history:{means:'Monthly or annual levels of one gas.',params:{gas:{type:'string',means:'Gas.',required:true,values:GAS},period:{type:'string',means:'Period.',values:['month','year']},from:{type:'integer',means:'From year.'}},returns:{shape:'records',fields:[{name:'year',means:'Year (annual)',type:'number'},{name:'month',means:'Month (monthly)',type:'string'},{name:'mean',means:'Annual mean',type:'number'},{name:'level',means:'Monthly mean',type:'number'},{name:'trend',means:'Deseasonalized trend',type:'number'},{name:'growth',means:'Growth over the previous year',type:'number'},{name:'unit',means:'Unit',type:'string'}]},
   examples:[{args:{gas:'co2_mauna_loa',from:1958},finds:'Mauna Loa from about 316 ppm in 1959.'}],pitfalls:['Annual means only cover complete years.']},
  growth_ranking:{means:'Years by growth of annual mean.',params:{gas:{type:'string',means:'Gas.',required:true,values:GAS},order:{type:'string',means:'Order.',values:['fastest','slowest']},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'year',means:'Year',type:'number'},{name:'mean',means:'Annual mean',type:'number'},{name:'growth',means:'Growth',type:'number'},{name:'unit',means:'Unit',type:'string'}]},
   examples:[{args:{gas:'co2'},finds:'2024 (3.4 ppm) and 2016 lead, both El Niño years.'}],pitfalls:[]},
 },
 check:{operation:'latest',args:{},expect:{minRows:5,fields:['gas','level']}},
};

export const gistempSpec:SourceSpec={
 id:'gistemp',name:'NASA GISTEMP surface temperature',publisher:'NASA Goddard Institute for Space Studies',firstHand:true,homepage:'https://data.giss.nasa.gov/gistemp/',docs:'https://data.giss.nasa.gov/gistemp/faq/',
 terms:{licence:'US government work, public domain',use:'Free to use; cite GISTEMP Team and Lenssen et al.',attribution:'GISTEMP Team, NASA Goddard Institute for Space Studies'},access:{auth:'none',notes:'data.giss.nasa.gov/gistemp/tabledata_v4/{GLB,NH,SH}.Ts+dSST.csv; read at most daily.'},
 updates:'Monthly, around the 10th.',coverage:'Global, Northern and Southern Hemisphere land-ocean temperature anomalies since 1880, monthly, seasonal and annual, relative to 1951-1980.',
 operations:{
  annual:{means:'Annual and seasonal anomalies.',params:{region:{type:'string',means:'Region.',values:['global','north','south']},from:{type:'integer',means:'From year.'}},returns:{shape:'records',fields:[{name:'year',means:'Year',type:'number'},{name:'anomaly',means:'January to December anomaly (°C)',type:'number'},{name:'winterDJF',means:'December to February',type:'number'},{name:'springMAM',means:'March to May',type:'number'},{name:'summerJJA',means:'June to August',type:'number'},{name:'autumnSON',means:'September to November',type:'number'}]},
   examples:[{args:{from:2000},finds:'Anomalies since 2000.'}],pitfalls:['The current year has no annual value until December is in.','Relative to 1951-1980, not pre-industrial; add about 0.3 °C for a rough pre-industrial comparison.']},
  monthly:{means:'Monthly anomalies.',params:{region:{type:'string',means:'Region.',values:['global','north','south']},from:{type:'integer',means:'From year.'}},returns:{shape:'records',fields:[{name:'month',means:'Month',type:'string'},{name:'anomaly',means:'Anomaly (°C)',type:'number'}]},examples:[{args:{from:2024},finds:'Recent months.'}],pitfalls:['Recent months are revised as late data arrive.']},
  warmest:{means:'Years or months ranked by anomaly.',params:{region:{type:'string',means:'Region.',values:['global','north','south']},period:{type:'string',means:'Year or month.',values:['year','month']},order:{type:'string',means:'Order.',values:['warmest','coolest']},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'year',means:'Year',type:'string'},{name:'month',means:'Month',type:'string'},{name:'anomaly',means:'Anomaly (°C)',type:'number'}]},
   examples:[{args:{},finds:'2024 warmest (1.28 °C), then 2025.'}],pitfalls:[]},
 },
 check:{operation:'warmest',args:{count:20},expect:{minRows:20,fields:['anomaly']}},
};

export const noaaOniSpec:SourceSpec={
 id:'noaa_oni',name:'NOAA Oceanic Niño Index (ENSO)',publisher:'NOAA Climate Prediction Center',firstHand:true,homepage:'https://origin.cpc.ncep.noaa.gov/products/analysis_monitoring/ensostuff/ONI_v5.php',docs:'https://www.cpc.ncep.noaa.gov/data/indices/',
 terms:{licence:'US government work, public domain',use:'Free to use.',attribution:'NOAA Climate Prediction Center'},access:{auth:'none',notes:'www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt; read at most daily.'},
 updates:'Monthly.',coverage:'Three-month running Niño 3.4 sea surface temperature anomaly (ERSST v5) since DJF 1950.',
 operations:{
  seasons:{means:'Seasons with index and state.',params:{from:{type:'integer',means:'From year.'}},returns:{shape:'records',fields:[{name:'season',means:'Three-month season (DJF, JFM...)',type:'string'},{name:'year',means:'Year',type:'number'},{name:'seaSurfaceTemp',means:'Niño 3.4 temperature (°C)',type:'number'},{name:'anomaly',means:'Anomaly (°C)',type:'number'},{name:'state',means:'El Niño level, La Niña level or neutral',type:'string'}]},examples:[{args:{from:2025},finds:'Recent seasons.'}],pitfalls:['One season at ±0.5 °C is not an episode; see episodes.']},
  episodes:{means:'El Niño and La Niña episodes.',params:{phase:{type:'string',means:'Phase.',values:['El Niño','La Niña']},order:{type:'string',means:'Order.',values:['newest','strongest']},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'phase',means:'El Niño or La Niña',type:'string'},{name:'start',means:'First season',type:'string'},{name:'end',means:'Last season',type:'string'},{name:'seasons',means:'Length in seasons',type:'number'},{name:'ongoing',means:'Still running',type:'string'},{name:'peak',means:'Peak anomaly',type:'number'},{name:'peakSeason',means:'Peak season',type:'string'},{name:'strength',means:'weak, moderate, strong, very strong',type:'string'}]},
   examples:[{args:{order:'strongest'},finds:'2026 El Niño peaked 2.7 °C, above 2015-16.'}],pitfalls:['Episodes are derived here with NOAA\'s five-season rule; NOAA\'s own table may differ at the edges, and an ongoing episode under five seasons is not shown.']},
 },
 check:{operation:'episodes',args:{},expect:{minRows:20,fields:['phase','peak']}},
};
