import {getChatGPTUser} from '@/app/chatgpt-auth';
import type {Metadata} from 'next';
import {headers} from 'next/headers';
import {SITE_NAME} from '@/app/edition';
import {entityDb} from '@/app/entity-db/client';
import {searchPages,logSearch} from '@/app/entity-db/pages';
import {getEmbedder,setEmbedder} from '@/app/entity-db/embeddings';
import {embedderLocal} from '@/app/llm';
import {serverUi} from '@/app/i18n/request';
import {localizeLinks} from '@/app/i18n/locales';
import {DbShell} from '@/app/rankings/view';
import {SearchResults} from '@/app/search-box';
import {recordUnserved} from '@/app/teams/unserved';
// /search?q=…: the pages that match a query — by name first, then by meaning. When nothing matches, the reader
// is told so honestly and the query is passed to the editors (and to the manager, who reads the search log).
export const dynamic='force-dynamic';
type Props={searchParams:Promise<Record<string,string|string[]|undefined>>};
const one=(v:string|string[]|undefined)=>(typeof v==='string'?v:'').trim().slice(0,200);
export async function generateMetadata({searchParams}:Props):Promise<Metadata>{
 const q=one((await searchParams).q);
 return {title:(q?`${q} · `:'')+SITE_NAME,robots:{index:false,follow:true}};
}
// A reader's search never waits for a busy model: the query's vector gets three seconds, then the page goes on with
// words alone.
function quickEmbedder(e:((t:string[])=>Promise<number[][]>)|null|undefined){
 if(!e)return null;
 return (t:string[])=>Promise.race([e(t),new Promise<number[][]>((_,no)=>setTimeout(()=>no(Error('embedding timed out')),3000))]);
}
export default async function SearchPage({searchParams}:Props){
 const q=one((await searchParams).q);
 const ui=await serverUi();
 let nodes:Awaited<ReturnType<typeof searchPages>>['nodes']=[],entities:typeof nodes=[];let note='';let guide:Awaited<ReturnType<typeof import('@/app/framework/front').receive>>=null;
 if(q){
  // A reader's query is embedded here, directly (not queued behind the agents' work at the scheduler).
  const db=await entityDb();if(!getEmbedder())setEmbedder(t=>embedderLocal()(t));
  ({nodes,entities}=await searchPages(db,q,{embed:quickEmbedder(getEmbedder())}).catch(e=>{console.warn('search',(e as Error).message);return {nodes:[],entities:[]};}));
  await logSearch(db,q,ui.locale,nodes.length+entities.length).catch(()=>{});
  // What is not a plain name goes through the guide (the Presentation layer's agent for readers): a page with its
  // parameters, a request to the editors for a missing page, or a problem passed to the manager.
  const ip=(await headers()).get('x-forwarded-for')?.split(',')[0]?.trim()||'local';
  guide=await (await import('@/app/framework/front')).receive(db,{text:q,locale:ui.locale,nodes,entities,ip,user:await getChatGPTUser().then(u=>u?.userId?String(u.userId):'').catch(()=>'')}).catch(e=>{console.warn('guide',(e as Error).message);return null;});
  if(guide?.led_to==='none')await recordUnserved(q,ui.locale).catch(()=>'');
  if(!guide&&!nodes.length&&!entities.length)note=await recordUnserved(q,ui.locale).catch(()=>'');
 }
 return <DbShell locale={ui.locale} dictionary={ui.dict} askTargets={{}} className="answer template-search-v1" query={q} account={await getChatGPTUser().then(u=>u?{name:u.displayName}:null).catch(()=>null)}>
  <SearchResults query={q} nodes={localizeLinks(nodes,ui.locale)} entities={localizeLinks(entities,ui.locale)} unserved={!!note} guide={guide?{...guide,href:guide.href?localizeLinks(guide.href,ui.locale):undefined}:null}/>
 </DbShell>;
}
