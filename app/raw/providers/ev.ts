import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-02 (live calls): New York DMV registrations (below) and Washington State Department of Licensing "Electric Vehicle Population Data"
// (data.wa.gov Socrata f6w7-q2d2), one row per registered battery-electric or plug-in hybrid vehicle; grouped on the server.

const evTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const waEv:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://data.wa.gov/resource/f6w7-q2d2.json';
const soql=(http:any,o:Record<string,string>)=>http.json(B+'?'+Object.entries(o).map(([k,v])=>'$'+k+'='+encodeURIComponent(v)).join('&'),{cacheMs:12*3600_000,timeoutMs:90_000}) as Promise<any[]>;
const BY:Record<string,string>={make:'make',model:'make,model',county:'county',city:'city',modelYear:'model_year',type:'ev_type',utility:'electric_utility',district:'legislative_district'};
const esc=(s:string)=>s.toUpperCase().replace(/'/g,"''");
const where=(a:any)=>{const w=["state='WA'"];if(a.type)w.push("ev_type like '"+(a.type==='bev'?'Battery%':'Plug-in%')+"'");if(a.make)w.push("upper(make)='"+esc(a.make)+"'");if(a.county)w.push("upper(county)='"+esc(a.county)+"'");if(a.since)w.push("model_year>='"+a.since+"'");return w.join(' and ');};
const title=(s:any)=>s==null?null:String(s).toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());
return {id:'wa_ev',name:'Washington State electric vehicle registrations',description:'Every battery-electric and plug-in hybrid vehicle currently registered in Washington State (about 280,000), from the Department of Licensing: make, model, model year, county, city and electric utility.',tools:[
 evTool('ranking','Registered electric vehicles counted and ranked by make, model, county, city, model year, type or utility.',{by:oneOf(Object.keys(BY),'Group by.'),type:opt(oneOf(['bev','phev'],'Battery-electric or plug-in hybrid only.')),make:opt(str('Only this make (e.g. Tesla).',40)),county:opt(str('Only this county.',40)),since:opt(int('Only model years from this one.',1990,2100)),count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async(a,{http})=>{const g=BY[a.by]!;const [tot]=await soql(http,{select:'count(*) as n',where:where(a)});const total=Number(tot?.n||0);
   const r=await soql(http,{select:g+',count(*) as n',where:where(a),group:g,order:a.by==='modelYear'?'model_year DESC':'n DESC',limit:String(a.count||100)});
   return {source:'Washington State Department of Licensing, EV population data',total,rows:r.map((x,i)=>({rank:i+1,...(a.by==='model'?{make:title(x.make),model:title(x.model)}:{[a.by]:a.by==='type'||a.by==='modelYear'||a.by==='district'?x[g]:title(x[g])}),vehicles:Number(x.n),share:total?Math.round(Number(x.n)/total*1000)/10:null}))};}),
]};
})();

