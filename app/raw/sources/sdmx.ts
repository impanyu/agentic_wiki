import type {SourceSpec} from '../spec';
// SDMX agencies, studied 2026-12-01 (each agency's SDMX 2.1 REST endpoint; live calls). Implementation: app/raw/providers/sdmx.ts.
export const sdmxSpec:SourceSpec={
 id:'sdmx',name:'Official statistics (SDMX)',publisher:'OECD, Eurostat, IMF, ILO, UNICEF, European Central Bank, Bank for International Settlements, Australian Bureau of Statistics — each the publisher of its own dataflows',firstHand:true,
 homepage:'https://sdmx.org',docs:'https://github.com/sdmx-twg/sdmx-rest/tree/v1.5.0/v2_1/ws/rest/docs',
 terms:{licence:'Per agency: OECD and IMF free reuse with attribution; Eurostat, ECB, BIS, ABS CC BY 4.0 or equivalent; ILO CC BY 4.0; UNICEF CC BY 3.0 IGO',use:'Reuse with attribution to the agency; some OECD series carry third-party restrictions noted in their metadata.',attribution:'The agency named in each row\'s DATAFLOW'},
 access:{auth:'none',rateLimit:'OECD about 20 data calls a minute per address (HTTP 429 beyond); others generous. Data answers are limited to 8 MB: narrow the key or period.',notes:'Structure messages (dataflow lists, codelists) are cached a week as files. Data keys: one position per dimension in keyOrder, "+" between codes, empty = all.'},
 updates:'Per dataflow, as each agency releases (monthly to yearly).',
 coverage:'Thousands of dataflows: national accounts, prices, labour, population, trade, health, education, finance, environment, for all countries (IMF, ILO, UNICEF), OECD members and partners, EU countries and regions (Eurostat), Australia (ABS).',
 operations:{
  dataflows:{means:'Find an agency\'s datasets by words.',params:{agency:{type:'string',means:'Agency.',values:['OECD','ESTAT','IMF','ILO','UNICEF','ECB','BIS','ABS'],required:true},query:{type:'string',means:'Words in the name.',example:'unemployment rate'}},
   returns:{shape:'records',fields:[{name:'ref',means:'Dataflow reference AGENCY,ID,VERSION to pass to structure and data',type:'id'},{name:'name',means:'English name',type:'string'}]},
   examples:[{args:{agency:'ESTAT',query:'population january'},finds:'Eurostat population tables.'}]},
  structure:{means:'A dataflow\'s dimensions in key order with codes: how to write the data key.',params:{agency:{type:'string',means:'Agency.',required:true},flow:{type:'string',means:'Dataflow ref.',required:true},dimension:{type:'string',means:'Only this dimension (all codes).'},codeQuery:{type:'string',means:'Codes whose name contains this.'}},
   returns:{shape:'record',fields:[{name:'keyOrder',means:'Dimension ids in key order',type:'string'},{name:'dimensions',means:'Each dimension with its codes (id, name)',type:'list'}]},
   examples:[{args:{agency:'IMF',flow:'IMF.RES,WEO,9.0.0',dimension:'INDICATOR',codeQuery:'gross domestic product'},finds:'WEO GDP indicator codes (NGDPD = current US dollars).'}]},
  data:{means:'Values for a key: GDP of every country, monthly unemployment of OECD members, EU population by country.',
   params:{agency:{type:'string',means:'Agency.',required:true},flow:{type:'string',means:'Dataflow ref.',required:true},key:{type:'string',means:'Data key.',required:true,example:'USA+CHN+JPN.NGDPD.A'},startPeriod:{type:'string',means:'From period.'},endPeriod:{type:'string',means:'To period.'},lastN:{type:'integer',means:'Last N observations per series.'}},
   returns:{shape:'records',fields:[{name:'(dimensions)',means:'Each dimension\'s code as a column (REF_AREA/geo/COUNTRY …)',type:'object'},{name:'TIME_PERIOD',means:'Period (2025, 2025-Q3, 2025-09)',type:'string'},{name:'OBS_VALUE',means:'Value, in the unit given by UNIT_MEASURE and UNIT_MULT/SCALE columns',type:'number'},{name:'OBS_STATUS',means:'Status flag (e estimate, p provisional, f forecast)',type:'string'}]},
   examples:[{args:{agency:'IMF',flow:'IMF.RES,WEO,9.0.0',key:'USA+CHN+JPN.NGDPD.A',startPeriod:'2025',endPeriod:'2025'},finds:'GDP in current US dollars, 2025.'},{args:{agency:'ESTAT',flow:'ESTAT,DEMO_PJAN,1.0',key:'A.NR.TOTAL.T.DE+FR+IT',startPeriod:'2025'},finds:'Population on 1 January 2025.'}],
   pitfalls:['Read UNIT_MEASURE and UNIT_MULT/SCALE: IMF WEO values are already in units (SCALE describes the display), OECD may state millions.','Country codes differ by agency: ISO3 (OECD, IMF, ILO, UNICEF), ISO2 (Eurostat geo, BIS), and aggregates (EU27_2020, OECD, WLD) are mixed in.','IMF WEO includes forecasts (status/OVERLAP): store the vintage and never present a forecast as an outcome.','A key with too many series exceeds 8 MB: query fewer countries or periods.']},
 },
 check:{operation:'data',args:{agency:'ESTAT',flow:'ESTAT,DEMO_PJAN,1.0',key:'A.NR.TOTAL.T.DE+FR+IT',startPeriod:'2024',endPeriod:'2024'},expect:{minRows:3,fields:['geo','TIME_PERIOD','OBS_VALUE']}},
};
