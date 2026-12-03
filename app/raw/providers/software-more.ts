import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): F-Droid (f-droid.org/repo/index-v2.json, the official repository index, about
// 76 MB, about 5,100 free and open-source Android apps) and Can I use (github.com/Fyrd/caniuse fulldata-json, CC BY 4.0,
// browser feature support tables and browser version usage shares from StatCounter).

const smTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const fdroid:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://f-droid.org/repo/index-v2.json';
type App={id:string;name:string;summary:string;categories:string[];license:string;added:string|null;updated:string|null;author:string|null;website:string|null;source:string|null;version:string|null;minSdk:number|null;targetSdk:number|null;permissions:number;antiFeatures:string[];donate:boolean};
let memo:{at:number;rows:App[]}|null=null;
const en=(o:any)=>o?(o['en-US']??o['en']??Object.values(o)[0]??''):'';
const day=(ms:any)=>ms?new Date(Number(ms)).toISOString().slice(0,10):null;
const load=async():Promise<App[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;
 const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const path=await d.dumpFile(URL,{maxAgeHours:24,maxMB:400,key:'fdroid-index-v2.json'});
 const g=JSON.parse(await readFile(path,'utf8'));const rows:App[]=[];
 for(const [id,p] of Object.entries<any>(g.packages||{})){const m=p.metadata||{};const vs=Object.values<any>(p.versions||{}).sort((x,z)=>(z.manifest?.versionCode||0)-(x.manifest?.versionCode||0));const v=vs[0]||{};const mf=v.manifest||{};
  rows.push({id,name:String(en(m.name)||id),summary:String(en(m.summary)||''),categories:m.categories||[],license:m.license||'',added:day(m.added),updated:day(m.lastUpdated),author:m.authorName??null,website:m.webSite??null,source:m.sourceCode??null,version:mf.versionName??null,minSdk:mf.usesSdk?.minSdkVersion??null,targetSdk:mf.usesSdk?.targetSdkVersion??null,permissions:(mf.usesPermission||[]).length,antiFeatures:Object.keys(v.antiFeatures||{}),donate:!!(m.donate||[]).length});}
 if(rows.length<3000)throw Error('F-Droid index parsed to only '+rows.length+' apps.');memo={at:Date.now(),rows};return rows;};
const out=(x:App,i:number)=>({rank:i+1,app:x.name,appId:x.id,summary:x.summary,categories:x.categories.join(', '),license:x.license,author:x.author,added:x.added,lastUpdated:x.updated,version:x.version,minAndroidSdk:x.minSdk,targetSdk:x.targetSdk,permissions:x.permissions,antiFeatures:x.antiFeatures.join(', ')||null,acceptsDonations:x.donate?'yes':'no',sourceCode:x.source,website:x.website,url:'https://f-droid.org/packages/'+x.id+'/'});
return {id:'fdroid',name:'F-Droid (Android open-source app store)',description:'F-Droid, the catalogue of free and open-source Android apps built from source: about 5,100 apps with category, licence, author, date added, last update, current version, target Android version, permission count and anti-features (tracking, ads, non-free network services). F-Droid publishes no download counts.',tools:[
 smTool('apps','Apps listed newest, most recently updated, or by fewest permissions, optionally by category, licence or text.',{order:opt(oneOf(['updated','added','permissions','name'],'Order: last update (default), date added, fewest permissions, or name.')),category:opt(str('Category (e.g. Internet, Multimedia, Navigation, Security, Games, Science & Education, System, Writing).',40)),license:opt(str('Licence identifier text (e.g. GPL-3.0, Apache-2.0, MIT).',40)),query:opt(str('Text in name, summary or id.',60)),noAntiFeatures:opt(A.bool('Only apps without anti-features.')),count:opt(int('How many (default 50, up to 1000).',1,1000))},
  async(a)=>{let r=await load();if(a.category){const t=a.category.toLowerCase();r=r.filter(x=>x.categories.some(c=>c.toLowerCase()===t));}if(a.license){const t=a.license.toLowerCase();r=r.filter(x=>x.license.toLowerCase().includes(t));}
   if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>(x.name+' '+x.summary+' '+x.id).toLowerCase().includes(t));}if(a.noAntiFeatures)r=r.filter(x=>!x.antiFeatures.length);
   const o=a.order||'updated';r=[...r].sort((x,z)=>o==='name'?x.name.localeCompare(z.name):o==='permissions'?x.permissions-z.permissions:String((o==='added'?z.added:z.updated)||'').localeCompare(String((o==='added'?x.added:x.updated)||'')));
   return {source:'F-Droid repository index',rows:r.slice(0,a.count||50).map(out)};}),
 smTool('categories','Categories ranked by number of apps, with apps updated in the last year.',{},
  async()=>{const r=await load();const yr=new Date(Date.now()-365*86400_000).toISOString().slice(0,10);const m=new Map<string,{n:number;fresh:number}>();for(const x of r)for(const c of x.categories){const o=m.get(c)||{n:0,fresh:0};o.n++;if((x.updated||'')>=yr)o.fresh++;m.set(c,o);}
   return {source:'F-Droid repository index ('+r.length+' apps)',rows:[...m.entries()].sort((x,z)=>z[1].n-x[1].n).map(([c,o],i)=>({rank:i+1,category:c,apps:o.n,updatedLastYear:o.fresh}))};}),
 smTool('licenses','Licences ranked by number of apps.',{},
  async()=>{const r=await load();const m=new Map<string,number>();for(const x of r)m.set(x.license||'(none)',(m.get(x.license||'(none)')||0)+1);
   return {source:'F-Droid repository index ('+r.length+' apps)',rows:[...m.entries()].sort((x,z)=>z[1]-x[1]).map(([l,n],i)=>({rank:i+1,license:l,apps:n,sharePercent:Math.round(1000*n/r.length)/10}))};}),
 smTool('app','One app\'s details.',{appId:str('Package id (e.g. org.fdroid.fdroid, org.mozilla.fennec_fdroid).',120)},
  async(a)=>{const x=(await load()).find(z=>z.id===a.appId.trim());if(!x)throw Error('No F-Droid app with id '+a.appId);return {source:'F-Droid repository index',rows:[out(x,0)]};}),
]};
})();

