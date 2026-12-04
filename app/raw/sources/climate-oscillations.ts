import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/climate-oscillations.ts.

const IDX=['nino34','mei','soi','pdo','amo','nao','ao','aao','pna','wp','ea','epo','qbo','tna','tsa'];

export const pslIndicesSpec:SourceSpec={
 id:'psl_indices',name:'NOAA PSL climate indices (ENSO, PDO, AMO, NAO…)',publisher:'NOAA Physical Sciences Laboratory (with indices from NOAA CPC and university authors)',firstHand:true,homepage:'https://psl.noaa.gov/data/climateindices/list/',docs:'https://psl.noaa.gov/data/climateindices/list/',
 terms:{licence:'US government work, public domain',use:'Free to use; cite NOAA PSL and the index authors named on the list page (e.g. Mantua for the PDO, Enfield for the AMO).',attribution:'NOAA Physical Sciences Laboratory climate indices, psl.noaa.gov'},
 access:{auth:'none',notes:'psl.noaa.gov/data/correlation/<index>.data and psl.noaa.gov/enso/mei/data/meiv2.data, a few KB each, read at most daily. No robots.txt.'},
 updates:'Monthly for most; some copies lag the original (see pitfalls).',coverage:'15 monthly indices, most since 1948 (AO, NAO, PNA and the CPC patterns since 1950; MEI and AAO since 1979): Niño 3.4, MEI v2, SOI, PDO, AMO, NAO, AO, AAO, PNA, WP, EA, EP/NP, QBO, TNA, TSA.',
 operations:{
  latest:{means:'Latest value and phase of every index with its 12-month mean.',params:{},
   returns:{shape:'records',fields:[{name:'index',means:'Index name',type:'string'},{name:'key',means:'Index key',type:'id'},{name:'month',means:'Latest month (MEI: two-month season)',type:'date'},{name:'value',means:'Latest value',type:'number'},{name:'unit',means:'Unit (°C, m/s or index)',type:'string'},{name:'phase',means:'Phase read from the value (El Niño-like, positive, easterly…)',type:'string'},{name:'mean12Months',means:'Mean of the last 12 values',type:'number'},{name:'since',means:'First year with data',type:'number'},{name:'about',means:'What the index measures',type:'string'}]},
   examples:[{args:{},finds:'Niño 3.4 +2.89 °C in November 2026 (El Niño-like); MEI 2.53 for Sep-Oct; PDO -2.71 in August 2025.'}],pitfalls:['Phases are simple thresholds (±0.5, SOI ±0.7), not NOAA\'s official ENSO declarations; noaa_oni has the official episodes.','PSL\'s copies lag: on 2026-12-03 the AMO file ended in January 2023, PDO in August 2025, QBO in February 2026, AAO in February 2026 and the CPC copies (NAO, SOI, WP, EA, EP/NP) in July 2026. Check the month column.']},
  history:{means:'Monthly values or annual means of one index.',params:{index:{type:'string',means:'Index key.',values:IDX,required:true},period:{type:'string',means:'Period.',values:['month','year']},from:{type:'integer',means:'From year (default 2000).'}},
   returns:{shape:'series',fields:[{name:'month',means:'Month (period month)',type:'date'},{name:'year',means:'Year (period year)',type:'number'},{name:'value',means:'Monthly value',type:'number'},{name:'mean',means:'Annual mean of complete years',type:'number'},{name:'phase',means:'Phase',type:'string'}]},
   examples:[{args:{index:'mei',from:2026},finds:'MEI from -0.95 (Jan-Feb 2026) to 2.54 (Jul-Aug) as El Niño developed.'}],pitfalls:['Annual means need all 12 months, so the current year is missing.']},
  extremes:{means:'Months or years of one index ranked by value.',params:{index:{type:'string',means:'Index key.',values:IDX,required:true},period:{type:'string',means:'Period.',values:['month','year']},order:{type:'string',means:'Order.',values:['highest','lowest']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'month',means:'Month (period month)',type:'date'},{name:'year',means:'Year (period year)',type:'string'},{name:'value',means:'Value',type:'number'},{name:'phase',means:'Phase',type:'string'}]},
   examples:[{args:{index:'nino34',count:3},finds:'November 2026 (+2.89 °C) and October 2026 (+2.72) are the highest Niño 3.4 months since 1948.'},{args:{index:'pdo',period:'year',order:'lowest'},finds:'1955 (-1.95) and 1950 (-1.81) are the most negative PDO years.'}],pitfalls:[]},
 },
 check:{operation:'latest',args:{},expect:{minRows:15,fields:['index','value']}},
};