export const nyVehicles:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
// New York DMV "Vehicle, Snowmobile, and Boat Registrations" (data.ny.gov w4pv-hbkt, ~12 million rows). Grouped
// counts take about a minute on the publisher's side, so results are kept a day. Makes are 5-letter DMV codes.
const B='https://data.ny.gov/resource/w4pv-hbkt.json';
const MAKE:Record<string,string>={TOYOT:'Toyota',HONDA:'Honda',CHEVR:'Chevrolet',CHEV:'Chevrolet',CHEVY:'Chevrolet',FORD:'Ford',NISSA:'Nissan',SUBAR:'Subaru',JEEP:'Jeep',HYUND:'Hyundai',KIA:'Kia',BMW:'BMW','ME/BE':'Mercedes-Benz',MAZDA:'Mazda',VOLKS:'Volkswagen',LEXUS:'Lexus',GMC:'GMC',DODGE:'Dodge',ACURA:'Acura',RAM:'Ram',AUDI:'Audi',BUICK:'Buick',TESLA:'Tesla',VOLVO:'Volvo',CADIL:'Cadillac',CHRYS:'Chrysler',INFIN:'Infiniti',MITSU:'Mitsubishi',LINCO:'Lincoln','LA/RO':'Land Rover',PORSC:'Porsche',MINI:'Mini',PONTI:'Pontiac',GENES:'Genesis',MERCU:'Mercury',JAGUA:'Jaguar','AL/RO':'Alfa Romeo',FIAT:'Fiat',SATUR:'Saturn',SUZUK:'Suzuki',RIVIA:'Rivian',OLDSM:'Oldsmobile',SAAB:'Saab',MASER:'Maserati',PLYMO:'Plymouth',HUMME:'Hummer',SMART:'Smart',FERRA:'Ferrari',MG:'MG',WINNE:'Winnebago',BENTL:'Bentley',THOR:'Thor',LUCID:'Lucid',TRIUM:'Triumph','AS/MA':'Aston Martin',POLES:'Polestar',LAMBO:'Lamborghini','RO/RO':'Rolls-Royce',FREIG:'Freightliner',DATSU:'Datsun',INEOS:'Ineos',ISUZU:'Isuzu',INTER:'International',LOTUS:'Lotus',HARLE:'Harley-Davidson',YAMAH:'Yamaha',KAWAS:'Kawasaki'};
const BY:Record<string,string>={make:'make',county:'county',fuel:'fuel_type',body:'body_type',modelYear:'model_year',city:'city'};
const CLASS:Record<string,string>={passenger:"registration_class='PAS'",commercial:"registration_class='COM'",motorcycle:"registration_class='MOT'",all:"record_type='VEH'"};
const esc=(s:string)=>s.toUpperCase().replace(/'/g,"''");
const title=(s:any)=>s==null?null:String(s).toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());
const soql=(http:any,o:Record<string,string>)=>http.json(B+'?'+Object.entries(o).map(([k,v])=>'$'+k+'='+encodeURIComponent(v)).join('&'),{cacheMs:24*3600_000,timeoutMs:170_000}) as Promise<any[]>;
return {id:'ny_vehicles',name:'New York State vehicle registrations',description:'Every vehicle currently registered in New York State (about 11 million, plus boats and snowmobiles) from the Department of Motor Vehicles: make, model year, body type, fuel, registration class, county and city.',tools:[
 evTool('ranking','Registered vehicles in New York counted and ranked by make, county, fuel, body type, model year or city.',{by:oneOf(Object.keys(BY),'Group by.'),kind:opt(oneOf(Object.keys(CLASS),'Registration class (default passenger).')),fuel:opt(oneOf(['GAS','DIESEL','ELECTRIC','FLEX'],'Only this fuel.')),make:opt(str('Only this make code or name (e.g. TESLA, Toyota).',30)),county:opt(str('Only this county.',40)),count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async(a,{http})=>{const w=[CLASS[a.kind||'passenger']!,"record_type='VEH'"];if(a.fuel)w.push("fuel_type='"+a.fuel+"'");if(a.county)w.push("county='"+esc(a.county)+"'");
   if(a.make){const m=Object.entries(MAKE).find(([,v])=>v.toUpperCase()===a.make!.toUpperCase())?.[0]||esc(a.make).slice(0,5);w.push("make='"+m.replace(/'/g,"''")+"'");}
   const g=BY[a.by]!;const [r,[t]]=await Promise.all([soql(http,{select:g+',count(*) as n',where:w.join(' and '),group:g,order:a.by==='modelYear'?'model_year DESC':'n DESC',limit:String(a.count||100)}),soql(http,{select:'count(*) as n',where:w.join(' and ')})]);const total=Number(t?.n||0);
   return {source:'New York State DMV registrations ('+(a.kind||'passenger')+')',total,rows:r.map((x,i)=>({rank:i+1,[a.by]:a.by==='make'?(MAKE[x.make]||x.make):a.by==='county'||a.by==='city'?title(x[g]):x[g],...(a.by==='make'?{makeCode:x.make}:{}),vehicles:Number(x.n),share:total?Math.round(Number(x.n)/total*1000)/10:null}))};}),
]};
})();
