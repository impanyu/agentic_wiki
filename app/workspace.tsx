'use client';
import {useStaticUi,UiContext} from '@/app/i18n/client';
import {localePath} from '@/app/i18n/locales';
import {LanguageSwitcher} from '@/app/i18n/switcher';
import { SearchBox } from '@/app/search-box';
import {pageAccess} from './page-permissions';
import {DisambiguationIndex} from './disambiguation/view';
import {Dashboard} from './templates/dashboard';
import {HistoryMenu,type HistoryEntry} from './history-menu';

import { useCallback, useEffect, useRef, useState } from 'react';
import { HomePage } from './home';
import { ThemeToggle } from './theme';
import type { NodeCard, FeaturedRanking } from '@/app/entity-db/pages';
import { ArrowLeft, ArrowRight, Highlighter, Check, Globe2, Layers, LoaderCircle, LockKeyhole, Printer } from 'lucide-react';
import type { AnswerPage } from './page-types';
import {AnswerText,type Highlight} from './answer-text';
import type {InternalLink} from './internal-links';
import {navigationRequest,navigationError} from './navigation-request';
import {SITE_NAME} from './edition';

async function readResponse(response: Response) {
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('The server returned an unexpected response. Please try opening the page again.');
  }
  const result = await response.json() as {page:AnswerPage;error?:string};
  if (!response.ok) throw new Error(result.error || 'Could not open this answer. Please try again.');
  return result;
}
const pageAddress=(id:string)=>'/?page='+encodeURIComponent(id);

