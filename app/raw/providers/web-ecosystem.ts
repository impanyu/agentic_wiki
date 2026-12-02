import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Software ecosystems and listening, studied 2026-12-02 (open APIs; live calls): WordPress.org plugins, Firefox
// add-ons (AMO), Homebrew analytics, Docker Hub, ListenBrainz. Helpers scoped inside each.

export const wordpress:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const ent=(t:string)=>t.replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(Number(n))).replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
return {id:'wordpress',name:'WordPress.org plugin directory',description:'The official directory of 60,000+ free WordPress plugins (and themes): active installs, downloads, ratings, versions.',tools:[
 tool('plugins','Plugins by popularity, or by search words or tag.',{search:opt(str('Words.',100)),tag:opt(str('Tag (seo, ecommerce, security…).',40,/^[a-z0-9-]+$/)),of:opt(oneOf(['plugins','themes'],'Plugins or themes (default plugins).')),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];const want=a.count||100;const kind=a.of==='themes'?'themes':'plugins';
   for(let page=1;rows.length<want&&page<=10;page++){const p=new URLSearchParams({action:'query_'+kind,'request[per_page]':'100','request[page]':String(page)});
    if(a.search)p.set('request[search]',a.search);else if(a.tag)p.set('request[tag]',a.tag);else p.set('request[browse]','popular');
    for(const f of ['description','sections','short_description','screenshots','banners','icons','versions','tags'])p.set('request[fields]['+f+']','0');p.set('request[fields][active_installs]','1');p.set('request[fields][downloaded]','1');
    const r=await http.json('https://api.wordpress.org/'+kind+'/info/1.2/?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;const list=r[kind]||[];
    for(const x of list)rows.push({name:ent(String(x.name)),slug:x.slug,activeInstalls:x.active_installs??null,downloads:x.downloaded??null,ratingPct:x.rating??null,ratings:x.num_ratings??null,version:x.version,author:typeof x.author==='object'?(x.author?.display_name||x.author?.user_nicename||null):ent(String(x.author||'').replace(/<[^>]+>/g,''))||null,added:x.added||null,updated:String(x.last_updated||'').slice(0,10)||null,requiresWp:x.requires||null});
    if(page>=Number(r.info?.pages||1))break;}
   return {source:'WordPress.org',rows:rows.slice(0,want)};}),
]};
})();

export const amo:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const en=(m:any)=>m&&typeof m==='object'?(m['en-US']||m[Object.keys(m)[0]]):m;
return {id:'amo',name:'Firefox Add-ons (AMO)',description:'Mozilla\'s add-on directory: 120,000+ Firefox extensions and themes with daily users, weekly downloads and ratings.',tools:[
 tool('addons','Add-ons ranked by daily users, rating, downloads or recent update, optionally by words or category.',{sort:oneOf(['users','rating','downloads','updated','created'],'Order.'),query:opt(str('Words.',100)),category:opt(str('Category slug (privacy-security, tabs, download-management…).',40,/^[a-z0-9-]+$/)),type:opt(oneOf(['extension','statictheme'],'Type (default extension).')),count:opt(int('How many (default 100, up to 500).',1,500))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];const want=a.count||100;
   for(let page=1;rows.length<want&&page<=10;page++){const p=new URLSearchParams({sort:a.sort,type:a.type||'extension',page_size:'50',page:String(page),lang:'en-US',app:'firefox'});if(a.query)p.set('q',a.query);if(a.category)p.set('category',a.category);
    const r=await http.json('https://addons.mozilla.org/api/v5/addons/search/?'+p,{cacheMs:24*3600_000}) as any;
    for(const x of r.results||[])rows.push({name:en(x.name),slug:x.slug,dailyUsers:x.average_daily_users,weeklyDownloads:x.weekly_downloads,rating:x.ratings?.average??null,ratings:x.ratings?.count??null,categories:(x.categories||[]).join(','),authors:(x.authors||[]).map((u:any)=>u.name).join(', '),created:String(x.created).slice(0,10),updated:String(x.last_updated).slice(0,10),recommended:(x.promoted||[]).some((p:any)=>p.category==='recommended'),url:x.url});
    if(!r.next)break;}
   return {total:undefined,source:'addons.mozilla.org',rows:rows.slice(0,want)};}),
]};
})();

