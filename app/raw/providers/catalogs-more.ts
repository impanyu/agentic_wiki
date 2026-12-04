import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Product and collectible catalogues: fonts and trading cards. Specs: app/raw/sources/catalogs-more.ts.

const cmTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// Google Fonts catalogue (studied 2026-12-03): fonts.google.com/metadata/fonts, the JSON behind the Google Fonts
// website (no key; robots.txt allows it). About 1,960 open-source families with category, designers, styles, variable
// axes, languages, dates and Google's popularity and trending ranks (1 = most used).
export const googleFonts:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const load=async(http:any)=>{const r=await http.json('https://fonts.google.com/metadata/fonts',{cacheMs:24*3600_000,timeoutMs:60_000});const f=r.familyMetadataList||[];if(f.length<1000)throw Error('Google Fonts returned only '+f.length+' families.');return f;};
const row=(x:any)=>({family:x.family,category:x.category,designers:(x.designers||[]).join(', '),styles:Object.keys(x.fonts||{}).length,variableAxes:(x.axes||[]).map((a:any)=>a.tag).join(', ')||null,subsets:(x.subsets||[]).filter((s:string)=>s!=='menu').join(', '),popularityRank:x.popularity,trendingRank:x.trending,added:x.dateAdded,lastModified:x.lastModified,noto:x.isNoto?'yes':'no',url:'https://fonts.google.com/specimen/'+encodeURIComponent(x.family).replace(/%20/g,'+')});
return {id:'google_fonts',name:'Google Fonts',description:'The Google Fonts catalogue: about 1,960 open-source font families with category (serif, sans serif, display, handwriting, monospace), designers, number of styles, variable axes, scripts, date added and Google\'s popularity and trending ranks.',tools:[
 cmTool('families','Font families by popularity, trending or newest, with filters.',{order:opt(oneOf(['popular','trending','newest','styles'],'Order (default popular).')),category:opt(oneOf(['Sans Serif','Serif','Display','Handwriting','Monospace'],'Category.')),subset:opt(str('Script subset (e.g. cyrillic, greek, japanese, arabic, devanagari).',30)),variableOnly:opt(A.bool('Only variable fonts.')),query:opt(str('Family or designer text.',60)),count:opt(int('How many (default 50).',1,2000))},
  async(a,{http})=>{let f=await load(http);if(a.category)f=f.filter((x:any)=>x.category===a.category);if(a.subset){const s=a.subset.toLowerCase();f=f.filter((x:any)=>(x.subsets||[]).includes(s));}if(a.variableOnly)f=f.filter((x:any)=>(x.axes||[]).length);if(a.query){const t=a.query.toLowerCase();f=f.filter((x:any)=>(x.family+' '+(x.designers||[]).join(' ')).toLowerCase().includes(t));}
   const o=a.order||'popular';f=[...f].sort((x:any,z:any)=>o==='trending'?x.trending-z.trending:o==='newest'?String(z.dateAdded).localeCompare(String(x.dateAdded)):o==='styles'?Object.keys(z.fonts||{}).length-Object.keys(x.fonts||{}).length:x.popularity-z.popularity);
   return {source:'Google Fonts catalogue',rows:f.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...row(x)}))};}),
 cmTool('designers','Type designers ranked by number of families on Google Fonts.',{count:opt(int('How many (default 50).',1,1000))},
  async(a,{http})=>{const m=new Map<string,{n:number;best:number;top:string}>();for(const x of await load(http))for(const d of x.designers||[]){const o=m.get(d)||{n:0,best:1e9,top:''};o.n++;if(x.popularity<o.best){o.best=x.popularity;o.top=x.family;}m.set(d,o);}
   return {source:'Google Fonts catalogue',rows:[...m.entries()].sort((p,q)=>q[1].n-p[1].n||p[1].best-q[1].best).slice(0,a.count||50).map(([d,o],i)=>({rank:i+1,designer:d,families:o.n,mostPopular:o.top,mostPopularRank:o.best}))};}),
 cmTool('categories','Families per category with the most popular in each.',{},
  async(a,{http})=>{const m=new Map<string,any[]>();for(const x of await load(http))m.set(x.category,[...(m.get(x.category)||[]),x]);
   return {source:'Google Fonts catalogue',rows:[...m.entries()].map(([c,v])=>{v.sort((p:any,q:any)=>p.popularity-q.popularity);return {category:c,families:v.length,variable:v.filter((x:any)=>(x.axes||[]).length).length,top5:v.slice(0,5).map((x:any)=>x.family).join(', ')};}).sort((p,q)=>q.families-p.families)};}),
]};
})();

