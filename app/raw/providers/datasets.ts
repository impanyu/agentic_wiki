import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Research and industry dataset repositories, studied 2026-12-02 (open APIs, live calls): DataCite (the DOI registry of
// datasets across Zenodo, Figshare, Dryad, Dataverse, ICPSR, Mendeley Data, agencies), Zenodo and Harvard Dataverse —
// find a dataset, list its files, read a table from one of them. Helpers are scoped inside each source.

export const datacite:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'datacite',name:'DataCite (datasets with DOIs)',description:'The registry of 20M+ datasets with a DOI, from every repository (Zenodo, Figshare, Dryad, Dataverse, ICPSR, Mendeley Data, PANGAEA, government and industry bodies): find datasets on any subject.',tools:[
 tool('search','Datasets matching words, newest or most relevant first, optionally by publisher, year or subject.',
  {query:str('Words (Elasticsearch query syntax allowed: "electric vehicle" AND sales).',300),publisher:opt(str('Publisher or repository name, e.g. "Zenodo", "European Commission".',120)),fromYear:opt(int('Published in or after this year.',1900,2100)),sort:opt(A.oneOf(['relevance','-published'],'Order (default relevance).')),count:opt(int('How many (default 25, up to 100).',1,100))},
  async(a,{http})=>{let q=a.query;if(a.publisher)q+=' AND publisher:"'+a.publisher.replace(/"/g,'')+'"';if(a.fromYear)q+=' AND publicationYear:['+a.fromYear+' TO *]';
   const p=new URLSearchParams({query:q,'resource-type-id':'dataset','page[size]':String(a.count||25)});if(a.sort==='-published')p.set('sort','-published');
   const r=await http.json('https://api.datacite.org/dois?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;
   return {total:r.meta?.total,rows:(r.data||[]).map((d:any)=>{const x=d.attributes||{};return {doi:x.doi,title:x.titles?.[0]?.title,publisher:typeof x.publisher==='string'?x.publisher:x.publisher?.name,year:x.publicationYear,
    creators:(x.creators||[]).slice(0,5).map((c:any)=>c.name).join('; '),subjects:(x.subjects||[]).slice(0,8).map((s:any)=>s.subject).join('; '),licence:x.rightsList?.[0]?.rightsIdentifier||x.rightsList?.[0]?.rights||null,
    url:x.url,repository:d.relationships?.client?.data?.id||null,description:String(x.descriptions?.[0]?.description||'').replace(/<[^>]+>/g,'').slice(0,400)};})};}),
]};
})();

export const zenodo:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const strip=(h:string)=>String(h||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
return {id:'zenodo',name:'Zenodo',description:'CERN\'s open repository (3M+ records): datasets of research groups, companies and agencies, with their files.',tools:[
 tool('search','Datasets matching words.',{query:str('Words (Elasticsearch syntax).',300),count:opt(int('How many (default 20, up to 100).',1,100)),sort:opt(A.oneOf(['bestmatch','mostrecent','mostviewed'],'Order (default bestmatch).'))},
  async(a,{http})=>{const r=await http.json('https://zenodo.org/api/records?'+new URLSearchParams({q:a.query,type:'dataset',size:String(a.count||20),sort:a.sort||'bestmatch'}),{cacheMs:24*3600_000,timeoutMs:60_000}) as any;
   return {total:r.hits?.total,rows:(r.hits?.hits||[]).map((h:any)=>({id:h.id,doi:h.doi,title:h.metadata?.title,published:h.metadata?.publication_date,creators:(h.metadata?.creators||[]).slice(0,5).map((c:any)=>c.name).join('; '),licence:h.metadata?.license?.id||null,keywords:(h.metadata?.keywords||[]).join('; '),files:(h.files||[]).length,description:strip(h.metadata?.description).slice(0,400)}))};}),
 tool('files','A record\'s files with sizes.',{record:int('Record id.',1,999999999)},
  async(a,{http})=>{const r=await http.json('https://zenodo.org/api/records/'+a.record,{cacheMs:24*3600_000}) as any;
   return {title:r.metadata?.title,licence:r.metadata?.license?.id||null,rows:(r.files||[]).map((f:any)=>({name:f.key,bytes:f.size,url:f.links?.self}))};}),
 tool('table','Rows of a CSV, TSV, JSON, Excel (.xlsx) or zipped file of a record (up to 50 MB).',{record:int('Record id.',1,999999999),file:str('File name (from files).',300),sheet:opt(str('Excel sheet name (default the first).',100))},
  async(a,{http})=>{const r=await http.json('https://zenodo.org/api/records/'+a.record,{cacheMs:24*3600_000}) as any;const f=(r.files||[]).find((x:any)=>x.key===a.file);
   if(!f)throw Error('No file '+a.file+'; files: '+(r.files||[]).map((x:any)=>x.key).join(', '));if(f.size>50*1024*1024)throw Error('The file is '+Math.round(f.size/1048576)+' MB: over 50 MB.');
   const d=await import('@/app/raw/dump');const b=await http.raw!(f.links.self,{cacheMs:7*24*3600_000,timeoutMs:120_000});
   return {source:'Zenodo record '+a.record+' · '+a.file,rows:await d.tableFromBytes(b.bytes,{name:a.file,sheet:a.sheet})};}),
]};
})();

