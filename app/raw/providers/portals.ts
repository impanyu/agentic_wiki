import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Open data portals, studied 2026-12-01 (live calls to each platform; every portal in app/raw/portals.json was probed).
// Most of the world's government, city and agency open data sits on five platforms; one adapter per platform serves
// every portal on it: CKAN (package_search, package_show, datastore_search), Socrata (catalog API, SODA with SoQL),
// OpenDataSoft (Explore API v2.1 with ODSQL), udata (data.gouv.fr API and its tabular API) and ArcGIS Hub (DCAT feed,
// layers queried as FeatureServer). Data files linked from datasets (CSV, JSON) are read by file.

export const ckan:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const portal=str('Portal base, e.g. "https://data.gov.uk" or "https://open.canada.ca/data" (see raw_spec "portal:<host>").',200,/^https:\/\/[a-z0-9.-]+(\/[a-z0-9_-]+)?$/i);
const api=(b:string)=>b.replace(/\/$/,'')+'/api/3/action/';
const ds=(p:any)=>({id:p.name,title:p.title,organization:p.organization?.title||null,notes:String(p.notes||'').replace(/\s+/g,' ').slice(0,300),license:p.license_title||p.license_id||null,modified:p.metadata_modified?.slice(0,10),
 tags:(p.tags||[]).slice(0,10).map((t:any)=>t.display_name||t.name),resources:(p.resources||[]).slice(0,12).map((r:any)=>({id:r.id,name:r.name,format:r.format,url:r.url,datastore:!!r.datastore_active}))});
