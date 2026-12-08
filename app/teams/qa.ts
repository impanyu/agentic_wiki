// Quality gate: program checks every ranking of a topic must pass before it is published. They run in every review
// (their findings are binding issues for their owners, whatever the reviewer concludes) and are offered to the team
// as a tool (quality_check) so the collector and editor can see them before the review does.
import type {Queryable} from '@/app/entity-db/client';
import {listRankingDefs,type RankingDef} from './config';

export type QaIssue={severity:'blocker'|'major';owner:'collector'|'editor';target:string;problem:string;fix:string};

// The minimum a published ranking needs: enough entities to be a ranking, and each criterion measured for most of them.
export const QA={minEntities:1,minCriterionCoverage:0.6,maxCountryShare:0.6};
// A ranking compares its entities on several dimensions: at least this many measures with data.
export const MIN_MEASURES=Number(process.env.RANKING_MIN_MEASURES||5);

// Names a title may use for a country (a ranking limited to one country must say so in its title).
const ALIASES:Record<string,string[]>={'United States':['US','U.S.','USA','American','America'],'United Kingdom':['UK','U.K.','British','Britain','England','Scotland','Wales'],
 'China':['Chinese','PRC'],'Japan':['Japanese'],'Germany':['German'],'France':['French'],'India':['Indian'],'Canada':['Canadian'],'Australia':['Australian'],
 'South Korea':['Korea','Korean'],'Russia':['Russian'],'Brazil':['Brazilian'],'Mexico':['Mexican'],'Italy':['Italian'],'Spain':['Spanish']};
const named=(title:string,country:string)=>[country,...(ALIASES[country]||[])].some(n=>new RegExp('(^|[^A-Za-z])'+n.replace(/[.]/g,'\\.')+'([^A-Za-z]|$)','i').test(title));

type Filter={where:string;args:unknown[]};
// The ranking's membership: its type, narrowed by attribute filters ({"country":"United Kingdom"}, or a list of values).
function membership(def:RankingDef):Filter|null{
 const type=def.scope?.type;if(!type)return null;
 const args:unknown[]=[type];const parts=['e.type=$1::text'];
 for(const [k,v] of Object.entries(def.scope.filters||{})){
  if(v===null||v===undefined||v==='')continue;
  const values=(Array.isArray(v)?v:[v]).map(String);if(!values.length)continue;
  args.push(k,values);parts.push(`e.attributes->>$${args.length-1}::text = any($${args.length}::text[])`);
 }
 return {where:parts.join(' and '),args};
}

