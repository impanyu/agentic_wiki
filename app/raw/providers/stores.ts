import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): software registries with public, documented, keyless APIs.
// Open VSX (Eclipse Foundation; open-vsx.org/api/-/search), Flathub (flathub.org/api/v2: collection/popular|trending,
// stats/{app}), JetBrains Marketplace (plugins.jetbrains.com/api/searchPlugins). The Visual Studio Marketplace is not
// used: its gallery API is undocumented and its terms restrict automated access.

const swTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const openVsx:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://open-vsx.org/api/';
const SORT:Record<string,string>={downloads:'downloadCount',rating:'averageRating',updated:'timestamp',relevance:'relevance'};
return {id:'open_vsx',name:'Open VSX Registry',description:'The Eclipse Foundation\'s open registry of VS Code-compatible editor extensions (used by VSCodium, Cursor, Windsurf, Gitpod, Theia and others): about 24,000 extensions with total downloads, average rating and review counts.',tools:[
 swTool('extensions','Extensions ranked by downloads or rating, optionally matching text or a category.',{query:opt(str('Text to search (e.g. python, theme, copilot).',80)),category:opt(str('Category (e.g. Programming Languages, Themes, Linters, Debuggers, AI, Snippets).',40)),by:opt(oneOf(Object.keys(SORT),'Order (default downloads).')),count:opt(int('How many (default 50, up to 200).',1,200))},
  async(a,{http})=>{const n=a.count||50;const out:any[]=[];for(let off=0;off<n;off+=100){const q=new URLSearchParams({sortBy:SORT[a.by||'downloads'],sortOrder:'desc',size:String(Math.min(100,n-off)),offset:String(off),includeAllVersions:'false'});if(a.query)q.set('query',a.query);if(a.category)q.set('category',a.category);
    const r=await http.json(B+'-/search?'+q,{cacheMs:12*3600_000,timeoutMs:60_000});out.push(...(r.extensions||[]));if((r.extensions||[]).length<Math.min(100,n-off))break;}
   return {source:'Open VSX Registry',rows:out.slice(0,n).map((x:any,i:number)=>({rank:i+1,extension:x.displayName||x.name,id:x.namespace+'.'+x.name,publisher:x.namespace,downloads:x.downloadCount??null,averageRating:x.averageRating??null,reviews:x.reviewCount??null,verified:x.verified??null,version:x.version,updated:x.timestamp?String(x.timestamp).slice(0,10):null,url:'https://open-vsx.org/extension/'+x.namespace+'/'+x.name}))};}),
 swTool('extension','One extension\'s details.',{id:str('Extension id publisher.name (e.g. redhat.java).',120)},
  async(a,{http})=>{const [ns,...rest]=a.id.split('.');const x=await http.json(B+encodeURIComponent(ns)+'/'+encodeURIComponent(rest.join('.')),{cacheMs:12*3600_000,timeoutMs:60_000});
   return {source:'Open VSX Registry',rows:[{extension:x.displayName||x.name,id:x.namespace+'.'+x.name,publisher:x.namespace,description:x.description,downloads:x.downloadCount,averageRating:x.averageRating??null,reviews:x.reviewCount,version:x.version,license:x.license??null,categories:(x.categories||[]).join(', '),repository:x.repository??null,published:x.timestamp?String(x.timestamp).slice(0,10):null,verified:x.verified??null}]};}),
]};
})();

