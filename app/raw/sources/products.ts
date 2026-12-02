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
  examples:[{args:{year:2024,make:'Toyota'},finds:'2024 Toyota ratings.'}],pitfalls:['Not every variant is tested: missing means not rated.']},
  recalls:{means:'Safety recalls of a vehicle.',params:{make:{type:'string',means:'Make.',required:true,example:'tesla'},model:{type:'string',means:'Model.',required:true,example:'model 3'},year:{type:'integer',means:'Model year.',required:true,example:'2024'}},
   returns:{shape:'records',fields:[{name:'campaign',means:'NHTSA campaign number',type:'id'},{name:'reported',means:'Report date',type:'date'},{name:'manufacturer',means:'Manufacturer',type:'string'},{name:'component',means:'Component',type:'string'},{name:'summary',means:'Defect summary',type:'string'},{name:'consequence',means:'Safety consequence',type:'string'},{name:'remedy',means:'Remedy',type:'string'},{name:'overTheAir',means:'Fixed by an over-the-air update',type:'string'},{name:'parkIt',means:'Owners told to park the vehicle',type:'string'}]},
   examples:[{args:{make:'tesla',model:'model 3',year:2024},finds:'The 2024 Model 3\'s recalls.'}]}},
 check:{operation:'ratings',args:{year:2024,make:'Toyota',model:'Camry'},expect:{minRows:1,fields:['vehicle','overall']}},
};
export const openproductfactsSpec:SourceSpec={
 id:'openproductfacts',name:'Open Beauty, Pet Food and Products Facts',publisher:'Open Food Facts (non-profit, crowd-sourced)',firstHand:true,homepage:'https://world.openbeautyfacts.org',docs:'https://openfoodfacts.github.io/openfoodfacts-server/api/',
 terms:{licence:'ODbL 1.0',use:'Any use with attribution; derived databases shared alike.',attribution:'Open Beauty Facts / Open Pet Food Facts / Open Products Facts'},access:{auth:'none',rateLimit:'10 searches a minute.'},updates:'Continuously.',coverage:'Cosmetics, pet food and other products worldwide.',
 operations:{search:{means:'Products of a category and country.',params:{database:{type:'string',means:'Database.',values:['beauty','petfood','products'],required:true},category:{type:'string',means:'Category tag.',required:true,example:'shampoos'},country:{type:'string',means:'Country tag.'},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'name',means:'Product',type:'string'},{name:'brands',means:'Brands',type:'string'},{name:'ingredients',means:'Ingredients text',type:'string'},{name:'scans',means:'Unique scans',type:'number'}]},examples:[{args:{database:'beauty',category:'shampoos',country:'france'},finds:'Shampoos sold in France.'}],pitfalls:['Coverage is thinner than food.']}},
 check:{operation:'search',args:{database:'beauty',category:'shampoos',count:5},expect:{minRows:1,fields:['name']}},
};
export const cpscSpec:SourceSpec={
 id:'cpsc',name:'CPSC product recalls',publisher:'US Consumer Product Safety Commission',firstHand:true,homepage:'https://www.cpsc.gov/Recalls',docs:'https://www.cpsc.gov/Recalls/CPSC-Recalls-Application-Program-Interface-API-Information',
 terms:{licence:'US government work (public domain)',use:'Any use.'},access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Weekly (Thursdays).',coverage:'US consumer product recalls since 1973 (~11,000).',country:'US',
 operations:{
  recalls:{means:'Recalls between two dates, optionally of a product or manufacturer.',params:{from:{type:'string',means:'From YYYY-MM-DD.',required:true,example:'2026-01-01'},to:{type:'string',means:'To YYYY-MM-DD.'},product:{type:'string',means:'Product words.',example:'bed rails'},manufacturer:{type:'string',means:'Manufacturer words.'}},
   returns:{shape:'records',fields:[{name:'recall',means:'Recall number',type:'id'},{name:'date',means:'Recall date',type:'date'},{name:'title',means:'Title',type:'string'},{name:'product',means:'Product(s)',type:'string'},{name:'productType',means:'Product type',type:'string'},{name:'units',means:'Units recalled (parsed)',type:'number'},{name:'unitsText',means:'Units as stated ("About 3,897")',type:'string'},{name:'manufacturers',means:'Manufacturers',type:'string'},{name:'madeIn',means:'Countries of manufacture',type:'string'},{name:'retailers',means:'Retailers',type:'string'},{name:'hazard',means:'Hazard',type:'string'},{name:'injuries',means:'Incidents and injuries',type:'string'},{name:'remedy',means:'Remedy',type:'string'},{name:'url',means:'Recall page',type:'url'}]},
   examples:[{args:{from:'2026-01-01',product:'stroller'},finds:'Stroller recalls in 2026.'}]},
 },
 check:{operation:'recalls',args:{from:'2026-01-01',to:'2026-03-31'},expect:{minRows:5,fields:['title','date']}},
};
