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

// Bundesnetzagentur Ladesäulenregister (studied 2026-12-03): Germany's register of public EV charging, linked from
// www.bundesnetzagentur.de/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/start.html as data.bundesnetzagentur.de/
// Bundesnetzagentur/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenregister_BNetzA_YYYY-MM-DD.csv (about 58 MB,
// ISO-8859-1, ";"-separated, 10 preamble lines, then one row per charging device with up to 6 charging points: operator,
// normal/fast, points, rated kW, commissioning date, address, district, state, coordinates, payment, hours, plug types and
// kW per point, EVSE ids, public keys). About 119,000 devices / 214,000 points. CC BY 4.0 ("bundesnetzagentur.de").
// The dated link is read from the page; the file is kept a week. Street addresses, EVSE ids and keys are not returned.
export const bnetzaCharging:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const PAGE='https://www.bundesnetzagentur.de/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/start.html';
type C={id:string;operator:string;name:string;fast:boolean;points:number;kw:number;since:string|null;postcode:string;city:string;district:string;state:string;lat:number|null;lon:number|null;payment:string;hours:string;plugs:string[];pointKw:number[]};
let memo:{at:number;rows:C[];stand:string}|null=null;
const de=(s:string)=>{const t=String(s||'').trim();if(!t)return null;const x=Number(t.replace(/\./g,'').replace(',','.'));return Number.isFinite(x)?x:null;};
const iso=(s:string)=>{const m=/^(\d\d)\.(\d\d)\.(\d{4})$/.exec(String(s||'').trim());return m?m[3]+'-'+m[2]+'-'+m[1]:null;};
const load=async(http:any)=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo;
 const page:string=await http.text(PAGE,{cacheMs:24*3600_000,timeoutMs:60_000});const m=/https:\/\/data\.bundesnetzagentur\.de\/[^"']*Ladesaeulenregister_BNetzA_(\d{4}-\d\d-\d\d)\.csv/.exec(page);
 if(!m)throw Error('No link to the Ladesäulenregister CSV on the Bundesnetzagentur page.');
 const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const {csvRows}=await import('@/app/raw/formats');
 const p=await d.dumpFile(m[0],{maxAgeHours:7*24,maxMB:200,key:'bnetza-ladesaeulenregister.csv'});let t=await readFile(p,'latin1');const h=t.indexOf('Ladeeinrichtungs-ID;');if(h<0)throw Error('Ladesäulenregister header not found.');t=t.slice(h);
 const rows:C[]=[];for(const x of csvRows(t,';')){const id=String(x['Ladeeinrichtungs-ID']||'').trim();if(!id)continue;const plugs:string[]=[];const pk:number[]=[];
  for(let i=1;i<=6;i++){const s=String(x['Steckertypen'+i]||'').trim();if(!s)continue;for(const q of s.split(/\s*;\s*/))if(q)plugs.push(q);const k=de(x['Nennleistung Stecker'+i]);if(k!=null)pk.push(k);}
  rows.push({id,operator:String(x.Betreiber||'').trim(),name:String(x['Anzeigename (Karte)']||'').trim(),fast:/schnell/i.test(x['Art der Ladeeinrichtung']||''),points:Number(x['Anzahl Ladepunkte'])||0,kw:de(x['Nennleistung Ladeeinrichtung [kW]'])||0,since:iso(x.Inbetriebnahmedatum),postcode:String(x.Postleitzahl||'').trim(),city:String(x.Ort||'').trim(),district:String(x['Kreis/kreisfreie Stadt']||'').trim(),state:String(x.Bundesland||'').trim(),lat:de(x['Breitengrad']),lon:de(x['Längengrad']),payment:String(x.Bezahlsysteme||'').trim(),hours:String(x['Öffnungszeiten']||'').trim(),plugs,pointKw:pk});}
 if(rows.length<80000)throw Error('Ladesäulenregister parsed to only '+rows.length+' charging devices.');memo={at:Date.now(),rows,stand:m[1]};return memo;};