export async function checkRanking(db:Queryable,def:RankingDef):Promise<QaIssue[]>{
 const m=membership(def);const t=def.slug;const out:QaIssue[]=[];
 if(!m)return [{severity:'blocker',owner:'editor',target:t,problem:'The ranking has no entity type in its scope.',fix:'save_ranking with scope.type.'}];
 // A whole class (no filter): its counts and measure coverage come from the summaries (class_counts, class_measures),
 // refreshed in the background; a filtered set is counted directly.
 const whole=m.args.length===1;
 const summary=whole?await import('@/app/framework/data-internal').then(async di=>({n:(await di.classMemberCounts(db)).get(String(m.args[0]))||0,ms:await di.classMeasures(db,[String(m.args[0])])})).catch(()=>null):null;
 const n=summary?summary.n:Number((await db.query<{n:number}>(`select count(*)::int n from entities e where ${m.where}`,m.args)).rows[0]?.n||0);
 if(n<QA.minEntities)out.push({severity:'blocker',owner:'collector',target:t,problem:`Only ${n} entities are in this ranking's set (at least ${QA.minEntities} needed).`,fix:'Load the full universe of this type (every market and source), or the editor drops or merges this ranking.'});
 if(!n)return out;
 // Each criterion measured for most of the ranked entities.
 const keys=[...new Set(def.criteria.map(k=>String(k).split('@')[0]).filter(Boolean))];
 if(keys.length){
  const cov=summary?summary.ms.filter(x=>keys.includes(x.metric)).map(x=>({metric:x.metric,n:x.entities})):(await db.query<{metric:string;n:number}>(`select o.metric, count(distinct o.entity_id)::int n from observations o join entities e on e.id=o.entity_id where ${m.where} and o.metric = any($${m.args.length+1}::text[]) group by o.metric`,[...m.args,keys])).rows;
  // Rank what there is: a ranking leaves readers only when none of its entities has any of its criteria.
  if(!cov.some(c=>c.n>0)){
   // What the members do have: often the criteria name keys the data was never stored under.
   const has=summary?summary.ms.map(x=>({metric:x.metric,n:x.entities})).sort((a,b)=>b.n-a.n).slice(0,8):(await db.query<{metric:string;n:number}>(`select o.metric, count(distinct o.entity_id)::int n from observations o join entities e on e.id=o.entity_id where ${m.where} group by o.metric order by 2 desc limit 8`,m.args)).rows;
   out.push({severity:'blocker',owner:has.length?'editor':'collector',target:t,problem:'None of this ranking\'s entities has a value for any of its criteria ('+keys.join(', ')+').'+(has.length?' Its members do have: '+has.map(h=>h.metric+' ('+h.n+')').join(', ')+'.':''),
    fix:has.length?'Rank on the measures the members have (save_ranking with those criteria), and ask the collectors for the missing ones.':'Collect its criteria.'});}
  // A ranking compares its entities: at least 3 measures with data, and never a year or date as what it opens on
  // (when something began describes it; it does not rank it).
  {const {DESCRIPTIVE}=await import('@/app/work/triggers');const measured=keys.filter(k=>!DESCRIPTIVE.test(k)&&(cov.find(c=>c.metric===k)?.n||0)>0);
   if(measured.length<MIN_MEASURES)out.push({severity:'major',owner:'collector',target:t,problem:`Only ${measured.length} measure(s) readers compare have data (${measured.join(', ')||'none'}); a ranking needs at least ${MIN_MEASURES} dimensions (years and dates do not rank).`,fix:'The collector loads the class\'s declared measures (what readers compare — for products what buyers compare: price, user rating, the performance specs, durability, value for money); the editor then ranks by them.'});
   const opens=String(def.config?.default||keys[0]||'').split('@')[0];if(opens&&DESCRIPTIVE.test(opens))out.push({severity:'major',owner:'editor',target:t,problem:`The ranking opens on ${opens}, a date or year.`,fix:'Open it on a measure readers compare (config.default).'});}
  for(const k of keys){const have=cov.find(c=>c.metric===k)?.n||0;const share=have/n;
   // The criterion the ranking opens on, or one barely measured, leaves readers a list of "no data": a blocker.
   const main=k===String(def.config?.default||keys[0]).split('@')[0];
   // Only the criterion the ranking opens on can take the ranking away from readers (fewer than minEntities
   // ranked on it); any other criterion just ranks the members that have it, and gaps go to the collector.
   if(main&&have<3)out.push({severity:'major',owner:'collector',target:t+' → '+k,problem:`The ranking opens on ${k}, which only ${have} of its ${n} entities have.`,fix:'Collect it, or the editor opens the ranking on a criterion most entities have (config.default).'});
   else if(share<QA.minCriterionCoverage)out.push({severity:'major',owner:'collector',target:t+' → '+k,problem:`Criterion ${k} is measured for ${have} of ${n} entities (${Math.round(share*100)}%; at least ${Math.round(QA.minCriterionCoverage*100)}% needed).`,fix:'Collect it for the missing entities (other sources and markets), or the editor drops it from this ranking.'});}
 }
 // Indices among the criteria: a stated method naming every input, and every input measured for most entities (an
 // index computed from a few inputs, or from inputs most entities lack, is not what its name says).
 if(keys.length){
  const idx=(await db.query<{key:string;methodology:string;definition:Record<string,unknown>|null}>(`select distinct on (key) key, methodology, definition from metrics where kind='derived' and key=any($1::text[]) order by key, version desc`,[keys])).rows;
  for(const x of idx){
   const inputs=[...new Set((JSON.stringify(x.definition||{}).match(/"(?:metric|key|input)"\s*:\s*"([a-z0-9_]+)"/g)||[]).map(v=>v.replace(/.*"([a-z0-9_]+)"$/,'$1')).filter(k=>k!==x.key))];
   if(String(x.methodology||'').trim().length<120)out.push({severity:'major',owner:'editor',target:t+' → '+x.key,problem:`Index ${x.key} has no stated method (methodology under 120 characters).`,fix:'Define the method: what it measures, each input, weights, normalization, how missing inputs are handled.'});
   if(inputs.length){
    const cov=(await db.query<{metric:string;n:number}>(`select o.metric, count(distinct o.entity_id)::int n from observations o join entities e on e.id=o.entity_id where ${m.where} and o.metric = any($${m.args.length+1}::text[]) group by o.metric`,[...m.args,inputs])).rows;
    for(const k of inputs){const have=cov.find(c=>c.metric===k)?.n||0;
     if(have<QA.minCriterionCoverage*n)out.push({severity:'major',owner:'collector',target:t+' → '+x.key+' ← '+k,problem:`Input ${k} of index ${x.key} is measured for ${have} of ${n} entities.`,fix:'The collector collects the input for the missing entities, or the editor redefines the index with inputs that exist for most entities.'});}
   }
  }
 }
 // The grouping attribute (config.group: country, region, category…) known for nearly every entity, or the groups mislead.
 const group=typeof def.config?.group==='string'?def.config.group:'';
 if(group){const g=Number((await db.query<{n:number}>(`select count(*)::int n from entities e where ${m.where} and coalesce(e.attributes->>$${m.args.length+1}::text,'')<>''`,[...m.args,group])).rows[0]?.n||0);
  if(g<0.8*n)out.push({severity:'major',owner:'collector',target:t+' → '+group,problem:`The grouping attribute ${group} is known for ${g} of ${n} entities (${Math.round(g/n*100)}%; at least 80% needed).`,fix:'Fill the attribute for every entity (from the universe source or another), or the editor removes the grouping.'});}
 // Each criterion carries its history: a measured metric with one or two periods although its source (or another)
 // offers earlier years, and nobody declared that no history exists (declare_no_history).
 if(keys.length){const {coverage}=await import('./tools');
  const gaps=(await coverage(def.scope.type!,keys.join(','),0)).historyGaps;
  for(const g of gaps)out.push({severity:'major',owner:'collector',target:t,problem:g,fix:'Load the earlier years in the metric\'s recipe, or declare_no_history naming the sources checked.'});}
 // A ranking not limited to a country must not be one country's data under a worldwide title. The country is read
 // from any of the usual attributes, so leaving out "country" does not skip the check.
 // Only for types whose schema (its own, inherited along the topic tree, or from an interface) declares a country:
 // a protein or a chemical element has none and is never asked for one.
 const {effectiveType}=await import('@/app/entity-db/inherit');
 const attrs=((await effectiveType(db,def.scope.type!)).schema.attributes as unknown[]||[]).map(a=>typeof a==='string'?a:String((a as {key?:string})?.key??''));
 const placeBound=attrs.some(k=>/^(country|country_code|iso2|iso3)$/i.test(k));
 if(placeBound&&(!def.scope.filters||!Object.keys(def.scope.filters).some(k=>/country|iso|market/i.test(k)))){
  const C="coalesce(nullif(e.attributes->>'country',''),nullif(e.attributes->>'country_code',''),nullif(e.attributes->>'iso2',''),nullif(e.attributes->>'iso3',''))";
  const rows=(await db.query<{c:string;n:number}>(`select ${C} c, count(*)::int n from entities e where ${m.where} and ${C} is not null group by 1 order by 2 desc limit 3`,m.args)).rows;
  const total=Number((await db.query<{n:number}>(`select count(*)::int n from entities e where ${m.where} and ${C} is not null`,m.args)).rows[0]?.n||0);
  const top=rows[0];
  if(top&&total>=0.8*n&&top.n/total>QA.maxCountryShare&&!named(def.title,top.c)){
   const share=Math.round(top.n/total*100);
   out.push({severity:'major',owner:'collector',target:t,problem:`${share}% of this ranking's entities are in ${top.c}, but its title ("${def.title}") presents it as covering everywhere.`,fix:`Collect the other countries' entities and data (each major market's own sources), so the ranking covers what its title says.`});
   out.push({severity:'major',owner:'editor',target:t,problem:`The ranking's title presents ${share}% ${top.c} data as a general ranking.`,fix:`Until the collector covers the other markets, limit the ranking to ${top.c} (scope.filters country, and the title names it), and keep the general ranking unpublished.`});
  }
  // Entities of a place-bound type with no country: the geography of the ranking cannot be checked or shown.
  if(total<0.8*n)out.push({severity:'major',owner:'collector',target:t+' → country',problem:`The country is known for ${total} of ${n} entities.`,fix:'Fill the country attribute for every entity (from the universe source or Wikidata P17).'});
 }
 // Things sold on a market (products, vehicles, industrial goods, software, services): each entity links to its
 // official page (the maker's page for that product, model or service, or the maker's website), not only Wikipedia.
 if(!Object.keys(def.scope.filters||{}).length&&await soldGoods(db,String(def.scope.type||''))){
  const have=Number((await db.query<{n:number}>(`select count(*)::int n from entities e where ${m.where} and exists (select 1 from jsonb_each_text(e.attributes) a
   where a.key ~* '^(product_?(url|page)|official_?(website|site|url|page)|website|homepage|url|manufacturer_url)$' and a.value ~* '^https?://')`,m.args)).rows[0]?.n||0);
  if(have<0.8*n)out.push({severity:'major',owner:'collector',target:t+' → product_url',problem:`Only ${have} of ${n} entities link to their official page. These are things readers can buy: each page should lead to the maker's page for it.`,
   fix:'Record product_url (the manufacturer\'s or provider\'s official page for that exact product, model or service) and official_website (the maker\'s site) for every entity: from the maker\'s site, Wikidata P856, or a web search; a store link (store_url) when there is one.'});
 }
 return out;
}
// Whether a type's entities are sold on a market: its schema says so (sold), or its topic lies under a trunk of goods.
const SOLD_TRUNKS=['electronics','vehicles','health-products','home-garden','style-beauty','hobbies','fitness-outdoors','food-drink','shooting-hunting','family-pets','telecommunications','internet','construction','industry','energy','agriculture'];
async function soldGoods(db:Queryable,type:string):Promise<boolean>{
 const r=(await db.query<{sold:string|null;root:string|null}>(`with recursive up as (select t.id, t.parent_id, t.slug, 0 d from entity_types et join topics t on t.id = et.topic_id where et.type = $1::text
   union all select p.id, p.parent_id, p.slug, up.d + 1 from topics p join up on p.id = up.parent_id where up.d < 20)
  select (select schema->>'sold' from entity_types where type = $1::text) sold, (select slug from up where parent_id is null limit 1) root`,[type])).rows[0];
 if(r?.sold==='true')return true;if(r?.sold==='false')return false;
 return !!r?.root&&SOLD_TRUNKS.includes(r.root);
}

