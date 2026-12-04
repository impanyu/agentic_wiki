import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Human spaceflight. Specs: app/raw/sources/spaceflight.ts.

const sfTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// Launch Library 2 astronauts (studied 2026-12-03): ll.thespacedevs.com/2.3.0/astronauts/?mode=normal, about 870
// people and animals who flew or were selected (The Space Devs, free tier 15 requests an hour, no key; data free to use
// with credit). Loaded in 100-record pages and cached a week.
export const astronauts:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const dur=(s:any)=>{const m=/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/.exec(String(s||''));if(!m)return 0;return (+(m[1]||0))+(+(m[2]||0))/24+(+(m[3]||0))/1440+(+(m[4]||0))/86400;};
let memo:{at:number;rows:any[]}|null=null;
const load=async(http:any)=>{if(memo&&Date.now()-memo.at<24*3600_000)return memo.rows;const out:any[]=[];let url='https://ll.thespacedevs.com/2.3.0/astronauts/?mode=normal&limit=100&ordering=id';
 for(let p=0;p<20&&url;p++){const r=await http.json(url,{cacheMs:7*24*3600_000,timeoutMs:60_000});out.push(...(r.results||[]));url=r.next;}
 const rows=out.filter(x=>x.type?.name!=='Non-Human').map(x=>({name:x.name,nationality:(x.nationality||[]).map((n:any)=>n.name).join(', '),countryCode:x.nationality?.[0]?.alpha_2_code??null,agency:x.agency?.name??null,type:x.type?.name??null,status:x.status?.name??null,inSpaceNow:x.in_space?'yes':'no',daysInSpace:Math.round(10*dur(x.time_in_space))/10,evaHours:Math.round(10*dur(x.eva_time)*24)/10,flights:x.flights_count??0,spacewalks:x.spacewalks_count??0,firstFlight:x.first_flight?String(x.first_flight).slice(0,10):null,lastFlight:x.last_flight?String(x.last_flight).slice(0,10):null,born:x.date_of_birth??null,died:x.date_of_death??null,wiki:x.wiki||null}));
 if(rows.length<500)throw Error('Launch Library returned only '+rows.length+' astronauts.');memo={at:Date.now(),rows};return rows;};
return {id:'astronauts',name:'Astronauts (Launch Library 2)',description:'The Space Devs\' Launch Library 2 astronaut database: about 870 astronauts, cosmonauts, taikonauts and private flyers with nationality, agency, status, total time in space, spacewalks and spacewalk hours, flights, first and last flight, and who is in space right now.',tools:[
 sfTool('ranking','Space travellers ranked by days in space, spacewalk hours, spacewalks or flights.',{order:opt(oneOf(['days','evaHours','spacewalks','flights'],'Measure (default days).')),country:opt(str('Two-letter nationality code (e.g. US, RU, CN, JP).',2)),count:opt(int('How many (default 50).',1,1000))},
  async(a,{http})=>{const o=a.order||'days';const k=o==='days'?'daysInSpace':o;let r=(await load(http)).filter((x:any)=>x.flights>0);if(a.country)r=r.filter((x:any)=>x.countryCode===a.country.toUpperCase());
   return {source:'Launch Library 2 (The Space Devs) astronauts',rows:[...r].sort((x:any,z:any)=>z[k]-x[k]).slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...x}))};}),
 sfTool('in_space','People in space right now.',{},
  async(a,{http})=>({source:'Launch Library 2 (The Space Devs), in space now',rows:(await load(http)).filter((x:any)=>x.inSpaceNow==='yes').sort((x:any,z:any)=>String(z.lastFlight).localeCompare(String(x.lastFlight)))})),
 sfTool('countries','Countries ranked by people flown to space, with total days and spacewalks.',{},
  async(a,{http})=>{const m=new Map<string,{n:number;d:number;w:number;first:string}>();for(const x of await load(http)){if(!x.flights)continue;const c=x.nationality.split(', ')[0]||'Unknown';const o=m.get(c)||{n:0,d:0,w:0,first:'9999'};o.n++;o.d+=x.daysInSpace;o.w+=x.spacewalks;if(x.firstFlight&&x.firstFlight<o.first)o.first=x.firstFlight;m.set(c,o);}
   return {source:'Launch Library 2 (The Space Devs), by first nationality',rows:[...m.entries()].sort((p,q)=>q[1].n-p[1].n).map(([c,o],i)=>({rank:i+1,country:c,peopleFlown:o.n,totalDaysInSpace:Math.round(o.d),spacewalks:o.w,firstFlight:o.first}))};}),
]};
})();
