import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Introduced and invasive species. Specs: app/raw/sources/invasive-species.ts.

const grTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// GRIIS, the Global Register of Introduced and Invasive Species (studied 2026-12-03): about 380 checklists published
// by the IUCN SSC Invasive Species Specialist Group (ISSG) on GBIF, CC BY 4.0 — one per country, plus islands,
// overseas territories and protected areas. Read through api.gbif.org/v1: /dataset/search?publishingOrg=<ISSG> lists
// them; /species/search?datasetKey=…&origin=SOURCE counts and lists the taxa each one registers (facet=habitat gives
// terrestrial, freshwater and marine counts); /species/match and /species/<key>/related find every checklist that
// lists a species. robots.txt on api.gbif.org disallows only /v1/image/unsafe. The invasive flag of the GRIIS
// species-profile extension is not exposed by the GBIF API, so counts are of introduced taxa (invasive or not).
export const griis:ProviderDef=(()=>{
const {str,int,opt,oneOf,bool}=A;
const G='https://api.gbif.org/v1/';
const ISSG='cdef28b1-db4e-4c58-aa71-3c5238c2d0b5';
type D={key:string;area:string;kind:'country'|'part'|'protected_area';title:string;modified:string|null};
const clean=(t:string)=>{const m=/(?:Species|Specie)\s*[-–]\s*(.+)$/.exec(t);return (m?m[1]:t).replace(/\s*\(ver\.[^)]*\)\s*$/,'').trim();};
const lists=async(http:any):Promise<D[]>=>{const j=await http.json(G+'dataset/search?publishingOrg='+ISSG+'&type=CHECKLIST&limit=1000',{cacheMs:7*24*3600_000,timeoutMs:90_000});
 const r=(j.results||[]).filter((x:any)=>/register|griis/i.test(x.title)).map((x:any)=>{const area=clean(x.title);const kind=/^Protected Areas/i.test(x.title)?'protected_area':/,/.test(area)?'part':'country';return {key:x.key,area,kind,title:x.title,modified:x.modified?String(x.modified).slice(0,10):null};});
 if(r.length<250)throw Error('GBIF returned only '+r.length+' GRIIS checklists.');return r;};
type C={taxa:number;terrestrial:number;freshwater:number;marine:number};
const counts=async(http:any,key:string):Promise<C>=>{const j=await http.json(G+'species/search?datasetKey='+key+'&origin=SOURCE&limit=0&facet=habitat',{cacheMs:7*24*3600_000,timeoutMs:60_000});
 const h:Record<string,number>={};for(const f of j.facets||[])for(const c of f.counts||[])h[c.name]=c.count;return {taxa:j.count||0,terrestrial:h.TERRESTRIAL||0,freshwater:h.FRESHWATER||0,marine:h.MARINE||0};};
const memo=new Map<string,{at:number;rows:any[]}>();
const ranked=async(http:any,kinds:string[])=>{const k=kinds.join(',');const m=memo.get(k);if(m&&Date.now()-m.at<24*3600_000)return m.rows;const l=(await lists(http)).filter(d=>kinds.includes(d.kind));const out:any[]=[];
 for(let i=0;i<l.length;i+=4)await Promise.all(l.slice(i,i+4).map(async d=>{const c=await counts(http,d.key);out.push({area:d.area,kind:d.kind,introducedTaxa:c.taxa,terrestrial:c.terrestrial,freshwater:c.freshwater,marine:c.marine,checklistUpdated:d.modified,datasetKey:d.key,url:'https://www.gbif.org/dataset/'+d.key});}));
 memo.set(k,{at:Date.now(),rows:out});return out;};
const findList=async(http:any,name:string)=>{const l=await lists(http);const t=name.trim().toLowerCase();const d=l.find(x=>x.area.toLowerCase()===t&&x.kind==='country')||l.find(x=>x.area.toLowerCase()===t)||l.find(x=>x.area.toLowerCase().startsWith(t))||l.find(x=>x.area.toLowerCase().includes(t));if(!d)throw Error('No GRIIS checklist for "'+name+'".');return d;};
return {id:'griis',name:'GRIIS (Global Register of Introduced and Invasive Species)',description:'The IUCN Invasive Species Specialist Group\'s Global Register of Introduced and Invasive Species: verified checklists of introduced (alien) plants, animals, fungi and microbes for about 200 countries plus islands, overseas territories and protected areas, published on GBIF. Countries ranked by registered introduced taxa (terrestrial, freshwater, marine), each country\'s checklist, and every country where a given species is registered as introduced.',tools:[
 grTool('countries','Countries (or territories and protected areas) ranked by introduced taxa registered in GRIIS.',{kind:opt(oneOf(['country','part','protected_area','all'],'Checklists: whole countries (default), islands and territories, protected areas, or all.')),order:opt(oneOf(['taxa','terrestrial','freshwater','marine'],'Rank by (default all taxa).')),count:opt(int('How many (default 50).',1,400))},
  async(a,{http})=>{const kinds=a.kind==='all'?['country','part','protected_area']:[a.kind||'country'];const o=a.order==='terrestrial'||a.order==='freshwater'||a.order==='marine'?a.order:'introducedTaxa';
   const r=[...await ranked(http,kinds)].sort((p,q)=>q[o]-p[o]);return {source:'GRIIS checklists on GBIF (IUCN SSC ISSG), taxa registered as introduced',rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 grTool('checklist','The introduced taxa registered for one country, island, territory or protected area.',{area:str('Area name (e.g. New Zealand, Cuba, Hawaii, Galápagos).',100),kingdom:opt(oneOf(['Plantae','Animalia','Fungi','Chromista','Bacteria','Viruses','Protozoa'],'Only one kingdom.')),habitat:opt(oneOf(['terrestrial','freshwater','marine'],'Only one habitat.')),count:opt(int('How many (default 200).',1,5000))},
  async(a,{http})=>{const d=await findList(http,a.area);const want=a.count||200;const out:any[]=[];
   for(let off=0;out.length<want&&off<10000;off+=1000){const q='species/search?datasetKey='+d.key+'&origin=SOURCE&limit=1000&offset='+off+(a.habitat?'&habitat='+a.habitat.toUpperCase():'');const j=await http.json(G+q,{cacheMs:7*24*3600_000,timeoutMs:90_000});
    for(const t of j.results||[]){if(a.kingdom&&t.kingdom!==a.kingdom)continue;out.push({taxon:t.canonicalName||t.scientificName,scientificName:t.scientificName,rank:t.rank,kingdom:t.kingdom||null,phylum:t.phylum||null,class:t.class||null,family:t.family||null,habitats:(t.habitats||[]).map((h:string)=>h.toLowerCase()).join(', ')||null,status:t.taxonomicStatus,gbifBackboneKey:t.nubKey??null});}
    if(j.endOfRecords||!(j.results||[]).length)break;}
   out.sort((p,q)=>String(p.kingdom).localeCompare(String(q.kingdom))||String(p.taxon).localeCompare(String(q.taxon)));
   return {source:'GRIIS checklist '+d.area+' (GBIF dataset '+d.key+', updated '+d.modified+')',rows:out.slice(0,want)};}),
 grTool('species','Every GRIIS checklist (country, island, territory, protected area) where one species is registered as introduced.',{species:str('Scientific name (e.g. Rattus rattus, Lantana camara, Pterois volitans).',100),kind:opt(oneOf(['country','part','protected_area','all'],'Checklists to include (default all).'))},
  async(a,{http})=>{const mt=await http.json(G+'species/match?name='+encodeURIComponent(a.species),{cacheMs:7*24*3600_000,timeoutMs:30_000});const key=mt.usageKey;if(!key||mt.matchType==='NONE')throw Error('GBIF cannot match "'+a.species+'".');
   const by=new Map((await lists(http)).map(d=>[d.key,d]));const seen=new Map<string,any>();
   for(let off=0;off<20000;off+=1000){const j=await http.json(G+'species/'+(mt.acceptedUsageKey||key)+'/related?limit=1000&offset='+off,{cacheMs:7*24*3600_000,timeoutMs:90_000});
    for(const u of j.results||[]){const d=by.get(u.datasetKey);if(!d||seen.has(d.key))continue;if(a.kind&&a.kind!=='all'&&d.kind!==a.kind)continue;seen.set(d.key,{area:d.area,kind:d.kind,nameUsed:u.scientificName,habitats:(u.habitats||[]).map((h:string)=>h.toLowerCase()).join(', ')||null,datasetKey:d.key});}
    if(j.endOfRecords||!(j.results||[]).length)break;}
   const rows=[...seen.values()].sort((p,q)=>p.kind.localeCompare(q.kind)||p.area.localeCompare(q.area));
   return {source:'GRIIS checklists listing '+mt.scientificName+' (GBIF backbone '+(mt.acceptedUsageKey||key)+'): '+rows.filter(r=>r.kind==='country').length+' countries',rows};}),
]};
})();
