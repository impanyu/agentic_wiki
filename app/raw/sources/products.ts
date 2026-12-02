import type {SourceSpec} from '../spec';
// Product sources, studied 2026-12-01 (live calls). Implementation: app/raw/providers/products.ts.
export const fueleconomySpec:SourceSpec={
 id:'fueleconomy',name:'EPA fuel economy (fueleconomy.gov)',publisher:'US Environmental Protection Agency and Department of Energy',firstHand:true,homepage:'https://www.fueleconomy.gov',docs:'https://www.fueleconomy.gov/feg/ws/index.shtml',
 terms:{licence:'US government work (public domain)',use:'Any use.',attribution:'fueleconomy.gov'},access:{auth:'none',rateLimit:'One 2 MB zip, read weekly.'},updates:'Weekly as models are tested.',coverage:'US cars and light trucks since 1984 (~48,000 variants).',
 operations:{vehicles:{means:'Model variants by year, make, class or fuel: the most efficient 2026 SUVs, the longest-range EVs.',params:{year:{type:'integer',means:'Model year.'},make:{type:'string',means:'Make.'},vehicleClass:{type:'string',means:'Class contains.'},fuel:{type:'string',means:'Fuel contains.'},sort:{type:'string',means:'Order column.',example:'comb08'},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'make',means:'Make',type:'string'},{name:'model',means:'Model',type:'string'},{name:'comb08',means:'Combined fuel economy (MPGe for EVs)',unit:'mpg',type:'number'},{name:'powertrain',means:'EV, Plug-in Hybrid, Hybrid, Diesel… (Gasoline when blank)',type:'string'},{name:'electricRangeMi',means:'Electric range (EVs and plug-in hybrids)',unit:'miles',type:'number'},{name:'combE',means:'Electric consumption',unit:'kWh/100 mi',type:'number'},{name:'co2GramsPerMile',means:'Tailpipe CO2',unit:'g/mi',type:'number'}]},
  examples:[{args:{year:2026,fuel:'Electricity',sort:'range',count:50},finds:'2026 EVs by range.'}],pitfalls:['One model has many variants (drive, engine, trim): aggregate by baseModel.','US units (miles, gallons).']}},
 check:{operation:'vehicles',args:{year:2025,make:'Toyota',count:20},expect:{minRows:20,fields:['make','model','comb08']}},
};
export const nhtsaSpec:SourceSpec={
 id:'nhtsa',name:'NHTSA 5-Star Safety Ratings',publisher:'US National Highway Traffic Safety Administration',firstHand:true,homepage:'https://www.nhtsa.gov/ratings',docs:'https://www.nhtsa.gov/nhtsa-datasets-and-apis',
 terms:{licence:'US government work (public domain)',use:'Any use.',attribution:'NHTSA'},access:{auth:'none',rateLimit:'Gentle; one call per variant.'},updates:'As vehicles are tested.',coverage:'US-market cars tested by NCAP since 1990s.',
 operations:{ratings:{means:'Crash-test stars of a make\'s models in a year.',params:{year:{type:'integer',means:'Model year.',required:true},make:{type:'string',means:'Make.',required:true},model:{type:'string',means:'Model.'}},
  returns:{shape:'records',fields:[{name:'vehicle',means:'Variant',type:'string'},{name:'overall',means:'Overall rating',unit:'stars (1–5)',type:'number'},{name:'frontal',means:'Frontal crash',unit:'stars',type:'number'},{name:'side',means:'Side crash',unit:'stars',type:'number'},{name:'rollover',means:'Rollover',unit:'stars',type:'number'},{name:'rolloverRiskPct',means:'Rollover risk',unit:'%',type:'number'}]},
  examples:[{args:{year:2024,make:'Toyota'},finds:'2024 Toyota ratings.'}],pitfalls:['Not every variant is tested: missing means not rated.']}},
 check:{operation:'ratings',args:{year:2024,make:'Toyota',model:'Camry'},expect:{minRows:1,fields:['vehicle','overall']}},
};
export const openproductfactsSpec:SourceSpec={
 id:'openproductfacts',name:'Open Beauty, Pet Food and Products Facts',publisher:'Open Food Facts (non-profit, crowd-sourced)',firstHand:true,homepage:'https://world.openbeautyfacts.org',docs:'https://openfoodfacts.github.io/openfoodfacts-server/api/',
 terms:{licence:'ODbL 1.0',use:'Any use with attribution; derived databases shared alike.',attribution:'Open Beauty Facts / Open Pet Food Facts / Open Products Facts'},access:{auth:'none',rateLimit:'10 searches a minute.'},updates:'Continuously.',coverage:'Cosmetics, pet food and other products worldwide.',
 operations:{search:{means:'Products of a category and country.',params:{database:{type:'string',means:'Database.',values:['beauty','petfood','products'],required:true},category:{type:'string',means:'Category tag.',required:true,example:'shampoos'},country:{type:'string',means:'Country tag.'},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'name',means:'Product',type:'string'},{name:'brands',means:'Brands',type:'string'},{name:'ingredients',means:'Ingredients text',type:'string'},{name:'scans',means:'Unique scans',type:'number'}]},examples:[{args:{database:'beauty',category:'shampoos',country:'france'},finds:'Shampoos sold in France.'}],pitfalls:['Coverage is thinner than food.']}},
 check:{operation:'search',args:{database:'beauty',category:'shampoos',count:5},expect:{minRows:1,fields:['name']}},
};
