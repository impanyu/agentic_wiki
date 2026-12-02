import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Science, climate, food and election sources, studied 2026-12-01 (live calls): NASA Exoplanet Archive (TAP/ADQL), JPL
// Small-Body Database query API, USGS earthquake catalog (FDSN), Open-Meteo (historical weather and climate), USDA
// FoodData Central and OpenFEC (both with the api.data.gov key; DEMO_KEY otherwise), Open Food Facts.

export const exoplanets:ProviderDef=(()=>{
const {int,oneOf,opt,str}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const COLS='pl_name,hostname,discoverymethod,disc_year,disc_facility,pl_orbper,pl_rade,pl_bmasse,pl_eqt,pl_orbsmax,sy_dist,st_spectype,st_teff,sy_snum,sy_pnum';
return {id:'exoplanets',name:'NASA Exoplanet Archive',description:'Every confirmed exoplanet (~6,000): discovery method and year, radius and mass (Earth units), orbital period, temperature, distance, host star.',tools:[
 tool('planets','Confirmed planets (default parameter set), ordered by a column, optionally only those with a value or discovered by a method.',
  {order:opt(oneOf(['pl_bmasse','pl_rade','pl_orbper','sy_dist','disc_year','pl_eqt'],'Column to order by.')),desc:opt(oneOf(['yes','no'],'Descending (default yes).')),method:opt(str('Discovery method, e.g. "Transit", "Radial Velocity".',40,/^[A-Za-z -]+$/)),count:opt(int('How many (default 1,000, up to 10,000).',1,10000))},
  async(a,{http})=>{const w=['default_flag=1'];if(a.order)w.push(a.order+' is not null');if(a.method)w.push("discoverymethod='"+a.method+"'");
   // The archive's TAP service applies TOP before ORDER BY: the whole (small) table is read and ordered here.
   const q='select '+COLS+' from ps where '+w.join(' and ');
   let r=await http.json('https://exoplanetarchive.ipac.caltech.edu/TAP/sync?format=json&query='+encodeURIComponent(q),{cacheMs:7*24*3600_000,timeoutMs:90_000}) as Record<string,number>[];
   if(a.order){const k=a.order;r=r.slice().sort((x,y)=>a.desc==='no'?x[k]-y[k]:y[k]-x[k]);}
   return {source:'NASA Exoplanet Archive (ps, default parameters)',rows:r.slice(0,a.count||1000)};}),
]};
})();

export const jplSbdb:ProviderDef=(()=>{
const {int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'jpl_sbdb',name:'JPL Small-Body Database',description:'Asteroids and comets known to NASA/JPL (1.5 M): diameter, albedo, rotation period, orbit class, absolute magnitude, discovery.',tools:[
 tool('bodies','Asteroids or comets ordered by a field (largest diameter first by default), optionally only near-Earth objects.',
  {kind:opt(oneOf(['a','c'],'a asteroids (default), c comets.')),order:opt(oneOf(['diameter','albedo','rot_per','H'],'Order field (descending; H ascending = brightest).')),neo:opt(oneOf(['yes','no'],'Only near-Earth objects.')),count:opt(int('How many (default 500, up to 10,000).',1,10000))},
  async(a,{http})=>{const order=a.order||'diameter';const p=new URLSearchParams({fields:'full_name,diameter,albedo,rot_per,H,class,neo,pha,first_obs',limit:String(a.count||500),'sb-kind':a.kind||'a',sort:(order==='H'?'':'-')+order});if(a.neo==='yes')p.set('sb-group','neo');
   const r=await http.json('https://ssd-api.jpl.nasa.gov/sbdb_query.api?'+p,{cacheMs:7*24*3600_000,timeoutMs:90_000}) as {fields:string[];data:(string|null)[][]};
   return {source:'JPL SBDB query API',rows:(r.data||[]).filter(x=>x[r.fields.indexOf(order)]!=null).map(x=>Object.fromEntries(r.fields.map((f,i)=>[f==='full_name'?'name':f,f==='full_name'?String(x[i]).trim():x[i]!=null&&/^-?[\d.]+$/.test(String(x[i]))?Number(x[i]):x[i]])))};}),
]};
})();

