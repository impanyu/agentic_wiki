import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Catalogues for rankings, studied 2026-12-02 (open; live calls): refugees (UNHCR), anime and manga (AniList), stars
// (HYG), AI models (Epoch AI), breweries (Open Brewery DB), chemical elements (PubChem). Helpers scoped inside each.

export const unhcr:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const n=(v:unknown)=>v==null||v==='-'?null:Number(v);
return {id:'unhcr',name:'UNHCR Refugee Data Finder',description:'UNHCR\'s population statistics: refugees, asylum-seekers, internally displaced, stateless and returned people, by country of origin and of asylum, since 1951.',tools:[
 tool('population','Displaced populations for a year, by country of origin or of asylum.',{year:int('Year.',1951,2100),by:oneOf(['origin','asylum'],'Group by country of origin or country of asylum.'),country:opt(str('Only this country (ISO3).',3,/^[A-Z]{3}$/))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];
   for(let page=1;page<=20;page++){const p=new URLSearchParams({year:String(a.year),limit:'100',page:String(page)});
    if(a.by==='origin'){p.set('coo_all','true');if(a.country)p.set('coo',a.country);}else{p.set('coa_all','true');if(a.country)p.set('coa',a.country);}
    const r=await http.json('https://api.unhcr.org/population/v1/population/?'+p,{cacheMs:7*24*3600_000}) as any;
    for(const x of r.items||[])rows.push({year:x.year,country:a.by==='origin'?x.coo_name:x.coa_name,iso3:a.by==='origin'?x.coo_iso:x.coa_iso,refugees:n(x.refugees),asylumSeekers:n(x.asylum_seekers),returnedRefugees:n(x.returned_refugees),idps:n(x.idps),returnedIdps:n(x.returned_idps),stateless:n(x.stateless),othersOfConcern:n(x.ooc),otherInNeed:n(x.oip),hostCommunity:n(x.hst)});
    if(page>=Number(r.maxPages||1))break;}
   return {source:'UNHCR Refugee Data Finder',rows};}),
]};
})();

export const anilist:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'anilist',name:'AniList',description:'AniList\'s anime and manga database (500,000+ titles): scores, popularity, favourites, genres, studios, seasons, episodes.',tools:[
 tool('media','Anime or manga ranked by score, popularity, trending or favourites, optionally by year, season, genre or search words.',
  {type:oneOf(['ANIME','MANGA'],'Anime or manga.'),sort:oneOf(['SCORE_DESC','POPULARITY_DESC','TRENDING_DESC','FAVOURITES_DESC','START_DATE_DESC'],'Order.'),year:opt(int('Season year (anime) or start year.',1900,2100)),season:opt(oneOf(['WINTER','SPRING','SUMMER','FALL'],'Season (anime).')),genre:opt(str('Genre, e.g. "Action".',40)),search:opt(str('Title words.',100)),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{const want=a.count||50;const rows:Record<string,unknown>[]=[];
   for(let page=1;rows.length<want&&page<=10;page++){
    // GraphQL refuses declared variables that are not used: declare only the filters given.
    const vars:Record<string,[string,unknown,string]>={type:['MediaType',a.type,'type:$type'],sort:['MediaSort',a.sort,'sort:[$sort]']};
    if(a.year){if(a.type==='ANIME'&&a.season)vars.year=['Int',a.year,'seasonYear:$year'];else vars.yearLike=['String',a.year+'%','startDate_like:$yearLike'];}
    if(a.season)vars.season=['MediaSeason',a.season,'season:$season'];if(a.genre)vars.genre=['String',a.genre,'genre:$genre'];if(a.search)vars.search=['String',a.search,'search:$search'];
    const decl=['$page:Int',...Object.entries(vars).map(([k,v])=>'$'+k+':'+v[0])].join(',');const filters=Object.values(vars).map(v=>v[2]).join(',');
    const query=`query(${decl}){Page(page:$page,perPage:50){pageInfo{hasNextPage}media(${filters}){id idMal title{romaji english native} format status episodes chapters seasonYear season startDate{year month day} averageScore meanScore popularity favourites genres countryOfOrigin studios(isMain:true){nodes{name}}}}}`;
    const body={query,variables:{page,...Object.fromEntries(Object.entries(vars).map(([k,v])=>[k,v[1]]))}};
    const d=await import('@/app/raw/dump');const r=await d.postJson('https://graphql.anilist.co',body) as any;if(r.errors)throw Error('AniList: '+r.errors.map((e:any)=>e.message).join('; '));
    for(const m of r.data?.Page?.media||[])rows.push({id:m.id,malId:m.idMal,title:m.title?.english||m.title?.romaji,romaji:m.title?.romaji,native:m.title?.native,format:m.format,status:m.status,episodes:m.episodes,chapters:m.chapters,year:m.seasonYear||m.startDate?.year,season:m.season,
     averageScore:m.averageScore,meanScore:m.meanScore,popularity:m.popularity,favourites:m.favourites,genres:(m.genres||[]).join(', '),country:m.countryOfOrigin,studio:m.studios?.nodes?.[0]?.name||null});
    if(!r.data?.Page?.pageInfo?.hasNextPage)break;}
   return {source:'AniList',rows:rows.slice(0,want)};}),
]};
})();

