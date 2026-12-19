import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/disasters.ts.

export const noaaBillionsSpec:SourceSpec={
 id:'noaa_billions',name:'NOAA billion-dollar weather and climate disasters',publisher:'NOAA National Centers for Environmental Information',firstHand:true,homepage:'https://www.ncei.noaa.gov/access/billions/',docs:'https://www.ncei.noaa.gov/access/billions/methods',
 terms:{licence:'US government work, public domain',use:'Free to use.',attribution:'NOAA NCEI U.S. Billion-Dollar Weather and Climate Disasters'},access:{auth:'none',notes:'www.ncei.noaa.gov/access/billions/events-US-1980-2024.csv (two title lines then a header row); read at most monthly.'},
 updates:'Final: NOAA retired the product in 2025; the series ends with 2024.',coverage:'About 400 US disasters from 1980 to 2024 with losses of at least one billion dollars (CPI-adjusted): name, type (severe storm, tropical cyclone, flooding, drought, wildfire, winter storm, freeze), begin and end dates, cost in millions of 2024 dollars and unadjusted, deaths.',
 operations:{
  events:{means:'Disasters by cost, deaths or date.',params:{type:{type:'string',means:'Type.',values:['Severe Storm','Tropical Cyclone','Flooding','Drought','Wildfire','Winter Storm','Freeze']},query:{type:'string',means:'Name text.'},from:{type:'integer',means:'From year.'},to:{type:'integer',means:'To year.'},by:{type:'string',means:'Order.',values:['cost','deaths','newest']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'event',means:'Event',type:'string'},{name:'type',means:'Type',type:'string'},{name:'begin',means:'Begin date',type:'date'},{name:'end',means:'End date',type:'date'},{name:'costMillions2024',means:'Cost, millions of 2024 dollars',type:'number'},{name:'costMillionsNominal',means:'Cost, millions of dollars of the time',type:'number'},{name:'deaths',means:'Deaths',type:'number'}]},
   examples:[{args:{},finds:'Hurricane Katrina (about $201 billion in 2024 dollars) then Harvey.'}],pitfalls:['Costs are NOAA estimates of insured and uninsured losses; no events after 2024.']},
  by_year:{means:'Per-year counts and totals.',params:{type:{type:'string',means:'Type.',values:['Severe Storm','Tropical Cyclone','Flooding','Drought','Wildfire','Winter Storm','Freeze']}},returns:{shape:'series',fields:[{name:'year',means:'Year',type:'number'},{name:'disasters',means:'Disasters',type:'number'},{name:'costMillions2024',means:'Total cost',type:'number'},{name:'deaths',means:'Deaths',type:'number'}]},
   examples:[{args:{},finds:'From about 3 a year in the 1980s to over 20 a year in the 2020s.'}],pitfalls:['Rising counts partly reflect growth in exposed property.']},
  by_type:{means:'Types by total cost.',params:{},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'type',means:'Type',type:'string'},{name:'disasters',means:'Disasters',type:'number'},{name:'costMillions2024',means:'Total cost',type:'number'},{name:'averageCostMillions',means:'Average cost',type:'number'},{name:'deaths',means:'Deaths',type:'number'},{name:'costliest',means:'Costliest event',type:'string'}]},
   examples:[{args:{},finds:'Tropical cyclones about $1.5 trillion in total.'}],pitfalls:[]},
 },
 check:{operation:'events',args:{count:50},expect:{minRows:50,fields:['event','costMillions2024']}},
};