export const earthquakes:ProviderDef=(()=>{
const {int,str,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'earthquakes',name:'USGS earthquake catalog',description:'Every recorded earthquake worldwide (USGS ComCat, FDSN): magnitude, place, time, depth, deaths-related alert level, tsunami flag.',tools:[
 tool('events','Earthquakes in a period above a magnitude, largest first.',{from:str('Start date YYYY-MM-DD.',10,/^\d{4}-\d\d-\d\d$/),to:opt(str('End date.',10,/^\d{4}-\d\d-\d\d$/)),minMagnitude:opt(int('Minimum magnitude (default 6).',0,10)),count:opt(int('How many (default 500, up to 20,000).',1,20000))},
  async(a,{http})=>{const p=new URLSearchParams({format:'geojson',starttime:a.from,minmagnitude:String(a.minMagnitude??6),orderby:'magnitude',limit:String(a.count||500)});if(a.to)p.set('endtime',a.to);
   const r=await http.json('https://earthquake.usgs.gov/fdsnws/event/1/query?'+p,{cacheMs:12*3600_000,timeoutMs:90_000}) as any;
   return {source:'USGS ComCat',rows:(r.features||[]).map((f:any)=>({id:f.id,magnitude:f.properties.mag,magType:f.properties.magType,place:f.properties.place,time:new Date(f.properties.time).toISOString(),depthKm:f.geometry?.coordinates?.[2],lat:f.geometry?.coordinates?.[1],lon:f.geometry?.coordinates?.[0],alert:f.properties.alert,tsunami:f.properties.tsunami===1,felt:f.properties.felt,url:f.properties.url}))};}),
]};
})();

export const openmeteo:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'openmeteo',name:'Open-Meteo',description:'Weather and climate for any place on Earth from ERA5 reanalysis (1940 onward): yearly mean temperature, precipitation, sunshine, wind — a climate summary per city.',tools:[
 tool('climate','Yearly climate summary of places by name or coordinates: mean, warmest-month and coldest-month temperature, total precipitation, sunshine hours.',
  {places:A.list('Place names ("Paris", "Tokyo") or "lat,lon".',50,80),year:int('Year.',1940,2100)},
  async(a,{http})=>{const rows=[];
   for(const place of a.places as string[]){let lat:number,lon:number,name=place,country=null;
    const m=place.match(/^(-?[\d.]+),\s*(-?[\d.]+)$/);
    if(m){lat=+m[1];lon=+m[2];}else{const g=await http.json('https://geocoding-api.open-meteo.com/v1/search?count=1&name='+encodeURIComponent(place),{cacheMs:30*24*3600_000}) as any;const x=g.results?.[0];if(!x){rows.push({place,error:'not found'});continue;}lat=x.latitude;lon=x.longitude;name=x.name;country=x.country_code;}
    const r=await http.json('https://archive-api.open-meteo.com/v1/archive?latitude='+lat+'&longitude='+lon+'&start_date='+a.year+'-01-01&end_date='+a.year+'-12-31&daily=temperature_2m_mean,precipitation_sum,sunshine_duration&timezone=UTC',{cacheMs:30*24*3600_000,timeoutMs:60_000}) as any;
    const d=r.daily||{};const t:number[]=(d.temperature_2m_mean||[]).filter((v:number|null)=>v!=null);const months=new Map<string,number[]>();(d.time||[]).forEach((day:string,i:number)=>{const v=d.temperature_2m_mean[i];if(v==null)return;const k=day.slice(0,7);months.set(k,[...(months.get(k)||[]),v]);});
    const mm=[...months.values()].map(v=>v.reduce((s,x)=>s+x,0)/v.length);
    rows.push({place:name,country,lat,lon,year:a.year,meanTempC:t.length?+(t.reduce((s,x)=>s+x,0)/t.length).toFixed(2):null,warmestMonthC:mm.length?+Math.max(...mm).toFixed(1):null,coldestMonthC:mm.length?+Math.min(...mm).toFixed(1):null,
     precipitationMm:+(d.precipitation_sum||[]).reduce((s:number,x:number|null)=>s+(x||0),0).toFixed(0),sunshineHours:+((d.sunshine_duration||[]).reduce((s:number,x:number|null)=>s+(x||0),0)/3600).toFixed(0)});}
   return {source:'Open-Meteo historical weather API (ERA5)',rows};}),
]};
})();

export const fooddata:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'fooddata',name:'USDA FoodData Central',description:'Nutrient composition of foods (USDA): ~400,000 foods — generic foods (Foundation, SR Legacy) and branded products — with energy, protein, fat, carbohydrate, fibre, sugars, vitamins and minerals per 100 g.',tools:[
 tool('foods','Foods matching words with their key nutrients per 100 g.',{query:str('Words, e.g. "cheddar cheese".',120),dataType:opt(oneOf(['Foundation','SR Legacy','Branded','Survey (FNDDS)'],'Food data type.')),count:opt(int('How many (default 50, up to 200).',1,200))},
  async(a,{http,env})=>{const p=new URLSearchParams({api_key:env('DATA_GOV_API_KEY')||env('COLLEGE_SCORECARD_API_KEY')||'DEMO_KEY',query:a.query,pageSize:String(a.count||50)});if(a.dataType)p.set('dataType',a.dataType);
   const r=await http.json('https://api.nal.usda.gov/fdc/v1/foods/search?'+p,{cacheMs:7*24*3600_000}) as any;
   const pick=(f:any,re:RegExp)=>{const n=(f.foodNutrients||[]).find((x:any)=>re.test(x.nutrientName));return n?n.value:null;};
   return {source:'USDA FoodData Central',rows:(r.foods||[]).map((f:any)=>({fdcId:f.fdcId,description:f.description,dataType:f.dataType,brand:f.brandOwner||null,category:f.foodCategory||null,energyKcal:pick(f,/^Energy$/),proteinG:pick(f,/^Protein/),fatG:pick(f,/^Total lipid/),carbsG:pick(f,/^Carbohydrate/),fiberG:pick(f,/^Fiber/),sugarsG:pick(f,/^(Total )?Sugars/),sodiumMg:pick(f,/^Sodium/)}))};}),
]};
})();

