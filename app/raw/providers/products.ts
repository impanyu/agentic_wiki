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
return {id:'nhtsa',name:'NHTSA 5-Star Safety Ratings',description:'US government crash-test ratings of cars (overall, frontal, side, rollover stars; rollover risk) by model year, make and model, and their safety recalls.',tools:[
 tool('ratings','Safety ratings of every rated variant of a make in a model year (or one model).',{year:int('Model year.',1990,2100),make:str('Make, e.g. "Toyota".',40),model:opt(str('Model, e.g. "Camry".',60))},
  async(a,{http})=>{const enc=encodeURIComponent;const models=a.model?[a.model]:((await http.json(API+'/modelyear/'+a.year+'/make/'+enc(a.make),{cacheMs:7*24*3600_000}) as any).Results||[]).map((m:any)=>m.Model);
   const rows:Record<string,unknown>[]=[];
   for(const m of models){const v=await http.json(API+'/modelyear/'+a.year+'/make/'+enc(a.make)+'/model/'+enc(m),{cacheMs:7*24*3600_000}) as any;
    for(const x of v.Results||[]){const r=((await http.json(API+'/VehicleId/'+x.VehicleId,{cacheMs:7*24*3600_000}) as any).Results||[])[0];if(!r)continue;
     const n=(s:unknown)=>/^\d$/.test(String(s))?Number(s):null;
     rows.push({vehicle:x.VehicleDescription,vehicleId:x.VehicleId,make:a.make,model:m,year:a.year,overall:n(r.OverallRating),frontal:n(r.OverallFrontCrashRating),side:n(r.OverallSideCrashRating),rollover:n(r.RolloverRating),rolloverRiskPct:r.RolloverPossibility!=null?Math.round(Number(r.RolloverPossibility)*1000)/10:null,complaints:r.ComplaintsCount??null,recalls:r.RecallsCount??null});}}
   return {source:'NHTSA SafetyRatings API',rows};}),
 tool('recalls','Safety recalls of a vehicle (make, model, model year).',{make:str('Make.',40),model:str('Model.',60),year:int('Model year.',1950,2100)},
  async(a,{http})=>{const r=await http.json('https://api.nhtsa.gov/recalls/recallsByVehicle?'+new URLSearchParams({make:a.make,model:a.model,modelYear:String(a.year)}),{cacheMs:24*3600_000}) as any;
   const iso=(d:string)=>{const m=String(d||'').match(/^(\d{2})\/(\d{2})\/(\d{4})/);return m?m[3]+'-'+m[2]+'-'+m[1]:d||null;};
   return {source:'NHTSA recalls',rows:(r.results||[]).map((x:any)=>({campaign:x.NHTSACampaignNumber,reported:iso(x.ReportReceivedDate),manufacturer:x.Manufacturer,component:x.Component,summary:x.Summary,consequence:x.Consequence,remedy:x.Remedy,overTheAir:!!x.overTheAirUpdate,parkIt:!!x.parkIt}))};}),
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

// US Consumer Product Safety Commission recalls (open REST API).
export const cpsc:ProviderDef=(()=>{
const {str,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'cpsc',name:'CPSC product recalls',description:'US Consumer Product Safety Commission recalls of consumer products since 1973: product, manufacturer, country of manufacture, units, hazard, injuries, remedy.',tools:[
 tool('recalls','Recalls between two dates, optionally of a product or manufacturer.',{from:str('From date YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/),to:opt(str('To date YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/)),product:opt(str('Words in the product name.',80)),manufacturer:opt(str('Manufacturer words.',80))},
  async(a,{http})=>{const p=new URLSearchParams({format:'json',RecallDateStart:a.from});if(a.to)p.set('RecallDateEnd',a.to);if(a.product)p.set('ProductName',a.product);if(a.manufacturer)p.set('Manufacturer',a.manufacturer);
   const r=await http.json('https://www.saferproducts.gov/RestWebServices/Recall?'+p,{cacheMs:24*3600_000,timeoutMs:90_000}) as any[];
   const units=(v:string)=>{const m=String(v||'').replace(/,/g,'').match(/\d+(\.\d+)?/);return m?Number(m[0])*(/million/i.test(v)?1e6:1):null;};
   return {source:'CPSC recalls',rows:(r||[]).map(x=>({recall:x.RecallNumber,date:String(x.RecallDate||'').slice(0,10),title:x.Title,product:(x.Products||[]).map((p:any)=>p.Name).join('; '),productType:(x.Products||[]).map((p:any)=>p.Type).filter(Boolean).join('; '),units:units((x.Products||[])[0]?.NumberOfUnits),unitsText:(x.Products||[])[0]?.NumberOfUnits||null,
    manufacturers:(x.Manufacturers||[]).map((m:any)=>m.Name).join('; '),madeIn:(x.ManufacturerCountries||[]).map((m:any)=>m.Country).join('; '),retailers:(x.Retailers||[]).map((m:any)=>m.Name).join('; '),hazard:(x.Hazards||[]).map((h:any)=>h.Name).join(' '),injuries:(x.Injuries||[]).map((h:any)=>h.Name).join(' '),remedy:(x.Remedies||[]).map((h:any)=>h.Name).join(' '),url:x.URL}))};}),
]};
})();


export const ukVehicles:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const PAGE='https://www.gov.uk/government/statistical-data-sets/vehicle-licensing-statistics-data-files';
const TABLE={licensed:'VEH0120_UK',new:'VEH0160_UK'} as const;
const BODY=['Cars','Motorcycles','Light goods vehicles','Heavy goods vehicles','Buses and coaches','Other vehicles'];
const cache=new Map<string,{at:number;cols:string[];rows:{body:string;make:string;genModel:string;model:string;fuel:string;status:string;v:number[]}[]}>();
const load=async(http:any,kind:'licensed'|'new')=>{const c=cache.get(kind);if(c&&Date.now()-c.at<12*3600_000)return c;
 const html=await http.text(PAGE,{cacheMs:24*3600_000}) as string;const url=html.match(new RegExp('https://assets\\.publishing\\.service\\.gov\\.uk/[^"]*df_'+TABLE[kind]+'\\.csv'))?.[0];
 if(!url)throw Error('DfT vehicle licensing page no longer links table '+TABLE[kind]+'.');const d=await import('@/app/raw/dump');
 const path=await d.dumpFile(url,{maxAgeHours:30*24,maxMB:120,key:'dft-'+url.split('/').slice(-2).join('-')});let cols:string[]=[];const rows:any[]=[];
 for await(const r of d.records(path)){if(!cols.length)cols=Object.keys(r).filter(k=>/^\d{4}( Q\d)?$/.test(k));
  rows.push({body:r.BodyType,make:r.Make,genModel:r.GenModel,model:r.Model,fuel:r.Fuel,status:r.LicenceStatus||'',v:cols.map(k=>Number(r[k])||0)});}
 const e={at:Date.now(),cols,rows};cache.set(kind,e);return e;};
const GROUP=['make','genModel','model','fuel'];
return {id:'uk_vehicles',name:'UK vehicle licensing statistics (DfT)',description:'The UK Department for Transport\'s vehicle licensing statistics from the DVLA register: every licensed vehicle and every new registration in the UK by body type, make, model and fuel, quarterly since the mid-1990s — the most-owned and best-selling cars, motorbikes, vans and their electric shares.',tools:[
 tool('ranking','Makes, models or fuels ranked by vehicles on the road (licensed) or new registrations in a quarter or year.',{kind:oneOf(['licensed','new'],'licensed = vehicles on the road at the end of a quarter; new = first registrations during a quarter or year.'),bodyType:opt(oneOf(BODY,'Body type (default Cars).')),groupBy:opt(oneOf(GROUP,'Rank makes, model ranges (genModel, e.g. FORD FIESTA), exact models or fuels (default genModel).')),period:opt(str('Quarter ("2025 Q4") or, for new registrations, a year ("2025"); default the latest quarter (licensed) or latest full year (new).',7,/^\d{4}( Q[1-4])?$/)),make:opt(str('Only this make.',60)),fuel:opt(str('Only this fuel (Petrol, Diesel, Battery electric, Hybrid electric (petrol), Plug-in hybrid electric (petrol)…).',60)),includeSorn:opt(oneOf(['yes','no'],'Licensed only: also count vehicles declared off the road (SORN); default no.')),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async(a,{http})=>{const t=await load(http,a.kind);const body=a.bodyType||'Cars';let idx:number[];let label:string;
   if(a.period&&!a.period.includes('Q')){if(a.kind==='licensed')throw Error('Licensed counts are quarter-end snapshots: give a quarter like "2025 Q4".');idx=t.cols.map((c,i)=>c.startsWith(a.period+' Q')?i:-1).filter(i=>i>=0);label=a.period;if(!idx.length)throw Error('No quarters for '+a.period);}
   else if(a.period){const i=t.cols.indexOf(a.period);if(i<0)throw Error('No column '+a.period+'; latest is '+t.cols[0]);idx=[i];label=a.period;}
   else if(a.kind==='new'){const y=t.cols.find(c=>c.endsWith('Q4'))!.slice(0,4);idx=t.cols.map((c,i)=>c.startsWith(y+' Q')?i:-1).filter(i=>i>=0);label=y;}else{idx=[0];label=t.cols[0];}
   const prev=a.kind==='licensed'?idx.map(i=>i+4):idx.map(i=>i+4);const by=(a.groupBy||'genModel') as 'make'|'genModel'|'model'|'fuel';const g=new Map<string,any>();let total=0;
   for(const r of t.rows){if(r.body!==body)continue;if(a.kind==='licensed'&&r.status!=='Licensed'&&!(a.includeSorn==='yes'&&r.status==='SORN'))continue;if(a.make&&r.make.toLowerCase()!==a.make.toLowerCase())continue;if(a.fuel&&r.fuel.toLowerCase()!==a.fuel.toLowerCase())continue;
    const n=idx.reduce((s,i)=>s+(r.v[i]||0),0),p=prev.reduce((s,i)=>s+(r.v[i]||0),0);total+=n;const k=r[by];const x=g.get(k)||{[by]:k,...(by==='make'||by==='fuel'?{}:{make:r.make}),vehicles:0,yearBefore:0,electric:0};x.vehicles+=n;x.yearBefore+=p;if(r.fuel==='Battery electric')x.electric+=n;g.set(k,x);}
   const rows=[...g.values()].filter(x=>x.vehicles>0&&!/(^(UNKNOWN|OTHER)|MISSING)/i.test(String(x[by]))).sort((p,q)=>q.vehicles-p.vehicles).slice(0,a.count||100)
    .map((x,i)=>({rank:i+1,...x,share:total?Math.round(x.vehicles/total*10000)/100:null,changePct:x.yearBefore?Math.round((x.vehicles/x.yearBefore-1)*1000)/10:null,electricShare:x.vehicles?Math.round(x.electric/x.vehicles*1000)/10:null}));
   return {source:'DfT/DVLA '+(a.kind==='licensed'?'licensed vehicles (VEH0120)':'new registrations (VEH0160)')+', '+body+', '+label,rows};}),
 tool('periods','The quarters available in each table, newest first.',{kind:oneOf(['licensed','new'],'Table.')},
  async(a,{http})=>{const t=await load(http,a.kind);return {source:'DfT vehicle licensing statistics',rows:t.cols.map(c=>({period:c}))};}),
]};
})();

