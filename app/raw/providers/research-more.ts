import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): NCBI E-utilities for PubMed (eutils.ncbi.nlm.nih.gov/entrez/eutils esearch and
// esummary; without an API key at most 3 requests a second) and the Wikimedia pageviews API
// (wikimedia.org/api/rest_v1/metrics/pageviews/top and top-per-country; data CC0).

const rsTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const pubmed:ProviderDef=(()=>{
const {str,int,opt,oneOf,list}=A as any;
const E='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
const count=async(http:any,term:string)=>{const r=await http.json(E+'esearch.fcgi?db=pubmed&retmode=json&retmax=0&term='+encodeURIComponent(term),{cacheMs:7*24*3600_000,timeoutMs:60_000});const n=Number(r?.esearchresult?.count);if(!Number.isFinite(n))throw Error('PubMed search failed for '+term);return n;};
const cur=()=>new Date().getUTCFullYear();
return {id:'pubmed',name:'PubMed (biomedical literature)',description:'PubMed, the US National Library of Medicine\'s index of more than 38 million biomedical and life-science articles: number of articles matching any search (topics, MeSH terms, journals, authors, affiliations) per year or compared across topics, and the matching articles with journal, authors and date.',tools:[
 rsTool('counts_by_year','Number of PubMed articles matching a search in each publication year.',{term:str('PubMed search (e.g. crispr, "GLP-1 receptor agonists", obesity[mh], Nature[ta]).',200),from:opt(int('From year (default 10 years ago).',1900,2100)),to:opt(int('To year (default this year).',1900,2100))},
  async(a,{http})=>{const to=a.to||cur(),from=Math.max(a.from||to-10,to-60);const rows=[];for(let y=from;y<=to;y++)rows.push({year:y,articles:await count(http,'('+a.term+') AND '+y+'[pdat]')});
   return {source:'PubMed (NCBI), articles by publication year for: '+a.term+(to===cur()?' (current year incomplete)':''),rows};}),
 rsTool('compare','Several searches ranked by number of PubMed articles (all years or one year).',{terms:list(str('Search term.',150),'Searches to compare (2 to 25), e.g. ["semaglutide","tirzepatide","liraglutide"].',25),year:opt(int('Only this publication year.',1900,2100))},
  async(a,{http})=>{const ts=(a.terms||[]).slice(0,25);const rows=[];for(const t of ts)rows.push({term:t,articles:await count(http,a.year?'('+t+') AND '+a.year+'[pdat]':t)});rows.sort((x,z)=>z.articles-x.articles);
   return {source:'PubMed (NCBI)'+(a.year?', '+a.year:', all years'),rows:rows.map((x,i)=>({rank:i+1,...x}))};}),
 rsTool('articles','Articles matching a search, most relevant or newest first.',{term:str('PubMed search.',200),sort:opt(oneOf(['relevance','date'],'Order (default relevance).')),count:opt(int('How many (default 20, up to 100).',1,100))},
  async(a,{http})=>{const s=await http.json(E+'esearch.fcgi?db=pubmed&retmode=json&retmax='+(a.count||20)+'&sort='+(a.sort==='date'?'pub_date':'relevance')+'&term='+encodeURIComponent(a.term),{cacheMs:24*3600_000,timeoutMs:60_000});const ids:string[]=s?.esearchresult?.idlist||[];if(!ids.length)return {source:'PubMed',rows:[]};
   const m=await http.json(E+'esummary.fcgi?db=pubmed&retmode=json&id='+ids.join(','),{cacheMs:24*3600_000,timeoutMs:60_000});
   return {source:'PubMed (NCBI), '+s.esearchresult.count+' articles match '+a.term,rows:ids.map((id,i)=>{const x=m?.result?.[id]||{};return {rank:i+1,pmid:id,title:x.title||null,journal:x.fulljournalname||x.source||null,published:x.pubdate||null,firstAuthor:x.authors?.[0]?.name||null,lastAuthor:x.lastauthor||null,authors:(x.authors||[]).length,types:(x.pubtype||[]).join(', ')||null,doi:(x.articleids||[]).find((z:any)=>z.idtype==='doi')?.value||null,url:'https://pubmed.ncbi.nlm.nih.gov/'+id+'/'};})};}),
]};
})();

export const wikiTopViews:ProviderDef=(()=>{
const {str,int,opt}=A;
const B='https://wikimedia.org/api/rest_v1/metrics/pageviews/';
// Main pages, search and project pages are not articles; they are left out.
const NON=/^(Main_Page|Wikipedia:|Special:|Spezial:|Especial:|Spécial:|Speciale:|Служебная:|Portal:|File:|Help:|Hauptseite$|Wikipedia:Hauptseite)|:/;
const isArticle=(t:string)=>!NON.test(t)&&!/^(Hauptseite|Accueil_principal|Pagina_principale|Página_principal|Заглавная_страница|Strona_główna|Hoofdpagina|メインページ|Wikipedia:首页|首页|대문|Anasayfa|Main_page)$/.test(t);
const ymd=(d?:string)=>{const t=d||new Date(Date.now()-2*86400_000).toISOString().slice(0,10);if(!/^\d{4}-\d{2}(-\d{2})?$/.test(t))throw Error('Date must be YYYY-MM-DD or YYYY-MM.');const [y,m,dd]=t.split('-');return {y,m,d:dd||'all-days',label:t};};
return {id:'wiki_top_views',name:'Wikipedia most-viewed articles',description:'The most-read articles on any Wikipedia (or other Wikimedia project) for a day or a month, from the Wikimedia pageviews API, and the most-read articles across all Wikipedias from readers in one country on a day.',tools:[
 rsTool('top','Most-viewed articles of one Wikipedia on a day or in a month (human readers; main and special pages left out).',{project:opt(str('Project (default en.wikipedia; e.g. de.wikipedia, ja.wikipedia, zh.wikipedia, es.wikipedia).',40)),date:opt(str('Day YYYY-MM-DD or month YYYY-MM (default two days ago).',10)),count:opt(int('How many (default 50, up to 990).',1,990))},
  async(a,{http})=>{const p=a.project||'en.wikipedia';const d=ymd(a.date);const r=await http.json(B+'top/'+encodeURIComponent(p)+'/all-access/'+d.y+'/'+d.m+'/'+d.d,{cacheMs:24*3600_000,timeoutMs:60_000});const arts=(r?.items?.[0]?.articles||[]).filter((x:any)=>isArticle(x.article));
   return {source:'Wikimedia pageviews, '+p+', '+d.label,rows:arts.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,article:String(x.article).replace(/_/g,' '),views:x.views,url:'https://'+p+'.org/wiki/'+encodeURIComponent(x.article)}))};}),
 rsTool('top_in_country','Most-viewed articles across all Wikipedias by readers in one country on one day.',{country:str('ISO country code (e.g. US, DE, JP, IN, BR).',2),date:opt(str('Day YYYY-MM-DD (default two days ago).',10)),count:opt(int('How many (default 50, up to 900).',1,900))},
  async(a,{http})=>{const d=ymd(a.date);if(d.d==='all-days')throw Error('top_in_country needs a day (YYYY-MM-DD).');const r=await http.json(B+'top-per-country/'+a.country.toUpperCase()+'/all-access/'+d.y+'/'+d.m+'/'+d.d,{cacheMs:24*3600_000,timeoutMs:60_000});const arts=(r?.items?.[0]?.articles||[]).filter((x:any)=>isArticle(x.article));
   return {source:'Wikimedia pageviews, readers in '+a.country.toUpperCase()+', '+d.label+' (views rounded up to the next 100)',rows:arts.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,article:String(x.article).replace(/_/g,' '),project:x.project,views:x.views_ceil,url:'https://'+x.project+'.org/wiki/'+encodeURIComponent(x.article)}))};}),
]};
})();
