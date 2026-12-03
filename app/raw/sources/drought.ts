import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/drought.ts.

const BY=['dsci','drought','severe','extreme','exceptional'];
const SHARES=[{name:'week',means:'Map date (valid for the following 7 days)',type:'date' as const},{name:'abnormallyDryOrWorse',means:'Area in D0-D4',unit:'%',type:'number' as const},{name:'moderateOrWorse',means:'Area in drought D1-D4',unit:'%',type:'number' as const},{name:'severeOrWorse',means:'Area in D2-D4',unit:'%',type:'number' as const},{name:'extremeOrWorse',means:'Area in D3-D4',unit:'%',type:'number' as const},{name:'exceptional',means:'Area in D4',unit:'%',type:'number' as const},{name:'dsci',means:'Drought Severity and Coverage Index (0-500, sum of the cumulative shares)',type:'number' as const}];
export const droughtMonitorSpec:SourceSpec={
 id:'drought_monitor',name:'U.S. Drought Monitor',publisher:'National Drought Mitigation Center (University of Nebraska-Lincoln) with USDA and NOAA',firstHand:true,homepage:'https://droughtmonitor.unl.edu',docs:'https://droughtmonitor.unl.edu/DmData/DataDownload/WebServiceInfo.aspx',
 terms:{licence:'Public domain; credit requested',use:'Free to reuse with credit.',attribution:'The U.S. Drought Monitor is jointly produced by the National Drought Mitigation Center at the University of Nebraska-Lincoln, the United States Department of Agriculture, and the National Oceanic and Atmospheric Administration. Map courtesy of NDMC.'},access:{auth:'none',notes:'usdmdataservices.unl.edu/api: USStatistics, StateStatistics (aoi = state FIPS, comma-joined), CountyStatistics (aoi = state abbreviation or county FIPS); dates M/D/YYYY; send Accept: application/json.'},
 updates:'Weekly; the map is released Thursday, dated the Tuesday before.',coverage:'Every week since January 2000: share of area in each drought category for the contiguous US, all 50 states, DC, Puerto Rico and every county.',
 operations:{
  states:{means:'States ranked by drought for one week.',params:{by:{type:'string',means:'Order.',values:BY},date:{type:'string',means:'Any date YYYY-MM-DD; the map valid that week.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'state',means:'State code',type:'id'},...SHARES]},
   examples:[{args:{},finds:'The latest week\'s worst states by DSCI.'},{args:{date:'2012-08-01',by:'exceptional'},finds:'Arkansas and Georgia in the 2012 drought.'}],pitfalls:['Shares are cumulative: moderateOrWorse includes D2-D4.']},
  counties:{means:'Counties in a state ranked by drought.',params:{state:{type:'string',means:'Two-letter code.',required:true},by:{type:'string',means:'Order.',values:BY},date:{type:'string',means:'Date YYYY-MM-DD.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'county',means:'County',type:'string'},{name:'state',means:'State',type:'id'},{name:'fips',means:'County FIPS',type:'id'},...SHARES]},
   examples:[{args:{state:'CO'},finds:'Mountain counties such as Summit and Eagle in exceptional drought.'}],pitfalls:[]},
  history:{means:'Weekly shares (or yearly averages) for the contiguous US, a state or a county.',params:{state:{type:'string',means:'Two-letter code.'},county:{type:'string',means:'County FIPS.'},from:{type:'integer',means:'From year.'},yearly:{type:'boolean',means:'Yearly averages.'}},
   returns:{shape:'series',fields:[...SHARES,{name:'year',means:'Year (yearly)',type:'number'},{name:'weeks',means:'Weeks averaged',type:'number'}]},
   examples:[{args:{yearly:true,state:'NE'},finds:'2013, 2003, 2022 and 2012 the worst Nebraska years.'}],pitfalls:['Without state or county the series covers the contiguous 48 states only.']},
 },
 check:{operation:'states',args:{},expect:{minRows:50,fields:['state','dsci']}},
};
