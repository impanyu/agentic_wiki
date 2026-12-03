import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/health-borders.ts.

const CAUSES=['All causes','Heart disease','Cancer','Unintentional injuries','CLRD','Stroke',"Alzheimer's disease",'Diabetes','Influenza and pneumonia','Kidney disease','Suicide'];
const DRUGS=['all','opioids','synthetic_opioids','heroin','methadone','prescription_opioids','cocaine','stimulants'];
export const cdcNchsSpec:SourceSpec={
 id:'cdc_nchs',name:'CDC National Center for Health Statistics (causes of death, overdoses, life expectancy)',publisher:'US Centers for Disease Control and Prevention, National Center for Health Statistics',firstHand:true,homepage:'https://www.cdc.gov/nchs/',docs:'https://data.cdc.gov/browse?category=NCHS',
 terms:{licence:'US government work (public domain)',use:'Free to reuse.',attribution:'CDC National Center for Health Statistics'},access:{auth:'none',notes:'Socrata datasets on data.cdc.gov: bi63-dtpu (leading causes), xkb8-kh2a (provisional overdose deaths), a5a8-jsrq/ncvk-7amm/ss2j-8ajj/it4f-frdc (state life tables 2018-2021), w9j2-ggv5 (US life expectancy since 1900).'},
 updates:'Overdose counts monthly (about four months behind); the other tables are fixed releases (leading causes to 2017, state life tables to 2021, US series to 2018).',coverage:'All 50 states and DC: deaths and age-adjusted death rates for the ten leading causes 1999-2017; 12-month-ending drug overdose deaths by drug class since 2015; life expectancy at birth by sex 2018-2021; US life expectancy and death rate 1900-2018.',
 operations:{
  leading_causes:{means:'States ranked by deaths or age-adjusted death rate for one cause, or one state\'s causes ranked.',params:{cause:{type:'string',means:'Cause.',values:CAUSES},state:{type:'string',means:'State full name (returns its causes).'},year:{type:'integer',means:'Year 1999-2017.'},by:{type:'string',means:'Order.',values:['rate','deaths']}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'state',means:'State (state rankings)',type:'string'},{name:'cause',means:'Cause of death',type:'string'},{name:'deaths',means:'Deaths',type:'number'},{name:'ageAdjustedRate',means:'Age-adjusted death rate per 100,000',unit:'per 100,000',type:'number'}]},
   examples:[{args:{},finds:'West Virginia (957 per 100,000) and Mississippi highest in 2017.'},{args:{state:'Texas',by:'deaths'},finds:'Heart disease then cancer.'}],pitfalls:['Ends in 2017.','CLRD means chronic lower respiratory diseases.']},
  overdoses:{means:'States ranked by drug overdose deaths in the 12 months ending in a month.',params:{drug:{type:'string',means:'Drug class.',values:DRUGS},year:{type:'integer',means:'Year of the ending month.'},month:{type:'integer',means:'Ending month 1-12.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'state',means:'State or jurisdiction',type:'string'},{name:'stateCode',means:'Two-letter code (YC is New York City, NY excludes it)',type:'id'},{name:'drug',means:'Drug indicator',type:'string'},{name:'deaths',means:'Reported deaths, 12 months ending',type:'number'},{name:'predictedDeaths',means:'Deaths adjusted for delayed reporting',type:'number'},{name:'note',means:'Data quality note',type:'string'}]},
   examples:[{args:{},finds:'California (about 8,100) then Texas.'}],pitfalls:['Provisional: the latest months are underreported; predictedDeaths corrects for this.','Drug classes overlap (a death can involve several drugs).','Some states do not report drug-specific counts.']},
  overdose_history:{means:'Monthly 12-month-ending overdose deaths for the US or a state.',params:{state:{type:'string',means:'Two-letter code (default US).'},drug:{type:'string',means:'Drug class.',values:DRUGS}},
   returns:{shape:'series',fields:[{name:'month',means:'Ending month YYYY-MM',type:'string'},{name:'deaths',means:'Reported deaths, 12 months ending',type:'number'},{name:'predictedDeaths',means:'Adjusted deaths',type:'number'}]},
   examples:[{args:{},finds:'A peak near 111,000 in 2023, falling below 70,000 by 2026.'}],pitfalls:['Each value is a rolling 12-month total, not one month.']},
  life_expectancy:{means:'States by life expectancy at birth, or US history.',params:{year:{type:'integer',means:'Year 2018-2021.'},sex:{type:'string',means:'Sex.',values:['Total','Male','Female']},national:{type:'boolean',means:'US series 1900-2018.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank (states)',type:'number'},{name:'state',means:'State',type:'string'},{name:'sex',means:'Sex',type:'string'},{name:'lifeExpectancy',means:'Life expectancy at birth',unit:'years',type:'number'},{name:'standardError',means:'Standard error',type:'number'},{name:'year',means:'Year (national)',type:'number'},{name:'ageAdjustedDeathRate',means:'Age-adjusted death rate per 100,000 (national)',type:'number'}]},
   examples:[{args:{},finds:'Hawaii (79.9) and Massachusetts top in 2021; Mississippi lowest.'},{args:{national:true},finds:'47.3 years in 1900, 78.7 in 2018.'}],pitfalls:['2020-2021 values are depressed by COVID-19.']},
 },
 check:{operation:'life_expectancy',args:{},expect:{minRows:50,fields:['state','lifeExpectancy']}},
};