export const dataverse:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://dataverse.harvard.edu/api';
return {id:'dataverse',name:'Harvard Dataverse',description:'The largest Dataverse repository (200,000+ datasets of universities, journals, NGOs and agencies), with tabular files readable row by row.',tools:[
 tool('search','Datasets matching words.',{query:str('Words.',300),count:opt(int('How many (default 20, up to 100).',1,100))},
  async(a,{http})=>{const r=await http.json(API+'/search?'+new URLSearchParams({q:a.query,type:'dataset',per_page:String(a.count||20)}),{cacheMs:24*3600_000,timeoutMs:60_000}) as any;
   return {total:r.data?.total_count,rows:(r.data?.items||[]).map((x:any)=>({doi:String(x.global_id||'').replace(/^doi:/,''),title:x.name,publisher:x.publisher,published:x.published_at?.slice(0,10)||null,files:x.fileCount??null,subjects:(x.subjects||[]).join('; '),description:String(x.description||'').slice(0,400)}))};}),
 tool('files','A dataset\'s files (ids for table), with sizes and whether they are tabular.',{doi:str('Dataset DOI (10.7910/DVN/…).',200,/^10\.[0-9]+\/[A-Za-z0-9._\/-]+$/)},
  async(a,{http})=>{const r=await http.json(API+'/datasets/:persistentId/?persistentId=doi:'+a.doi,{cacheMs:24*3600_000}) as any;const v=r.data?.latestVersion||{};
   return {licence:v.license?.name||null,rows:(v.files||[]).map((f:any)=>({id:f.dataFile?.id,name:f.dataFile?.filename,bytes:f.dataFile?.filesize,tabular:!!f.dataFile?.tabularData||/\.tab$/.test(f.dataFile?.filename||''),format:f.dataFile?.originalFileFormat||f.dataFile?.contentType}))};}),
 tool('table','Rows of a tabular file (up to 50 MB), in its original format when it was uploaded as CSV or Excel.',{file:int('File id (from files).',1,999999999),sheet:opt(str('Excel sheet name.',100))},
  async(a,{http})=>{const d=await import('@/app/raw/dump');const b=await http.raw!(API+'/access/datafile/'+a.file+'?format=original',{cacheMs:7*24*3600_000,timeoutMs:120_000});
   if(b.status>=400)throw Error('Dataverse answered HTTP '+b.status+' (restricted or missing file).');if(b.bytes.length>50*1024*1024)throw Error('The file is over 50 MB.');
   const cd=String(b.headers['content-disposition']||'');const name=cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i)?.[1]||'';
   return {source:'Harvard Dataverse file '+a.file,rows:await d.tableFromBytes(b.bytes,{name:decodeURIComponent(name),sheet:a.sheet})};}),
]};
})();