return {id:'ckan',name:'CKAN open data portals',description:'Any CKAN portal (national, regional, city and agency open data: data.gov, data.gov.uk, open.canada.ca, data.gov.au, govdata.de, dati.gov.it, datos.gob.es, HDX and hundreds more): search datasets, read their files, query their datastore.',tools:[
 tool('search','Datasets of a portal matching words, newest or most relevant first, with their resources (files and APIs).',{portal,query:opt(str('Words (in the portal\'s language).',200)),organization:opt(str('Publishing organisation id.',100)),format:opt(str('Resource format, e.g. "CSV".',20)),count:opt(int('How many (default 20, up to 1,000).',1,1000))},
  async(a,{http})=>{const fq=[a.organization?'organization:'+a.organization:'',a.format?'res_format:"'+a.format+'"':''].filter(Boolean).join(' ');
   const r=await http.json(api(a.portal)+'package_search?'+new URLSearchParams({q:a.query||'',rows:String(Math.min(1000,a.count||20)),...(fq?{fq}:{})}),{cacheMs:24*3600_000,timeoutMs:60_000}) as any;
   return {total:r.result?.count,rows:(r.result?.results||[]).map(ds)};}),
 tool('dataset','One dataset with every resource.',{portal,id:str('Dataset id (name) from search.',200)},
  async(a,{http})=>{const r=await http.json(api(a.portal)+'package_show?id='+encodeURIComponent(a.id),{cacheMs:24*3600_000}) as any;const p=r.result;return {...ds(p),resources:(p.resources||[]).map((x:any)=>({id:x.id,name:x.name,format:x.format,url:x.url,datastore:!!x.datastore_active,modified:x.last_modified||x.metadata_modified}))};}),
 tool('datastore','Rows of a resource loaded in the portal\'s datastore, filtered and sorted at the source.',{portal,resource:str('Resource id.',100),filters:opt(str('JSON object column → value.',1000)),q:opt(str('Full-text search.',200)),sort:opt(str('e.g. "population desc".',100)),count:opt(int('How many (default 1,000, up to 32,000).',1,32000))},
  async(a,{http})=>{const want=a.count||1000;const rows:Record<string,unknown>[]=[];
   for(let off=0;rows.length<want;off+=1000){const p=new URLSearchParams({resource_id:a.resource,limit:String(Math.min(1000,want-rows.length)),offset:String(off)});if(a.filters)p.set('filters',a.filters);if(a.q)p.set('q',a.q);if(a.sort)p.set('sort',a.sort);
    const r=await http.json(api(a.portal)+'datastore_search?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;const rec=r.result?.records||[];rows.push(...rec);if(rec.length<1000)break;}
   return {source:a.portal+' datastore '+a.resource,rows};}),
 tool('file','Rows of a data file linked from a dataset (CSV, TSV, JSON, Excel, or a zip of them; up to 8 MB).',{url:str('File URL from a resource.',1000,/^https:\/\//),format:opt(str('Format hint (CSV, JSON, XLSX).',20)),sheet:opt(str('Excel sheet name (default first).',100)),entry:opt(str('File inside a zip (default the first data file).',200))},
  async(a,{http})=>{const d=await import('@/app/raw/dump');const r=await http.raw!(a.url,{cacheMs:24*3600_000,timeoutMs:90_000});return {source:a.url,rows:await d.tableFromBytes(r.bytes,{name:new URL(a.url).pathname+(a.format?'.'+a.format.toLowerCase():''),sheet:a.sheet,entry:a.entry})};}),
]};
})();

export const socrata:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const portal=str('Portal host, e.g. "data.cityofnewyork.us", "data.cdc.gov".',100,/^[a-z0-9.-]+$/i);
return {id:'socrata',name:'Socrata open data portals',description:'Any Socrata portal (US states, cities and federal agencies: NYC, Chicago, San Francisco, CDC, CMS, New York State…): find datasets, read their columns, query rows with SoQL.',tools:[
 tool('search','Datasets of a portal matching words, most viewed first.',{portal,query:opt(str('Words.',200)),count:opt(int('How many (default 20, up to 100).',1,100))},
  async(a,{http})=>{const p=new URLSearchParams({domains:a.portal,only:'datasets',limit:String(a.count||20),order:'page_views_total'});if(a.query)p.set('q',a.query);
   // Socrata keeps two catalogues: US and EU portals are found in one or the other.
   const r=await http.json('https://api.us.socrata.com/api/catalog/v1?'+p,{cacheMs:24*3600_000}).catch(e=>/404|not found/i.test(String((e as Error).message))?http.json('https://api.eu.socrata.com/api/catalog/v1?'+p,{cacheMs:24*3600_000}):Promise.reject(e)) as any;
   return {total:r.resultSetSize,rows:(r.results||[]).map((x:any)=>({id:x.resource.id,title:x.resource.name,description:String(x.resource.description||'').slice(0,300),updated:x.resource.data_updated_at?.slice(0,10),columns:x.resource.columns_field_name,views:x.resource.page_views?.page_views_total}))};}),
 tool('columns','A dataset\'s columns with types and descriptions.',{portal,dataset:str('Dataset id (xxxx-xxxx).',9,/^[a-z0-9]{4}-[a-z0-9]{4}$/)},
  async(a,{http})=>{const r=await http.json('https://'+a.portal+'/api/views/'+a.dataset+'.json',{cacheMs:7*24*3600_000}) as any;
   return {title:r.name,rows:(r.columns||[]).map((c:any)=>({field:c.fieldName,name:c.name,type:c.dataTypeName,description:c.description||null}))};}),
 tool('records','Rows of a dataset, filtered, ordered and aggregated at the source with SoQL.',{portal,dataset:str('Dataset id.',9,/^[a-z0-9]{4}-[a-z0-9]{4}$/),where:opt(str('SoQL where.',600)),order:opt(str('SoQL order.',200)),select:opt(str('SoQL select (columns or aggregates).',600)),group:opt(str('SoQL group by.',200)),count:opt(int('How many (default 1,000, up to 50,000).',1,50000))},
  async(a,{http})=>{const want=a.count||1000;const rows:Record<string,unknown>[]=[];
   for(let off=0;rows.length<want;off+=1000){const p=new URLSearchParams({$limit:String(Math.min(1000,want-rows.length)),$offset:String(off)});if(a.where)p.set('$where',a.where);if(a.order)p.set('$order',a.order);else if(!a.group)p.set('$order',':id');if(a.select)p.set('$select',a.select);if(a.group)p.set('$group',a.group);
    const r=await http.json('https://'+a.portal+'/resource/'+a.dataset+'.json?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as Record<string,unknown>[];
    if(!Array.isArray(r)||!r.length)break;rows.push(...r.map(x=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,typeof v==='string'&&!/(zip|phone|_id$|number|code)/.test(k)&&/^-?\d+(\.\d+)?$/.test(v)?Number(v):v]))));if(r.length<1000)break;}
   return {source:a.portal+' '+a.dataset,rows};}),
]};
})();

