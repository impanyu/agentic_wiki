import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// TVmaze, studied 2026-12-01: api.tvmaze.com (no key; 20 calls per 10 s per address). /shows?page=N lists every show by
// id, 250 a page; /lookup/shows?imdb= finds one by IMDb id; /search/shows?q= by name. Data CC BY-SA 4.0.
export const tvmaze:ProviderDef=(()=>{
const {str,int,list,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const row=(s:any)=>({tvmaze:s.id,name:s.name,type:s.type,language:s.language,genres:s.genres,status:s.status,premiered:s.premiered,ended:s.ended,runtime:s.averageRuntime??s.runtime,
 rating:s.rating?.average??null,weight:s.weight,network:s.network?.name||s.webChannel?.name||null,country:s.network?.country?.code||s.webChannel?.country?.code||null,
 imdb:s.externals?.imdb||null,thetvdb:s.externals?.thetvdb||null,officialSite:s.officialSite,url:s.url});
return {id:'tvmaze',name:'TVmaze',description:'TV shows worldwide (~90,000): type, language, genres, status, premiere and end dates, runtime, network and country, user rating, IMDb and TheTVDB ids.',tools:[
 tool('shows','Every show by TVmaze id, filtered here by country, language, type or minimum rating (TVmaze has no filtered listing: the index is read 250 a page, cached for a day).',
  {country:opt(str('Network country ISO2, e.g. "US".',2,/^[A-Za-z]{2}$/)),language:opt(str('e.g. "English".',30)),type:opt(str('e.g. "Scripted", "Animation", "Reality".',30)),
   minRating:opt(int('Rating at least (0–10).',0,10)),pages:opt(int('Index pages to read (250 shows each; default 400 = all).',1,500)),count:opt(int('How many (default 1,000, up to 100,000).',1,100000))},
  async(a,{http})=>{
   const rows:ReturnType<typeof row>[]=[];
   for(let p=0;p<(a.pages||400);p++){
    let page:any[];try{page=await http.json('https://api.tvmaze.com/shows?page='+p,{cacheMs:24*3600_000});}catch(e){if(/404/.test(String((e as Error).message)))break;throw e;}
    if(!Array.isArray(page)||!page.length)break;
    for(const s of page){const r=row(s);if(a.country&&r.country!==a.country.toUpperCase())continue;if(a.language&&r.language!==a.language)continue;if(a.type&&r.type!==a.type)continue;if(a.minRating!=null&&(r.rating??-1)<a.minRating)continue;rows.push(r);}
   }
   rows.sort((x,y)=>(y.weight??0)-(x.weight??0));
   return {title:'TVmaze shows',source:'TVmaze API',rows:rows.slice(0,a.count||1000)};
  }),
 tool('lookup','Shows by IMDb id (tt…) or by name (best match).',{imdb:opt(list('IMDb ids.',100,12)),names:opt(list('Show names.',50,200))},
  async(a,{http})=>{
   const rows=[];
   for(const id of a.imdb||[]){try{rows.push(row(await http.json('https://api.tvmaze.com/lookup/shows?imdb='+encodeURIComponent(id))));}catch{rows.push({imdb:id,tvmaze:null});}}
   for(const n of a.names||[]){const r=await http.json('https://api.tvmaze.com/singlesearch/shows?q='+encodeURIComponent(n)).catch(()=>null);rows.push(r?row(r):{name:n,tvmaze:null});}
   return {rows};
  }),
]};
})();