export const homebrew:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'homebrew',name:'Homebrew analytics',description:'Homebrew\'s public install analytics (macOS and Linux package manager): every formula and cask ranked by installs over 30, 90 or 365 days.',tools:[
 tool('installs','Formulae or casks ranked by installs in a period.',{of:oneOf(['formula','formula-on-request','cask'],'Formulae (all installs, or only those users asked for, not pulled in as dependencies) or casks (apps).'),period:opt(oneOf(['30d','90d','365d'],'Period (default 30d).')),count:opt(int('How many (default 200, up to 30000).',1,30000))},
  async(a,{http})=>{const cat={formula:'install','formula-on-request':'install-on-request',cask:'cask-install'}[a.of as string];const per=a.period||'30d';
   const r=await http.json('https://formulae.brew.sh/api/analytics/'+cat+'/'+per+'.json',{cacheMs:24*3600_000,timeoutMs:60_000}) as any;
   return {source:'Homebrew analytics '+r.start_date+' to '+r.end_date,rows:(r.items||[]).slice(0,a.count||200).map((x:any)=>({rank:x.number,name:x.formula||x.cask,installs:Number(String(x.count).replace(/,/g,'')),sharePct:Number(x.percent),period:per}))};}),
]};
})();

export const dockerhub:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const row=(x:any)=>({name:(x.namespace||x.repo_owner||'library')+'/'+(x.name||x.repo_name),pulls:x.pull_count??null,stars:x.star_count??null,official:x.is_official??(x.namespace==='library'),description:x.description||x.short_description||null,updated:String(x.last_updated||'').slice(0,10)||null});
return {id:'dockerhub',name:'Docker Hub',description:'The largest container image registry: repositories with all-time pull counts and stars (official images and every public namespace).',tools:[
 tool('repositories','A namespace\'s repositories ranked by pulls (default: the official images, "library").',{namespace:opt(str('Namespace (user or organisation), default library.',60,/^[a-z0-9_.-]+$/)),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];const want=a.count||100;const ns=a.namespace||'library';
   for(let page=1;rows.length<want&&page<=10;page++){const r=await http.json('https://hub.docker.com/v2/repositories/'+ns+'/?'+new URLSearchParams({page_size:'100',page:String(page),ordering:'pull_count'}),{cacheMs:24*3600_000}) as any;
    for(const x of r.results||[])rows.push(row(x));if(!r.next)break;}
   rows.sort((p,q)=>Number(q.pulls)-Number(p.pulls));return {source:'Docker Hub',rows:rows.slice(0,want)};}),
 tool('search','Repositories matching words, with pulls and stars.',{query:str('Words.',100),count:opt(int('How many (default 50, up to 100).',1,100))},
  async(a,{http})=>{const r=await http.json('https://hub.docker.com/v2/search/repositories/?'+new URLSearchParams({query:a.query,page_size:String(a.count||50)}),{cacheMs:24*3600_000}) as any;
   return {total:r.count,source:'Docker Hub',rows:(r.results||[]).map(row)};}),
]};
})();

export const listenbrainz:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'listenbrainz',name:'ListenBrainz',description:'MetaBrainz\'s open listening-history service: site-wide top artists, recordings and releases by listens, with MusicBrainz ids.',tools:[
 tool('top','Site-wide top artists, recordings or release groups for a period.',{of:oneOf(['artists','recordings','release-groups'],'What.'),range:oneOf(['week','month','quarter','year','all_time','this_week','this_month','this_year'],'Period.'),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const r=await http.json('https://api.listenbrainz.org/1/stats/sitewide/'+a.of+'?'+new URLSearchParams({range:a.range,count:String(a.count||100)}),{cacheMs:24*3600_000}) as any;const p=r.payload||{};
   // Release groups can come twice (once per cover release): keep the first (largest) of each.
   const seen=new Set<string>();const list=(p.artists||p.recordings||p.release_groups||[]).filter((x:any)=>{const k=x.release_group_mbid;if(!k)return true;if(seen.has(k))return false;seen.add(k);return true;});
   return {source:'ListenBrainz '+a.range+' ('+new Date(p.from_ts*1000).toISOString().slice(0,10)+' to '+new Date(p.to_ts*1000).toISOString().slice(0,10)+')',rows:list.map((x:any,i:number)=>({rank:i+1,artist:x.artist_name,title:x.track_name||x.release_group_name||null,release:x.release_name||null,listens:x.listen_count,artistMbid:x.artist_mbid||x.artist_mbids?.[0]||null,mbid:x.recording_mbid||x.release_group_mbid||null}))};}),
]};
})();
