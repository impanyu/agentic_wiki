import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
const ecTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// NASA EONET (studied 2026-12-03): eonet.gsfc.nasa.gov/api/v3 events?status=open|closed&category=&days=&limit= and
// categories (13: wildfires, severeStorms, volcanoes, seaLakeIce, floods, ...). Each event has dated geometry points with
// a magnitude (acres for fires, knots for storms) and sources (IRWIN, JTWC, GDACS, SIVolcano...).
export const nasaEonet:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const B='https://eonet.gsfc.nasa.gov/api/v3/';
const CATS=['drought','dustHaze','earthquakes','floods','landslides','manmade','seaLakeIce','severeStorms','snow','tempExtremes','volcanoes','waterColor','wildfires'];
const ev=(e:any)=>{const g=(e.geometry||[]) as any[];const last=g[g.length-1]||{};const mags=g.map(x=>x.magnitudeValue).filter((v:any)=>v!=null);const c=last.type==='Point'?last.coordinates:null;
 return {event:e.title,category:(e.categories||[]).map((c:any)=>c.title).join(', '),firstSeen:g[0]?.date?.slice(0,10)??null,lastSeen:last.date?.slice(0,10)??null,closed:e.closed?String(e.closed).slice(0,10):null,maxMagnitude:mags.length?Math.max(...mags):null,magnitudeUnit:g.find(x=>x.magnitudeUnit)?.magnitudeUnit??null,longitude:c?.[0]??null,latitude:c?.[1]??null,sources:(e.sources||[]).map((s:any)=>s.id).join(', '),eventId:e.id,url:(e.sources||[])[0]?.url??e.link};};
return {id:'nasa_eonet',name:'NASA EONET natural events',description:'NASA\'s Earth Observatory Natural Event Tracker: curated, continuously updated list of natural events worldwide (wildfires, severe storms and tropical cyclones, volcanic eruptions, sea and lake ice, floods, dust and haze and more) with dated locations, magnitudes and source links.',tools:[
 ecTool('events','Natural events, open now or closed in the last days, optionally one category, largest or newest first.',{category:opt(oneOf(CATS,'Category.')),status:opt(oneOf(['open','closed','all'],'Status (default open).')),days:opt(int('Only events active in the last this many days (default 60 for closed and all).',1,3650)),order:opt(oneOf(['newest','largest'],'Order (default newest).')),count:opt(int('How many (default 50, up to 1000).',1,1000))},
  async(a,{http})=>{const q=new URLSearchParams({status:a.status||'open',limit:'1000'});if(a.category)q.set('category',a.category);if(a.days||a.status&&a.status!=='open')q.set('days',String(a.days||60));
   const r=await http.json(B+'events?'+q,{cacheMs:3600_000,timeoutMs:90_000});let rows=((r.events||[]) as any[]).map(ev);rows=a.order==='largest'?rows.sort((x,z)=>(z.maxMagnitude??-1)-(x.maxMagnitude??-1)):rows.sort((x,z)=>String(z.lastSeen).localeCompare(String(x.lastSeen)));
   return {source:'NASA EONET',rows:rows.slice(0,a.count||50)};}),
 ecTool('categories','Number of open events (or events in the last days) per category.',{days:opt(int('Count events active in the last this many days instead of open ones.',1,3650))},
  async(a,{http})=>{const q=new URLSearchParams({status:a.days?'all':'open',limit:'5000'});if(a.days)q.set('days',String(a.days));const r=await http.json(B+'events?'+q,{cacheMs:3600_000,timeoutMs:90_000});const m=new Map<string,number>();for(const e of r.events||[])for(const c of e.categories||[])m.set(c.title,(m.get(c.title)||0)+1);
   return {source:'NASA EONET'+(a.days?', last '+a.days+' days':', open events'),rows:[...m.entries()].sort((x,z)=>z[1]-x[1]).map(([k,n],i)=>({rank:i+1,category:k,events:n}))};}),
]};
})();