const MEAS=['vehiclePassengers','vehicles','pedestrians','trucks','buses','busPassengers','trains','trainPassengers','truckContainersLoaded','railContainersLoaded'];
export const btsBorderSpec:SourceSpec={
 id:'bts_border',name:'BTS Border Crossing Entry Data',publisher:'US Bureau of Transportation Statistics (from US Customs and Border Protection)',firstHand:true,homepage:'https://www.bts.gov/browse-statistical-products-and-data/border-crossing-data/border-crossingentry-data',docs:'https://data.bts.gov/Research-and-Statistics/Border-Crossing-Entry-Data/keg4-3bc2',
 terms:{licence:'US government work (public domain)',use:'Free to reuse.',attribution:'Bureau of Transportation Statistics'},access:{auth:'none',notes:'Socrata dataset keg4-3bc2 on data.bts.gov; sums are computed on the server.'},
 updates:'Monthly, about two months behind.',coverage:'Every US land port of entry on the Canadian and Mexican borders (about 115 ports), inbound only, monthly since 1996: personal vehicles and passengers, pedestrians, trucks, buses, trains and loaded containers.',
 operations:{
  ports:{means:'Ports of entry ranked by inbound crossings.',params:{measure:{type:'string',means:'What is counted.',values:MEAS},border:{type:'string',means:'Border.',values:['canada','mexico']},state:{type:'string',means:'State full name.'},year:{type:'integer',means:'Calendar year (default latest 12 months).'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'port',means:'Port of entry',type:'string'},{name:'portCode',means:'CBP port code',type:'id'},{name:'state',means:'State',type:'string'},{name:'border',means:'Border',type:'string'},{name:'crossings',means:'Inbound crossings',type:'number'},{name:'lat',means:'Latitude',type:'number'},{name:'lon',means:'Longitude',type:'number'}]},
   examples:[{args:{},finds:'San Ysidro (25 million vehicle passengers) then El Paso.'},{args:{measure:'trucks',border:'canada'},finds:'Detroit then Port Huron.'}],pitfalls:['Inbound only; outbound crossings are not counted.','A port can have several crossings (bridges) combined.']},
  totals:{means:'Inbound crossings by border and measure.',params:{year:{type:'integer',means:'Calendar year.'}},
   returns:{shape:'records',fields:[{name:'border',means:'Border',type:'string'},{name:'measure',means:'Measure',type:'string'},{name:'crossings',means:'Inbound crossings',type:'number'}]},
   examples:[{args:{},finds:'About 134 million vehicle passengers at the Mexican border.'}],pitfalls:[]},
  history:{means:'Crossings per year or month.',params:{measure:{type:'string',means:'What is counted.',values:MEAS},border:{type:'string',means:'Border.',values:['canada','mexico']},port:{type:'string',means:'Port name or code.'},monthly:{type:'boolean',means:'Monthly, last 10 years.'}},
   returns:{shape:'series',fields:[{name:'year',means:'Year (yearly)',type:'number'},{name:'month',means:'Month YYYY-MM (monthly)',type:'string'},{name:'crossings',means:'Inbound crossings',type:'number'},{name:'monthsReported',means:'Months with data',type:'number'}]},
   examples:[{args:{port:'San Ysidro'},finds:'A collapse in 2020-21 with border restrictions.'}],pitfalls:['Some ports report zero for early years where counts were not kept.']},
 },
 check:{operation:'ports',args:{count:20},expect:{minRows:20,fields:['port','crossings']}},
};