export const rdw:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const R='https://opendata.rdw.nl/resource/m9d7-ebf2.json';
const TYPES:Record<string,string>={car:'Personenauto',van:'Bedrijfsauto',moped:'Bromfiets',motorcycle:'Motorfiets',bus:'Bus',trailer:'Aanhangwagen',semitrailer:'Oplegger',tractor:'Land- of bosbouwtrekker',microcar:'Motorrijtuig met beperkte snelheid',threewheeler:'Driewielig motorrijtuig'};
const COL:Record<string,string>={make:'merk',model:'merk,handelsbenaming',color:'eerste_kleur',body:'inrichting',year:'date_extract_y(datum_eerste_toelating_dt)'};
const q=(s:string)=>"'"+s.replace(/'/g,"''")+"'";
const COLOR:Record<string,string>={GRIJS:'grey',ZWART:'black',WIT:'white',BLAUW:'blue',ROOD:'red',GROEN:'green',GEEL:'yellow',BRUIN:'brown',ORANJE:'orange',BEIGE:'beige',PAARS:'purple',ROZE:'pink',CREME:'cream',DIVERSEN:'multicolour'};
const r0=(x:any)=>x==null?null:Math.round(Number(x));
return {id:'rdw',name:'RDW open vehicle register (Netherlands)',description:'The Dutch vehicle authority RDW\'s open register of every vehicle with a Dutch licence plate (~17M): make, model, first registration date, list price, mass, dimensions, colour and body — aggregated here into the most common makes, models and colours and the average list price, for all vehicles on the register or those first registered in given years.',tools:[
 tool('ranking','Makes, models, colours, body styles or first-registration years ranked by number of vehicles, with average list price and mass.',{groupBy:oneOf(Object.keys(COL),'Group by make, model, colour, body style or year of first registration.'),vehicleType:opt(oneOf(Object.keys(TYPES),'Vehicle type (default car).')),fromYear:opt(int('Only vehicles first registered (anywhere) in or after this year.',1900,2100)),toYear:opt(int('Only vehicles first registered in or before this year.',1900,2100)),make:opt(str('Only this make (e.g. TESLA).',60)),count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async(a,{http})=>{const where=["voertuigsoort="+q(TYPES[a.vehicleType||'car'])];if(a.fromYear)where.push("datum_eerste_toelating_dt>='"+a.fromYear+"-01-01'");if(a.toYear)where.push("datum_eerste_toelating_dt<'"+(a.toYear+1)+"-01-01'");if(a.make)where.push('upper(merk)='+q(a.make.toUpperCase()));
   const g=a.groupBy==='year'?'y':COL[a.groupBy];const sel=(a.groupBy==='year'?COL.year+' as y':g)+',count(*) as n,avg(catalogusprijs) as price,avg(massa_ledig_voertuig) as mass';
   const p=new URLSearchParams({$select:sel,$where:where.join(' AND '),$group:g,$order:a.groupBy==='year'?'y DESC':'n DESC',$limit:String(a.groupBy==='year'?300:a.groupBy==='model'?Math.min(5000,(a.count||100)*3):a.count||100)});
   const rows=await http.json(R+'?'+p,{cacheMs:24*3600_000,timeoutMs:180_000}) as any[];
   const m=new Map<string,any>();for(const r of rows){const make=r.merk||null;let k:string,label:any;
    if(a.groupBy==='model'){let mod=String(r.handelsbenaming||'').toUpperCase().trim();if(make&&mod.startsWith(make+' '))mod=mod.slice(make.length+1);k=make+'|'+mod;label={make,model:mod||null};}
    else if(a.groupBy==='year'){k=String(r.y);label={year:r.y?Number(r.y):null};}else{k=String(r[g]);label={[a.groupBy]:a.groupBy==='color'?COLOR[r[g]]||r[g]?.toLowerCase()||null:r[g]??null};}
    const x=m.get(k)||{...label,vehicles:0,ps:0,pn:0,ms:0};const n=Number(r.n);x.vehicles+=n;if(r.price!=null){x.ps+=Number(r.price)*n;x.pn+=n;}if(r.mass!=null)x.ms+=Number(r.mass)*n;m.set(k,x);}
   const out=[...m.values()].sort((p,q)=>a.groupBy==='year'?(q.year??0)-(p.year??0):q.vehicles-p.vehicles).slice(0,a.count||100).map((x,i)=>{const {ps,pn,ms,...rest}=x;return {rank:i+1,...rest,avgListPriceEur:pn?r0(ps/pn):null,avgEmptyMassKg:x.vehicles?r0(ms/x.vehicles):null};});
   return {source:'RDW Open Data, registered vehicles (m9d7-ebf2)',rows:out};}),
 tool('vehicle','Public technical details of one vehicle by its Dutch licence plate.',{plate:str('Licence plate without dashes (e.g. R390RR).',8,/^[A-Za-z0-9-]{4,8}$/)},
  async(a,{http})=>{const k=a.plate.replace(/-/g,'').toUpperCase();const [v]=await http.json(R+'?kenteken='+encodeURIComponent(k),{cacheMs:24*3600_000}) as any[];if(!v)return {source:'RDW Open Data',rows:[]};
   const fuel=await http.json('https://opendata.rdw.nl/resource/8ys7-d773.json?kenteken='+encodeURIComponent(k),{cacheMs:24*3600_000}) as any[];const d=(s?:string)=>s&&s.length===8?s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6):null;
   return {source:'RDW Open Data',rows:[{plate:k,type:v.voertuigsoort,make:v.merk,model:v.handelsbenaming,body:v.inrichting||null,color:COLOR[v.eerste_kleur]||v.eerste_kleur?.toLowerCase()||null,firstRegistered:d(v.datum_eerste_toelating),firstRegisteredNl:d(v.datum_eerste_tenaamstelling_in_nederland),listPriceEur:r0(v.catalogusprijs),emptyMassKg:r0(v.massa_ledig_voertuig),seats:r0(v.aantal_zitplaatsen),cylinders:r0(v.aantal_cilinders),engineCc:r0(v.cilinderinhoud),lengthCm:r0(v.lengte),widthCm:r0(v.breedte),maxSpeedKmh:r0(v.maximale_constructiesnelheid),fuel:fuel.map((f:any)=>f.brandstof_omschrijving).join(', ')||null,hybridClass:fuel[0]?.klasse_hybride_elektrisch_voertuig||null,powerKw:fuel.map((f:any)=>Number(f.nettomaximumvermogen)||0).reduce((s:number,x:number)=>Math.max(s,x),0)||null,co2GPerKm:r0(fuel.map((f:any)=>f.emissie_co2_gecombineerd_wltp??f.co2_uitstoot_gecombineerd).find((x:any)=>x!=null)),fuelUseL100km:fuel.map((f:any)=>f.brandstof_verbruik_gecombineerd_wltp??f.brandstofverbruik_gecombineerd).map(Number).find((x:any)=>!isNaN(x))??null,inspectionDue:d(v.vervaldatum_apk),openRecall:v.openstaande_terugroepactie_indicator==='Ja'}]};}),
]};
})();

