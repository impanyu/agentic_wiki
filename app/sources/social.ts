import type {EntityDb,Queryable} from '@/app/entity-db/client';
// Social reach from official, open routes only: the YouTube Data API (channel subscribers, views, videos) and
// Wikidata's follower counts per platform (P8687 with the account as qualifier: X, Instagram, TikTok, Facebook,
// YouTube). Platforms without an open API (Instagram, TikTok, X, Xiaohongshu, Weibo, Douyin, Bilibili) are not
// scraped: they join once the operators hold their official API access (source registry, "needs_account").
// Every person and organisation with a Wikidata or YouTube id is visited in turn, a few thousand per hourly pass.
type Row=Record<string,unknown>;
const ROOTS=['person','organization','brand'];
// Wikidata qualifier on a P8687 statement → platform.
export const PLATFORM_QUALIFIER:Record<string,string>={P6552:'x',P2002:'x',P2397:'youtube',P2003:'instagram',P7085:'tiktok',P2013:'facebook'};
export const FOLLOWER_METRIC:Record<string,string>={x:'x_followers',youtube:'youtube_subscribers',instagram:'instagram_followers',tiktok:'tiktok_followers',facebook:'facebook_followers'};
// Account ids kept on the entity (profile links), Wikidata property → ids key.
const ACCOUNT_PROPS:Record<string,string>={P2397:'youtube_channel_id',P2002:'x_username',P2003:'instagram_username',P7085:'tiktok_username',P2013:'facebook_id'};
// The largest real accounts are under a billion followers; older counts mislead a ranking of today's reach.
export const plausibleFollowers=(n:number)=>Number.isFinite(n)&&n>=0&&n<1.5e9&&Math.round(n)===n;
const MIN_YEAR=new Date().getUTCFullYear()-3;

// Latest count per platform from Wikidata P8687 rows ({item, n, date, q}), dropping stale or implausible ones.
export function latestFollowers(rows:{item:string;n:number;date:string|null;q:string|null}[]):Map<string,Map<string,{n:number;year:number}>>{
 const out=new Map<string,Map<string,{n:number;year:number;t:number}>>();
 for(const r of rows){
  const platform=r.q?PLATFORM_QUALIFIER[r.q]:undefined;if(!platform||!plausibleFollowers(r.n))continue;
  const t=r.date?Date.parse(r.date):NaN;if(!Number.isFinite(t))continue;const year=new Date(t).getUTCFullYear();if(year<MIN_YEAR)continue;
  const m=out.get(r.item)||new Map();const cur=m.get(platform);
  if(!cur||t>cur.t)m.set(platform,{n:r.n,year,t});out.set(r.item,m);
 }
 return out as unknown as Map<string,Map<string,{n:number;year:number}>>;
}

async function http(){
 const {createFetcher}=await import('@/app/public-data/fetcher');const {httpsTransport}=await import('@/app/public-data/transport');
 return createFetcher({transport:httpsTransport,cacheMs:0});
}
const qid=(uri:string)=>/Q\d+$/.exec(uri)?.[0]||'';
async function sparql(h:{json:(u:string,o?:Row)=>Promise<any>},query:string):Promise<Row[]>{
 const j=await h.json('https://query.wikidata.org/sparql?'+new URLSearchParams({query,format:'json'}),{headers:{Accept:'application/sparql-results+json'},timeoutMs:65_000,retries:1,noCache:true});
 return (j?.results?.bindings||[]).map((b:Record<string,{value:string}>)=>Object.fromEntries(Object.entries(b).map(([k,v])=>[k,v.value])));
}
async function targetTypes(db:Queryable):Promise<string[]>{
 return (await db.query<{type:string}>(`with recursive t(type) as (select unnest($1::text[]) union select et.type from entity_types et join t on et.schema->>'extends'=t.type) select type from t`,[ROOTS])).rows.map(r=>r.type);
}

