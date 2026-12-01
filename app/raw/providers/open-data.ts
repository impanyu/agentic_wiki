import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Open-data services studied 2026-12-01 (live calls): ENERGY STAR (Socrata SODA on data.energystar.gov), CMS provider
// data (DKAN datastore on data.cms.gov), Urban Institute Education Data Portal (IPEDS and more, redistributed),
// Hugging Face Hub (models and datasets).

export const energystar:ProviderDef=(()=>{
const {str,int,list,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'energystar',name:'ENERGY STAR certified products',description:'Every ENERGY STAR certified product in the US (EPA): ~50 product datasets (TVs, monitors, laptops, heat pumps, washers, dehumidifiers…) with model, brand and measured energy figures.',tools:[
 tool('datasets','The ENERGY STAR product datasets with their ids.',{query:opt(str('Words in the dataset name, e.g. "dehumidifiers".',80))},
  async(a,{http})=>{
   const r=await http.json('https://api.us.socrata.com/api/catalog/v1?domains=data.energystar.gov&only=datasets&limit=200',{cacheMs:7*24*3600_000}) as {results:{resource:{id:string;name:string;updatedAt:string;columns_name:string[]}}[]};
   const w=(a.query||'').toLowerCase();
   return {rows:(r.results||[]).filter(x=>!w||x.resource.name.toLowerCase().includes(w)).map(x=>({id:x.resource.id,name:x.resource.name,updated:x.resource.updatedAt?.slice(0,10),columns:x.resource.columns_name}))};
  }),
 tool('products','Products of one dataset, filtered and ordered at the source (SoQL).',
  {dataset:str('Dataset id, e.g. "rxdj-2c88" (computers).',9,/^[a-z0-9]{4}-[a-z0-9]{4}$/),where:opt(str('SoQL where, e.g. "brand_name=\'LG\'".',400)),order:opt(str('SoQL order, e.g. "capacity_pints_day DESC".',120)),
   select:opt(str('Columns, comma-separated.',600)),count:opt(int('How many (default 1,000, up to 50,000).',1,50000))},
  async(a,{http})=>{
   const want=a.count||1000;const rows:Record<string,unknown>[]=[];
   for(let off=0;rows.length<want;off+=1000){
    const p=new URLSearchParams({$limit:String(Math.min(1000,want-rows.length)),$offset:String(off),$order:a.order||':id'});if(a.where)p.set('$where',a.where);if(a.select)p.set('$select',a.select);
    const r=await http.json('https://data.energystar.gov/resource/'+a.dataset+'.json?'+p,{cacheMs:24*3600_000}) as Record<string,unknown>[];
    if(!Array.isArray(r)||!r.length)break;rows.push(...r.map(x=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,typeof v==='string'&&!/(upc|model|_id$|number|zip|phone|identifier)/.test(k)&&/^-?\d+(\.\d+)?$/.test(v)?Number(v):v]))));if(r.length<1000)break;
   }
   return {title:'ENERGY STAR '+a.dataset,source:'ENERGY STAR (data.energystar.gov '+a.dataset+')',rows};
  }),
]};
})();

export const cms:ProviderDef=(()=>{
const {str,int,list,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'cms',name:'CMS provider data',description:'US Medicare provider data (Centers for Medicare & Medicaid Services): hospitals with star ratings, doctors and clinicians, nursing homes, dialysis and home health — ~100 datasets.',tools:[
 tool('dataset','Rows of one CMS provider-data dataset, filtered at the source by column conditions.',
  {dataset:str('Dataset id, e.g. "xubh-q36u" (hospital general information), "mj5m-pzi6" (doctors and clinicians).',9,/^[a-z0-9]{4}-[a-z0-9]{4}$/),
   conditions:opt(list('Conditions "column=value" (all must hold), e.g. ["state=NE"].',10,120)),sort:opt(str('Column to sort by.',60,/^[a-z0-9_]+$/)),desc:opt(oneOf(['yes','no'],'Descending.')),count:opt(int('How many (default 1,000, up to 50,000).',1,50000))},
  async(a,{http})=>{
   const want=a.count||1000;const rows:Record<string,unknown>[]=[];
   for(let off=0;rows.length<want;off+=500){
    const p=new URLSearchParams({limit:String(Math.min(500,want-rows.length)),offset:String(off)});
    (a.conditions||[]).forEach((c:string,i:number)=>{const [k,...v]=c.split('=');p.set(`conditions[${i}][property]`,k.trim());p.set(`conditions[${i}][value]`,v.join('=').trim());p.set(`conditions[${i}][operator]`,'=');});
    if(a.sort){p.set('sort[0][property]',a.sort);p.set('sort[0][order]',a.desc==='yes'?'desc':'asc');}
    const r=await http.json('https://data.cms.gov/provider-data/api/1/datastore/query/'+a.dataset+'/0?'+p,{cacheMs:24*3600_000}) as {results:Record<string,unknown>[]};
    if(!r.results?.length)break;rows.push(...r.results);if(r.results.length<500)break;
   }
   return {title:'CMS '+a.dataset,source:'CMS Provider Data Catalog '+a.dataset,rows};
  }),
]};
})();