export const opendatasoft:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const portal=str('Portal host, e.g. "data.economie.gouv.fr", "public.opendatasoft.com".',100,/^[a-z0-9.-]+$/i);
const B=(h:string)=>'https://'+h+'/api/explore/v2.1/catalog/datasets';
return {id:'opendatasoft',name:'OpenDataSoft portals',description:'Any OpenDataSoft portal (French ministries and cities, Paris, Brussels, energy networks, Swiss and Belgian cities, public.opendatasoft.com…): find datasets and their fields, query records with ODSQL.',tools:[
 tool('search','Datasets of a portal matching words.',{portal,query:opt(str('Words.',200)),count:opt(int('How many (default 20, up to 100).',1,100))},
  async(a,{http})=>{const p=new URLSearchParams({limit:String(a.count||20)});if(a.query)p.set('where','"'+a.query.replace(/"/g,'')+'"');
   const r=await http.json(B(a.portal)+'?'+p,{cacheMs:24*3600_000}) as any;
   return {total:r.total_count,rows:(r.results||[]).map((d:any)=>({id:d.dataset_id,title:d.metas?.default?.title,publisher:d.metas?.default?.publisher||null,license:d.metas?.default?.license||null,records:d.metas?.default?.records_count,modified:d.metas?.default?.modified?.slice(0,10),fields:(d.fields||[]).map((f:any)=>f.name+(f.unit?' ('+f.unit+')':''))}))};}),
 tool('records','Records of a dataset filtered, ordered and aggregated at the source (ODSQL).',{portal,dataset:str('Dataset id.',150,/^[A-Za-z0-9_@.-]+$/),where:opt(str('ODSQL where.',600)),order_by:opt(str('e.g. "population desc".',200)),select:opt(str('ODSQL select.',600)),group_by:opt(str('ODSQL group_by.',200)),count:opt(int('How many (default 1,000, up to 100,000).',1,100000))},
  async(a,{http})=>{const p=new URLSearchParams({limit:String(a.count||1000)});for(const k of ['where','order_by','select','group_by'] as const)if(a[k])p.set(k,a[k]);
   const r=await http.json(B(a.portal)+'/'+a.dataset+'/exports/json?'+p,{cacheMs:24*3600_000,timeoutMs:90_000}) as Record<string,unknown>[];
   return {source:a.portal+' '+a.dataset,rows:Array.isArray(r)?r:[]};}),
]};
})();