export async function refreshSocial(db:EntityDb,{batch=Number(process.env.SOCIAL_BATCH||4000)}:{batch?:number}={}):Promise<Row>{
 if(!(batch>0))return {skipped:true};
 const {getState,setState}=await import('@/app/teams/manager');
 const st=(await getState(db,'social.cursor'))||{};
 // A full pass done: wait until it is a week old before the next.
 if(st.doneAt&&Date.now()-Date.parse(String(st.doneAt))<7*86400_000)return {waiting:true};
 const after=String(st.after||'00000000-0000-0000-0000-000000000000');
 const types=await targetTypes(db);
 const ents=(await db.query<{id:string;wd:string|null;yt:string|null}>(`select id, ids->>'wikidata' wd, ids->>'youtube_channel_id' yt from entities
   where type = any($1::text[]) and (ids ? 'wikidata' or ids ? 'youtube_channel_id') and id > $2::uuid order by id limit $3`,[types,after,batch])).rows;
 if(!ents.length){await setState(db,'social.cursor',{after:null,doneAt:new Date().toISOString(),pass:Number(st.pass||0)+1});return {passDone:true};}
 const h=await http();const {recordObservations}=await import('@/app/entity-db/repo');
 const byQid=new Map<string,string[]>();for(const e of ents){const q=e.wd&&/^Q\d+$/.test(e.wd)?e.wd:'';if(q){const l=byQid.get(q)||[];l.push(e.id);byQid.set(q,l);}}
 const channels=new Map<string,string[]>();const addChannel=(c:string,id:string)=>{if(!/^UC[\w-]{22}$/.test(c))return;const l=channels.get(c)||[];if(!l.includes(id))l.push(id);channels.set(c,l);};
 for(const e of ents)if(e.yt)addChannel(e.yt,e.id);
 const obs:{entityId:string;metric:string;value:number;period:string;source:string}[]=[];const accounts=new Map<string,Row>();
 let wdErrors=0;const qids=[...byQid.keys()];
 for(let i=0;i<qids.length;i+=150){
  const values=qids.slice(i,i+150).map(q=>'wd:'+q).join(' ');
  try{
   const acc=await sparql(h,`SELECT ?item ?p ?v WHERE { VALUES ?item { ${values} } VALUES ?p { ${Object.keys(ACCOUNT_PROPS).map(p=>'wdt:'+p).join(' ')} } ?item ?p ?v. }`);
   for(const r of acc){const ids=byQid.get(qid(String(r.item)))||[];const prop=/P\d+$/.exec(String(r.p))?.[0]||'';const key=ACCOUNT_PROPS[prop];const v=String(r.v||'').slice(0,120);if(!key||!v)continue;
    for(const id of ids){const a=accounts.get(id)||{};if(!a[key])a[key]=v;accounts.set(id,a);if(prop==='P2397')addChannel(v,id);}}
   const fol=await sparql(h,`SELECT ?item ?n ?date ?q WHERE { VALUES ?item { ${values} } ?item p:P8687 ?st. ?st ps:P8687 ?n. FILTER NOT EXISTS { ?st wikibase:rank wikibase:DeprecatedRank }
     OPTIONAL { ?st pq:P585 ?date } OPTIONAL { VALUES ?qp { ${Object.keys(PLATFORM_QUALIFIER).map(p=>'pq:'+p).join(' ')} } ?st ?qp ?qv. BIND(STRAFTER(STR(?qp), "qualifier/") AS ?q) } }`);
   const latest=latestFollowers(fol.map(r=>({item:qid(String(r.item)),n:Number(r.n),date:r.date?String(r.date):null,q:r.q?String(r.q):null})));
   for(const [q,m] of latest)for(const id of byQid.get(q)||[])for(const [p,v] of m)obs.push({entityId:id,metric:FOLLOWER_METRIC[p],value:v.n,period:String(v.year),source:'Wikidata (P8687)'});
  }catch(e){wdErrors++;if(wdErrors>=3)throw e;}
 }
 // YouTube Data API: subscribers (unless hidden), total views and videos of every channel, 50 per call.
 let ytCalls=0;const key=process.env.YOUTUBE_API_KEY;const year=String(new Date().getUTCFullYear());
 if(key){const ids=[...channels.keys()];
  for(let i=0;i<ids.length;i+=50){
   const j=await h.json('https://www.googleapis.com/youtube/v3/channels?'+new URLSearchParams({part:'statistics',id:ids.slice(i,i+50).join(','),maxResults:'50',key}),{noCache:true,retries:1});ytCalls++;
   for(const it of j?.items||[]){const s=it.statistics||{};for(const id of channels.get(it.id)||[]){
    const sub=Number(s.subscriberCount),views=Number(s.viewCount),vids=Number(s.videoCount);
    if(!s.hiddenSubscriberCount&&plausibleFollowers(sub))obs.push({entityId:id,metric:'youtube_subscribers',value:sub,period:year,source:'YouTube Data API'});
    if(Number.isFinite(views)&&views>=0&&views<1e13)obs.push({entityId:id,metric:'youtube_total_views',value:views,period:year,source:'YouTube Data API'});
    if(Number.isFinite(vids)&&vids>=0&&vids<1e7)obs.push({entityId:id,metric:'youtube_video_count',value:vids,period:year,source:'YouTube Data API'});}}
  }}
 for(let i=0;i<obs.length;i+=2000)await recordObservations(db,obs.slice(i,i+2000));
 // Account ids the entity does not have yet (existing ids win).
 for(const [id,a] of accounts)await db.query(`update entities set ids = $2::jsonb || ids where id=$1::uuid and not (ids @> $2::jsonb)`,[id,JSON.stringify(a)]);
 await setState(db,'social.cursor',{after:ents[ents.length-1].id,pass:Number(st.pass||0),doneAt:null});
 return {entities:ents.length,observations:obs.length,accounts:accounts.size,channels:channels.size,ytCalls,wdErrors};
}
