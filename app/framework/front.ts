// The front desk of the Presentation layer: the agent every reader's words go through ("guide", an object of class
// agent). Words become an address: a page that exists, with the parameters its page class declares. How it knows:
//  - the page classes say what each kind of page shows and which parameters its address takes (./presentation.ts);
//  - the pages that exist are found by name and by meaning (the site's search);
//  - the classes the words are about say which fields a parameter may name (./ask.ts).
// One model call decides among three outcomes: a page (with parameters), no page yet (the editors are asked for
// one), or a problem the reader reports (passed to the manager). What it decided is kept as an object of class
// "asked": the same words are answered from it, without the model. A name typed as it is needs no agent at all.
//
// What a reader may see is not the guide's to decide, and nothing it is told in words can change it:
//  - everything read for a reader is read AS that reader (a caller carrying the user): the platform's exit leaves out
//    what they may not read before the model sees anything, so the model cannot give away what it never had;
//  - the model only chooses: the page must be one the program found for this reader, the parameters ones the page
//    class declares; the page itself checks the reader again when it is opened (an administrator's page stays one);
//  - the guide writes two things only, as itself: a request (to the editors, to the manager) and what was asked.
//    What was asked is readable by no more people than what was read to answer it (the store narrows it), and such
//    an answer is kept for that reader alone.
import type {EntityDb} from '@/app/entity-db/client';
type Row=Record<string,unknown>;
export type Hit={kind:string;title:string;subtitle:string;href:string;score:number};
export type Turn={led_to:'page'|'none'|'problem';href?:string;title?:string;say:string};
const LAYERS=['source','data','refine','present','audit','work'];
const CLASS=`class asked {
  @layer present
  @title "A reader's question"
  @means "What a reader asked in words and where the guide led them: a page with its parameters, no page yet (the editors were asked), or a problem passed to the manager."
  text: text, required "The words, as asked"
  lang: text "The reader's language"
  led_to: text, required "page, none or problem"
  href: text "The page, with its parameters"
  title: text "The page's title"
  say: text "What the reader was told"
}`;
let ready:Promise<unknown>|null=null;
const guide=(who:string)=>({writes:['present'],sees:LAYERS,by:'guide:'+who});
const norm=(t:string)=>t.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// At most 6 new questions a minute from one address reach the model.
const hits=new Map<string,{at:number;n:number}>();
function limited(ip:string):boolean{const now=Date.now();const h=hits.get(ip);if(!h||now-h.at>60_000){hits.set(ip,{at:now,n:1});if(hits.size>20000)hits.clear();return false;}h.n++;return h.n>6;}
// The parameters a page of this kind takes, from its page class's address ("/{path}?rank={measure}&year={period}").
function paramsOf(path:string):string[]{return [...(path.split('?')[1]||'').matchAll(/([a-z_]+)=\{/g)].map(m=>m[1]);}

// When the program is sure by itself, no model is asked: every word of what was typed is explained by ONE candidate
// page — by its title, by a field of the classes the words are about (then that field orders the page), or by being
// a word of ordering ("largest", "top") or of grammar. One word left unexplained and the program does not decide
// (a reader reporting a problem always leaves some). Titles and field names are English: other languages go to the model.
const ORDER=new Set(['largest','biggest','highest','most','top','best','greatest','longest','tallest','richest','oldest','smallest','lowest','least','shortest','fewest','youngest','poorest','ranking','rankings','ranked','rank','list','by']);
const GRAMMAR=new Set(['the','a','an','of','in','on','for','to','and','with','is','are','was','what','which','who','where','how','many','much','has','have','does','do','world','all','show','me','page']);
const stem=(w:string)=>w.length>4&&w.endsWith('ies')?w.slice(0,-3)+'y':w.length>3&&/(ch|sh|x|ss|z)es$/.test(w)?w.slice(0,-2):w.length>3&&w.endsWith('s')&&!w.endsWith('ss')?w.slice(0,-1):w;
const content=(t:string)=>[...new Set(norm(t).split(' ').filter(w=>w&&!ORDER.has(w)&&!GRAMMAR.has(w)).map(stem))];
export function sure(words:string,candidates:{href:string;kind:string;title:string}[],classes:Row[]):{href:string;title:string;rank?:string}|null{
 const q=content(words);if(!q.length)return null;
 const fields=classes.flatMap(c=>((c.fields||[]) as Row[]).map(f=>({key:String(f.key),words:content(String(f.key).replace(/_/g,' '))})));
 const found:{href:string;title:string;rank?:string;order:number}[]=[];
 candidates.forEach((c,i)=>{
  const title=content(c.title);if(!q.some(w=>title.includes(w)))return;
  const rest=q.filter(w=>!title.includes(w));const extra=title.filter(w=>!q.includes(w)).length;
  if(!rest.length){found.push({href:c.href,title:c.title,order:extra*100+i});return;}
  if(c.kind!=='ranking'||c.href.includes('?'))return;
  // The words left name one field: the one with the fewest words of its own beyond them; two equally near, not sure.
  const near=fields.filter(f=>rest.every(w=>f.words.includes(w))).map(f=>({f,more:f.words.length-rest.length})).sort((x,y)=>x.more-y.more);
  if(!near.length||(near[1]&&near[1].more===near[0].more&&near[1].f.key!==near[0].f.key))return;
  found.push({href:c.href,title:c.title,rank:near[0].f.key,order:10_000+extra*100+i});});
 if(!found.length)return null;
 const best=found.sort((x,y)=>x.order-y.order)[0];
 return {href:best.href,title:best.title,...(best.rank?{rank:best.rank}:{})};
}

export async function receive(db:EntityDb,a:{text:string;locale:string;nodes:Hit[];entities:Hit[];ip:string;user?:string;about?:{classes:Row[];examples:Row[]}}):Promise<Turn|null>{
 const text=a.text.trim().slice(0,300),key=norm(text);if(!key)return null;
 // A name typed as it is, or a word or two that found pages: a lookup, not a question.
 const all=[...a.nodes,...a.entities];
 if(all.some(h=>h.score===0)||(key.split(' ').length<=2&&all.length))return null;
 const o=await import('@/app/objects/store');
 // Two callers: the reader (reads only, and only what is theirs or public) and the guide itself (its two writes).
 // seen: what was read for this answer bounds who may read what is kept of it.
 const who=a.user||'guest',seen:{readers:string[]|null}={readers:null};
 const reader={writes:[] as string[],sees:LAYERS,by:'user:'+who,user:who,seen};const me={...guide(who),seen};
 // The guide is an agent the manager keeps: paused, readers get the plain search.
 const self=await o.get(db,me,{class:'agent',id:'guide'}).catch(()=>null) as Row|null;
 if(!self||String(self.status||'active')!=='active')return null;
 ready??=o.define(db,{writes:LAYERS,sees:LAYERS,by:'platform'},{source:CLASS,reason:'the guide keeps what it was asked'}).catch(e=>{ready=null;throw e;});await ready;
 const {createHash}=await import('node:crypto');const idOf=(x:string)=>createHash('sha1').update(x).digest('hex').slice(0,20);
 // Kept for everyone when only public things were read; for this reader alone otherwise.
 const open=idOf(a.locale+'|'+key),own=idOf(a.locale+'|'+key+'|'+who);
 const known=(await o.get(db,reader,{class:'asked',id:own}).catch(()=>null)||await o.get(db,reader,{class:'asked',id:open}).catch(()=>null)) as Row|null;
 // Asked before: a page is given again; "no page yet" is asked anew after a week (one may exist by then).
 if(known&&(known.led_to==='page'||Date.now()-new Date(String(known.updated_at)).getTime()<7*86400_000))return {led_to:known.led_to as Turn['led_to'],href:known.href?String(known.href):undefined,title:known.title?String(known.title):undefined,say:String(known.say||'')};
 const p=await import('./presentation');const {understand}=await import('./ask');
 const pageClasses=[...p.FRAMEWORK_PAGES,...await p.projectPages(db)].map(c=>({kind:c.name,shows:c.means,address:c.path,parameters:paramsOf(c.path)}));
 const about=a.about||await understand(text).catch(()=>({classes:[] as Row[],examples:[] as Row[]}));
 const candidates=all.slice(0,24).map(h=>({href:h.href,kind:h.kind==='entity'?'member':h.kind==='topic'?'directory':'ranking',title:h.title,about:h.subtitle}));
 let turn:Turn;
 const own_=sure(text,candidates,about.classes);
 if(own_){turn={led_to:'page',href:own_.href+(own_.rank?'?rank='+encodeURIComponent(own_.rank):''),title:own_.title,say:''};}
 else{
  if(limited(a.ip))return null;
  const {respond}=await import('@/app/llm');
  const textOf=(x:unknown)=>((x as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(y=>y.content||[]).map(y=>y.type==='output_text'?y.text||'':'').join('');
  const request={store:false,
   instructions:`You are the guide of a reference site: a reader typed something, and you lead them to the page that answers it. Decide one of:
 - {"led_to":"page","href":"<the href of one of the candidate pages, exactly>","params":{"<parameter>":"<value>"},"say":"<one short sentence: what the page shows for their question>"} — a candidate page answers it. params: only parameters its kind of page declares (page_kinds), and only when the question needs them: rank = the key of a field of the page's class (classes[].fields) to order by, year = a year.
 - {"led_to":"none","wanted":"<the page that would answer it, in a few words>","say":"<one short sentence: there is no page for this yet and the editors have been asked>"} — no candidate answers it. Never send a reader to a page that does not answer the question.
 - {"led_to":"problem","about":"<href of the page concerned, or empty>","problem":"<the problem in one sentence>","say":"<one short sentence thanking them: it has been passed to the people who run the site>"} — the reader is not asking for information but reporting something wrong with the site or its data, or complaining.
 Write "say" in the reader's language (${a.locale}). JSON only.`,
   input:JSON.stringify({reader_typed:text,candidate_pages:candidates,page_kinds:pageClasses,classes:about.classes.slice(0,4),members_named:about.examples}),text:{format:{type:'json_object'}},max_output_tokens:500};
  // The models that answer a waiting reader in seconds first; when none has room, those of short background work.
  const one=(cls:string,ms:number)=>respond({class:cls,...request} as never,AbortSignal.timeout(ms)).then(x=>JSON.parse(textOf(x)) as Row);
  const j=await one('instant',25_000).catch(()=>one('fast',40_000)).catch(e=>{console.warn('guide: no answer from the model',String((e as Error).message).slice(0,200));return null;});
  if(!j)return null;
  const say=String(j.say||'').slice(0,300);
  if(j.led_to==='page'){
   const c=candidates.find(x=>x.href===String(j.href||''));if(!c)return null;
   // Only the parameters the page's class declares; a field to order by must be one of a class the words are about.
   const allowed=pageClasses.find(k=>k.kind===c.kind)?.parameters||[];const fields=new Set(about.classes.flatMap(k=>((k.fields||[]) as Row[]).map(f=>String(f.key))));
   const q=new URLSearchParams();
   for(const [k,v] of Object.entries((j.params&&typeof j.params==='object'?j.params:{}) as Row)){const val=String(v??'').trim();if(!val||!allowed.includes(k))continue;if(k==='rank'&&!fields.has(val))continue;if(k==='year'&&!/^\d{4}$/.test(val))continue;q.set(k,val);}
   turn={led_to:'page',href:c.href+(q.size?(c.href.includes('?')?'&':'?')+q.toString():''),title:c.title,say};
  }else if(j.led_to==='problem'){
   const problem=String(j.problem||text).slice(0,500);
   await o.callTool(db,me,'request.emit',{to:'work',about:String(j.about||'').slice(0,200)||'site',body:{from:'a reader, through the guide',problem,reader_typed:text,language:a.locale}}).catch(e=>console.warn('guide',(e as Error).message));
   turn={led_to:'problem',say};
  }else if(j.led_to==='none'){
   // One request tells the editor there is something to plan (the project keeps the words themselves in its inbox).
   await o.callTool(db,me,'request.emit',{to:'present',about:'inbox',body:{from:'the guide',what:'Readers asked for pages that do not exist yet: read the inbox (question.inbox) and plan the pages worth adding.',latest:{reader_typed:text,wanted:String(j.wanted||'').slice(0,200)}}}).catch(e=>console.warn('guide',(e as Error).message));
   turn={led_to:'none',say};
  }else return null;
 }
 // What a problem report said is not kept as a question.
 if(turn.led_to!=='problem'){const data={text,lang:a.locale,led_to:turn.led_to,href:turn.href||'',title:turn.title||'',say:turn.say};
  const id=seen.readers===null?open:own;const had=await o.get(db,me,{class:'asked',id}).catch(()=>null);
  await (had?o.update(db,me,{class:'asked',id,data,reason:'asked again'}):o.create(db,me,{class:'asked',id,data,reason:'asked',...(seen.readers===null?{}:{readers:[who]})})).catch(e=>console.warn('guide',(e as Error).message));}
 return turn;
}
