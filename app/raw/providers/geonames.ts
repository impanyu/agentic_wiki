import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// GeoNames, studied 2026-12-01: download.geonames.org/export/dump (CC BY 4.0) — cities500/1000/5000/15000.zip
// (tab-separated, no header: geonameid, name, asciiname, alternatenames, lat, lon, feature class/code, country, cc2,
// admin1-4, population, elevation, dem, timezone, modified) and alternateNamesV2 per country for names in every
// language. The web services need a username (account); the dumps do not.
export const geonames:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const COLS=['geonameid','name','asciiname','alternatenames','latitude','longitude','feature_class','feature_code','country','cc2','admin1','admin2','admin3','admin4','population','elevation','dem','timezone','modified'];
const load=async(size:string)=>{const d=await import('@/app/raw/dump');const {readFileSync}=await import('node:fs');const JSZip=(await import('jszip')).default;
 const path=await d.dumpFile('https://download.geonames.org/export/dump/cities'+size+'.zip',{maxAgeHours:7*24});const z=await JSZip.loadAsync(readFileSync(path));const f=Object.values(z.files).find(x=>x.name.endsWith('.txt'))!;return await f.async('string');};
return {id:'geonames',name:'GeoNames',description:'Every city and town in the world above a population (from 500 people): name, names in other languages and scripts, coordinates, country, region, population, elevation, time zone.',tools:[
 tool('cities','Cities of a country (or the world) above a population, largest first.',{country:opt(str('ISO2 code.',2,/^[A-Za-z]{2}$/)),minPopulation:opt(int('Population at least (default 15,000).',0,50000000)),withNames:opt(oneOf(['yes','no'],'Include alternate names (all languages).')),count:opt(int('How many (default 1,000, up to 200,000).',1,200000))},
  async a=>{const min=a.minPopulation??15000;const size=min>=15000?'15000':min>=5000?'5000':min>=1000?'1000':'500';const text=await load(size);const cc=a.country?.toUpperCase();const rows:Record<string,unknown>[]=[];
   for(const line of text.split('\n')){if(!line)continue;const f=line.split('\t');if(cc&&f[8]!==cc)continue;const pop=Number(f[14]);if(pop<min)continue;
    rows.push({geonameid:Number(f[0]),name:f[1],asciiName:f[2],...(a.withNames==='yes'?{alternateNames:f[3]?f[3].split(','):[]}:{}),lat:Number(f[4]),lon:Number(f[5]),featureCode:f[7],country:f[8],admin1:f[10],population:pop,elevation:f[15]?Number(f[15]):null,timezone:f[17],modified:f[18]});}
   rows.sort((x:any,y:any)=>y.population-x.population);return {source:'GeoNames cities'+size,rows:rows.slice(0,a.count||1000)};}),
]};
})();