export const flathub:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://flathub.org/api/v2/';
return {id:'flathub',name:'Flathub (Linux app store)',description:'Flathub, the main app store for Linux desktop applications packaged as Flatpaks: about 3,400 apps with installs in the last month, trending score, favourites, licence and verification, plus total and daily install statistics per app.',tools:[
 swTool('apps','Apps ranked by installs in the last month (popular) or by trending score.',{collection:opt(oneOf(['popular','trending'],'Ranking (default popular).')),category:opt(str('Only this main category (e.g. game, development, graphics, audiovideo, office, network, utility).',30)),query:opt(str('Text in name or summary.',60)),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{const c=a.collection||'popular';const filt=!!(a.category||a.query);const want=filt?1000:(a.count||50);const out:any[]=[];
   for(let p=1;out.length<want&&p<=10;p++){const r=await http.json(B+'collection/'+c+'?page='+p+'&per_page=100',{cacheMs:12*3600_000,timeoutMs:60_000});out.push(...(r.hits||[]));if(p>=(r.totalPages||1))break;}
   let r=out;if(a.category){const t=a.category.toLowerCase();r=r.filter(x=>String(x.main_categories||'').toLowerCase()===t);}if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>(x.name+' '+x.summary).toLowerCase().includes(t));}
   return {source:'Flathub '+c+' apps',rows:r.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,app:x.name,appId:x.app_id,summary:x.summary,developer:x.developer_name??null,category:x.main_categories??null,installsLastMonth:x.installs_last_month??null,favorites:x.favorites_count??null,trending:x.trending!=null?Math.round(x.trending*100)/100:null,freeLicense:x.is_free_license??null,license:x.project_license??null,verified:x.verification_verified??null,added:x.added_at?new Date(x.added_at*1000).toISOString().slice(0,10):null,url:'https://flathub.org/apps/'+x.app_id}))};}),
 swTool('app_stats','One app\'s total installs and installs per day.',{appId:str('Flathub app id (e.g. org.mozilla.firefox).',120),monthly:opt(A.bool('Monthly totals instead of daily.'))},
  async(a,{http})=>{const r=await http.json(B+'stats/'+encodeURIComponent(a.appId),{cacheMs:12*3600_000,timeoutMs:60_000});const d=Object.entries(r.installs_per_day||{}).sort((x,z)=>x[0].localeCompare(z[0])) as [string,number][];
   if(a.monthly){const m=new Map<string,number>();for(const [k,v] of d)m.set(k.slice(0,7),(m.get(k.slice(0,7))||0)+v);return {source:'Flathub stats, '+a.appId+' ('+r.installs_total+' installs in total)',rows:[...m.entries()].map(([k,v])=>({month:k,installs:v}))};}
   return {source:'Flathub stats, '+a.appId+' ('+r.installs_total+' installs in total)',rows:d.map(([k,v])=>({date:k,installs:v}))};}),
]};
})();

export const jetbrainsPlugins:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://plugins.jetbrains.com/api/searchPlugins';
const ORD:Record<string,string>={downloads:'downloads',rating:'rating',updated:'update date',published:'publish date',relevance:''};
return {id:'jetbrains_plugins',name:'JetBrains Marketplace plugins',description:'Plugins for JetBrains IDEs (IntelliJ IDEA, PyCharm, WebStorm, Rider and others) on the JetBrains Marketplace: about 10,000 searchable plugins with downloads, rating, pricing model, vendor and tags.',tools:[
 swTool('plugins','Plugins ranked by downloads, rating or recency, optionally matching text, a tag or an IDE.',{query:opt(str('Text to search.',80)),tag:opt(str('Tag (e.g. AI, Theme, Code Tools, Languages, Framework).',40)),product:opt(str('IDE product code (e.g. IDEA, PYCHARM, WEBSTORM, GOLAND, RIDER, CLION, PHPSTORM, ANDROID_STUDIO).',30)),pricing:opt(oneOf(['free','paid','freemium'],'Pricing model.')),by:opt(oneOf(Object.keys(ORD),'Order (default downloads).')),count:opt(int('How many (default 48, up to 480; fetched 24 at a time).',1,480))},
  async(a,{http})=>{const n=a.count||48;const out:any[]=[];for(let off=0;off<n;off+=24){const q=new URLSearchParams({max:String(Math.min(24,n-off)),offset:String(off)});const o=ORD[a.by||'downloads'];if(o)q.set('orderBy',o);if(a.query)q.set('search',a.query);if(a.tag)q.set('tags',a.tag);if(a.product)q.set('products',a.product.toUpperCase());if(a.pricing)q.set('pricingModels',a.pricing.toUpperCase());
    const r=await http.json(B+'?'+q,{cacheMs:12*3600_000,timeoutMs:60_000});out.push(...(r.plugins||[]));if((r.plugins||[]).length<Math.min(24,n-off))break;}
   return {source:'JetBrains Marketplace',rows:out.slice(0,n).map((x:any,i:number)=>({rank:i+1,plugin:x.name,pluginId:x.id,xmlId:x.xmlId,vendor:x.vendor?.name??null,vendorVerified:x.vendor?.isVerified??null,downloads:x.downloads??null,rating:x.rating??null,pricing:x.pricingModel??null,tags:(x.tags||[]).join(', '),summary:x.preview??null,url:'https://plugins.jetbrains.com'+x.link}))};}),
]};
})();
