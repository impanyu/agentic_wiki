import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Europeana, studied 2026-12-01 (api.europeana.eu Search API; key EUROPEANA_API_KEY, public demo key api2demo
// otherwise): 37 M digitised objects from ~4,000 European museums, libraries and archives, with facet counts.
export const europeana:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const key=(env:(n:string)=>string|undefined)=>env('EUROPEANA_API_KEY')||'api2demo';
const qf=(a:any)=>[a.type?'TYPE:'+a.type:'',a.country?'COUNTRY:"'+a.country+'"':'',a.provider?'DATA_PROVIDER:"'+a.provider.replace(/"/g,'')+'"':''].filter(Boolean);
return {id:'europeana',name:'Europeana',description:'Europe\'s cultural heritage: 37 M digitised artworks, books, photos, recordings and specimens from ~4,000 museums, libraries and archives; objects and counts by institution, country, type.',tools:[
 tool('search','Objects matching words, filtered by type, country or institution.',{query:str('Words ("*" for all).',200),type:opt(oneOf(['IMAGE','TEXT','SOUND','VIDEO','3D'],'Type.')),country:opt(str('Providing country in English, e.g. "France".',40)),provider:opt(str('Institution (data provider) name.',150)),count:opt(int('How many (default 50, up to 100).',1,100))},
  async(a,{http,env})=>{const p=new URLSearchParams({wskey:key(env),query:a.query,rows:String(a.count||50),profile:'standard'});for(const x of qf(a))p.append('qf',x);
   const r=await http.json('https://api.europeana.eu/record/v2/search.json?'+p,{cacheMs:7*24*3600_000}) as any;
   return {total:r.totalResults,source:'Europeana Search API',rows:(r.items||[]).map((i:any)=>({id:i.id,title:(i.title||[])[0],creator:(i.dcCreator||[])[0]||null,year:(i.year||[])[0]||null,type:i.type,provider:(i.dataProvider||[])[0],country:(i.country||[])[0],rights:(i.rights||[])[0],url:i.guid,image:(i.edmPreview||[])[0]||null}))};}),
 tool('counts','Object counts grouped by institution, country, type, year or rights: the largest digitised collections.',{by:oneOf(['DATA_PROVIDER','PROVIDER','COUNTRY','TYPE','YEAR','RIGHTS','LANGUAGE'],'Grouping.'),query:opt(str('Words ("*" default).',200)),type:opt(oneOf(['IMAGE','TEXT','SOUND','VIDEO','3D'],'Type.')),country:opt(str('Country.',40)),count:opt(int('Groups (default 100, up to 1,000).',1,1000))},
  async(a,{http,env})=>{const p=new URLSearchParams({wskey:key(env),query:a.query||'*',rows:'0',profile:'facets',facet:a.by,['f.'+a.by+'.facet.limit']:String(a.count||100)});for(const x of qf(a))p.append('qf',x);
   const r=await http.json('https://api.europeana.eu/record/v2/search.json?'+p,{cacheMs:7*24*3600_000}) as any;
   return {total:r.totalResults,source:'Europeana Search API facets',rows:((r.facets||[])[0]?.fields||[]).map((f:any,i:number)=>({rank:i+1,[a.by.toLowerCase()]:f.label,objects:f.count}))};}),
]};
})();