export const openfec:ProviderDef=(()=>{
const {int,oneOf,opt,str}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'openfec',name:'OpenFEC (US campaign finance)',description:'US Federal Election Commission: money raised and spent by every candidate for President, Senate and House, by election cycle.',tools:[
 tool('candidates','Candidates of a cycle and office ranked by receipts (or disbursements, cash on hand).',{cycle:int('Two-year cycle, e.g. 2024.',1980,2100),office:oneOf(['P','S','H'],'President, Senate, House.'),sort:opt(oneOf(['receipts','disbursements','cash_on_hand_end_period'],'Order (descending).')),state:opt(str('State.',2,/^[A-Z]{2}$/)),count:opt(int('How many (default 100).',1,1000))},
  async(a,{http,env})=>{const rows:Record<string,unknown>[]=[];
   for(let page=1;rows.length<(a.count||100);page++){const p=new URLSearchParams({api_key:env('DATA_GOV_API_KEY')||env('COLLEGE_SCORECARD_API_KEY')||'DEMO_KEY',cycle:String(a.cycle),office:a.office,sort:'-'+(a.sort||'receipts'),per_page:'100',page:String(page)});if(a.state)p.set('state',a.state);
    const r=await http.json('https://api.open.fec.gov/v1/candidates/totals/?'+p,{cacheMs:24*3600_000}) as any;const res=r.results||[];
    rows.push(...res.map((c:any)=>({candidateId:c.candidate_id,name:c.name,party:c.party_full,state:c.state,district:c.district||null,office:c.office_full,incumbent:c.incumbent_challenge_full,receiptsUsd:c.receipts,disbursementsUsd:c.disbursements,cashOnHandUsd:c.cash_on_hand_end_period})));if(res.length<100)break;}
   return {source:'OpenFEC candidates/totals '+a.cycle,rows:rows.slice(0,a.count||100)};}),
]};
})();

export const openfoodfacts:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const row=(p:any)=>({barcode:p.code,name:p.product_name,brands:p.brands,countries:p.countries,categories:p.categories,nutriscore:p.nutriscore_grade||null,novaGroup:p.nova_group??null,ecoscore:p.ecoscore_grade||null,energyKcal100g:p.nutriments?.['energy-kcal_100g']??null,sugars100g:p.nutriments?.sugars_100g??null,fat100g:p.nutriments?.fat_100g??null,salt100g:p.nutriments?.salt_100g??null,proteins100g:p.nutriments?.proteins_100g??null,scans:p.unique_scans_n??null});
return {id:'openfoodfacts',name:'Open Food Facts',description:'Packaged food products of every country (3 M+, crowd-sourced, multilingual): brand, categories, Nutri-Score, NOVA group, Eco-Score, nutrients per 100 g, popularity (scans).',tools:[
 tool('search','Products of a category in a country, most scanned first.',{category:str('Category tag in English, e.g. "chocolates", "breakfast-cereals".',80,/^[a-z0-9-]+$/),country:opt(str('Country tag, e.g. "france", "united-states".',40,/^[a-z-]+$/)),count:opt(int('How many (default 100, up to 1,000).',1,1000))},
  async(a,{http})=>{const p=new URLSearchParams({categories_tags_en:a.category,sort_by:'unique_scans_n',page_size:String(Math.min(a.count||100,1000)),fields:'code,product_name,brands,countries,categories,nutriscore_grade,nova_group,ecoscore_grade,nutriments,unique_scans_n'});if(a.country)p.set('countries_tags_en',a.country);
   const r=await http.json('https://world.openfoodfacts.org/api/v2/search?'+p,{cacheMs:7*24*3600_000,timeoutMs:90_000}) as any;return {source:'Open Food Facts',rows:(r.products||[]).map(row)};}),
 tool('product','Products by barcode.',{barcodes:A.list('EAN/UPC barcodes.',50,20)},
  async(a,{http})=>{const rows=[];for(const b of a.barcodes as string[]){const r=await http.json('https://world.openfoodfacts.org/api/v2/product/'+encodeURIComponent(b)+'.json',{cacheMs:7*24*3600_000}).catch(()=>null) as any;rows.push(r?.product?row(r.product):{barcode:b,error:'not found'});}return {rows};}),
]};
})();
