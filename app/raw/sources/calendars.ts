import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/calendars.ts.

export const nagerDateSpec:SourceSpec={
 id:'nager_date',name:'Nager.Date public holidays',publisher:'Nager.Date (open-source project)',firstHand:false,copyOf:'National holiday laws, compiled by contributors',homepage:'https://date.nager.at',docs:'https://date.nager.at/Api',
 terms:{licence:'MIT (code and data)',use:'Free to use.',attribution:'Nager.Date'},access:{auth:'none',notes:'date.nager.at/api/v3/PublicHolidays/{year}/{cc}, LongWeekend, AvailableCountries; cached a week.'},
 updates:'As contributors update rules.',coverage:'About 200 countries and territories; computed for any year.',
 operations:{
  holidays:{means:'Holidays of a country in a year.',params:{country:{type:'string',means:'Two-letter code.',required:true},year:{type:'integer',means:'Year.'}},returns:{shape:'records',fields:[{name:'date',means:'Date',type:'date'},{name:'weekday',means:'Weekday',type:'string'},{name:'name',means:'English name',type:'string'},{name:'localName',means:'Local name',type:'string'},{name:'types',means:'Public, Bank, School, Optional...',type:'string'},{name:'nationwide',means:'Nationwide',type:'string'},{name:'regions',means:'Subdivisions (ISO 3166-2)',type:'string'},{name:'since',means:'First year observed',type:'number'}]},
   examples:[{args:{country:'CN',year:2026},finds:'Spring Festival 17 February 2026.'}],pitfalls:['Multi-day holidays (e.g. Chinese New Year, Tet) are often listed as one day.']},
  long_weekends:{means:'Long weekends.',params:{country:{type:'string',means:'Two-letter code.',required:true},year:{type:'integer',means:'Year.'}},returns:{shape:'records',fields:[{name:'start',means:'Start',type:'date'},{name:'end',means:'End',type:'date'},{name:'days',means:'Days',type:'number'},{name:'needsBridgeDay',means:'Needs a day off',type:'string'},{name:'bridgeDays',means:'Bridge days',type:'string'}]},examples:[{args:{country:'DE'},finds:'Germany\'s long weekends.'}],pitfalls:[]},
  countries:{means:'Countries by nationwide public holidays.',params:{year:{type:'integer',means:'Year.'}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'country',means:'Country',type:'string'},{name:'code',means:'Code',type:'id'},{name:'nationwidePublicHolidays',means:'Distinct nationwide public holiday dates',type:'number'},{name:'onWeekdays',means:'Of which on weekdays',type:'number'},{name:'regionalPublicHolidays',means:'Regional public holidays',type:'number'}]},
   examples:[{args:{year:2026},finds:'Cambodia and Puerto Rico about 21.'}],pitfalls:['Counts depend on how completely contributors entered each country; some (e.g. Vietnam) look undercounted. Calls one request per country (about 200), so a cold run takes a minute.']},
 },
 check:{operation:'holidays',args:{country:'US'},expect:{minRows:10,fields:['date','name']}},
};