// Library of Congress JSON API (studied 2026-12-03): www.loc.gov/{format}/?q=&fo=json&c=&sp= for formats photos, maps,
// books, manuscripts, newspapers, audio, film-and-videos, notated-music, web-archives, legislation. robots.txt
// disallows /search and asks a 5-second crawl delay, so only the format endpoints are used, 5 seconds apart.
export const locCollections:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const F=['photos','maps','books','manuscripts','newspapers','audio','film-and-videos','notated-music','web-archives','legislation'];
const one=(v:any)=>Array.isArray(v)?v[0]:v;
return {id:'loc',name:'Library of Congress digital collections',description:'The Library of Congress\'s digitized collections through its JSON API: millions of photographs, prints, maps, books, manuscripts, historic newspapers, recordings, films and sheet music, searchable by text and format, with dates, contributors, subjects and images.',tools:[
 ecTool('search','Items of one format matching text, most relevant first (or oldest or newest).',{query:str('Text (e.g. baseball, Lincoln, San Francisco earthquake).',100),format:opt(oneOf(F,'Format (default photos).')),order:opt(oneOf(['relevance','oldest','newest'],'Order (default relevance).')),count:opt(int('How many (default 25, up to 150).',1,150))},
  async(a,{http})=>{const f=a.format||'photos';const q=new URLSearchParams({q:a.query,fo:'json',c:String(a.count||25),at:'results,pagination'});if(a.order==='oldest')q.set('sb','date');if(a.order==='newest')q.set('sb','date_desc');
   const r=await http.json('https://www.loc.gov/'+f+'/?'+q,{cacheMs:24*3600_000,timeoutMs:90_000});
   return {source:'Library of Congress, '+f+' ('+(r.pagination?.of??0)+' matching items)',rows:(r.results||[]).map((x:any)=>({title:x.title,date:x.date??null,contributor:(x.contributor||[]).slice(0,3).join('; ')||null,format:(x.original_format||[]).join(', ')||null,subjects:(x.subject||[]).slice(0,6).join(', ')||null,location:(x.location||[]).slice(0,3).join(', ')||null,collection:(x.partof||[]).slice(0,2).join('; ')||null,description:one(x.description)?String(one(x.description)).slice(0,300):null,image:(x.image_url||[]).find((u:string)=>/\.jpg/.test(u))?.replace(/#.*/,'')??null,url:x.url}))};}),
]};
})();

// Internet Archive (studied 2026-12-03): archive.org/advancedsearch.php (documented scrape-free search API; item
// metadata is public, items carry their own rights). Sort by downloads, week (last-7-day views) or date.
export const internetArchive:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const FL=['identifier','title','creator','date','year','mediatype','collection','downloads','week','month','item_size','licenseurl','publicdate'];
return {id:'internet_archive',name:'Internet Archive',description:'The Internet Archive\'s item search: tens of millions of public items (texts, films and video, audio and live concerts, software, images) with title, creator, date, media type, collections, all-time downloads, views in the last week and month, licence and size.',tools:[
 ecTool('items','Items matching a search, ranked by all-time downloads, views this week or this month, or newest.',{query:opt(str('Text or Lucene query (e.g. "Grateful Dead", subject:jazz).',200)),collection:opt(str('Collection id (e.g. feature_films, prelinger, oldtimeradio, softwarelibrary_msdos_games, etree, gutenberg).',80)),mediatype:opt(oneOf(['texts','movies','audio','software','image','etree','data','collection'],'Media type.')),order:opt(oneOf(['downloads','week','month','newest'],'Order (default downloads).')),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{const parts=[a.query?'('+a.query+')':'',a.collection?'collection:('+a.collection.replace(/[^\w.-]/g,'')+')':'',a.mediatype?'mediatype:('+a.mediatype+')':'',a.mediatype==='collection'?'':'-mediatype:collection'].filter(Boolean);if(!parts.length)throw Error('Give a query, collection or media type.');
   const q=new URLSearchParams({q:parts.join(' AND '),rows:String(a.count||50),output:'json'});FL.forEach(f=>q.append('fl[]',f));q.append('sort[]',a.order==='newest'?'publicdate desc':(a.order||'downloads')+' desc');
   const r=await http.json('https://archive.org/advancedsearch.php?'+q,{cacheMs:12*3600_000,timeoutMs:60_000});const arr=(v:any)=>Array.isArray(v)?v.filter((x:any)=>!String(x).startsWith('fav-')).slice(0,8).join('; '):v??null;
   return {source:'Internet Archive advanced search ('+(r.response?.numFound??'?')+' items)',rows:(r.response?.docs||[]).map((d:any,i:number)=>({rank:i+1,title:arr(d.title),creator:arr(d.creator),date:d.date?String(d.date).slice(0,10):null,year:d.year??null,mediatype:d.mediatype,collections:arr(d.collection),downloads:d.downloads??null,viewsLastWeek:d.week??null,viewsLastMonth:d.month??null,sizeMB:d.item_size?Math.round(d.item_size/1e5)/10:null,license:d.licenseurl??null,added:d.publicdate?String(d.publicdate).slice(0,10):null,identifier:d.identifier,url:'https://archive.org/details/'+d.identifier}))};}),
]};
})();