export const kbaNewCars:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const BASE='https://www.kba.de';const PAGE=BASE+'/DE/Statistik/Produktkatalog/produkte/Fahrzeuge/fz10/fz10_gentab.html';
// Column groups of FZ 10.1 (each: month, year to date, share): index of the month column.
const COLS={total:3,diesel:6,hybrid:9,phev:27,bev:36,awd:39,convertible:42} as const;
const files=async(http:any)=>{const h=await http.text(PAGE,{cacheMs:12*3600_000}) as string;
 return [...h.matchAll(/href="(\/SharedDocs\/Downloads\/DE\/Statistik\/Fahrzeuge\/FZ10\/fz10_(\d{4})_(\d\d)\.xlsx[^"]*)"/g)].map(m=>({url:BASE+m[1].replace(/&amp;/g,'&'),month:m[2]+'-'+m[3]})).sort((p,q)=>q.month.localeCompare(p.month));};
const cache=new Map<string,{at:number;rows:any[]}>();
const load=async(http:any,month?:string)=>{const fs=await files(http);if(!fs.length)throw Error('KBA FZ10 page lists no files.');const f=month?fs.find(x=>x.month===month):fs[0];
 if(!f)throw Error('KBA lists FZ10 for '+fs.map(x=>x.month).join(', ')+' only.');const c=cache.get(f.month);if(c&&Date.now()-c.at<24*3600_000)return {month:f.month,rows:c.rows};
 const d=await import('@/app/raw/dump');const path=await d.dumpFile(f.url,{maxAgeHours:30*24,maxMB:20,key:'kba-fz10-'+f.month+'.xlsx'});
 const ExcelJS=(await import('exceljs')).default;const wb=new ExcelJS.Workbook();await wb.xlsx.readFile(path);const ws=wb.worksheets.find(w=>/FZ 10/.test(w.name));if(!ws)throw Error('FZ10 workbook has no FZ 10 sheet.');
 const rows:any[]=[];ws.eachRow({includeEmpty:false},r=>{const v=(r.values as any[]).slice(1).map(x=>x&&typeof x==='object'?(x.result??x.richText?.map((t:any)=>t.text).join('')??null):x);const make=String(v[1]??'').trim(),model=String(v[2]??'').trim();
  if(!make||typeof v[3]!=='number'&&v[3]!=='-')return;if(/^(Marke|NEUZULASSUNGEN INSGESAMT)/.test(make))return;const n=(i:number)=>typeof v[i]==='number'?v[i]:0;
  const total=/ ZUSAMMEN$/.test(make);rows.push({make:total?make.replace(/ ZUSAMMEN$/,''):make,model:total?null:model,makeTotal:total,...Object.fromEntries(Object.entries(COLS).flatMap(([k,i])=>[[k+'Month',n(i)],[k+'Ytd',n(i+1)]]))});});
 cache.set(f.month,{at:Date.now(),rows});return {month:f.month,rows};};
return {id:'kba_new_cars',name:'KBA new car registrations by model (Germany)',description:'Germany\'s Federal Motor Transport Authority (Kraftfahrt-Bundesamt) monthly table FZ 10: new passenger car registrations by make and model series for the month and the year to date, with diesel, hybrid, plug-in hybrid, battery-electric, four-wheel-drive and convertible counts — Germany\'s official best-selling-car figures.',tools:[
 tool('ranking','Makes or models ranked by new registrations in a month or the year to date, optionally only one drive type.',{groupBy:opt(oneOf(['model','make'],'Rank models (default) or makes.')),month:opt(str('Month (YYYY-MM; default the latest published).',7,/^\d{4}-\d\d$/)),period:opt(oneOf(['month','ytd'],'The month alone or January to that month (default ytd).')),drive:opt(oneOf(Object.keys(COLS),'Only cars of this kind: total (default), diesel, hybrid (incl. plug-in), phev, bev (battery electric), awd, convertible.')),make:opt(str('Only this make.',40)),count:opt(int('How many (default 100).',1,1000))},
  async(a,{http})=>{const {month,rows}=await load(http,a.month);const k=(a.drive||'total')+(a.period==='month'?'Month':'Ytd');const tk='total'+(a.period==='month'?'Month':'Ytd');
   const sel=rows.filter(r=>(a.groupBy==='make'?r.makeTotal:!r.makeTotal&&r.model!=='SONSTIGE')&&(!a.make||r.make.toLowerCase()===a.make.toLowerCase())&&r[k]>0);const sum=rows.filter(r=>r.makeTotal).reduce((s,r)=>s+r[k],0);
   const out=sel.sort((p,q)=>q[k]-p[k]).slice(0,a.count||100).map((r,i)=>({rank:i+1,make:r.make,...(a.groupBy==='make'?{}:{model:r.model}),registrations:r[k],share:sum?Math.round(r[k]/sum*10000)/100:null,
    total:r[tk],dieselShare:r[tk]?Math.round(r['diesel'+(a.period==='month'?'Month':'Ytd')]/r[tk]*1000)/10:null,bevShare:r[tk]?Math.round(r['bev'+(a.period==='month'?'Month':'Ytd')]/r[tk]*1000)/10:null,phevShare:r[tk]?Math.round(r['phev'+(a.period==='month'?'Month':'Ytd')]/r[tk]*1000)/10:null}));
   return {source:'Kraftfahrt-Bundesamt FZ 10, '+(a.period==='month'?month:month.slice(0,4)+' January to '+month),rows:out};}),
 tool('months','Months published on the KBA page, newest first.',{},async(_a,{http})=>({source:'Kraftfahrt-Bundesamt FZ 10',rows:(await files(http)).map(f=>({month:f.month}))})),
]};
})();