// Every ranking of the topic, plus the topic itself: each entity type of the topic has a main ranking (its whole
// type, no filters) that passes, or the topic page has nothing to show; and no type duplicates another type's
// entities (data about airports belongs on the airports, as metrics, not on a second "airport profile" type).
export async function checkTopic(db:Queryable,topicId:string):Promise<{issues:QaIssue[];failing:string[]}>{
 const defs=await listRankingDefs(db,{topicId});const issues:QaIssue[]=[];const failing=new Set<string>();
 for(const d of defs){const x=await checkRanking(db,d).catch(e=>[{severity:'major' as const,owner:'collector' as const,target:d.slug,problem:'Quality check failed: '+(e as Error).message.slice(0,200),fix:'Check the ranking scope and data.'}]);
  if(x.some(i=>i.severity==='blocker'))failing.add(d.slug);issues.push(...x);}
 const types=(await db.query<{type:string;n:number}>(`select et.type, (select count(*)::int from entities e where e.type=et.type) n from entity_types et where et.topic_id=$1::uuid`,[topicId])).rows;
 for(const {type,n} of types){
  if(n<1)continue;
  const main=defs.filter(d=>d.scope?.type===type&&!Object.values(d.scope.filters||{}).some(v=>v!==null&&v!==''&&!(Array.isArray(v)&&!v.length)));
  if(defs.some(d=>d.scope?.type===type)&&!main.some(d=>!failing.has(d.slug)))
   issues.push({severity:'major',owner:'editor',target:type,problem:main.length?`The main ranking of ${type} (${main.map(d=>d.slug).join(', ')}) does not pass the quality gate, so the topic page has nothing to show.`:`${type} has sub-rankings but no main ranking over the whole type, so the topic page has nothing to show.`,fix:'Save (and get passing) a main ranking over the whole type before its sub-rankings.'});
  const dup=(await db.query<{other:string;k:number}>(`select o.type other, count(distinct e.id)::int k from entities e join entities o on o.type<>e.type and ent_norm(o.name)=ent_norm(e.name)
   where e.type=$1::text group by o.type order by 2 desc limit 1`,[type])).rows[0];
  if(dup&&dup.k>=Math.max(5,0.5*n))issues.push({severity:'major',owner:'collector',target:type,problem:`${dup.k} of the ${n} ${type} entities are also ${dup.other} entities (same names): this type duplicates ${dup.other}.`,fix:`Load its data as metrics and attributes of the ${dup.other} entities, retire the duplicate type, and point its rankings at ${dup.other}.`});
 }
 return {issues,failing:[...failing]};
}