export const urbanEducation:ProviderDef=(()=>{
const {str,int,list,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'urban_education',name:'Urban Institute Education Data Portal',description:'US education data in one API: IPEDS (every college: enrolment, admissions, graduation, finance, staff), College Scorecard, schools and districts (CCD) — by year and state.',tools:[
 tool('college','One IPEDS (or Scorecard) table for a year, filtered by state FIPS or institution, e.g. "ipeds/directory", "ipeds/admissions-enrollment", "ipeds/grad-rates", "ipeds/finance".',
  {table:str('Table path under college-university, e.g. "ipeds/admissions-enrollment".',80,/^[a-z-]+\/[a-z0-9-]+(\/[a-z0-9-]+)*$/),year:int('Year.',1980,2100),
   fips:opt(int('State FIPS code (31 = Nebraska).',1,78)),unitid:opt(int('Institution UNITID.',100000,999999)),count:opt(int('How many (default 10,000).',1,200000))},
  async(a,{http})=>{
   const p=new URLSearchParams();if(a.fips)p.set('fips',String(a.fips));if(a.unitid)p.set('unitid',String(a.unitid));
   let url:string|null='https://educationdata.urban.org/api/v1/college-university/'+a.table+'/'+a.year+'/?'+p;const rows:Record<string,unknown>[]=[];const want=a.count||10000;
   while(url&&rows.length<want){const r=await http.json(url,{cacheMs:7*24*3600_000,timeoutMs:60_000}) as {results:Record<string,unknown>[];next:string|null};rows.push(...(r.results||[]));url=r.next;}
   return {title:'IPEDS '+a.table+' '+a.year,source:'Urban Institute Education Data Portal ('+a.table+')',rows:rows.slice(0,want)};
  }),
]};
})();

export const huggingface:ProviderDef=(()=>{
const {str,int,list,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'huggingface',name:'Hugging Face Hub',description:'Machine-learning models, datasets and spaces on the Hugging Face Hub with downloads (last 30 days), likes, task, library and author.',tools:[
 tool('list','Models, datasets or spaces sorted by downloads, likes or trending, filtered by task, library or author.',
  {kind:oneOf(['models','datasets','spaces'],'What to list.'),sort:opt(oneOf(['downloads','likes','trendingScore','createdAt'],'Order (default downloads; spaces: likes).')),
   filter:opt(str('Tag filter, e.g. "text-generation", "library:transformers".',80)),author:opt(str('Author or organisation.',80)),search:opt(str('Words in the id.',80)),count:opt(int('How many (default 100, up to 10,000).',1,10000))},
  async(a,{http})=>{
   const sort=a.sort||(a.kind==='spaces'?'likes':'downloads');const want=a.count||100;const rows:Record<string,unknown>[]=[];
   const p=new URLSearchParams({sort,direction:'-1',limit:String(Math.min(1000,want)),full:'false'});if(a.filter)p.set('filter',a.filter);if(a.author)p.set('author',a.author);if(a.search)p.set('search',a.search);
   let url:string|null='https://huggingface.co/api/'+a.kind+'?'+p;
   while(url&&rows.length<want){
    if(!http.raw)break;const r=await http.raw(url,{cacheMs:12*3600_000});const page=JSON.parse(new TextDecoder().decode(r.bytes)) as any[];
    for(const x of page)rows.push({id:x.id,author:x.author||String(x.id).split('/')[0],downloads:x.downloads??null,likes:x.likes??null,task:x.pipeline_tag||null,library:x.library_name||null,created:x.createdAt?.slice(0,10)||null,url:'https://huggingface.co/'+(a.kind==='models'?'':a.kind+'/')+x.id});
    const m=String(r.headers['link']||'').match(/<([^>]+)>;\s*rel="next"/);url=m?m[1]:null;if(!page.length)break;
   }
   return {title:'Hugging Face '+a.kind,source:'Hugging Face Hub API',rows:rows.slice(0,want)};
  }),
]};
})();
