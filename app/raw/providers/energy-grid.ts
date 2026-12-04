import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// GB Carbon Intensity API (studied 2026-12-03): api.carbonintensity.org.uk, by National Energy System Operator (NESO)
// with Environmental Defense Fund Europe, WWF and Oxford University; CC BY 4.0, no key. Half-hourly national
// intensity (forecast and actual), generation mix, 14 regional intensities, and stats over ranges (max 30 days a call).

const egTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const ukCarbonIntensity:ProviderDef=(()=>{
const {str,int,opt}=A;
const B='https://api.carbonintensity.org.uk/';
const mix=(g:any[])=>Object.fromEntries((g||[]).map((x:any)=>[x.fuel+'Percent',x.perc]));
const day=(s?:string)=>{const d=s||new Date(Date.now()-86400_000).toISOString().slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(d))throw Error('Use a date like 2026-11-30.');return d;};
return {id:'uk_carbon_intensity',name:'GB electricity carbon intensity',description:'The Carbon Intensity API of Great Britain\'s electricity system operator (NESO): grams of CO2 per kWh of electricity now, forecast and actual every half hour since 2017, the generation mix (gas, wind, nuclear, solar, biomass, imports...) and the intensity and mix of 14 regions.',tools:[
 egTool('now','Current national intensity and generation mix.',{},
  async(a,{http})=>{const [i,g]=await Promise.all([http.json(B+'intensity',{cacheMs:15*60_000,timeoutMs:30_000}),http.json(B+'generation',{cacheMs:15*60_000,timeoutMs:30_000})]);const x=i.data?.[0];
   return {source:'GB Carbon Intensity API (NESO), national',rows:[{from:x?.from,to:x?.to,forecastGCO2PerKWh:x?.intensity?.forecast??null,actualGCO2PerKWh:x?.intensity?.actual??null,index:x?.intensity?.index??null,...mix(g.data?.generationmix)}]};}),
 egTool('regions','The 14 regions (plus nations) ranked by current forecast intensity, with each one\'s mix.',{},
  async(a,{http})=>{const r=await http.json(B+'regional',{cacheMs:15*60_000,timeoutMs:30_000});const rg=(r.data?.[0]?.regions||[]).map((x:any)=>({region:x.shortname,operator:x.dnoregion,forecastGCO2PerKWh:x.intensity?.forecast??null,index:x.intensity?.index??null,...mix(x.generationmix)}));
   rg.sort((p:any,q:any)=>(p.forecastGCO2PerKWh??0)-(q.forecastGCO2PerKWh??0));return {source:'GB Carbon Intensity API (NESO), regional forecast '+(r.data?.[0]?.from||''),rows:rg.map((x:any,i:number)=>({rank:i+1,...x}))};}),
 egTool('day','Half-hourly national intensity and generation mix for one day.',{date:opt(str('Date (default yesterday).',10))},
  async(a,{http})=>{const d=day(a.date);const nx=new Date(Date.parse(d)+86400_000).toISOString().slice(0,10);const [i,g]=await Promise.all([http.json(B+'intensity/date/'+d,{cacheMs:6*3600_000,timeoutMs:30_000}),http.json(B+'generation/'+d+'T00:00Z/'+nx+'T00:00Z',{cacheMs:6*3600_000,timeoutMs:30_000})]);
   const gm=new Map((g.data||[]).map((x:any)=>[x.to,x.generationmix]));return {source:'GB Carbon Intensity API (NESO), '+d,rows:(i.data||[]).map((x:any)=>({from:x.from,to:x.to,forecastGCO2PerKWh:x.intensity?.forecast??null,actualGCO2PerKWh:x.intensity?.actual??null,index:x.intensity?.index??null,...mix(gm.get(x.to) as any)}))};}),
 egTool('daily','Daily average, minimum and maximum national intensity over a range (up to a year).',{from:str('First day (e.g. 2026-11-01).',10),to:opt(str('Last day (default yesterday).',10))},
  async(a,{http})=>{const f=day(a.from),t=day(a.to);const out:any[]=[];let s=Date.parse(f);const end=Date.parse(t)+86400_000;if(end-s>366*86400_000)throw Error('At most a year.');
   while(s<end){const e=Math.min(end,s+30*86400_000);const r=await http.json(B+'intensity/stats/'+new Date(s).toISOString().slice(0,16)+'Z/'+new Date(e).toISOString().slice(0,16)+'Z/24',{cacheMs:24*3600_000,timeoutMs:60_000});for(const x of r.data||[])out.push({date:String(x.from).slice(0,10),averageGCO2PerKWh:x.intensity?.average??null,minGCO2PerKWh:x.intensity?.min??null,maxGCO2PerKWh:x.intensity?.max??null,index:x.intensity?.index??null});s=e;}
   return {source:'GB Carbon Intensity API (NESO), daily stats',rows:out};}),
]};
})();
