import type {Queryable} from '@/app/entity-db/client';
import {siteUrl} from '@/app/site';
import {raiseIssue} from './issues';
// Every link a reader can click must open. Each pass opens a sample of the site's pages as a reader does (rankings
// at their tree addresses, entity pages, topic pages), collects every link to our own site on them and follows each
// one: a link that does not end on a working page (404, error) is an issue, with the page it was found on. Readers
// and crawlers find broken links within the hour, and the operators see them in the issue list.
const SKIP=/^\/(auth|_next|api|sitemaps|me)(\/|$|\?)/;
async function status(base:string,path:string,signal:AbortSignal):Promise<number>{
 try{const r=await fetch(base+path,{redirect:'follow',signal,headers:{'user-agent':'RankWiki link check'}});await r.arrayBuffer().catch(()=>null);return r.status;}
 catch{return -1;}
}
// Text readers see (no scripts, styles or attributes).
export function visibleText(html:string){return html.replace(/<(script|style)[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ');}
// Internal ids shown to readers ("Lakes Rankings in Q48"): a Wikidata id where a name belongs.
// Long ids anywhere; short ones only where a place or group name belongs ("in Q48"), not model names (Infiniti Q50).
export function rawIds(html:string):string[]{const t=visibleText(html);return [...new Set([...[...t.matchAll(/(?:^|[\s(,])(Q\d{4,9})(?=$|[\s),.])/g)].map(m=>m[1]),...[...t.matchAll(/\b(?:in|of|from) (Q\d{2,3})\b/g)].map(m=>m[1])])].slice(0,10);}
// The criteria a ranking offers in its Rank by menu.
export function rankOptions(html:string):string[]{
 const sel=/<select[^>]*>([\s\S]*?)<\/select>/gi;const out:string[]=[];
 for(const m of html.matchAll(sel)){const opts=[...m[1].matchAll(/<option[^>]*value="([^"]+)"/g)].map(x=>x[1]);if(opts.length&&!opts.every(o=>/^(\d{4}|latest)$/.test(o)))out.push(...opts);}
 return [...new Set(out)];
}
async function hrefs(base:string,path:string,signal:AbortSignal):Promise<{status:number;links:string[];options:string[];ids:string[]}>{
 try{
  const r=await fetch(base+path,{redirect:'follow',signal,headers:{'user-agent':'RankWiki link check'}});const html=await r.text();
  const links=new Set<string>();
  for(const m of html.matchAll(/href="(\/[^"#]*)"/g)){const h=m[1].replace(/&amp;/g,'&');if(!h.startsWith('//')&&!SKIP.test(h))links.add(h);}
  return {status:r.status,links:[...links],options:rankOptions(html),ids:rawIds(html)};
 }catch{return {status:-1,links:[],options:[],ids:[]};}
}
// A Rank by choice must open its own view: a redirect to the plain address means the reader is sent back to the default.
async function viewFallsBack(base:string,path:string,key:string,signal:AbortSignal):Promise<boolean>{
 try{const r=await fetch(base+path+(path.includes('?')?'&':'?')+'rank='+encodeURIComponent(key),{redirect:'manual',signal,headers:{'user-agent':'RankWiki link check'}});
  if(r.status<300||r.status>=400)return false;const to=r.headers.get('location')||'';return !/[?&]rank=/.test(to);}
 catch{return false;}
}
async function pool<T,R>(items:T[],n:number,f:(x:T)=>Promise<R>):Promise<R[]>{
 const out:R[]=new Array(items.length);let i=0;
 await Promise.all(Array.from({length:Math.min(n,items.length)},async()=>{while(i<items.length){const k=i++;out[k]=await f(items[k]);}}));
 return out;
}
export async function linkCheck(db:Queryable,{pages=Number(process.env.LINK_CHECK_PAGES||120),maxLinks=3000}={}):Promise<{pages:number;links:number;broken:number;views?:number}>{
 const base=process.env.LINK_CHECK_ORIGIN||siteUrl();if(!base)return {pages:0,links:0,broken:0};
 const {pathMaps}=await import('@/app/entity-db/pages');const {entityPath}=await import('@/app/seo/assemble');
 const maps=await pathMaps(db);
 const tree=[...maps.nodes.keys()].sort(()=>Math.random()-0.5).slice(0,Math.ceil(pages/2));
 const ents=(await db.query<{type:string;name:string;num:string}>(`select type, name, num::text from entities tablesample system (2) where has_page limit $1::int`,[Math.ceil(pages/2)])).rows
  .map(e=>entityPath(e.type,e.name,e.num));
 const signal=AbortSignal.timeout(40*60_000);
 const found=new Map<string,string>();
 const opened=await pool([...tree,...ents],6,async p=>({p,...await hrefs(base,p,signal)}));
 for(const o of opened){
  if(o.status!==200&&o.status!==-1)await raiseIssue(db,{to:'present',source:'link-check',severity:'major',title:`page does not open (${o.status}): ${o.p}`,detail:'Found in the address tree or the entity pages list.',fingerprint:'link-check|'+o.p});
  for(const h of o.links)if(!found.has(h))found.set(h,o.p);
  if(o.ids.length)await raiseIssue(db,{to:'present',source:'link-check',severity:'major',title:`internal ids shown to readers on ${o.p}`.slice(0,300),detail:`On ${o.p} readers see ${o.ids.join(', ')} where names belong (a Wikidata id in a title, a narrow-down or a value). Resolve them to names at the cause (the attribute or the generator that wrote them).`,fingerprint:'raw-ids|'+o.p});
 }
 // Every Rank by choice of the ranking pages opened (the first is the default, the plain address).
 let views=0;
 for(const o of opened.filter(x=>x.status===200&&x.options.length>1).slice(0,40)){
  for(const key of o.options.slice(1,25)){views++;if(await viewFallsBack(base,o.p,key,signal))await raiseIssue(db,{to:'present',source:'link-check',severity:'major',title:`Rank by "${key}" falls back to the default on ${o.p}`.slice(0,300),detail:`On ${o.p}, choosing ${key} in Rank by sends the reader back to the default criterion (a redirect to the plain address). Every criterion offered must open its own view.`,fingerprint:'rank-view|'+o.p+'|'+key});}
 }
 const links=[...found.keys()].slice(0,maxLinks);
 const st=await pool(links,8,h=>status(base,h,signal));
 let broken=0;
 for(let i=0;i<links.length;i++){if(st[i]===200||st[i]===-1)continue;broken++;
  await raiseIssue(db,{to:'present',source:'link-check',severity:'major',title:`broken link (${st[i]}): ${links[i]}`.slice(0,300),detail:`On ${found.get(links[i])}. The link must lead to a working page (its current address, or a redirect to where its content went).`,fingerprint:'link-check|'+links[i].split('?')[0]});}
 return {pages:opened.length,links:links.length,broken,views};
}
