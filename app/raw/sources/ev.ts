import type {SourceSpec} from '../spec';
// Studied 2026-12-02 (live calls). Implementation: app/raw/providers/ev.ts.

export const waEvSpec:SourceSpec={
 id:'wa_ev',name:'Electric Vehicle Population Data (Washington State)',publisher:'Washington State Department of Licensing',firstHand:true,homepage:'https://data.wa.gov/Transportation/Electric-Vehicle-Population-Data/f6w7-q2d2',docs:'https://data.wa.gov/Transportation/Electric-Vehicle-Population-Data/f6w7-q2d2/about_data',
 terms:{licence:'Open Database License (ODbL) as published on data.wa.gov',use:'Free to reuse with attribution; share-alike for derived databases.',attribution:'Washington State Department of Licensing'},access:{auth:'none',notes:'Socrata dataset f6w7-q2d2; counts are grouped on the server.'},
 updates:'Monthly.',coverage:'All battery-electric and plug-in hybrid vehicles currently registered in Washington State (about 280,000), with make, model, model year, type, county, city, legislative district and electric utility.',
 operations:{
  ranking:{means:'Vehicles counted and ranked by a grouping.',params:{by:{type:'string',means:'Group by.',values:['make','model','county','city','modelYear','type','utility','district'],required:true},type:{type:'string',means:'BEV or PHEV only.',values:['bev','phev']},make:{type:'string',means:'Make.'},county:{type:'string',means:'County.'},since:{type:'integer',means:'From model year.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'make',means:'Make (make and model rows)',type:'string'},{name:'model',means:'Model (model rows)',type:'string'},{name:'county',means:'County (county rows; other groupings name their own field)',type:'string'},{name:'vehicles',means:'Registered vehicles',type:'number'},{name:'share',means:'Share of matching vehicles',unit:'%',type:'number'}]},
   examples:[{args:{by:'model'},finds:'Tesla Model Y (22%) and Model 3 lead.'},{args:{by:'county',type:'bev'},finds:'King County holds about half of all battery-electric cars.'}],pitfalls:['Counts vehicles registered now, not sales; vehicles registered out of state are left out.','modelYear rows are ordered newest first.']},
 },
 check:{operation:'ranking',args:{by:'make',count:20},expect:{minRows:20,fields:['make','vehicles']}},
};

export const nyVehiclesSpec:SourceSpec={
 id:'ny_vehicles',name:'Vehicle, Snowmobile, and Boat Registrations (New York State)',publisher:'New York State Department of Motor Vehicles',firstHand:true,homepage:'https://data.ny.gov/Transportation/Vehicle-Snowmobile-and-Boat-Registrations/w4pv-hbkt',docs:'https://data.ny.gov/Transportation/Vehicle-Snowmobile-and-Boat-Registrations/w4pv-hbkt/about_data',
 terms:{licence:'New York State Open Data terms of use',use:'Free to reuse with attribution.',attribution:'New York State Department of Motor Vehicles'},access:{auth:'none',notes:'Socrata dataset w4pv-hbkt (~12 million rows); grouped counts take up to a minute at the source and are kept a day.'},
 updates:'Weekly.',coverage:'Every vehicle, boat and snowmobile currently registered in New York State: make (5-letter DMV code), model year, body type, fuel, registration class, county, city and ZIP. No model names.',
 operations:{
  ranking:{means:'Registered vehicles counted and ranked by a grouping.',params:{by:{type:'string',means:'Group by.',values:['make','county','fuel','body','modelYear','city'],required:true},kind:{type:'string',means:'Registration class.',values:['passenger','commercial','motorcycle','all']},fuel:{type:'string',means:'Fuel.',values:['GAS','DIESEL','ELECTRIC','FLEX']},make:{type:'string',means:'Make code or name.'},county:{type:'string',means:'County.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'make',means:'Make (make rows; other groupings name their own field)',type:'string'},{name:'makeCode',means:'DMV make code',type:'id'},{name:'vehicles',means:'Registered vehicles',type:'number'},{name:'share',means:'Share of matching vehicles',unit:'%',type:'number'}]},
   examples:[{args:{by:'make'},finds:'Toyota, Honda and Chevrolet lead New York passenger registrations.'},{args:{by:'make',fuel:'ELECTRIC'},finds:'Tesla holds about half of electric passenger cars.'}],pitfalls:['Hybrids are registered as GAS; ELECTRIC means battery-electric.','Make codes are truncated to five letters; unmapped codes are shown as filed.']},
 },
 check:{operation:'ranking',args:{by:'fuel'},expect:{minRows:3,fields:['fuel','vehicles']}},
};
