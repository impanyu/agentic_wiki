import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Product sources, studied 2026-12-01 (live calls): EPA fuel economy (fueleconomy.gov vehicles.csv, every US model since
// 1984), NHTSA 5-Star Safety Ratings API, and the Open Food Facts family (food, beauty, pet food, other products).

export const fueleconomy:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'fueleconomy',name:'EPA fuel economy (fueleconomy.gov)',description:'Every car and light truck sold in the US since 1984 (~48,000 model variants): make, model, class, engine, drive, fuel, city/highway/combined MPG, electric range and efficiency, CO2, annual fuel cost.',tools:[
 tool('vehicles','Model variants filtered by year, make, class or fuel, ordered by a column.',{year:opt(int('Model year.',1984,2100)),make:opt(str('Make, e.g. "Toyota".',40)),vehicleClass:opt(str('EPA class contains, e.g. "SUV", "Compact".',60)),fuel:opt(str('Fuel type contains, e.g. "Electricity", "Regular".',40)),
   sort:opt(str('Column, descending (comb08 combined MPG, range electric range, combE kWh/100mi ascending is better).',20,/^[A-Za-z0-9]+$/)),count:opt(int('How many (default 1,000, up to 50,000).',1,50000))},
  async a=>{const d=await import('@/app/raw/dump');const {readFileSync}=await import('node:fs');const JSZip=(await import('jszip')).default;const f=await import('@/app/raw/formats');
   const z=await JSZip.loadAsync(readFileSync(await d.dumpFile('https://www.fueleconomy.gov/feg/epadata/vehicles.csv.zip',{maxAgeHours:7*24})));const text=await z.file('vehicles.csv')!.async('string');
   let rows=f.csvRows(text).filter(r=>(!a.year||Number(r.year)===a.year)&&(!a.make||r.make.toLowerCase()===a.make.toLowerCase())&&(!a.vehicleClass||r.VClass.toLowerCase().includes(a.vehicleClass.toLowerCase()))&&(!a.fuel||(r.fuelType+' '+r.fuelType1).toLowerCase().includes(a.fuel.toLowerCase())))
    .map(r=>({id:Number(r.id),year:Number(r.year),make:r.make,model:r.model,baseModel:r.baseModel,vehicleClass:r.VClass,drive:r.drive,transmission:r.trany,cylinders:f.numOrText(r.cylinders),displacementL:f.numOrText(r.displ),fuelType:r.fuelType,
     powertrain:r.atvType||'Gasoline',cityMpg:Number(r.city08),highwayMpg:Number(r.highway08),comb08:Number(r.comb08),
     // EPA's range is the electric range for EVs but the total gas+electric range for plug-in hybrids (whose electric range is rangeA).
     electricRangeMi:r.atvType==='EV'?Number(r.range)||null:r.atvType==='Plug-in Hybrid'?Number(r.rangeA)||null:null,totalRangeMi:r.atvType==='Plug-in Hybrid'?Number(r.range)||null:null,combE:Number(r.combE)||null,co2GramsPerMile:Number(r.co2TailpipeGpm)||null,annualFuelCostUsd:Number(r.fuelCost08)||null,evMotor:r.evMotor||null} as Record<string,unknown>));
   if(a.sort){const k=a.sort==='comb08'?'comb08':a.sort==='range'?'electricRangeMi':a.sort;rows=rows.sort((x,y)=>(Number(y[k])||-1)-(Number(x[k])||-1));}
   return {source:'EPA/DOE fueleconomy.gov vehicles.csv',rows:rows.slice(0,a.count||1000)};}),
]};
})();

export const nhtsa:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://api.nhtsa.gov/SafetyRatings';
return {id:'nhtsa',name:'NHTSA 5-Star Safety Ratings',description:'US government crash-test ratings of cars (overall, frontal, side, rollover stars; rollover risk) by model year, make and model.',tools:[
 tool('ratings','Safety ratings of every rated variant of a make in a model year (or one model).',{year:int('Model year.',1990,2100),make:str('Make, e.g. "Toyota".',40),model:opt(str('Model, e.g. "Camry".',60))},
  async(a,{http})=>{const enc=encodeURIComponent;const models=a.model?[a.model]:((await http.json(API+'/modelyear/'+a.year+'/make/'+enc(a.make),{cacheMs:7*24*3600_000}) as any).Results||[]).map((m:any)=>m.Model);
   const rows:Record<string,unknown>[]=[];
   for(const m of models){const v=await http.json(API+'/modelyear/'+a.year+'/make/'+enc(a.make)+'/model/'+enc(m),{cacheMs:7*24*3600_000}) as any;
    for(const x of v.Results||[]){const r=((await http.json(API+'/VehicleId/'+x.VehicleId,{cacheMs:7*24*3600_000}) as any).Results||[])[0];if(!r)continue;
     const n=(s:unknown)=>/^\d$/.test(String(s))?Number(s):null;
     rows.push({vehicle:x.VehicleDescription,vehicleId:x.VehicleId,make:a.make,model:m,year:a.year,overall:n(r.OverallRating),frontal:n(r.OverallFrontCrashRating),side:n(r.OverallSideCrashRating),rollover:n(r.RolloverRating),rolloverRiskPct:r.RolloverPossibility!=null?Math.round(Number(r.RolloverPossibility)*1000)/10:null,complaints:r.ComplaintsCount??null,recalls:r.RecallsCount??null});}}
   return {source:'NHTSA SafetyRatings API',rows};}),
]};
})();

export const openproductfacts:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const HOST={beauty:'world.openbeautyfacts.org',petfood:'world.openpetfoodfacts.org',products:'world.openproductsfacts.org'} as const;
return {id:'openproductfacts',name:'Open Beauty, Pet Food and Products Facts',description:'The Open Food Facts family beyond food: cosmetics (ingredients, categories), pet food (composition) and other consumer products, crowd-sourced, every country.',tools:[
 tool('search','Products of a category and country, most scanned first.',{database:oneOf(Object.keys(HOST),'Database.'),category:str('Category tag in English.',80,/^[a-z0-9-]+$/),country:opt(str('Country tag.',40,/^[a-z-]+$/)),count:opt(int('How many (default 100, up to 1,000).',1,1000))},
  async(a,{http})=>{const p=new URLSearchParams({categories_tags_en:a.category,sort_by:'unique_scans_n',page_size:String(a.count||100),fields:'code,product_name,brands,countries,categories,ingredients_text,unique_scans_n'});if(a.country)p.set('countries_tags_en',a.country);
   const r=await http.json('https://'+HOST[a.database as keyof typeof HOST]+'/api/v2/search?'+p,{cacheMs:7*24*3600_000,timeoutMs:90_000}) as any;
   return {source:HOST[a.database as keyof typeof HOST],rows:(r.products||[]).map((x:any)=>({barcode:x.code,name:x.product_name,brands:x.brands,countries:x.countries,categories:x.categories,ingredients:String(x.ingredients_text||'').slice(0,500)||null,scans:x.unique_scans_n??null}))};}),
]};
})();
