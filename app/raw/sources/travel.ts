import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/travel.ts.

export const tsaVolumesSpec:SourceSpec={
 id:'tsa_volumes',name:'TSA checkpoint travel numbers',publisher:'US Transportation Security Administration',firstHand:true,homepage:'https://www.tsa.gov/travel/passenger-volumes',docs:'https://www.tsa.gov/travel/passenger-volumes',
 terms:{licence:'US government work (public domain)',use:'Free to reuse.',attribution:'Transportation Security Administration'},access:{auth:'none',notes:'HTML tables: /travel/passenger-volumes (current year) and /travel/passenger-volumes/YYYY (2019 onward).'},
 updates:'Daily, for the previous day (weekday mornings).',coverage:'Every day since 1 January 2019: total people screened at all TSA checkpoints in US airports.',
 operations:{
  daily:{means:'Daily travelers with the same weekday a year earlier.',params:{days:{type:'integer',means:'How many days.'}},
   returns:{shape:'series',fields:[{name:'date',means:'Date',type:'date'},{name:'weekday',means:'Weekday',type:'string'},{name:'travelers',means:'People screened',type:'number'},{name:'sameWeekdayLastYear',means:'Same weekday 364 days earlier',type:'number'},{name:'changePercent',means:'Change',unit:'%',type:'number'}]},
   examples:[{args:{days:3},finds:'About 2.1 million on an early-December weekday.'}],pitfalls:['Counts screenings, not unique passengers; connecting passengers are not rescreened.']},
  busiest_days:{means:'Busiest or quietest days since 2019.',params:{year:{type:'integer',means:'Year.'},order:{type:'string',means:'Order.',values:['busiest','quietest']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'date',means:'Date',type:'date'},{name:'weekday',means:'Weekday',type:'string'},{name:'travelers',means:'People screened',type:'number'}]},
   examples:[{args:{count:3},finds:'Sunday 30 November 2025 (3.13 million) the record.'},{args:{order:'quietest'},finds:'April 2020 (about 113,000).'}],pitfalls:[]},
  yearly:{means:'Yearly or monthly totals.',params:{monthly:{type:'boolean',means:'Monthly.'}},
   returns:{shape:'series',fields:[{name:'year',means:'Year',type:'string'},{name:'month',means:'Month (monthly)',type:'string'},{name:'travelers',means:'People screened',type:'number'},{name:'days',means:'Days with data',type:'number'},{name:'dailyAverage',means:'Average per day',type:'number'}]},
   examples:[{args:{},finds:'848 million in 2019, 340 million in 2020.'}],pitfalls:['The current year is partial; compare dailyAverage.']},
 },
 check:{operation:'daily',args:{days:30},expect:{minRows:30,fields:['date','travelers']}},
};