export const hygStars:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'hyg_stars',name:'HYG star database',description:'~120,000 stars (Hipparcos, Yale Bright Star and Gliese catalogues combined): names, magnitudes, distance, spectral type, constellation, position.',tools:[
 tool('stars','Stars filtered by constellation, brightness or distance, brightest (or nearest) first.',{constellation:opt(str('Constellation abbreviation (Ori, UMa…).',3,/^[A-Za-z]{3}$/)),maxMagnitude:opt(A.num('Only stars at least this bright (apparent magnitude, e.g. 3).',-30,30)),maxDistancePc:opt(A.num('Only stars within this distance (parsecs).',0,100000)),named:opt(A.bool('Only stars with a proper name.')),order:opt(A.oneOf(['brightest','nearest'],'Order (default brightest).')),count:opt(int('How many (default 200, up to 20000).',1,20000))},
  async a=>{const d=await import('@/app/raw/dump');const path=await d.dumpFile('https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv',{maxAgeHours:30*24,maxMB:80});const rows:Record<string,unknown>[]=[];
   for await(const r of d.records(path)){if(r.id==='0')continue;// the Sun
    const mag=d.num(r.mag),dist=d.num(r.dist);if(a.constellation&&String(r.con||'').toLowerCase()!==a.constellation.toLowerCase())continue;if(a.maxMagnitude!=null&&(mag==null||mag>a.maxMagnitude))continue;
    if(a.maxDistancePc!=null&&(dist==null||dist>=100000||dist>a.maxDistancePc))continue;if(a.named&&!r.proper)continue;
    rows.push({id:r.id,name:r.proper||null,bayer:r.bayer?r.bayer+' '+r.con:null,hip:r.hip,hd:r.hd,gliese:r.gl,constellation:r.con,magnitude:mag,absMagnitude:d.num(r.absmag),distancePc:dist!=null&&dist<100000?dist:null,distanceLy:dist!=null&&dist<100000?Math.round(dist*3.26156*100)/100:null,spectralType:r.spect,colorIndex:d.num(r.ci),ra:d.num(r.ra),dec:d.num(r.dec)});}
   rows.sort(a.order==='nearest'?(x,y)=>Number(x.distancePc??1e9)-Number(y.distancePc??1e9):(x,y)=>Number(x.magnitude??99)-Number(y.magnitude??99));
   return {source:'HYG Database v4.1',rows:rows.slice(0,a.count||200)};}),
]};
})();

