import type {SourceSpec} from '../spec';
// Science, climate, food and election sources, studied 2026-12-01 (live calls). Implementation: app/raw/providers/science.ts.
const pd={licence:'US government work (public domain)',use:'Any use.'};
export const exoplanetsSpec:SourceSpec={
 id:'exoplanets',name:'NASA Exoplanet Archive',publisher:'NASA Exoplanet Science Institute (Caltech/IPAC)',firstHand:true,homepage:'https://exoplanetarchive.ipac.caltech.edu',docs:'https://exoplanetarchive.ipac.caltech.edu/docs/TAP/usingTAP.html',
 terms:{...pd,attribution:'NASA Exoplanet Archive'},access:{auth:'none',rateLimit:'TAP sync queries; the planet table is small.'},updates:'Weekly (new confirmations).',coverage:'~6,000 confirmed exoplanets.',
 operations:{planets:{means:'Confirmed planets ordered by mass, radius, period, distance, discovery year or temperature.',params:{order:{type:'string',means:'Order column.',values:['pl_bmasse','pl_rade','pl_orbper','sy_dist','disc_year','pl_eqt']},desc:{type:'string',means:'Descending.',values:['yes','no']},method:{type:'string',means:'Discovery method.'},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'pl_name',means:'Planet',type:'string'},{name:'pl_bmasse',means:'Mass (or minimum mass)',unit:'Earth masses',type:'number'},{name:'pl_rade',means:'Radius',unit:'Earth radii',type:'number'},{name:'pl_orbper',means:'Orbital period',unit:'days',type:'number'},{name:'sy_dist',means:'Distance',unit:'parsec',type:'number'},{name:'disc_year',means:'Discovery year',type:'number'}]},
  examples:[{args:{order:'pl_rade'},finds:'Largest planets by radius.'}],pitfalls:['Masses above ~13 Jupiter masses (4,100 Earth) are brown-dwarf-like.','Distance is in parsecs (1 pc = 3.26 light years).']}},
 check:{operation:'planets',args:{order:'pl_rade',count:20},expect:{minRows:20,fields:['pl_name','pl_rade']}},
};
export const jplSbdbSpec:SourceSpec={
 id:'jpl_sbdb',name:'JPL Small-Body Database',publisher:'NASA Jet Propulsion Laboratory, Solar System Dynamics',firstHand:true,homepage:'https://ssd.jpl.nasa.gov/tools/sbdb_query.html',docs:'https://ssd-api.jpl.nasa.gov/doc/sbdb_query.html',
 terms:{...pd,attribution:'NASA/JPL SSD'},access:{auth:'none',rateLimit:'One request at a time.'},updates:'Daily.',coverage:'~1.5 M asteroids and ~4,000 comets.',
 operations:{bodies:{means:'Largest (or brightest, most reflective) asteroids and comets.',params:{kind:{type:'string',means:'a or c.',values:['a','c']},order:{type:'string',means:'Order field.',values:['diameter','albedo','rot_per','H']},neo:{type:'string',means:'Near-Earth only.',values:['yes','no']},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'name',means:'Designation and name',type:'string'},{name:'diameter',means:'Diameter',unit:'km',type:'number'},{name:'albedo',means:'Geometric albedo',type:'number'},{name:'H',means:'Absolute magnitude',type:'number'},{name:'class',means:'Orbit class (MBA, TNO, APO…)',type:'string'}]},
  examples:[{args:{},finds:'Ceres first.'}],pitfalls:['Dwarf planets other than Ceres (Pluto, Eris) are not small bodies here.']}},
 check:{operation:'bodies',args:{count:20},expect:{minRows:20,fields:['name','diameter']}},
};
export const earthquakesSpec:SourceSpec={
 id:'earthquakes',name:'USGS earthquake catalog',publisher:'US Geological Survey (ANSS Comprehensive Catalog)',firstHand:true,homepage:'https://earthquake.usgs.gov',docs:'https://earthquake.usgs.gov/fdsnws/event/1/',
 terms:{...pd,attribution:'USGS'},access:{auth:'none',rateLimit:'20,000 events a call.'},updates:'Minutes after each event; reviewed later.',coverage:'Worldwide (M4.5+ complete since ~1973; strong historical events earlier).',
 operations:{events:{means:'Earthquakes in a period above a magnitude, largest first.',params:{from:{type:'string',means:'Start date.',required:true},to:{type:'string',means:'End date.'},minMagnitude:{type:'integer',means:'Minimum magnitude.'},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'magnitude',means:'Magnitude',type:'number'},{name:'place',means:'Place',type:'string'},{name:'time',means:'Time (UTC)',type:'date'},{name:'depthKm',means:'Depth',unit:'km',type:'number'},{name:'alert',means:'PAGER alert level',type:'string'}]},
  examples:[{args:{from:'1900-01-01',minMagnitude:8},finds:'The largest earthquakes since 1900.'}]}},
 check:{operation:'events',args:{from:'2020-01-01',minMagnitude:7,count:10},expect:{minRows:10,fields:['magnitude','place','time']}},
};
export const openmeteoSpec:SourceSpec={
 id:'openmeteo',name:'Open-Meteo',publisher:'Open-Meteo (ERA5 reanalysis by ECMWF/Copernicus)',firstHand:false,copyOf:'Serves ECMWF\'s ERA5 reanalysis (Copernicus Climate Change Service) as an API.',homepage:'https://open-meteo.com',docs:'https://open-meteo.com/en/docs/historical-weather-api',
 terms:{licence:'CC BY 4.0 (data); free API for non-commercial use under 10,000 calls a day',use:'Used best effort; commercial use needs a subscription.',attribution:'Open-Meteo, ERA5 (Copernicus)'},access:{auth:'none',rateLimit:'10,000 calls a day.'},updates:'Daily (5-day lag).',coverage:'Any coordinates on Earth, 1940 onward.',
 operations:{climate:{means:'Yearly climate summary of places.',params:{places:{type:'list',means:'Names or lat,lon.',required:true},year:{type:'integer',means:'Year.',required:true}},
  returns:{shape:'records',fields:[{name:'meanTempC',means:'Annual mean temperature',unit:'°C',type:'number'},{name:'warmestMonthC',means:'Warmest month mean',unit:'°C',type:'number'},{name:'coldestMonthC',means:'Coldest month mean',unit:'°C',type:'number'},{name:'precipitationMm',means:'Annual precipitation',unit:'mm',type:'number'},{name:'sunshineHours',means:'Annual sunshine',unit:'h',type:'number'}]},
  examples:[{args:{places:['Paris','Tokyo'],year:2024},finds:'Their 2024 climate.'}],pitfalls:['ERA5 cells are ~25 km: coastal and mountain cities differ from station records.','One year is weather, not climate: average 30 years for normals.']}},
 check:{operation:'climate',args:{places:['Paris'],year:2024},expect:{minRows:1,fields:['place','meanTempC']}},
};
export const fooddataSpec:SourceSpec={
 id:'fooddata',name:'USDA FoodData Central',publisher:'US Department of Agriculture, Agricultural Research Service',firstHand:true,homepage:'https://fdc.nal.usda.gov',docs:'https://fdc.nal.usda.gov/api-guide',
 terms:{licence:'CC0 1.0',use:'Any use.',attribution:'USDA FoodData Central'},access:{auth:'key',keyEnv:'DATA_GOV_API_KEY',rateLimit:'1,000 calls an hour with the api.data.gov key (DEMO_KEY 30).'},updates:'Twice a year (branded foods monthly).',coverage:'~400,000 foods.',
 operations:{foods:{means:'Foods with key nutrients per 100 g.',params:{query:{type:'string',means:'Words.',required:true},dataType:{type:'string',means:'Data type.',values:['Foundation','SR Legacy','Branded','Survey (FNDDS)']},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'description',means:'Food',type:'string'},{name:'energyKcal',means:'Energy',unit:'kcal/100 g',type:'number'},{name:'proteinG',means:'Protein',unit:'g/100 g',type:'number'},{name:'fatG',means:'Fat',unit:'g/100 g',type:'number'},{name:'sodiumMg',means:'Sodium',unit:'mg/100 g',type:'number'}]},
  examples:[{args:{query:'cheese',dataType:'Foundation'},finds:'Cheeses with nutrients.'}],pitfalls:['Branded foods report per serving converted to 100 g by USDA.']}},
 check:{operation:'foods',args:{query:'cheddar',dataType:'Foundation',count:3},expect:{minRows:1,fields:['description','energyKcal']}},
};
export const openfecSpec:SourceSpec={
 id:'openfec',name:'OpenFEC (US campaign finance)',publisher:'US Federal Election Commission',firstHand:true,homepage:'https://www.fec.gov/data/',docs:'https://api.open.fec.gov/developers/',
 terms:{...pd,attribution:'Federal Election Commission'},access:{auth:'key',keyEnv:'DATA_GOV_API_KEY',rateLimit:'1,000 calls an hour with the api.data.gov key.'},updates:'Daily as reports are filed.',coverage:'Federal candidates and committees since 1980.',
 operations:{candidates:{means:'Candidates ranked by money raised or spent.',params:{cycle:{type:'integer',means:'Cycle.',required:true},office:{type:'string',means:'Office.',values:['P','S','H'],required:true},sort:{type:'string',means:'Order.',values:['receipts','disbursements','cash_on_hand_end_period']},state:{type:'string',means:'State.'},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'name',means:'Candidate',type:'string'},{name:'party',means:'Party',type:'string'},{name:'receiptsUsd',means:'Total receipts in the cycle',unit:'USD',type:'number'},{name:'disbursementsUsd',means:'Total spending',unit:'USD',type:'number'}]},
  examples:[{args:{cycle:2024,office:'S'},finds:'Senate candidates by money raised.'}],pitfalls:['Candidate committees only; outside spending (super PACs) is separate.']}},
 check:{operation:'candidates',args:{cycle:2024,office:'S',count:10},expect:{minRows:10,fields:['name','receiptsUsd']}},
};
export const openfoodfactsSpec:SourceSpec={
 id:'openfoodfacts',name:'Open Food Facts',publisher:'Open Food Facts (non-profit, crowd-sourced)',firstHand:true,homepage:'https://world.openfoodfacts.org',docs:'https://openfoodfacts.github.io/openfoodfacts-server/api/',
 terms:{licence:'ODbL 1.0 (database), CC BY-SA (images)',use:'Any use with attribution; derived databases shared alike.',attribution:'Open Food Facts'},access:{auth:'none',rateLimit:'Search: 10 calls a minute; product reads: 100 a minute. Search is sometimes unavailable (HTTP 503).'},updates:'Continuously.',coverage:'3 M+ products from 180 countries.',
 operations:{
  search:{means:'Products of a category and country, most scanned first.',params:{category:{type:'string',means:'Category tag.',required:true,example:'chocolates'},country:{type:'string',means:'Country tag.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'name',means:'Product',type:'string'},{name:'brands',means:'Brands',type:'string'},{name:'nutriscore',means:'Nutri-Score grade',type:'string'},{name:'sugars100g',means:'Sugars',unit:'g/100 g',type:'number'},{name:'scans',means:'Unique scans (popularity)',type:'number'}]},examples:[{args:{category:'breakfast-cereals',country:'france'},finds:'Popular French cereals.'}],pitfalls:['Crowd-sourced: check nutrient outliers.']},
  product:{means:'Products by barcode.',params:{barcodes:{type:'list',means:'Barcodes.',required:true}},returns:{shape:'records',fields:[{name:'name',means:'Product',type:'string'},{name:'nutriscore',means:'Nutri-Score',type:'string'}]},examples:[{args:{barcodes:['3017620422003']},finds:'Nutella.'}]},
 },
 check:{operation:'product',args:{barcodes:['3017620422003']},expect:{minRows:1,fields:['name','brands']}},
};
export const geonamesSpec:SourceSpec={
 id:'geonames',name:'GeoNames',publisher:'GeoNames (Marc Wick and contributors; aggregating national gazetteers)',firstHand:false,copyOf:'A gazetteer compiled from national mapping agencies, Wikipedia and user edits; population figures come from varying census years.',
 homepage:'https://www.geonames.org',docs:'https://download.geonames.org/export/dump/readme.txt',
 terms:{licence:'CC BY 4.0',use:'Any use with attribution.',attribution:'GeoNames (geonames.org)'},access:{auth:'none',rateLimit:'Dump files, read once a week (the web services need an account).'},updates:'Daily dumps.',coverage:'~230,000 places with 500+ people; names in hundreds of languages.',
 operations:{cities:{means:'Cities above a population, largest first, optionally with their names in all languages.',params:{country:{type:'string',means:'ISO2.'},minPopulation:{type:'integer',means:'Population at least.'},withNames:{type:'string',means:'Include alternate names.',values:['yes','no']},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'geonameid',means:'GeoNames id',type:'id'},{name:'name',means:'Name (local romanised)',type:'string'},{name:'alternateNames',means:'Names in other languages and scripts',type:'list'},{name:'population',means:'Population (census year varies)',unit:'people',type:'number'},{name:'country',means:'ISO2',type:'id'},{name:'featureCode',means:'PPLC capital, PPLA admin seat, PPL…',type:'string'}]},
  examples:[{args:{country:'JP',count:100},finds:'Japan\'s 100 largest cities.'}],pitfalls:['City proper populations, not metropolitan areas.','Population years differ by country; some are old.']}},
 check:{operation:'cities',args:{country:'FR',count:20},expect:{minRows:20,fields:['name','population']}},
};