// The whole site, on a schedule. Readers see published rankings and, while a topic is being built, its drafts; a
// ranking with any finding of the gate is "held" instead (readers never see it) and its team is queued for a
// review that fixes it. A held ranking that passes again returns to draft. Returns what it did.
// limit: a slice of the rankings per call, continuing where the last call stopped (qa.cursor), so the sweep advances
// across restarts instead of starting over (a full pass over 23,000 rankings takes hours).
export async function qaSweep(db:Queryable,log:(e:Record<string,unknown>)=>void=()=>{},{limit}:{limit?:number}={}):Promise<{checked:number;held:string[];released:string[];queued:string[]}>{
 let defs=(await listRankingDefs(db)).filter(d=>['published','draft','held'].includes(d.status)).sort((a,b)=>a.slug<b.slug?-1:a.slug>b.slug?1:0);
 if(limit){const cur=String((await db.query<{v:string}>(`select value->>'after' v from platform_state where key='qa.cursor'`)).rows[0]?.v||'');
  const rest=defs.filter(d=>d.slug>cur);defs=(rest.length?rest:defs).slice(0,limit);
  const next=defs.length<limit||!rest.length?'':defs[defs.length-1].slug;
  await db.query(`insert into platform_state(key,value) values ('qa.cursor',jsonb_build_object('after',$1::text)) on conflict (key) do update set value=excluded.value, updated_at=now()`,[next]);}
 const held:string[]=[],released:string[]=[];const topics=new Map<string,string[]>();
 const problems=new Map<string,{ranking:string;severity:string;problem:string;fix:string}[]>();const blockedSet=new Set<string>();let skipped=0;
 for(const d of defs){
  // Each check gets 20 seconds in the database (its own transaction): a slow one is skipped this pass, not left to
  // hold the sweep for good.
  const tx=(db as {tx?:<T>(fn:(q:Queryable)=>Promise<T>)=>Promise<T>}).tx;
  const issues:QaIssue[]|null=await (tx?tx.call(db,async (q:Queryable)=>{await q.query(`set local statement_timeout='20s'`);return checkRanking(q,d);}) as Promise<QaIssue[]>:checkRanking(db,d)).catch(()=>null);
  if(!issues){skipped++;continue;}
  // Only a blocker (the ranking would mislead: too few entities, its main criterion barely measured, a one-country
  // set titled as worldwide) takes a ranking away from readers; other findings stay visible and go to the team to fix.
  // A held ranking returns to the status it had (published, or draft awaiting its review) once it passes.
  const blocked=issues.some(i=>i.severity==='blocker');if(blocked)blockedSet.add(d.slug);
  // A ranking of a class with no members yet is collection work (the class-empty check sends it to the collectors),
  // not something its page's editor can fix: it is not sent to the editor.
  const empty=issues.some(i=>/^Only 0 entities/.test(i.problem));
  if(issues.length&&d.topicId&&!empty){topics.set(d.topicId,[...(topics.get(d.topicId)||[]),d.slug]);
   const l=problems.get(d.topicId)||[];for(const i of issues.slice(0,4))if(l.length<12)l.push({ranking:d.slug,severity:i.severity,problem:i.problem,fix:i.fix});problems.set(d.topicId,l);}
  if(blocked&&d.status!=='held'){await db.query(`update rankings set status='held', config=config||jsonb_build_object('heldFrom',$2::text), updated_at=now() where slug=$1::text`,[d.slug,d.status]);held.push(d.slug);}
  else if(!blocked&&d.status==='held'){const back=String((d.config as {heldFrom?:string}).heldFrom||'published');
   await db.query(`update rankings set status=$2::text, config=config-'heldFrom', updated_at=now() where slug=$1::text`,[d.slug,back==='draft'?'draft':'published']);released.push(d.slug);}
 }
 // The page's editor fixes them through the work queue (the topic teams that used to take these are retired): a
 // held ranking is a page_fix with the gate's findings; a fix already open for the page is not doubled.
 const queued:string[]=[];
 const {send}=await import('@/app/jobs/store');
 for(const [topicId,slugs] of [...topics].sort((a,b)=>Number(b[1].some(x=>blockedSet.has(x)))-Number(a[1].some(x=>blockedSet.has(x))))){
  const t=(await db.query<{slug:string}>('select slug from topics where id=$1::uuid',[topicId])).rows[0];if(!t)continue;
  const r=await send(db,{topic:'page_fix',target:t.slug,priority:slugs.some(x=>blockedSet.has(x))?6:3,from:'qa',
   body:{source:'quality gate',rankings:slugs.slice(0,20),issues:problems.get(topicId)||[]}}).then(x=>({created:!!x.queued.created})).catch(()=>({created:false}));
  if(r.created)queued.push(t.slug);
  if(queued.length>=50)break;// the rest on the next sweep
 }
 log({event:'qa_sweep',checked:defs.length,skipped,from:defs[0]?.slug,held:held.length,released:released.length,queued});
 return {checked:defs.length,held,released,queued};
}