export const caniuse:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://raw.githubusercontent.com/Fyrd/caniuse/main/fulldata-json/data-2.0.json';
const load=async(http:any)=>{const g=await http.json(URL,{cacheMs:24*3600_000,timeoutMs:120_000});if(!g?.agents||!g?.data)throw Error('Can I use data file not as expected.');return g;};
const r2=(v:number)=>Math.round(v*100)/100;
// First version of the unbroken run of full support that reaches the current version (null if the current version lacks it).
const firstFull=(g:any,b:string,stats:any)=>{const ag=g.agents[b];let start:any=null;for(const v of ag?.version_list||[]){const s=String(stats?.[b]?.[v.version]||'');if(s.startsWith('y')){if(!start)start=v;}else start=null;if(v.version===ag.current_version)break;}
 return start?{version:start.version,date:start.release_date?new Date(start.release_date*1000).toISOString().slice(0,10):null}:null;};
const MAIN=['chrome','edge','firefox','safari','ios_saf','and_chr','samsung','opera'];
return {id:'caniuse',name:'Can I use (browser support and usage)',description:'Can I use, the reference tables of which web platform features (CSS, HTML, JavaScript APIs, SVG, security) each browser version supports, with the share of global web users whose browser supports each feature, plus the global usage share of every browser and browser version (from StatCounter).',tools:[
 smTool('browsers','Browsers ranked by global usage share (all versions summed), with the current version.',{},
  async(a,{http})=>{const g=await load(http);const rows=Object.entries<any>(g.agents).map(([k,x])=>({key:k,browser:x.browser,type:x.type,usage:Object.values<number>(x.usage_global||{}).reduce((s,v)=>s+(v||0),0),current:x.current_version}));
   return {source:'Can I use, browser usage (StatCounter), data of '+new Date(g.updated*1000).toISOString().slice(0,10),rows:rows.sort((x,z)=>z.usage-x.usage).map((x,i)=>({rank:i+1,browser:x.browser,key:x.key,platform:x.type,globalUsagePercent:r2(x.usage),currentVersion:x.current}))};}),
 smTool('versions','Browser versions ranked by global usage share.',{browser:opt(str('Only this browser key (e.g. chrome, safari, ios_saf, firefox, and_chr).',20)),count:opt(int('How many (default 30).',1,500))},
  async(a,{http})=>{const g=await load(http);const rows:any[]=[];for(const [k,x] of Object.entries<any>(g.agents)){if(a.browser&&k!==a.browser.toLowerCase())continue;for(const v of x.version_list||[]){const u=x.usage_global?.[v.version]||0;if(u>0)rows.push({browser:x.browser,key:k,version:v.version,released:v.release_date?new Date(v.release_date*1000).toISOString().slice(0,10):null,globalUsagePercent:r2(u)});}}
   return {source:'Can I use, browser usage (StatCounter)',rows:rows.sort((x,z)=>z.globalUsagePercent-x.globalUsagePercent).slice(0,a.count||30).map((x,i)=>({rank:i+1,...x}))};}),
 smTool('features','Web features ranked by the share of global users whose browser supports them (or least supported first).',{category:opt(oneOf(['CSS','HTML5','JS','JS API','Other','Security','SVG'],'Category.')),query:opt(str('Text in the feature title or keywords.',60)),order:opt(oneOf(['most','least'],'Most supported (default) or least supported first.')),count:opt(int('How many (default 50, up to 600).',1,600))},
  async(a,{http})=>{const g=await load(http);let r=Object.entries<any>(g.data).map(([k,f])=>({key:k,f}));
   if(a.category)r=r.filter(x=>(x.f.categories||[]).some((c:string)=>c===a.category||(g.cats[a.category]||[]).includes(c)));if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>(x.f.title+' '+(x.f.keywords||'')+' '+x.key).toLowerCase().includes(t));}
   const sup=(f:any)=>(f.usage_perc_y||0)+(f.usage_perc_a||0);r=[...r].sort((x,z)=>a.order==='least'?sup(x.f)-sup(z.f):sup(z.f)-sup(x.f));
   return {source:'Can I use',rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,feature:x.f.title,key:x.key,categories:(x.f.categories||[]).join(', '),status:g.statuses[x.f.status]||x.f.status,fullSupportPercent:r2(x.f.usage_perc_y||0),partialSupportPercent:r2(x.f.usage_perc_a||0),chromeSince:firstFull(g,'chrome',x.f.stats)?.version??null,firefoxSince:firstFull(g,'firefox',x.f.stats)?.version??null,safariSince:firstFull(g,'safari',x.f.stats)?.version??null,url:'https://caniuse.com/'+x.key}))};}),
 smTool('feature','One feature\'s support: the first browser version with full support in each main browser, and when it shipped.',{key:str('Feature key or title text (e.g. css-grid, webgpu, view-transitions, :has).',60)},
  async(a,{http})=>{const g=await load(http);const t=a.key.toLowerCase();const k=g.data[t]?t:Object.keys(g.data).find(k=>g.data[k].title.toLowerCase()===t)||Object.keys(g.data).find(k=>g.data[k].title.toLowerCase().includes(t)||k.includes(t));if(!k)throw Error('No Can I use feature matches '+a.key);const f=g.data[k];
   return {source:'Can I use, '+f.title+' ('+r2(f.usage_perc_y||0)+'% of global users with full support)',rows:MAIN.map(b=>{const s=firstFull(g,b,f.stats);return {browser:g.agents[b].browser,fullSupportSince:s?.version??null,released:s?.date??null,currentVersionStatus:String(f.stats?.[b]?.[g.agents[b].current_version]||'').startsWith('y')?'supported':String(f.stats?.[b]?.[g.agents[b].current_version]||'').startsWith('a')?'partial':'not supported'};})};}),
]};
})();