export const udata:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const portal=str('Portal host, e.g. "www.data.gouv.fr".',100,/^[a-z0-9.-]+$/i);
return {id:'udata',name:'udata portals (data.gouv.fr)',description:'France\'s national open data portal (data.gouv.fr, ~50,000 datasets from ministries, agencies, regions and cities) and other udata portals: search datasets, read files, query tabular resources.',tools:[
 tool('search','Datasets matching words, with resources.',{portal,query:opt(str('Words (French).',200)),count:opt(int('How many (default 20, up to 100).',1,100))},
  async(a,{http})=>{const r=await http.json('https://'+a.portal+'/api/1/datasets/?'+new URLSearchParams({q:a.query||'',page_size:String(a.count||20)}),{cacheMs:24*3600_000}) as any;
   return {total:r.total,rows:(r.data||[]).map((d:any)=>({id:d.id,slug:d.slug,title:d.title,organization:d.organization?.name||null,license:d.license,modified:d.last_modified?.slice(0,10),resources:(d.resources||[]).slice(0,12).map((x:any)=>({id:x.id,title:x.title,format:x.format,url:x.url}))}))};}),
 tool('table','Rows of a tabular resource (CSV loaded by data.gouv.fr), filtered and sorted at the source: filters as {"column__exact":"value","column__greater":"10"}.',{resource:str('Resource id.',60,/^[a-f0-9-]+$/),filters:opt(str('JSON object of tabular API filters.',1000)),sort:opt(str('"column__sort=desc" style: column name, then asc or desc, e.g. "population:desc".',100)),count:opt(int('How many (default 1,000, up to 20,000).',1,20000))},
  async(a,{http})=>{const want=a.count||1000;const rows:Record<string,unknown>[]=[];const p=new URLSearchParams({page_size:'200'});
   if(a.filters){const f=JSON.parse(a.filters);for(const [k,v] of Object.entries(f))p.set(k,String(v));}if(a.sort){const [c,d]=a.sort.split(':');p.set(c+'__sort',d||'asc');}
   for(let page=1;rows.length<want;page++){p.set('page',String(page));const r=await http.json('https://tabular-api.data.gouv.fr/api/resources/'+a.resource+'/data/?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;const d=r.data||[];rows.push(...d);if(d.length<200)break;}
   return {source:'data.gouv.fr tabular '+a.resource,rows:rows.slice(0,want)};}),
 tool('file','Rows of a linked data file (CSV, JSON, Excel, or a zip of them; up to 8 MB).',{url:str('File URL.',1000,/^https:\/\//),format:opt(str('Format hint.',20)),sheet:opt(str('Excel sheet name.',100)),entry:opt(str('File inside a zip.',200))},
  async(a,{http})=>{const d=await import('@/app/raw/dump');const r=await http.raw!(a.url,{cacheMs:24*3600_000,timeoutMs:90_000});return {source:a.url,rows:await d.tableFromBytes(r.bytes,{name:new URL(a.url).pathname+(a.format?'.'+a.format.toLowerCase():''),sheet:a.sheet,entry:a.entry})};}),
]};
})();

export const arcgisHub:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const portal=str('Hub site host, e.g. "opendata.dc.gov".',100,/^[a-z0-9.-]+$/i);
return {id:'arcgis_hub',name:'ArcGIS Hub open data sites',description:'Government open data sites on ArcGIS Hub (cities, counties, states, agencies): list a site\'s datasets from its DCAT feed and query a dataset\'s layer.',tools:[
 tool('search','Datasets of a Hub site matching words.',{portal,query:opt(str('Words.',200)),count:opt(int('How many (default 30).',1,500))},
  async(a,{http})=>{const r=await http.json('https://'+a.portal+'/api/feed/dcat-us/1.1.json',{cacheMs:7*24*3600_000,timeoutMs:90_000}) as any;const w=(a.query||'').toLowerCase();
   const rows=(r.dataset||[]).filter((d:any)=>!w||(d.title+' '+(d.keyword||[]).join(' ')+' '+d.description).toLowerCase().includes(w)).slice(0,a.count||30).map((d:any)=>({title:d.title,publisher:d.publisher?.name||null,modified:d.modified?.slice(0,10),license:d.license||null,
    itemId:(String(d.identifier||'')+' '+(d.distribution||[]).map((x:any)=>x.accessURL||'').join(' ')).match(/(?:content\/|id=|datasets\/)([a-f0-9]{32})/)?.[1]||null,
    layer:(d.distribution||[]).find((x:any)=>/FeatureServer|MapServer/.test(x.accessURL||''))?.accessURL||null,files:(d.distribution||[]).filter((x:any)=>x.downloadURL).slice(0,6).map((x:any)=>({format:x.format||x.mediaType,url:x.downloadURL}))}));
   return {rows};}),
 tool('layer','Rows of a dataset\'s layer, filtered at the source: give the layer URL, or the dataset\'s itemId from search (its first layer is read).',{url:opt(str('Layer URL ending in /FeatureServer/<n> or /MapServer/<n>.',600,/^https:\/\/.+\/(FeatureServer|MapServer)\/\d+$/)),itemId:opt(str('ArcGIS item id (32 hex).',32,/^[a-f0-9]{32}$/)),where:opt(str('SQL where (default 1=1).',600)),orderBy:opt(str('e.g. "POP2020 DESC".',200)),outFields:opt(str('Fields (default *).',600)),count:opt(int('How many (default 1,000, up to 20,000).',1,20000))},
  async(a,{http})=>{const want=a.count||1000;const rows:Record<string,unknown>[]=[];let url:string=a.url;
   if(!url&&a.itemId){const it=await http.json('https://www.arcgis.com/sharing/rest/content/items/'+a.itemId+'?f=json',{cacheMs:7*24*3600_000}) as any;if(!it?.url)throw Error('Item '+a.itemId+' has no service URL.');url=/\/\d+$/.test(it.url)?it.url:it.url.replace(/\/$/,'')+'/0';}
   if(!url)throw Error('Give url or itemId.');
   for(let off=0;rows.length<want;off+=1000){const p=new URLSearchParams({where:a.where||'1=1',outFields:a.outFields||'*',returnGeometry:'false',f:'json',resultOffset:String(off),resultRecordCount:String(Math.min(1000,want-rows.length))});if(a.orderBy)p.set('orderByFields',a.orderBy);
    const r=await http.json(url+'/query?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;if(r.error)throw Error('ArcGIS: '+r.error.message);const f=r.features||[];rows.push(...f.map((x:any)=>x.attributes));if(f.length<1000||!r.exceededTransferLimit&&f.length<Math.min(1000,want))break;}
   return {source:url,rows};}),
]};
})();

// data.europa.eu: the EU's portal harvests every member state's national portal (2 M+ datasets), searchable by country,
// in all EU languages. Data files are read with ckan.file.
export const europa:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const pick=(m:any,lang='en')=>m&&typeof m==='object'?(m[lang]||m.en||Object.values(m)[0]):m;
return {id:'europa',name:'data.europa.eu',description:'The official portal for European data: 2 M+ datasets harvested from every EU and EEA country\'s national, regional and city portals and from EU institutions, with titles in all EU languages.',tools:[
 tool('search','Datasets matching words, optionally of one country (ISO2, lower case) and format.',{query:opt(str('Words (any EU language).',200)),country:opt(str('Country code, e.g. "de", "fr", "pl".',2,/^[a-z]{2}$/)),format:opt(str('Distribution format, e.g. "CSV".',20)),language:opt(str('Language for titles (default en).',2,/^[a-z]{2}$/)),count:opt(int('How many (default 20, up to 100).',1,100))},
  async(a,{http})=>{const f:Record<string,string[]>={};if(a.country)f.country=[a.country];if(a.format)f.format=[a.format.toUpperCase()];
   const p=new URLSearchParams({q:a.query||'',limit:String(a.count||20),filter:'dataset'});if(Object.keys(f).length)p.set('facets',JSON.stringify(f));
   const r=await http.json('https://data.europa.eu/api/hub/search/search?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;const L=a.language||'en';
   return {total:r.result?.count,rows:(r.result?.results||[]).map((d:any)=>({id:d.id,title:pick(d.title,L),country:d.country?.id||null,catalog:pick(d.catalog?.title,L),publisher:d.publisher?.name||null,modified:d.modified?.slice(0,10)||null,
    files:(d.distributions||[]).slice(0,8).map((x:any)=>({format:x.format?.id||null,url:(x.download_url||x.access_url||[])[0]||null}))}))};}),
]};
})();

// Singapore's data.gov.sg (v2 catalogue; tables queryable through its CKAN-style datastore).
export const datagovsg:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'datagovsg',name:'data.gov.sg (Singapore)',description:'Singapore government open data (~5,600 datasets from the Department of Statistics, LTA, HDB, MOE and others).',tools:[
 // The API lists the catalogue 10 datasets a page and has no word search: the whole catalogue is read once a week
 // (kept on local disk) and matched locally.
 tool('search','Datasets matching words (in title, agency or description), newest first.',{query:opt(str('Words.',200)),count:opt(int('How many (default 20, up to 500).',1,500))},
  async(a,{http})=>{
   const fs=await import('node:fs');const path=await import('node:path');const os=await import('node:os');
   const dir=process.env.RAW_CACHE_DIR||(process.env.DATA_DIR?path.join(process.env.DATA_DIR,'rawcache'):path.join(os.tmpdir(),'rankwiki-raw'));const file=path.join(dir,'datagovsg-catalogue.json');
   let all:any[]=[];
   if(fs.existsSync(file)&&Date.now()-fs.statSync(file).mtimeMs<7*24*3600_000)all=JSON.parse(fs.readFileSync(file,'utf8'));
   else{const page=async(n:number)=>((await http.json('https://api-production.data.gov.sg/v2/public/api/datasets?page='+n,{cacheMs:24*3600_000,timeoutMs:60_000}) as any).data||{});
    const first=await page(1);const pages=Number(first.pages)||1;all=[...(first.datasets||[])];
    for(let n=2;n<=pages;n+=4){const got=await Promise.all([n,n+1,n+2,n+3].filter(x=>x<=pages).map(x=>page(x).catch(()=>({}))));for(const g of got)all.push(...((g as any).datasets||[]));}
    all=all.map((d:any)=>({id:d.datasetId,title:d.name,format:d.format||null,updated:d.lastUpdatedAt?.slice(0,10)||null,source:String(d.description||'').match(/Source:\s*([^\r\n]+)/)?.[1]||null,about:String(d.description||'').slice(0,600)}));
    fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(file,JSON.stringify(all));}
   const words=String(a.query||'').toLowerCase().split(/\s+/).filter(Boolean);
   const hit=all.filter(d=>{const t=(d.title+' '+(d.source||'')+' '+d.about).toLowerCase();return words.every(w=>t.includes(w));})
    .sort((x,y)=>{const tx=words.filter(w=>x.title.toLowerCase().includes(w)).length,ty=words.filter(w=>y.title.toLowerCase().includes(w)).length;return ty-tx||String(y.updated).localeCompare(String(x.updated));});
   return {total:hit.length,rows:hit.slice(0,a.count||20).map(({about,...d})=>d)};}),
 tool('rows','Rows of a dataset (datastore), filtered by column values.',{dataset:str('Dataset id (d_…).',40,/^d_[a-f0-9]+$/),filters:opt(str('JSON column → value.',800)),count:opt(int('How many (default 1,000, up to 20,000).',1,20000))},
  async(a,{http})=>{const want=a.count||1000;const rows:Record<string,unknown>[]=[];
   for(let off=0;rows.length<want;off+=1000){const p=new URLSearchParams({resource_id:a.dataset,limit:String(Math.min(1000,want-rows.length)),offset:String(off)});if(a.filters)p.set('filters',a.filters);
    const r=await http.json('https://data.gov.sg/api/action/datastore_search?'+p,{cacheMs:24*3600_000}) as any;const rec=r.result?.records||[];rows.push(...rec);if(rec.length<1000)break;}
   return {source:'data.gov.sg '+a.dataset,rows};}),
]};
})();