export const dgtSpain:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const PAGE='https://www.dgt.es/menusecundario/dgt-en-cifras/matraba-listados/matriculaciones-automoviles-mensual.html';
// Fixed-width record layout of the MATRABA monthly export (DGT "Interfaz de envío de datos", 69 fields, 714 characters).
const W=[8,1,8,30,22,1,21,2,1,5,6,6,6,3,2,2,2,2,24,2,2,1,8,5,8,1,1,9,3,5,30,7,3,5,1,1,1,1,1,1,11,25,25,35,70,6,6,4,4,3,8,4,4,4,6,30,50,35,25,35,4,4,4,1,25,1,4,25,8];
const OFF=W.reduce((a,w,i)=>(a.push(a[i]+w),a),[0]);const F=(l:string,i:number)=>l.slice(OFF[i-1],OFF[i]).trim();// i = field number (1-based) in the layout
const FUEL:Record<string,string>={'0':'petrol','1':'diesel','2':'electric','3':'other','4':'butane','5':'solar','6':'LPG','7':'CNG','8':'LNG','9':'hydrogen','A':'biomethane','B':'ethanol','C':'biodiesel'};
const TYPES:Record<string,(t:string)=>boolean>={car:t=>t==='40'||t==='25',van:t=>t==='20'||t==='21'||t==='24',truck:t=>/^[01]/.test(t),bus:t=>/^3/.test(t),motorcycle:t=>/^5[0-3]$/.test(t),moped:t=>/^9/.test(t),all:()=>true};
const files=async(http:any)=>{const h=await http.text(PAGE,{cacheMs:12*3600_000}) as string;return [...h.matchAll(/https:\/\/www\.dgt\.es\/microdatos\/salida\/(\d{4})\/(\d{1,2})\/vehiculos\/matriculaciones\/export_mensual_mat_\d{6}\.zip/g)].map(m=>({url:m[0],month:m[1]+'-'+m[2].padStart(2,'0')})).sort((p,q)=>q.month.localeCompare(p.month));};
type Agg=Map<string,{n:number;kw:number;co2:number;co2n:number}>;const cache=new Map<string,Agg>();
const month=async(f:{url:string;month:string})=>{const c=cache.get(f.month);if(c)return c;const d=await import('@/app/raw/dump');const path=await d.dumpFile(f.url,{maxAgeHours:90*24,maxMB:80,key:'dgt-mat-'+f.month+'.zip'});
 const s=await d.zipEntryStream(path,'export_mensual_mat_*');(s as any).setEncoding?.('latin1');const rl=(await import('readline')).createInterface({input:s as any,crlfDelay:Infinity});const m:Agg=new Map();
 for await(const l of rl){if(l.length<300)continue;const tipo=F(l,8);const k=[F(l,4),F(l,5),tipo,F(l,9),F(l,54),F(l,26),F(l,21),F(l,35)].join('|');const x=m.get(k)||{n:0,kw:0,co2:0,co2n:0};x.n++;x.kw+=Number(F(l,32))||0;const co2=Number(F(l,34));if(co2>0){x.co2+=co2;x.co2n++;}m.set(k,x);}
 if(cache.size>30)cache.clear();cache.set(f.month,m);return m;};