// The home page (the root of the tree of sets) and, at /?page=<id>, the reader of a saved wiki article.
export default function Workspace({ user, signIn, nodes=[], popular=[], locale: siteLocale='en', dictionary={} }: {
  user: { name: string; id: string } | null;
  signIn: string;
  nodes?: NodeCard[];
  popular?: FeaturedRanking[];
  locale?: string;
  dictionary?: Record<string,string>;
}) {

  const actorReady=useRef<Promise<void>|null>(null);
  function ensureActor(){return actorReady.current??=navigationRequest('/api/session').then(async response=>{if(!response.ok)throw new Error('Could not initialize the session.');await response.json();}).catch(error=>{actorReady.current=null;throw error;});}
  const [selected, setSelected] = useState<AnswerPage | null>(null);
  useEffect(()=>{setPending(null);},[selected?.id]);
  const [conceptStatus,setConceptStatus]=useState('');
  const [conceptAttempt,setConceptAttempt]=useState(0);
  const [concepts,setConcepts]=useState<Highlight[]>([]);
  useEffect(()=>{
    setConcepts([]);setConceptStatus('');if(!selected||selected.kind!=='static'||selected.labels.templateId==='disambiguation-v1'||selected.labels.templateId==='ranking-v1')return;setConceptStatus('Preparing concept links…');
    const controller=new AbortController();let timer:ReturnType<typeof setTimeout>;
    async function load(attempt=0){try{const r=await fetch('/api/pages/'+selected!.id+'/concepts',{method:'POST',signal:controller.signal});if(!r.ok)throw Error('unavailable');const d=await r.json() as {concepts:Highlight[];retryAfter?:number};if(controller.signal.aborted)return;if(d.retryAfter&&attempt<25){timer=setTimeout(()=>void load(attempt+1),d.retryAfter*1000);return;}setConcepts(d.concepts||[]);setConceptStatus(d.concepts?.length?'Hover over concepts to see links.':d.retryAfter?'Concept links are still being prepared.':'No concept links detected.');}catch{if(!controller.signal.aborted)setConceptStatus('Concept links could not load.');}}
    void load();return()=>{controller.abort();clearTimeout(timer);};
  },[selected?.id,selected?.body,selected?.summary,conceptAttempt]);
  const ui=useStaticUi(siteLocale,dictionary),{t,locale}=ui;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const article = useRef<HTMLDivElement>(null);
  const [highlights,setHighlights] = useState<Record<string,Highlight[]>>({});
  const [pending,setPending] = useState<Highlight|null>(null);
  const [historyPosition,setHistoryPosition] = useState(0);
  const [historyLength,setHistoryLength] = useState(1);
  const trail = useRef<{key:string;page:string|null;question:string}[]>([]);
  const position = useRef(0);
  const visitWrites=useRef<Promise<unknown>>(Promise.resolve());
  const [historySaveError,setHistorySaveError]=useState('');
  const failedVisits=useRef(new Map<string,{pageId:string;text:string;id:string;legacy:boolean}>());
  function saveVisit(pageId:string,text:string,id=crypto.randomUUID(),legacy=false){
    // Serialize writes so a guest receives one stable HttpOnly identity cookie.
    visitWrites.current=visitWrites.current.then(async()=>{
      await ensureActor();
      const response=await fetch('/api/history',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,pageId,question:text,legacy}),keepalive:true});
      // A visit the server rejects outright (deleted or private page, invalid entry) can never succeed; drop it.
      if(response.status>=400&&response.status<500){failedVisits.current.delete(id);if(!failedVisits.current.size)setHistorySaveError('');return;}
      if(!response.ok)throw new Error('Some visits could not be saved.');
      failedVisits.current.delete(id);if(!failedVisits.current.size)setHistorySaveError('');
    }).catch(()=>{if(!legacy){failedVisits.current.set(id,{pageId,text,id,legacy});setHistorySaveError('Some visits could not be saved.');}});
  }
  function recordHistory(page:string,text:string){
    const entry={key:crypto.randomUUID(),page,question:text};
    saveVisit(page,text,entry.key);
    trail.current=trail.current.slice(0,position.current+1).concat(entry);
    position.current=trail.current.length-1;
    setHistoryPosition(position.current);setHistoryLength(trail.current.length);
    history.pushState({question:text,samepageKey:entry.key},'', pageAddress(page));
    try{sessionStorage.setItem('samepage-navigation',JSON.stringify(trail.current));}catch{}
  }
  function captureSelection(){
    const selection=window.getSelection();if(!selection||!selection.rangeCount||selection.isCollapsed){setPending(null);return;}
    const range=selection.getRangeAt(0),root=article.current;
    if(!root?.contains(range.startContainer)||!root.contains(range.endContainer)){setPending(null);return;}
    const fragment=range.cloneContents();fragment.querySelectorAll('.citation,.sources,.wiki-contents,.internal-track').forEach(node=>node.remove());
    const quote=(fragment.textContent||'').trim();if(!quote||quote.length>4000){setPending(null);return;}
    const segments:Highlight['segments']=[];
    for(const span of root.querySelectorAll<HTMLElement>('[data-text-id]')){
      if(!range.intersectsNode(span))continue;
      let start=0,end=span.textContent?.length||0;
      if(span.contains(range.startContainer)){const prefix=document.createRange();prefix.selectNodeContents(span);prefix.setEnd(range.startContainer,range.startOffset);start=prefix.toString().length;}
      if(span.contains(range.endContainer)){const prefix=document.createRange();prefix.selectNodeContents(span);prefix.setEnd(range.endContainer,range.endOffset);end=prefix.toString().length;}
      if(end>start)segments.push({node:span.dataset.textId!,start,end});
    }
    setPending(segments.length?{quote,segments}:null);
  }
  function addHighlight(jump:boolean){
    if(!pending||!selected)return;
    const next=pending;
    setHighlights(all=>({...all,[selected.id]:[...(all[selected.id]||[]).filter(h=>JSON.stringify(h.segments)!==JSON.stringify(next.segments)),next]}));
    setPending(null);window.getSelection()?.removeAllRanges();
    if(jump)search(next.quote);
  }
  const request = useRef<AbortController | null>(null);

  const captureRef=useRef(captureSelection);captureRef.current=captureSelection;
  useEffect(()=>{let timer:ReturnType<typeof setTimeout>;const update=()=>{clearTimeout(timer);timer=setTimeout(()=>captureRef.current(),80);};document.addEventListener('selectionchange',update);return()=>{clearTimeout(timer);document.removeEventListener('selectionchange',update);};},[]);
  // The site finds pages by search: text a reader opens as a question goes to the search page.
  function search(text:string){const q=text.trim();if(q)location.assign(localePath('/search?q='+encodeURIComponent(q.slice(0,200)),locale));}

  const restore = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const id = new URLSearchParams(location.search).get('page');
    setError('');
    setPending(null);
    const idx=trail.current.findIndex(entry=>entry.key===history.state?.samepageKey);
    if(idx>=0){position.current=idx;setHistoryPosition(idx);}
    setStatus('');
    setBusy(false);
    setSelected(null);
    if (!id) { void ensureActor().catch(()=>{}); return; }
    setBusy(true);
    try {
      await ensureActor();
      const result = await readResponse(await navigationRequest('/api/pages/' + encodeURIComponent(id), {
        cache: 'no-store', signal: controller.signal,
      }));
      if (controller.signal.aborted) return;
      const text=typeof history.state?.question==='string'&&history.state.question.trim()?history.state.question:result.page.question||result.page.title;
      setSelected(result.page);
      saveVisit(result.page.id,text);
      if(result.page.id!==id){setStatus('Redirected to '+result.page.title);history.replaceState({...history.state,question:text},'', pageAddress(result.page.id));}
    } catch (e) {
      if (!controller.signal.aborted) setError(navigationError(e,'Could not open this answer.'));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }, []);
  useEffect(() => {
    try{const stored=JSON.parse(sessionStorage.getItem('samepage-navigation')||'[]');if(Array.isArray(stored)&&stored.every(e=>typeof e.key==='string'&&typeof e.question==='string'))trail.current=stored;}catch{}
    for(const entry of trail.current){if(entry.page)saveVisit(entry.page,entry.question,entry.key,true);}
    let idx=trail.current.findIndex(e=>e.key===history.state?.samepageKey);
    if(idx<0){const key=crypto.randomUUID(),entry={key,page:new URLSearchParams(location.search).get('page'),question:''};let previous=-1;try{const pending=JSON.parse(sessionStorage.getItem('samepage-link-navigation')||'null');sessionStorage.removeItem('samepage-link-navigation');if(pending&&Date.now()-pending.time<60000)previous=trail.current.findIndex(e=>e.key===pending.from);}catch{}trail.current=previous>=0?trail.current.slice(0,previous+1).concat(entry):[entry];history.replaceState({...history.state,samepageKey:key},'');idx=trail.current.length-1;}
    try{sessionStorage.setItem('samepage-navigation',JSON.stringify(trail.current));}catch{}
    position.current=idx;setHistoryPosition(idx);setHistoryLength(trail.current.length);
    void restore();
    const onHistory = () => { void restore(); };
    const onPageLink=(event:MouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;const anchor=(event.target as Element)?.closest?.('a[href]') as HTMLAnchorElement|null;if(!anchor||anchor.target&&anchor.target!=='_self'||anchor.hasAttribute('download'))return;const url=new URL(anchor.href,location.href);if(url.origin!==location.origin||!(url.pathname==='/'&&url.searchParams.has('page')))return;try{sessionStorage.setItem('samepage-link-navigation',JSON.stringify({from:history.state?.samepageKey,time:Date.now()}));}catch{}};
    window.addEventListener('click',onPageLink);
    window.addEventListener('popstate', onHistory);
    return () => {
      request.current?.abort();
      window.removeEventListener('click',onPageLink);
      window.removeEventListener('popstate', onHistory);
    };
  }, [restore]);

  async function openInternal(link:InternalLink){
    if(busy)return;
    request.current?.abort();const controller=new AbortController();request.current=controller;
    setBusy(true);setError('');setStatus('Opening saved page…');setPending(null);window.getSelection()?.removeAllRanges();
    try{
      await ensureActor();
      const result=await readResponse(await navigationRequest('/api/pages/'+encodeURIComponent(link.targetId),{cache:'no-store',signal:controller.signal}));
      if(controller.signal.aborted)return;
      setSelected(result.page);recordHistory(result.page.id,link.quote);setStatus('Opened '+result.page.title);
    }catch(e){if(!controller.signal.aborted){setStatus('');setError(navigationError(e,'Could not open this page.'));}}
    finally{if(!controller.signal.aborted)setBusy(false);}
  }

  // Print report: the browser's print-to-PDF renders the page as a report.
  // Collapsed sections open and the page chrome hides through print styles;
  // sandboxed panels, charts and maps print as rendered at that moment.
  function printReport(){
    const root=document.documentElement,opened=[...document.querySelectorAll<HTMLDetailsElement>('article.answer details:not([open])')];
    for(const d of opened)d.open=true;
    root.dataset.print='report';
    const done=()=>{delete root.dataset.print;for(const d of opened)d.open=false;window.removeEventListener('afterprint',done);};
    window.addEventListener('afterprint',done);
    setTimeout(()=>{window.print();setTimeout(()=>{if(root.dataset.print)done();},60000);},150);
  }

  const visiblePage=selected;
  const articleView=visiblePage?<AnswerText pageId={visiblePage.id} concepts={concepts} sources={visiblePage.sources} labels={visiblePage.labels} title={visiblePage.title} summary={visiblePage.summary} body={visiblePage.labels.templateId==='disambiguation-v1'&&!visiblePage.labels.richContent?'':visiblePage.body} highlights={highlights[visiblePage.id]||[]} links={visiblePage.links||[]} onOpen={link=>void openInternal(link)} onJump={highlight=>{window.getSelection()?.removeAllRanges();search(highlight.quote);}}>{visiblePage.labels.templateId==='disambiguation-v1'&&!visiblePage.labels.richContent&&visiblePage.labels.indexEntries&&<DisambiguationIndex entries={visiblePage.labels.indexEntries} onOpen={search} disabled={busy}/>} {visiblePage.dynamic?.chart&&visiblePage.dynamic.dataset&&<Dashboard tableFirst={visiblePage.labels.templateId==='table-v1'} key={'chart:'+visiblePage.id} chart={visiblePage.dynamic.chart} dataset={visiblePage.dynamic.dataset}/>}</AnswerText>:null;
  return <UiContext.Provider value={ui}><div className="browser-shell" lang={locale}>
    <header className="browser-toolbar">
      <a className="browser-brand" href="/" title={t("Home")} aria-label={SITE_NAME}><Layers size={22} aria-hidden="true"/><span>{SITE_NAME}</span></a>
      <div className="history-controls">
        <button type="button" aria-label={t("Back")} title={t("Back")} disabled={historyPosition===0&&!busy} onClick={()=>{if(busy)void restore();else history.back();}}><ArrowLeft size={19}/></button>
        <button type="button" aria-label={t("Forward")} title={t("Forward")} disabled={historyPosition>=historyLength-1} onClick={()=>history.forward()}><ArrowRight size={19}/></button>
        <HistoryMenu disabled={busy} saveError={historySaveError} beforeLoad={()=>{for(const visit of [...failedVisits.current.values()])saveVisit(visit.pageId,visit.text,visit.id,visit.legacy);return visitWrites.current;}} onOpen={(entry:HistoryEntry)=>void openInternal({id:entry.id,targetId:entry.pageId,targetTitle:entry.title,quote:entry.question||entry.title,segments:[]})}/>
      </div>
      <SearchBox/>
      <LanguageSwitcher/>
      <ThemeToggle label={t("Switch theme")}/>
      {user?<a className="account-link signed-in" href={localePath('/me',locale)} title={t("Signed in as ") + user.name}><span className="account-avatar" aria-hidden="true">{user.name.slice(0,1).toUpperCase()}</span><span className="account-name">{user.name.split(' ')[0]}</span></a>
      :<a className="account-link" href={signIn} target="_top" title={t("Sign in with Google")}>{t("Sign in")}</a>}
    </header>
    <main className="browser-content" aria-busy={busy}>
      {error && <div className="request-error" role="alert">{t(error)}</div>}
      {status && <div className="navigation-status" role="status">{busy ? <LoaderCircle size={15} className="spinner"/> : <Check size={15}/>} {t(status)}</div>}
      {visiblePage ? <article className={'answer template-'+(visiblePage.labels.templateId||'wiki-v1')} lang={visiblePage.language==='und'?undefined:visiblePage.language} dir={['ar','he','fa','ur','ps','dv','yi'].includes(visiblePage.language)?'rtl':'ltr'}>
        <div className="context-actions"><div className="context-action-buttons"><button type="button" onClick={printReport} disabled={busy} title={t("Print this page as a PDF report")}><Printer size={15}/>{t("Print report")}</button></div></div>
        <div>
        <header className="print-report-header" aria-hidden="true"><span>{SITE_NAME} · {t("Report")}</span><span>{visiblePage.question&&visiblePage.question!==visiblePage.title?visiblePage.question:""}</span><span>{new Date().toLocaleString(locale)} · {typeof location!=="undefined"?location.origin+"/?page="+visiblePage.id:""}</span></header>
        <div className="page-meta"><span>{visiblePage.category}</span><div className="page-visibility">
          {visiblePage.visibility === 'public' ? <Globe2 size={14}/> : <LockKeyhole size={14}/>}
          <span>{pageAccess(visiblePage)==='private'?t("Private"):pageAccess(visiblePage)==='public-write'?t("Public read & write"):t("Public read only")}</span>
        </div></div>
        <div className="selection-tools" aria-live="polite">
          {pending ? <><span className="selection-quote">“{pending.quote}”</span><button type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>addHighlight(false)} disabled={busy}><Highlighter size={14}/>{t("Highlight")}</button><button type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>addHighlight(true)} disabled={busy}>{t("Highlight & open")}<ArrowRight size={14}/></button></> : <span>{visiblePage.labels.templateId==='disambiguation-v1'?t("Choose the meaning or topic you want to explore."):t(conceptStatus)||t("Select text to highlight it or open it as a question.")}{(conceptStatus.includes('could not')||conceptStatus.includes('still'))&&<button onClick={()=>setConceptAttempt(n=>n+1)}>{t("Retry")}</button>}</span>}
        </div>
        <div>
        <div ref={article} onMouseUp={captureSelection} onKeyUp={captureSelection} onTouchEnd={()=>setTimeout(captureSelection,0)}>
          {articleView}
        </div>
        </div>
        <div></div>
        <div className="saved-note">{t('Saved {date} · {count} questions linked',{date:new Date(visiblePage.createdAt).toLocaleDateString(locale),count:visiblePage.questionCount})}</div>
        </div>
      </article> : !busy && <HomePage nodes={nodes} popular={popular}/>}
    </main>
  </div></UiContext.Provider>;
}