export const epochAi:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'epoch_ai',name:'Epoch AI models database',description:'Epoch AI\'s database of AI models (3,000+; 900+ notable): organization, country, date, domain, parameters, training compute (FLOP), dataset size, hardware, training cost, open weights.',tools:[
 tool('models','AI models filtered by organization, domain, country or year, ordered by training compute, parameters or date.',{set:oneOf(['notable','all'],'Notable models (curated) or all models.'),organization:opt(str('Organization contains, e.g. "OpenAI".',100)),domain:opt(str('Domain contains, e.g. "Language", "Vision".',60)),country:opt(str('Country of organization contains.',60)),fromYear:opt(int('Published in or after.',1950,2100)),order:opt(oneOf(['compute','parameters','date'],'Order, largest/newest first (default compute).')),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async a=>{const d=await import('@/app/raw/dump');const path=await d.dumpFile('https://epoch.ai/data/'+(a.set==='all'?'all_ai_models':'notable_ai_models')+'.csv',{maxAgeHours:24,maxMB:40});const rows:Record<string,unknown>[]=[];
   const has=(v:unknown,w?:string)=>!w||String(v||'').toLowerCase().includes(w.toLowerCase());
   for await(const r of d.records(path)){if(!has(r.Organization,a.organization)||!has(r.Domain,a.domain)||!has(r['Country (of organization)'],a.country))continue;const date=String(r['Publication date']||'');if(a.fromYear&&Number(date.slice(0,4))<a.fromYear)continue;
    rows.push({model:r.Model,organization:r.Organization,country:r['Country (of organization)'],date:date||null,domain:r.Domain,task:r.Task,parameters:d.num(r.Parameters),trainingComputeFlop:d.num(r['Training compute (FLOP)']),datasetSize:d.num(r['Training dataset size (total)']),hardware:r['Training hardware'],hardwareQuantity:d.num(r['Hardware quantity']),trainingCostUsd2023:d.num(r['Training compute cost (2023 USD)']),accessibility:r['Model accessibility'],frontier:r['Frontier model']==='True'||r['Frontier model']==='TRUE'||null,confidence:r.Confidence,link:r.Link});}
   const key=a.order==='parameters'?'parameters':a.order==='date'?'date':'trainingComputeFlop';
   rows.sort((x,y)=>key==='date'?String(y.date||'').localeCompare(String(x.date||'')):Number(y[key]??-1)-Number(x[key]??-1));
   return {source:'Epoch AI, '+(a.set==='all'?'AI Models':'Notable AI Models')+' (epoch.ai/data)',rows:rows.slice(0,a.count||100)};}),
]};
})();

export const openbrewerydb:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'openbrewerydb',name:'Open Brewery DB',description:'A community database of ~9,000 breweries, brewpubs and cideries (mostly US, also IE, GB, AU and others): type, address, location, website.',tools:[
 tool('breweries','Breweries by country, state, city or type.',{country:opt(str('Country name in snake_case, e.g. "united_states", "ireland".',60,/^[a-z_]+$/)),state:opt(str('State or province.',60)),city:opt(str('City.',60)),type:opt(str('micro, nano, regional, brewpub, large, planning, bar, contract, proprietor, closed.',20,/^[a-z]+$/)),count:opt(int('How many (default 200, up to 2000).',1,2000))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];const want=a.count||200;
   for(let page=1;rows.length<want&&page<=10;page++){const p=new URLSearchParams({per_page:'200',page:String(page)});if(a.country)p.set('by_country',a.country);if(a.state)p.set('by_state',a.state);if(a.city)p.set('by_city',a.city);if(a.type)p.set('by_type',a.type);
    const r=await http.json('https://api.openbrewerydb.org/v1/breweries?'+p,{cacheMs:7*24*3600_000}) as any[];
    for(const b of r||[])rows.push({id:b.id,name:b.name,type:b.brewery_type,city:b.city,state:b.state_province,country:b.country,lat:b.latitude!=null?Number(b.latitude):null,lon:b.longitude!=null?Number(b.longitude):null,website:b.website_url});if((r||[]).length<200)break;}
   return {source:'Open Brewery DB',rows:rows.slice(0,want)};}),
]};
})();
