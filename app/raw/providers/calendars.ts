import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Nager.Date (studied 2026-12-03): date.nager.at/api/v3, an open-source (MIT) public holiday database with a free API,
// no key. About 200 countries and territories; holidays carry types (Public, Bank, School, Optional...) and regional subdivisions.

const caTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const nagerDate:ProviderDef=(()=>{
const {str,int,opt}=A;
const B='https://date.nager.at/api/v3/';
const DAY=24*3600_000;
const cc=(s:string)=>{const c=s.trim().toUpperCase();if(!/^[A-Z]{2}$/.test(c))throw Error('Use a two-letter country code (e.g. US, DE, JP).');return c;};
const yr=(y?:number)=>y||new Date().getUTCFullYear();
return {id:'nager_date',name:'Nager.Date public holidays',description:'Nager.Date, an open public holiday database: public, bank, school and optional holidays of about 200 countries and territories for any year, with local names, regional subdivisions, long weekends (and the bridge days needed) and counts of national holidays by country.',tools:[
 caTool('holidays','Holidays of one country in one year.',{country:str('Two-letter country code (e.g. US, DE, CN).',2),year:opt(int('Year (default this year).',1900,2100))},
  async(a,{http})=>{const c=cc(a.country);const r=await http.json(B+'PublicHolidays/'+yr(a.year)+'/'+c,{cacheMs:7*DAY,timeoutMs:30_000});
   return {source:'Nager.Date public holidays, '+c+' '+yr(a.year),rows:(r||[]).map((h:any)=>({date:h.date,weekday:new Date(h.date+'T00:00:00Z').toLocaleDateString('en-US',{weekday:'long',timeZone:'UTC'}),name:h.name,localName:h.localName,types:(h.types||[]).join(', '),nationwide:h.global?'yes':'no',regions:h.counties?h.counties.join(', '):null,since:h.launchYear??null}))};}),
 caTool('long_weekends','Long weekends of one country in one year and the bridge days needed.',{country:str('Two-letter country code.',2),year:opt(int('Year (default this year).',1900,2100))},
  async(a,{http})=>{const c=cc(a.country);const r=await http.json(B+'LongWeekend/'+yr(a.year)+'/'+c,{cacheMs:7*DAY,timeoutMs:30_000});
   return {source:'Nager.Date long weekends, '+c+' '+yr(a.year),rows:(r||[]).map((w:any)=>({start:w.startDate,end:w.endDate,days:w.dayCount,needsBridgeDay:w.needBridgeDay?'yes':'no',bridgeDays:(w.bridgeDays||[]).join(', ')||null}))};}),
 caTool('countries','Countries ranked by number of nationwide public holidays in a year.',{year:opt(int('Year (default this year).',1900,2100))},
  async(a,{http})=>{const cs=await http.json(B+'AvailableCountries',{cacheMs:7*DAY,timeoutMs:30_000});const out:any[]=[];
   for(const c of cs){try{const r=await http.json(B+'PublicHolidays/'+yr(a.year)+'/'+c.countryCode,{cacheMs:7*DAY,timeoutMs:30_000});const pub=(r||[]).filter((h:any)=>(h.types||[]).includes('Public'));const nat=pub.filter((h:any)=>h.global);
    const wk=nat.filter((h:any)=>{const d=new Date(h.date+'T00:00:00Z').getUTCDay();return d>0&&d<6;}).length;out.push({country:c.name,code:c.countryCode,nationwidePublicHolidays:new Set(nat.map((h:any)=>h.date)).size,onWeekdays:wk,regionalPublicHolidays:pub.length-nat.length});}catch{}}
   out.sort((x,z)=>z.nationwidePublicHolidays-x.nationwidePublicHolidays||x.country.localeCompare(z.country));
   return {source:'Nager.Date, public holidays '+yr(a.year),rows:out.map((x,i)=>({rank:i+1,...x}))};}),
]};
})();