// YGOPRODeck (studied 2026-12-03): db.ygoprodeck.com/api/v7/cardinfo.php?misc=yes, the whole Yu-Gi-Oh! card database
// (about 14,700 cards, 25 MB) in one call. The API guide asks clients to download the database and keep a local copy
// rather than call per card, so the file is read at most weekly. Card text is Konami's; data is free to use with
// credit. Views are YGOPRODeck page views (all-time and this week), prices the lowest listed per marketplace.
export const ygoprodeck:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
let memo:{at:number;rows:any[]}|null=null;
const num=(v:any)=>{const x=Number(v);return Number.isFinite(x)&&x>0?x:null;};
const load=async()=>{if(memo&&Date.now()-memo.at<24*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');
 const path=await d.dumpFile('https://db.ygoprodeck.com/api/v7/cardinfo.php?misc=yes',{maxAgeHours:168,maxMB:200,key:'ygoprodeck-cardinfo.json'});const data=JSON.parse(await readFile(path,'utf8')).data||[];
 const rows=data.map((c:any)=>{const m=c.misc_info?.[0]||{};const p=c.card_prices?.[0]||{};return {card:c.name,type:c.humanReadableCardType||c.type,race:c.race??null,attribute:c.attribute??null,archetype:c.archetype??null,level:c.level??null,atk:c.atk==null||c.atk<0?null:c.atk,def:c.def==null||c.def<0?null:c.def,views:m.views??0,viewsThisWeek:m.viewsweek??0,tcgDate:m.tcg_date??null,ocgDate:m.ocg_date??null,formats:(m.formats||[]).join(', '),tcgBan:c.banlist_info?.ban_tcg??null,ocgBan:c.banlist_info?.ban_ocg??null,sets:(c.card_sets||[]).length,tcgplayerUSD:num(p.tcgplayer_price),cardmarketEUR:num(p.cardmarket_price),ebayUSD:num(p.ebay_price),cardId:c.id,url:c.ygoprodeck_url}; });
 if(rows.length<12000)throw Error('YGOPRODeck returned only '+rows.length+' cards.');memo={at:Date.now(),rows};return rows;};
return {id:'ygoprodeck',name:'YGOPRODeck Yu-Gi-Oh! cards',description:'YGOPRODeck\'s Yu-Gi-Oh! card database: about 14,700 cards with type, attribute, archetype, level, ATK/DEF, release dates (TCG and OCG), ban-list status, number of printings, lowest prices on TCGplayer, Cardmarket and eBay, and YGOPRODeck page views all-time and this week.',tools:[
 cmTool('cards','Cards ranked by views, views this week, price or newest, with filters.',{order:opt(oneOf(['views','week','price','newest','atk'],'Order (default views).')),type:opt(str('Type text (e.g. Effect Monster, Spell, Trap, Link Monster, XYZ).',30)),archetype:opt(str('Archetype (e.g. Blue-Eyes, Branded, Snake-Eye).',40)),banned:opt(oneOf(['Forbidden','Limited','Semi-Limited'],'TCG ban-list status.')),query:opt(str('Text in the name.',60)),count:opt(int('How many (default 50).',1,2000))},
  async(a)=>{let r=await load();if(a.type){const t=a.type.toLowerCase();r=r.filter((x:any)=>String(x.type).toLowerCase().includes(t));}if(a.archetype){const t=a.archetype.toLowerCase();r=r.filter((x:any)=>String(x.archetype||'').toLowerCase()===t);}if(a.banned)r=r.filter((x:any)=>x.tcgBan===a.banned);if(a.query){const t=a.query.toLowerCase();r=r.filter((x:any)=>x.card.toLowerCase().includes(t));}
   const o=a.order||'views';r=[...r].sort((x:any,z:any)=>o==='week'?z.viewsThisWeek-x.viewsThisWeek:o==='price'?(z.tcgplayerUSD??-1)-(x.tcgplayerUSD??-1):o==='newest'?String(z.tcgDate||z.ocgDate).localeCompare(String(x.tcgDate||x.ocgDate)):o==='atk'?(z.atk??-1)-(x.atk??-1):z.views-x.views);
   return {source:'YGOPRODeck card database',rows:r.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...x}))};}),
 cmTool('archetypes','Archetypes ranked by total views or number of cards.',{order:opt(oneOf(['views','week','cards'],'Order (default views).')),count:opt(int('How many (default 50).',1,1000))},
  async(a)=>{const m=new Map<string,{n:number;v:number;w:number;top:string;tv:number}>();for(const x of await load()){if(!x.archetype)continue;const o=m.get(x.archetype)||{n:0,v:0,w:0,top:'',tv:-1};o.n++;o.v+=x.views;o.w+=x.viewsThisWeek;if(x.views>o.tv){o.tv=x.views;o.top=x.card;}m.set(x.archetype,o);}
   const k=a.order==='cards'?'n':a.order==='week'?'w':'v';return {source:'YGOPRODeck card database, by archetype',rows:[...m.entries()].sort((p:any,q:any)=>q[1][k]-p[1][k]).slice(0,a.count||50).map(([n,o],i)=>({rank:i+1,archetype:n,cards:o.n,views:o.v,viewsThisWeek:o.w,mostViewedCard:o.top}))};}),
]};
})();
