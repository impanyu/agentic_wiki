import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): OpenSkiMap (openskimap.org) daily GeoJSON export of every ski area, built from
// OpenStreetMap runs and lifts plus Skimap.org (tiles.openskimap.org/geojson/ski_areas.geojson, about 21 MB, ODbL).
// Statistics (run and lift counts, lengths, elevations) are computed by OpenSkiMap from the mapped runs and lifts.

const skiTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const openSkiMap:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://tiles.openskimap.org/geojson/ski_areas.geojson';
type Area={id:string;name:string;country:string;countryCode:string;region:string;status:string;activities:string[];downhillRuns:number;downhillKm:number;nordicKm:number;lifts:number;liftKm:number;topM:number|null;bottomM:number|null;verticalM:number|null;snowmakingKm:number;website:string|null;wikidata:string|null;lat:number|null;lon:number|null};
let memo:{at:number;rows:Area[]}|null=null;
const r1=(v:number)=>Math.round(v*10)/10;
const load=async():Promise<Area[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;
 const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const path=await d.dumpFile(URL,{maxAgeHours:7*24,maxMB:200,key:'openskimap-ski-areas.geojson'});
 const g=JSON.parse(await readFile(path,'utf8'));const rows:Area[]=[];
 for(const f of g.features||[]){const p=f.properties||{};if(p.type!=='skiArea')continue;const pl=(p.places||[])[0]||{};const loc=pl.localized?.en||{};const st=p.statistics||{};
  const dh=st.runs?.byActivity?.downhill?.byDifficulty||{};let runs=0,km=0,snow=0;for(const v of Object.values(dh) as any[]){runs+=v.count||0;km+=v.lengthInKm||0;snow+=v.snowmakingLengthInKm||0;}
  const nd=st.runs?.byActivity?.nordic?.byDifficulty||{};let nkm=0;for(const v of Object.values(nd) as any[])nkm+=v.lengthInKm||0;
  let lifts=0,lkm=0;for(const v of Object.values(st.lifts?.byType||{}) as any[]){lifts+=v.count||0;lkm+=v.lengthInKm||0;}
  const top=st.maxElevation??null,bot=st.minElevation??null;const c=p.viewportHint?.center||(f.geometry?.type==='Point'?f.geometry.coordinates:null);
  rows.push({id:p.id,name:p.name||'(unnamed)',country:loc.country||'',countryCode:pl.iso3166_1Alpha2||'',region:loc.region||'',status:p.status||'',activities:p.activities||[],downhillRuns:runs,downhillKm:r1(km),nordicKm:r1(nkm),lifts,liftKm:r1(lkm),topM:top!=null?Math.round(top):null,bottomM:bot!=null?Math.round(bot):null,verticalM:top!=null&&bot!=null?Math.round(top-bot):null,snowmakingKm:r1(snow),website:(p.websites||[])[0]||null,wikidata:p.wikidataID||null,lat:c?Math.round(c[1]*1e4)/1e4:null,lon:c?Math.round(c[0]*1e4)/1e4:null});}
 if(rows.length<5000)throw Error('OpenSkiMap export parsed to only '+rows.length+' ski areas.');memo={at:Date.now(),rows};return rows;};
const inCountry=(a:Area,c?:string)=>{if(!c)return true;const t=c.trim().toLowerCase();return a.countryCode.toLowerCase()===t||a.country.toLowerCase()===t;};
const BY:Record<string,keyof Area>={runKm:'downhillKm',vertical:'verticalM',lifts:'lifts',runs:'downhillRuns',topElevation:'topM',liftKm:'liftKm',nordicKm:'nordicKm',snowmakingKm:'snowmakingKm'};
return {id:'openskimap',name:'OpenSkiMap ski areas',description:'Every ski area in the world mapped in OpenStreetMap and Skimap.org (about 12,000), with statistics computed from the mapped runs and lifts: number and length of downhill runs, nordic trail length, lifts, top and bottom elevation, vertical drop and snowmaking, by country and region.',tools:[
 skiTool('areas','Ski areas ranked by size: run length, vertical drop, lifts, runs, top elevation and more.',{by:opt(oneOf(Object.keys(BY),'Order (default runKm, total downhill run length).')),country:opt(str('Country name or ISO code (e.g. France, US, JP).',40)),region:opt(str('Region or state text (e.g. Colorado, Tyrol).',60)),query:opt(str('Text in the ski area name.',60)),includeClosed:opt(A.bool('Include abandoned and disused areas.')),count:opt(int('How many (default 50, up to 1000).',1,1000))},
  async(a)=>{const k=BY[a.by||'runKm'];let r=(await load()).filter(x=>(a.includeClosed||x.status==='operating')&&inCountry(x,a.country));
   if(a.region){const t=a.region.toLowerCase();r=r.filter(x=>x.region.toLowerCase().includes(t));}if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>x.name.toLowerCase().includes(t));}
   r=[...r].sort((x,z)=>((z[k] as number)??-1)-((x[k] as number)??-1));
   return {source:'OpenSkiMap ski areas (OpenStreetMap contributors, Skimap.org)',rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,skiArea:x.name,country:x.country,region:x.region,status:x.status,downhillRuns:x.downhillRuns,downhillKm:x.downhillKm,lifts:x.lifts,liftKm:x.liftKm,topM:x.topM,bottomM:x.bottomM,verticalM:x.verticalM,snowmakingKm:x.snowmakingKm,nordicKm:x.nordicKm,website:x.website,wikidata:x.wikidata,lat:x.lat,lon:x.lon,id:x.id}))};}),
 skiTool('countries','Countries ranked by operating ski areas and total downhill run length.',{minRunKm:opt(int('Only count areas with at least this many km of runs (default 1).',0,500))},
  async(a)=>{const min=a.minRunKm??1;const m=new Map<string,{code:string;n:number;km:number;lifts:number;big:Area|null}>();
   for(const x of await load()){if(x.status!=='operating'||!x.country||x.downhillKm<min)continue;const o=m.get(x.country)||{code:x.countryCode,n:0,km:0,lifts:0,big:null};o.n++;o.km+=x.downhillKm;o.lifts+=x.lifts;if(!o.big||x.downhillKm>o.big.downhillKm)o.big=x;m.set(x.country,o);}
   return {source:'OpenSkiMap ski areas, operating, at least '+min+' km of downhill runs',rows:[...m.entries()].sort((x,z)=>z[1].km-x[1].km).map(([c,o],i)=>({rank:i+1,country:c,countryCode:o.code,skiAreas:o.n,downhillKm:Math.round(o.km),lifts:o.lifts,largestArea:o.big?.name||null,largestAreaKm:o.big?.downhillKm??null}))};}),
]};
})();
