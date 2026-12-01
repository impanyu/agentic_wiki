import type {SourceSpec} from '../spec';
// USGS Water Services, studied 2026-12-01 (waterservices.usgs.gov/nwis/iv; live calls). Implementation: app/raw/providers/usgov.ts (usgsWater).
export const usgsWaterSpec:SourceSpec={
 id:'usgs_water',name:'USGS Water Data',publisher:'US Geological Survey',firstHand:true,
 homepage:'https://waterdata.usgs.gov',docs:'https://waterservices.usgs.gov/docs/instantaneous-values/',
 terms:{licence:'US government work (public domain)',use:'Any use; recent data are provisional.',attribution:'US Geological Survey'},
 access:{auth:'none',rateLimit:'No published limit; one call per state.',notes:'The legacy waterservices endpoints are being replaced by api.waterdata.usgs.gov (OGC API); watch the live check.'},
 updates:'Every 15 minutes to an hour (provisional).',
 coverage:'~10,000 active stream gauges in every US state.',
 operations:{
  current:{means:'Latest streamflow, gage height or water temperature at every active gauge in a state.',
   params:{state:{type:'string',means:'Two-letter state.',required:true,example:'NE'},parameter:{type:'string',means:'00060 discharge, 00065 gage height, 00010 temperature.',values:['00060','00065','00010']}},
   returns:{shape:'records',fields:[{name:'site',means:'USGS site number',type:'id'},{name:'name',means:'Site name',type:'string'},{name:'value',means:'Latest value',type:'number'},{name:'unit',means:'Unit (ft3/s, ft, deg C)',type:'string'},{name:'time',means:'Time of the value',type:'date'}]},
   examples:[{args:{state:'NE'},finds:'Current flow at every Nebraska gauge (Missouri River first).'}],
   pitfalls:['Instantaneous values change hourly: rank only with the time stated, or use annual statistics.','Discharge is in cubic feet per second.','Provisional data can be revised.']},
 },
 check:{operation:'current',args:{state:'NE'},expect:{minRows:20,fields:['site','name','value','unit']}},
};