// Poland's dane.gov.pl (JSON:API): datasets and their resources; tabular resources expose rows.
export const danegovpl:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'danegovpl',name:'dane.gov.pl (Poland)',description:'Poland\'s national open data portal (~40,000 resources from ministries, GUS, voivodeships and cities), in Polish.',tools:[
 tool('search','Datasets matching words (Polish) with their resources.',{query:opt(str('Words.',200)),count:opt(int('How many (default 20, up to 100).',1,100))},
  async(a,{http})=>{const r=await http.json('https://api.dane.gov.pl/1.4/datasets?'+new URLSearchParams({per_page:String(a.count||20),...(a.query?{q:a.query}:{})}),{cacheMs:24*3600_000}) as any;
   return {total:r.meta?.count,rows:(r.data||[]).map((d:any)=>({id:Number(d.id),title:String(d.attributes?.title||'').replace(/<\/?mark>/g,''),institution:d.relationships?.institution?.data?.id||null,modified:d.attributes?.modified?.slice(0,10)||null,license:d.attributes?.license_name||null}))};}),
 tool('resources','A dataset\'s resources (files) with download links and whether rows can be read.',{dataset:int('Dataset id.',1,99999999)},
  async(a,{http})=>{const r=await http.json('https://api.dane.gov.pl/1.4/datasets/'+a.dataset+'/resources?per_page=100',{cacheMs:24*3600_000}) as any;
   return {rows:(r.data||[]).map((x:any)=>({id:Number(x.id),title:x.attributes?.title,format:x.attributes?.format,url:x.attributes?.download_url||x.attributes?.link,tabular:!!x.attributes?.tabular_data_schema}))};}),
 tool('rows','Rows of a tabular resource.',{resource:int('Resource id.',1,99999999),count:opt(int('How many (default 1,000, up to 10,000).',1,10000))},
  async(a,{http})=>{const want=a.count||1000;const rows:Record<string,unknown>[]=[];
   for(let page=1;rows.length<want;page++){const r=await http.json('https://api.dane.gov.pl/1.4/resources/'+a.resource+'/data?per_page=100&page='+page,{cacheMs:24*3600_000}) as any;const d=r.data||[];rows.push(...d.map((x:any)=>x.attributes||x));if(d.length<100)break;}
   return {source:'dane.gov.pl resource '+a.resource,rows};}),
]};
})();
