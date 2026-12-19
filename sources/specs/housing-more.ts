import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live download). Implementation: app/raw/providers/housing-more.ts.

export const fhfaHpiSpec:SourceSpec={
 id:'fhfa_hpi',name:'FHFA House Price Index',publisher:'US Federal Housing Finance Agency',firstHand:true,homepage:'https://www.fhfa.gov/data/hpi',docs:'https://www.fhfa.gov/data/hpi/datasets',
 terms:{licence:'US government work (public domain)',use:'Free to use; cite FHFA.',attribution:'Federal Housing Finance Agency House Price Index'},access:{auth:'none',notes:'www.fhfa.gov/hpi/download/monthly/hpi_master.csv (about 17 MB), downloaded at most weekly.'},
 updates:'Monthly national index each month; quarterly state and metro indexes about two months after each quarter.',coverage:'Repeat-sales indexes of single-family house prices from mortgages bought or guaranteed by Fannie Mae and Freddie Mac: purchase-only (USA and divisions monthly from 1991; states and the 100 largest metros quarterly, seasonally adjusted) and all-transactions (all states and about 400 metros quarterly, many from 1975).',
 operations:{
  ranking:{means:'Places ranked by price change.',params:{level:{type:'string',means:'Geography.',values:['state','metro','division']},flavor:{type:'string',means:'Index.',values:['purchase-only','all-transactions']},over:{type:'integer',means:'Years of change.'},order:{type:'string',means:'Order.',values:['highest','lowest']},query:{type:'string',means:'Name text.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'place',means:'Place',type:'string'},{name:'placeId',means:'State code or metro (CBSA) code',type:'id'},{name:'quarter',means:'Latest quarter',type:'string'},{name:'index',means:'Index level (base 100 in 1991 Q1 or 1980 Q1)',type:'number'},{name:'change1yPercent',means:'Change over a year',type:'number'},{name:'change5yPercent',means:'Change over five years',type:'number'},{name:'change10yPercent',means:'Change over ten years',type:'number'},{name:'since',means:'First quarter of the series',type:'string'}]},
   examples:[{args:{level:'metro',count:10},finds:'Metro areas with the fastest one-year price growth.'}],pitfalls:['Index levels are not prices and are not comparable across places; compare changes.','Covers only homes with conforming Fannie Mae or Freddie Mac mortgages, so the top of the market is under-represented.']},
  history:{means:'One place\'s index over time.',params:{place:{type:'string',means:'State code, metro name or code, or USA.',required:true},flavor:{type:'string',means:'Index.',values:['purchase-only','all-transactions']},period:{type:'string',means:'Period.',values:['quarter','year','month']},from:{type:'integer',means:'From year.'}},
   returns:{shape:'series',fields:[{name:'period',means:'Quarter, month or year',type:'string'},{name:'index',means:'Index level',type:'number'},{name:'yearChangePercent',means:'Change over the previous year',type:'number'}]},
   examples:[{args:{place:'USA',period:'month',from:2020},finds:'National monthly index since 2020.'}],pitfalls:[]},
 },
 check:{operation:'ranking',args:{},expect:{minRows:50,fields:['place','change1yPercent']}},
};
