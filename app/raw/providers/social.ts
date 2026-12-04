import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Bluesky (studied 2026-12-03): the official public AppView, public.api.bsky.app/xrpc (no key; its robots.txt allows
// crawling the public API and asks callers to back off on 429). getProfiles takes up to 25 handles per call;
// searchActors returns up to 100 accounts per page.

const soTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const bluesky:ProviderDef=(()=>{
const {str,int,opt}=A;
const B='https://public.api.bsky.app/xrpc/';
const row=(p:any)=>({account:p.displayName||p.handle,handle:p.handle,followers:p.followersCount??null,following:p.followsCount??null,posts:p.postsCount??null,joined:p.createdAt?String(p.createdAt).slice(0,10):null,verified:p.verification?.verifiedStatus==='valid'?'yes':p.verification?.trustedVerifierStatus==='valid'?'verifier':'no',bot:(p.labels||[]).some((l:any)=>l.val==='bot')?'yes':'no',description:p.description?String(p.description).slice(0,200):null,did:p.did,url:'https://bsky.app/profile/'+p.handle});
const profiles=async(http:any,ids:string[])=>{const out:any[]=[];for(let i=0;i<ids.length;i+=25){const q=new URLSearchParams();ids.slice(i,i+25).forEach(h=>q.append('actors',h));const r=await http.json(B+'app.bsky.actor.getProfiles?'+q,{cacheMs:6*3600_000,timeoutMs:30_000});out.push(...(r.profiles||[]));}return out;};
return {id:'bluesky',name:'Bluesky',description:'Bluesky\'s official public API: any account\'s followers, following, post count, join date, verification and bot label, for named handles or accounts found by search, ranked by followers.',tools:[
 soTool('profiles','Accounts by handle (e.g. nytimes.com, bsky.app), most followed first.',{handles:str('Handles or DIDs, comma separated (up to 100).',4000)},
  async(a,{http})=>{const ids=String(a.handles).split(/[,\s]+/).map(s=>s.trim().replace(/^@/,'')).filter(Boolean).slice(0,100);if(!ids.length)throw Error('Give at least one handle.');const p=await profiles(http,ids);
   return {source:'Bluesky public API (app.bsky.actor.getProfiles)',rows:p.map(row).sort((x,z)=>(z.followers??0)-(x.followers??0)).map((x,i)=>({rank:i+1,...x}))};}),
 soTool('search','Accounts matching text, ranked by followers.',{query:str('Text in name, handle or bio (e.g. astronomy, newspaper, NBA).',100),verifiedOnly:opt(A.bool('Only verified accounts.')),noBots:opt(A.bool('Leave out accounts labelled as bots or mirrors.')),count:opt(int('How many (default 25, up to 100).',1,100))},
  async(a,{http})=>{const found:any[]=[];let cursor='';for(let p=0;p<3;p++){const q=new URLSearchParams({q:a.query,limit:'100'});if(cursor)q.set('cursor',cursor);const r=await http.json(B+'app.bsky.actor.searchActors?'+q,{cacheMs:6*3600_000,timeoutMs:30_000});found.push(...(r.actors||[]));if(!r.cursor)break;cursor=r.cursor;}
   let rows=(await profiles(http,[...new Set(found.map(x=>x.did))])).map(row);if(a.verifiedOnly)rows=rows.filter(x=>x.verified!=='no');if(a.noBots)rows=rows.filter(x=>x.bot==='no'&&!/mirror/i.test(x.description||''));
   rows.sort((x,z)=>(z.followers??0)-(x.followers??0));return {source:'Bluesky public API, accounts matching "'+a.query+'" (top '+found.length+' search hits)',rows:rows.slice(0,a.count||25).map((x,i)=>({rank:i+1,...x}))};}),
]};
})();

// FediDB (studied 2026-12-03): api.fedidb.org/v1/software (about 750 fediverse platforms with users, monthly active
// users, servers, statuses, licence, latest version) and /v1/servers?limit=100&cursor=&software=<slug> (servers by
// registered users, cursor paging). Rate limit 100 requests a minute (x-ratelimit headers). Server descriptions are not
// returned.
export const fedidb:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://api.fedidb.org/v1/';
return {id:'fedidb',name:'FediDB (fediverse statistics)',description:'FediDB\'s crawl of the fediverse (Mastodon, Pixelfed, Lemmy, PeerTube, Misskey and about 750 other ActivityPub platforms): platforms ranked by registered users, monthly active users or servers, and the largest servers with their software, country and activity.',tools:[
 soTool('software','Fediverse platforms ranked by registered users, monthly active users, servers or posts.',{by:opt(oneOf(['users','monthly_active_users','servers','statuses'],'Order (default monthly_active_users).')),count:opt(int('How many (default 50).',1,800))},
  async(a,{http})=>{const d=await http.json(B+'software',{cacheMs:6*3600_000,timeoutMs:60_000}) as any[];const k:Record<string,(x:any)=>number>={users:x=>x.user_count||0,monthly_active_users:x=>x.monthly_active_users||0,servers:x=>x.instance_count||0,statuses:x=>x.status_count||0};const by=a.by||'monthly_active_users';
   return {source:'FediDB software statistics',rows:[...d].sort((p,q)=>k[by](q)-k[by](p)).slice(0,a.count||50).map((x,i)=>({rank:i+1,software:x.name,monthlyActiveUsers:x.monthly_active_users??null,users:x.user_count??null,servers:x.instance_count??null,statuses:x.status_count??null,licence:x.license||null,latestVersion:x.latest_version?.version||null,released:x.latest_version?.published_at?String(x.latest_version.published_at).slice(0,10):null,website:x.website||null,url:x.url}))};}),
 soTool('servers','The largest fediverse servers by registered users, optionally of one platform or country.',{software:opt(str('Platform slug (e.g. mastodon, pixelfed, lemmy, misskey, peertube, akkoma).',40,/^[a-z0-9_-]+$/)),country:opt(str('Country as FediDB writes it (e.g. Germany, Japan, United States).',60)),count:opt(int('How many (default 50; up to 500 read).',1,500))},
  async(a,{http})=>{const want=a.count||50;const rows:any[]=[];let cursor='';for(let page=0;page<5&&rows.length<want;page++){const q=new URLSearchParams({limit:'100'});if(a.software)q.set('software',a.software);if(cursor)q.set('cursor',cursor);
    const r=await http.json(B+'servers?'+q,{cacheMs:6*3600_000,timeoutMs:60_000});let d=r.data||[];if(a.country){const c=a.country.toLowerCase();d=d.filter((x:any)=>String(x.location?.country||'').toLowerCase()===c);}rows.push(...d);cursor=r.meta?.next_cursor||'';if(!cursor)break;}
   return {source:'FediDB servers'+(a.software?' ('+a.software+')':''),rows:rows.slice(0,want).map((x,i)=>({rank:i+1,server:x.domain,software:x.software?.name||null,version:x.software?.version||null,users:x.stats?.user_count??null,monthlyActiveUsers:x.stats?.monthly_active_users??null,statuses:x.stats?.status_count??null,openRegistration:!!x.open_registration,country:x.location?.country||null,firstSeen:x.first_seen_at?String(x.first_seen_at).slice(0,10):null,url:'https://'+x.domain}))};}),
]};
})();