// Power class of a device = its most powerful charging point (a 2 x 22 kW AC pillar is rated 44 kW as a device).
const pclass=(k:number)=>k<=22?'up to 22 kW (AC)':k<50?'23-49 kW':k<150?'50-149 kW':k<300?'150-299 kW':'300 kW and more';
const BY=['operator','state','district','city','powerClass','plug','year'];
const filt=(r:C[],a:any)=>{if(a.state){const t=a.state.toLowerCase();r=r.filter(c=>c.state.toLowerCase()===t);}if(a.district){const t=a.district.toLowerCase();r=r.filter(c=>c.district.toLowerCase().includes(t));}if(a.city){const t=a.city.toLowerCase();r=r.filter(c=>c.city.toLowerCase()===t);}if(a.operator){const t=a.operator.toLowerCase();r=r.filter(c=>c.operator.toLowerCase().includes(t));}if(a.fast!=null)r=r.filter(c=>c.fast===a.fast);if(a.minKw)r=r.filter(c=>c.kw>=a.minKw);return r;};
const common={state:opt(str('Bundesland, e.g. "Bayern", "Nordrhein-Westfalen".',40)),district:opt(str('Kreis or kreisfreie Stadt contains, e.g. "München".',80)),city:opt(str('City (Ort), exact.',80)),operator:opt(str('Operator contains, e.g. "EnBW", "Tesla", "Ionity".',80)),fast:opt(A.bool('Only fast (true) or only normal (false) charging devices.')),minKw:opt(int('Only devices rated at least this many kW.',1,5000))};
return {id:'bnetza_charging',name:'Germany public EV charging register (Bundesnetzagentur)',description:'Every public EV charging device in Germany that completed registration with the Bundesnetzagentur (about 119,000 devices, 214,000 charging points): operator, normal or fast, rated power, plug types, commissioning date, city, district, state and coordinates.',tools:[
 evTool('ranking','Charging devices and points counted and ranked by operator, state, district, city, power class, plug type or commissioning year, with fast points and total kW.',{by:oneOf(BY,'Group by.'),...common,count:opt(int('How many (default 50).',1,2000))},
  async(a,{http})=>{const {rows,stand}=await load(http);const r=filt(rows,a);const m=new Map<string,{d:number;p:number;f:number;kw:number}>();
   const add=(k:string,c:C,p:number)=>{if(!k)return;const o=m.get(k)||{d:0,p:0,f:0,kw:0};o.d++;o.p+=p;if(c.fast)o.f+=p;o.kw+=c.kw;m.set(k,o);};
   for(const c of r){if(a.by==='plug'){for(const q of new Set(c.plugs))add(q,c,c.plugs.filter(x=>x===q).length);continue;}add(a.by==='operator'?c.operator:a.by==='state'?c.state:a.by==='district'?c.district:a.by==='city'?c.city:a.by==='powerClass'?pclass(Math.max(0,...c.pointKw)||c.kw):(c.since||'').slice(0,4),c,c.points);}
   const tp=r.reduce((s,c)=>s+c.points,0);const e=[...m.entries()];
   const out=a.by==='year'?e.filter(([k])=>k).sort((p,q)=>p[0].localeCompare(q[0])).map(([k,o])=>({year:Number(k),devices:o.d,points:o.p,fastPoints:o.f,totalKw:Math.round(o.kw)})):e.sort((p,q)=>q[1].p-p[1].p).slice(0,a.count||50).map(([k,o],i)=>({rank:i+1,[a.by]:k,devices:o.d,points:o.p,fastPoints:o.f,totalKw:Math.round(o.kw),share:tp?Math.round(o.p/tp*1000)/10:null}));
   return {source:'Bundesnetzagentur, Ladesäulenregister (as of '+stand+'), CC BY 4.0',devices:r.length,points:tp,rows:out};}),
 evTool('search','Charging devices matching a place, operator, power or type; most powerful first.',{...common,query:opt(str('Words in the operator or display name.',80)),order:opt(oneOf(['power','newest','oldest'],'Order (default power, highest first).')),count:opt(int('How many (default 50).',1,5000))},
  async(a,{http})=>{const {rows,stand}=await load(http);let r=filt(rows,a);if(a.query){const t=a.query.toLowerCase();r=r.filter(c=>(c.operator+' '+c.name).toLowerCase().includes(t));}
   const o=a.order||'power';r=[...r].sort((p,q)=>o==='newest'?(q.since||'').localeCompare(p.since||''):o==='oldest'?(p.since||'9').localeCompare(q.since||'9'):q.kw-p.kw||q.points-p.points);
   return {source:'Bundesnetzagentur, Ladesäulenregister (as of '+stand+'), CC BY 4.0',total:r.length,rows:r.slice(0,a.count||50).map(c=>({operator:c.operator,displayName:c.name||null,type:c.fast?'fast':'normal',points:c.points,ratedKw:c.kw,pointKw:c.pointKw.join(', ')||null,plugs:[...new Set(c.plugs)].join(', ')||null,commissioned:c.since,postcode:c.postcode,city:c.city,district:c.district,state:c.state,lat:c.lat,lon:c.lon,payment:c.payment||null,openingHours:c.hours==='247'?'24/7':c.hours&&c.hours!=='Keine Angabe'?c.hours:null,deviceId:c.id}))};}),
]};
})();
