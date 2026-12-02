import type {SourceSpec} from '../spec';
// Minerals, oil and wind power, studied 2026-12-02 (live calls). Implementation: app/raw/providers/energy-minerals.ts.

export const usgsMineralsSpec:SourceSpec={
 id:'usgs_minerals',name:'USGS Mineral Commodity Summaries',publisher:'US Geological Survey, National Minerals Information Center',firstHand:true,homepage:'https://www.usgs.gov/centers/national-minerals-information-center/mineral-commodity-summaries',docs:'https://www.sciencebase.gov/catalog/item/696a75d5d4be0228872d3bf8',
 terms:{licence:'US government work (public domain)',use:'Free reuse.',attribution:'USGS Mineral Commodity Summaries'},access:{auth:'none',notes:'The yearly data release CSV on ScienceBase (Windows-1252 text), found by search and read monthly.'},
 updates:'Yearly (late January), with the previous year estimated.',coverage:'~90 non-fuel mineral commodities: world mine/refinery production and reserves by major producing country (two years), US salient statistics (five years).',
 operations:{
  ranking:{means:'Countries ranked by mine production, refinery production, capacity or reserves of a commodity.',params:{commodity:{type:'string',means:'Commodity.',required:true,example:'Lithium'},statistic:{type:'string',means:'Statistic.',values:['mine_production','reserves','refinery_production','capacity'],required:true},year:{type:'integer',means:'Year (default the latest).'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'country',means:'Country',type:'string'},{name:'commodity',means:'Commodity',type:'string'},{name:'statistic',means:'Statistic as published',type:'string'},{name:'year',means:'Year',type:'number'},{name:'value',means:'Value (null if withheld "W" or not available)',type:'number'},{name:'valueAsPublished',means:'Value as printed (W = withheld, NA…)',type:'string'},{name:'unit',means:'Unit',type:'string'},{name:'sharePct',means:'Share of the world total',type:'number',unit:'%'},{name:'notes',means:'Notes',type:'string'}]},
   examples:[{args:{commodity:'Lithium',statistic:'mine_production'},finds:'Australia (92,000 t, 32%), China…'}],pitfalls:['US figures are often withheld ("W") to protect company data.','Only major producers are listed; the rest are lumped into "Other countries".','Units differ by commodity (metal content vs ore, metric tons vs kilograms): read unit.','The latest year is an estimate.']},
  commodities:{means:'Commodities in the release.',params:{},returns:{shape:'records',fields:[{name:'commodity',means:'Commodity',type:'string'},{name:'criticalMineral',means:'On the US critical minerals list',type:'string'}]},examples:[{args:{},finds:'~90 commodities.'}]},
 },
 check:{operation:'ranking',args:{commodity:'Copper',statistic:'mine_production'},expect:{minRows:5,fields:['country','value']}},
};
export const jodiOilSpec:SourceSpec={
 id:'jodi_oil',name:'JODI-Oil World Database',publisher:'Joint Organisations Data Initiative (coordinated by the International Energy Forum)',firstHand:true,homepage:'https://www.jodidata.org/oil/',docs:'https://www.jodidata.org/oil/support/user-guide.aspx',
 terms:{licence:'Free to use with attribution (JODI terms)',use:'Facts with attribution.',attribution:'JODI-Oil World Database'},access:{auth:'none',notes:'One CSV per year of primary products (crude, NGL), read weekly.'},
 updates:'Monthly (about two months behind).',coverage:'100+ countries reporting through APEC, Eurostat, IEA, OLADE, OPEC and UNSD, since 2002.',
 operations:{
  ranking:{means:'Countries ranked by a crude-oil flow for a month or a year\'s average.',params:{flow:{type:'string',means:'Flow.',values:['production','exports','imports','refinery_intake','closing_stocks','direct_use'],required:true},product:{type:'string',means:'Product.',values:['crude','ngl','other','total']},year:{type:'integer',means:'Year.',required:true},month:{type:'integer',means:'Month.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'country',means:'Country (ISO2)',type:'id'},{name:'kbd',means:'Thousand barrels per day (closing stocks: thousand barrels)',type:'number'},{name:'monthsReported',means:'Months averaged',type:'number'},{name:'worstAssessment',means:'Worst data assessment code (1 good, 2 use with caution, 3 not assessed)',type:'number'}]},
   examples:[{args:{flow:'production',year:2025},finds:'US (13.6 Mb/d), Saudi Arabia (9.5)…'}],pitfalls:['Self-reported by governments: some months are missing or estimated; compare monthsReported.','Countries are ISO2 codes.','Closing stocks are levels in thousand barrels, not per day.']},
  series:{means:'One country\'s monthly crude flow over a year.',params:{country:{type:'string',means:'ISO2.',required:true},flow:{type:'string',means:'Flow.',required:true},year:{type:'integer',means:'Year.',required:true}},returns:{shape:'records',fields:[{name:'month',means:'Month',type:'string'},{name:'kbd',means:'Thousand barrels a day',type:'number'}]},examples:[{args:{country:'SA',flow:'exports',year:2025},finds:'Saudi exports by month.'}]},
 },
 check:{operation:'ranking',args:{flow:'production',year:2024},expect:{minRows:30,fields:['country','kbd']}},
};
export const uswtdbSpec:SourceSpec={
 id:'uswtdb',name:'US Wind Turbine Database',publisher:'USGS, Lawrence Berkeley National Laboratory and American Clean Power Association',firstHand:true,homepage:'https://energy.usgs.gov/uswtdb/',docs:'https://energy.usgs.gov/uswtdb/api-doc/',
 terms:{licence:'Public domain (US government)',use:'Free reuse with citation.',attribution:'Hoen et al., United States Wind Turbine Database (USGS, LBNL, ACP)'},access:{auth:'none',notes:'PostgREST API, 20,000 turbines a page; read monthly.'},
 updates:'Quarterly.',coverage:'Every utility-scale land-based and offshore wind turbine in the US (~78,000), including Puerto Rico and Guam.',
 operations:{
  projects:{means:'Wind projects ranked by capacity, turbines or newest.',params:{by:{type:'string',means:'Order.',values:['capacity','turbines','newest']},state:{type:'string',means:'State.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'project',means:'Project name',type:'string'},{name:'state',means:'State',type:'string'},{name:'county',means:'County',type:'string'},{name:'year',means:'Year online',type:'number'},{name:'capacityMw',means:'Project capacity',type:'number',unit:'MW'},{name:'turbines',means:'Turbines',type:'number'},{name:'manufacturers',means:'Turbine makers',type:'string'},{name:'models',means:'Turbine models',type:'string'},{name:'offshore',means:'Offshore (true/false)',type:'string'},{name:'eiaId',means:'EIA plant id',type:'id'}]},
   examples:[{args:{},finds:'Western Spirit (NM, 1,056 MW) first.'}],pitfalls:['Projects built in phases appear under one name with the total capacity of the phase listed.','A project crossing state lines is split by state.']},
  counts:{means:'Turbines and capacity by state, manufacturer, model or year.',params:{by:{type:'string',means:'Group by.',values:['state','manufacturer','model','year'],required:true},state:{type:'string',means:'State.'}},returns:{shape:'records',fields:[{name:'turbines',means:'Turbines',type:'number'},{name:'capacityMw',means:'Capacity',type:'number',unit:'MW'}]},examples:[{args:{by:'manufacturer'},finds:'GE, Vestas, Siemens Gamesa.'}]},
 },
 check:{operation:'counts',args:{by:'state'},expect:{minRows:30,fields:['turbines','capacityMw']}},
};