const GROUP=['make','model','fuel','province'];
return {id:'dgt_spain',name:'DGT vehicle registrations (Spain)',description:'Spain\'s Directorate-General for Traffic (DGT) monthly microdata of every vehicle registered in Spain — make, model, vehicle type, fuel and electric category, power, CO2, province, new or used import, renting — aggregated here into the best-selling makes and models and the electric share for a month or a year.',tools:[
 tool('ranking','Makes, models, fuels or provinces ranked by registrations in a month or a calendar year.',{groupBy:opt(oneOf(GROUP,'Rank makes, models (default), fuels or provinces (DGT province codes).')),period:opt(str('Month "YYYY-MM" or year "YYYY" (default the latest month).',7,/^\d{4}(-\d\d)?$/)),vehicleType:opt(oneOf(Object.keys(TYPES),'Vehicle type (default car: passenger cars and 4x4).')),condition:opt(oneOf(['new','used','all'],'New vehicles (default), used imports registered for the first time in Spain, or both.')),fuel:opt(oneOf([...Object.values(FUEL),'BEV','PHEV','HEV'],'Only this fuel or electric category.')),make:opt(str('Only this make.',40)),count:opt(int('How many (default 100).',1,2000))},
  async(a,{http})=>{const fs=await files(http);if(!fs.length)throw Error('DGT page lists no monthly files.');const sel=!a.period?[fs[0]]:a.period.length===7?fs.filter(f=>f.month===a.period):fs.filter(f=>f.month.startsWith(a.period+'-'));
   if(!sel.length)throw Error('No DGT file for '+a.period+'; latest is '+fs[0].month+'.');const by=a.groupBy||'model';const isType=TYPES[a.vehicleType||'car'];const cond=a.condition||'new';const g=new Map<string,any>();let total=0;
   for(const f of sel){const m=await month(f);for(const [k,x] of m){const [make,model0,tipo,fuel,ecat,nu,prov]=k.split('|');const model=model0.toUpperCase().startsWith(make.toUpperCase()+' ')?model0.slice(make.length+1).trim():model0;if(!isType(tipo))continue;if(cond==='new'&&nu!=='N'||cond==='used'&&nu!=='U')continue;
    const fu=FUEL[fuel]||fuel;if(a.fuel&&!(a.fuel===fu||a.fuel===ecat))continue;if(a.make&&make.toLowerCase()!==a.make.toLowerCase())continue;total+=x.n;
    const key=by==='make'?make:by==='fuel'?(ecat||fu):by==='province'?prov:make+'|'+model;const y=g.get(key)||{...(by==='model'?{make,model}:by==='make'?{make}:by==='fuel'?{fuel:ecat||fu}:{province:prov}),registrations:0,kw:0,co2:0,co2n:0,bev:0,phev:0};
    y.registrations+=x.n;y.kw+=x.kw;y.co2+=x.co2;y.co2n+=x.co2n;if(ecat==='BEV')y.bev+=x.n;if(ecat==='PHEV')y.phev+=x.n;g.set(key,y);}}
   const rows=[...g.values()].filter(y=>!(by==='model'&&!y.model)).sort((p,q)=>q.registrations-p.registrations).slice(0,a.count||100).map((y,i)=>{const {kw,co2,co2n,bev,phev,...r}=y;
    return {rank:i+1,...r,share:total?Math.round(y.registrations/total*10000)/100:null,avgPowerKw:y.registrations?Math.round(kw/y.registrations):null,avgCo2GPerKm:co2n?Math.round(co2/co2n):null,bevShare:Math.round(bev/y.registrations*1000)/10,phevShare:Math.round(phev/y.registrations*1000)/10};});
   return {source:'DGT microdatos de matriculaciones, '+(sel.length>1?a.period+' ('+sel.length+' months)':sel[0].month),rows};}),
 tool('months','Months published by DGT, newest first.',{},async(_a,{http})=>({source:'DGT microdatos de matriculaciones',rows:(await files(http)).map(f=>({month:f.month}))})),
]};
})();
