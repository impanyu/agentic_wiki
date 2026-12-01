import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// OurAirports, studied 2026-12-01: public-domain CSV files rebuilt nightly (davidmegginson.github.io/ourairports-data).
// The file is read once a day; every call filters it here.
export const ourairports:ProviderDef=(()=>{
const BASE='https://davidmegginson.github.io/ourairports-data/';
const {str,int,bool,oneOf,list,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const TYPES=['large_airport','medium_airport','small_airport','heliport','seaplane_base','balloonport','closed'];
const file=async(name:string)=>{const d=await import('@/app/raw/dump');return {path:await d.dumpFile(BASE+name,{maxAgeHours:24}),d};};
return {id:'ourairports',name:'OurAirports',description:'Every airport, heliport and airfield in the world (~86,000): type, coordinates, elevation, country, region, municipality, scheduled service, ICAO/IATA codes, Wikipedia link; and their runways (length, width, surface).',tools:[
 tool('airports','Airports filtered at the source file: by country, type, scheduled service, IATA codes; ordered by elevation or name.',
  {country:opt(str('ISO 3166-1 alpha-2 country code, e.g. "US".',2,/^[A-Za-z]{2}$/)),types:opt(list('Types: '+TYPES.join(', ')+'.',7,20)),
   scheduledOnly:opt(bool('Only airports with scheduled airline service.')),iata:opt(list('IATA codes, e.g. ["LHR","JFK"].',500,3)),
   sort:opt(oneOf(['elevation_ft','name'],'Order (elevation highest first); default file order.')),count:opt(int('How many (default 1,000, up to 90,000).',1,90000))},
  async a=>{
   const {path,d}=await file('airports.csv');const want=a.count||1000,iata=a.iata?new Set(a.iata.map((x:string)=>x.toUpperCase())):null,types=a.types?new Set(a.types):null;
   const rows:Record<string,unknown>[]=[];
   for await(const r of d.records(path)){
    if(a.country&&r.iso_country!==a.country.toUpperCase())continue;if(types&&!types.has(r.type!))continue;
    if(a.scheduledOnly&&r.scheduled_service!=='yes')continue;if(iata&&!iata.has(r.iata_code||''))continue;
    rows.push({id:d.num(r.id),ident:r.ident,type:r.type,name:r.name,lat:d.num(r.latitude_deg),lon:d.num(r.longitude_deg),elevationFt:d.num(r.elevation_ft),continent:r.continent,
     country:r.iso_country,region:r.iso_region,municipality:r.municipality,scheduledService:r.scheduled_service==='yes',icao:r.icao_code,iata:r.iata_code,gps:r.gps_code,homepage:r.home_link,wikipedia:r.wikipedia_link});
    if(!a.sort&&rows.length>=want)break;
   }
   if(a.sort==='elevation_ft')rows.sort((x,y)=>((y.elevationFt as number)??-1e9)-((x.elevationFt as number)??-1e9));else if(a.sort==='name')rows.sort((x,y)=>String(x.name).localeCompare(String(y.name)));
   return {title:'OurAirports airports',source:'OurAirports airports.csv',rows:rows.slice(0,want)};
  }),
 tool('runways','Runways, longest first: of given airports (idents) or every runway at least a length.',
  {airports:opt(list('Airport idents (ICAO or local), e.g. ["KDEN","EGLL"].',500,10)),minLengthFt:opt(int('Only runways at least this long (feet).',0,30000)),includeClosed:opt(bool('Keep closed runways (default no).')),includeWater:opt(bool('Keep water runways of seaplane bases (default no).')),count:opt(int('How many (default 500, up to 50,000).',1,50000))},
  async a=>{
   const {path,d}=await file('runways.csv');const ids=a.airports?new Set(a.airports.map((x:string)=>x.toUpperCase())):null;const rows:Record<string,unknown>[]=[];
   for await(const r of d.records(path)){
    if(ids&&!ids.has(r.airport_ident||''))continue;const len=d.num(r.length_ft);if(a.minLengthFt!=null&&(len??0)<a.minLengthFt)continue;if(!a.includeClosed&&r.closed==='1')continue;if(!a.includeWater&&/water/i.test(r.surface||''))continue;
    rows.push({airport:r.airport_ident,lengthFt:len,widthFt:d.num(r.width_ft),surface:r.surface,lighted:r.lighted==='1',closed:r.closed==='1',ends:[r.le_ident,r.he_ident].filter(Boolean).join('/'),elevationFt:d.num(r.le_elevation_ft)});
   }
   rows.sort((x,y)=>((y.lengthFt as number)??0)-((x.lengthFt as number)??0));
   return {title:'OurAirports runways',source:'OurAirports runways.csv',rows:rows.slice(0,a.count||500)};
  }),
]};
})();
