import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): NOAA NCEI "U.S. Billion-Dollar Weather and Climate Disasters", final edition
// www.ncei.noaa.gov/access/billions/events-US-1980-2024.csv (two title lines, then Name, Disaster, Begin Date, End Date,
// CPI-Adjusted Cost, Unadjusted Cost, Deaths; costs in millions of US dollars). NOAA retired the product in 2025, so
// the series ends with 2024.

const dsTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const noaaBillions:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://www.ncei.noaa.gov/access/billions/events-US-1980-2024.csv';
const TYPES=['Severe Storm','Tropical Cyclone','Flooding','Drought','Wildfire','Winter Storm','Freeze'];
const ymd=(s:string)=>/^\d{8}$/.test(s)?s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6):null;
const load=async(http:any)=>{const {csvRows}=await import('@/app/raw/formats');const t=String(await http.text(URL,{cacheMs:30*24*3600_000,timeoutMs:60_000}));const i=t.indexOf('Name,Disaster');if(i<0)throw Error('NOAA billion-dollar disasters file not as expected.');
 const r=csvRows(t.slice(i)).map(x=>({event:x['Name'],type:x['Disaster'],begin:ymd(String(x['Begin Date'])),end:ymd(String(x['End Date'])),costMillions2024:Number(x['CPI-Adjusted Cost']),costMillionsNominal:Number(x['Unadjusted Cost']),deaths:Number(x['Deaths'])}));if(r.length<300)throw Error('Only '+r.length+' disasters parsed.');return r;};
return {id:'noaa_billions',name:'NOAA billion-dollar weather and climate disasters',description:'NOAA\'s list of every US weather and climate disaster since 1980 whose losses reached one billion dollars (about 400 events through 2024, the final year): type, dates, total cost adjusted to 2024 dollars and unadjusted, and deaths.',tools:[
 dsTool('events','Disasters ranked by inflation-adjusted cost, deaths or date, with filters.',{type:opt(oneOf(TYPES,'Disaster type.')),query:opt(str('Text in the event name (e.g. Katrina, Texas, Midwest).',60)),from:opt(int('From this year.',1980,2024)),to:opt(int('Up to this year.',1980,2024)),by:opt(oneOf(['cost','deaths','newest'],'Order (default cost).')),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{let r=await load(http);if(a.type)r=r.filter(x=>x.type===a.type);if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>x.event.toLowerCase().includes(t));}if(a.from)r=r.filter(x=>Number(String(x.begin).slice(0,4))>=a.from!);if(a.to)r=r.filter(x=>Number(String(x.begin).slice(0,4))<=a.to!);
   r=[...r].sort((x,z)=>a.by==='deaths'?z.deaths-x.deaths:a.by==='newest'?String(z.begin).localeCompare(String(x.begin)):z.costMillions2024-x.costMillions2024);
   return {source:'NOAA NCEI U.S. Billion-Dollar Weather and Climate Disasters (costs in millions of 2024 dollars)',rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 dsTool('by_year','Billion-dollar disasters per year with total cost and deaths.',{type:opt(oneOf(TYPES,'Only this type.'))},
  async(a,{http})=>{const m=new Map<number,{n:number;c:number;d:number}>();for(const x of await load(http)){if(a.type&&x.type!==a.type)continue;const y=Number(String(x.begin).slice(0,4));const o=m.get(y)||{n:0,c:0,d:0};o.n++;o.c+=x.costMillions2024;o.d+=x.deaths;m.set(y,o);}
   const rows=[];for(let y=1980;y<=2024;y++){const o=m.get(y)||{n:0,c:0,d:0};rows.push({year:y,disasters:o.n,costMillions2024:Math.round(o.c),deaths:o.d});}
   return {source:'NOAA NCEI U.S. Billion-Dollar Weather and Climate Disasters',rows};}),
 dsTool('by_type','Disaster types ranked by total cost since 1980.',{},
  async(a,{http})=>{const m=new Map<string,{n:number;c:number;d:number;max:any}>();for(const x of await load(http)){const o=m.get(x.type)||{n:0,c:0,d:0,max:null};o.n++;o.c+=x.costMillions2024;o.d+=x.deaths;if(!o.max||x.costMillions2024>o.max.costMillions2024)o.max=x;m.set(x.type,o);}
   return {source:'NOAA NCEI U.S. Billion-Dollar Weather and Climate Disasters, 1980-2024',rows:[...m.entries()].sort((x,z)=>z[1].c-x[1].c).map(([t,o],i)=>({rank:i+1,type:t,disasters:o.n,costMillions2024:Math.round(o.c),averageCostMillions:Math.round(o.c/o.n),deaths:o.d,costliest:o.max.event}))};}),
]};
})();
