import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): TSA checkpoint travel numbers, HTML tables at www.tsa.gov/travel/passenger-volumes
// (current year to yesterday) and /travel/passenger-volumes/YYYY (earlier years, from 2019).

const trTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const tsaVolumes:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const B='https://www.tsa.gov/travel/passenger-volumes';
const parse=(h:string)=>[...h.matchAll(/<tr><td[^>]*>(\d{1,2})\/(\d{1,2})\/(\d{4})<\/td><td[^>]*>([\d,]+)<\/td><\/tr>/g)].map(m=>({date:m[3]+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0'),travelers:Number(m[4].replace(/,/g,''))}));
const year=async(http:any,y:number)=>{const cur=new Date().getUTCFullYear();const h=String(await http.text(y===cur?B:B+'/'+y,{cacheMs:y===cur?6*3600_000:30*24*3600_000,timeoutMs:60_000}));return parse(h).filter(x=>x.date.startsWith(String(y)));};
const all=async(http:any,from=2019)=>{const cur=new Date().getUTCFullYear();const out:{date:string;travelers:number}[]=[];for(let y=from;y<=cur;y++){try{out.push(...await year(http,y));}catch(e){if(y===cur)throw e;}}const m=new Map(out.map(x=>[x.date,x]));return [...m.values()].sort((x,z)=>x.date.localeCompare(z.date));};
const DOW=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
return {id:'tsa_volumes',name:'TSA checkpoint travel numbers',description:'The number of people screened at US Transportation Security Administration airport checkpoints each day since 2019, published daily, with comparisons to the same weekday a year earlier, the busiest days on record and yearly totals.',tools:[
 trTool('daily','Daily travelers screened, latest first, with the same weekday one year earlier (364 days).',{days:opt(int('How many days (default 30, up to 400).',1,400))},
  async(a,{http})=>{const cur=new Date().getUTCFullYear();const r=await all(http,cur-2);const by=new Map(r.map(x=>[x.date,x.travelers]));const n=a.days||30;
   const rows=r.slice(-n).reverse().map(x=>{const d=new Date(x.date+'T00:00:00Z');const p=new Date(+d-364*86400_000).toISOString().slice(0,10);const prev=by.get(p)??null;return {date:x.date,weekday:DOW[d.getUTCDay()],travelers:x.travelers,sameWeekdayLastYear:prev,changePercent:prev?Math.round(1000*(x.travelers-prev)/prev)/10:null};});
   return {source:'TSA checkpoint travel numbers',rows};}),
 trTool('busiest_days','Busiest (or quietest) days on record since 2019.',{year:opt(int('Only this year.',2019,2100)),order:opt(oneOf(['busiest','quietest'],'Order (default busiest).')),count:opt(int('How many (default 25).',1,500))},
  async(a,{http})=>{let r=await all(http,a.year||2019);if(a.year)r=r.filter(x=>x.date.startsWith(String(a.year)));r=[...r].sort((x,z)=>a.order==='quietest'?x.travelers-z.travelers:z.travelers-x.travelers);
   return {source:'TSA checkpoint travel numbers'+(a.year?', '+a.year:', since 2019'),rows:r.slice(0,a.count||25).map((x,i)=>({rank:i+1,date:x.date,weekday:DOW[new Date(x.date+'T00:00:00Z').getUTCDay()],travelers:x.travelers}))};}),
 trTool('yearly','Travelers screened per year (and per month with monthly:true).',{monthly:opt(A.bool('Monthly totals.'))},
  async(a,{http})=>{const r=await all(http);const m=new Map<string,{t:number;d:number}>();for(const x of r){const k=a.monthly?x.date.slice(0,7):x.date.slice(0,4);const o=m.get(k)||{t:0,d:0};o.t+=x.travelers;o.d++;m.set(k,o);}
   return {source:'TSA checkpoint travel numbers',rows:[...m.entries()].map(([k,o])=>({[a.monthly?'month':'year']:k,travelers:o.t,days:o.d,dailyAverage:Math.round(o.t/o.d)}))};}),
]};
})();
