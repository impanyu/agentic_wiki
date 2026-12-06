import type {EntityDb} from '@/app/entity-db/client';
import type {Value} from './script';
// The platform's own operations as tools. Every background program the platform runs is one of these operations (the
// work itself, written in the host language) called from a job script (app/jobs/builtin.ts: when it runs, in what
// order, with what parameters). Nothing runs in the background outside a job, so every program can be seen, run by
// hand, rescheduled or paused with the same three job tools the agents use for their own scripts.
export type Layer='source'|'data'|'refine'|'present'|'audit'|'work';
export type Op={layer:Layer;title:string;run:(db:EntityDb,args:Record<string,Value>)=>Promise<unknown>};
const n=(v:Value|undefined,d:number,max=1e9)=>{const x=Number(v);return Number.isFinite(x)&&x>0?Math.min(max,x):d;};
const off=(name:string)=>({skipped:'switched off ('+name+')'});

export const OPS:Record<string,Op>={
 // ───────────── source layer ─────────────
 'source.sync':{layer:'source',title:'Sync the source specifications from code into the registry',
  run:async db=>(await import('@/app/raw/registry')).syncRawSources(db)},
 'source.check':{layer:'source',title:'Live check of every source (or {only:[ids]}); failures become tasks',
  run:async(db,a)=>(await import('@/app/raw/registry')).checkRawSources(db,{only:Array.isArray(a.only)?a.only.map(String):undefined})},
 'source.aliases':{layer:'source',title:'Map stored source names to their studied source; queue re-sourcing',
  run:async db=>{const m=await import('@/app/raw/aliases');return {...await m.mapSourceAliases(db),...await m.queueResourcing(db)};}},
 'source.registry':{layer:'source',title:'Refresh the health figures of every source in use',
  run:async db=>(await import('@/app/sources/registry')).refreshSourceRegistry(db)},
 'source.onboard':{layer:'source',title:'Profile candidate sources; rebuild the source index when new ones are verified',
  run:async db=>{const r=await (await import('@/app/sources/profiles')).onboardSources(db);
   if(Number(r.verified||0)>0)return {...r,index:await (await import('@/app/framework/source-catalog')).buildSourceIndex(db)};return r;}},
 'source.site_index':{layer:'source',title:'Read pending pages of known source sites into our site index',
  run:async(db,a)=>process.env.SITE_INDEX_FETCH==='0'?off('SITE_INDEX_FETCH'):{fetched:await (await import('@/app/search/site-index')).fetchPending(db,{budgetMs:n(a.budgetMs,50_000,600_000)})}},

 // ───────────── data layer ─────────────
 'data.rules':{layer:'data',title:'Run the collection rules that are due',
  run:async()=>(await import('@/app/teams/schedule')).runDueRecipes()},
 'data.dedup':{layer:'data',title:'Merge certain duplicates (same identifiers, twin measures)',
  run:async(db,a)=>{const d=await import('@/app/entity-db/dedup');const s=await d.dedupSweep(db,n(a.limit,300,5000));const t=await d.measureTwins(db);return {merged:s.merged,twins:t.merged};}},
 'data.dedup_find':{layer:'data',title:'Find likely duplicates for judging',
  run:async(db,a)=>({candidates:await (await import('@/app/entity-db/dedup')).findCandidates(db,n(a.limit,2000,20000))})},
 'data.dedup_judge':{layer:'data',title:'Judge likely duplicates with the model and merge the confirmed ones',
  run:async(db,a)=>(await import('@/app/entity-db/dedup')).resolveCandidates(db,n(a.limit,Number(process.env.DEDUP_RESOLVE_PER_HOUR||1500),20000))},
 'data.fields':{layer:'data',title:'Refresh each class\'s allowed fields and realign recent writes outside the template',
  run:async(db,a)=>{const m=await import('@/app/framework/class-fields');const r=await m.refreshClassFields(db);return {refreshed:r,realigned:await m.realignViolations(db,{limit:n(a.limit,10,200)})};}},
 'data.counts':{layer:'data',title:'Count members and pages per class',
  run:async db=>({done:await (await import('@/app/framework/data-internal')).refreshClassCounts(db).then(()=>true)})},
 'data.measures':{layer:'data',title:'Summarize each class\'s measures (fill rate, range)',
  run:async db=>({summarized:await (await import('@/app/framework/data-internal')).refreshClassMeasures(db)})},
 'data.unit_scale':{layer:'data',title:'Resolve values recorded in the wrong unit scale',
  run:async(db,a)=>(await import('@/app/framework/unit-scale')).resolveScaleConflicts(db,{limit:n(a.limit,5000,20000)})},
 'data.source_scale':{layer:'data',title:'Find whole sources in another scale and isolated extreme values',
  run:async db=>{const m=await import('@/app/framework/unit-scale');const r=await m.resolveSourceScales(db);const x=await m.resolveIsolatedExtremes(db);return {sources:r.found.length,extremes:x.found.length};}},
 'data.countries':{layer:'data',title:'Normalize country values to the country entities',
  run:async db=>({normalized:await (await import('@/app/entity-db/country-subsets')).normalizeCountries(db)})},
 'data.names':{layer:'data',title:'Name values and entities still written as identifiers',
  run:async db=>{const m=await import('@/app/sources/wikidata-labels');let values=0;
   for(let i=0;i<20;i++){const r=await m.resolveIdAttributeValues(db,{limit:400});if(!r.values)break;values+=Number(r.values)||0;}
   await m.resolveIdNames(db);await m.resolveImdbNames(db);await m.resolveOpenAlexNames(db);await m.resolveEnglishNames(db);return {values};}},
 'data.wd_units':{layer:'data',title:'Fix units of values that came from Wikidata',
  run:async db=>(await import('@/app/sources/wikidata-units')).fixWikidataUnits(db)},
 'data.embed':{layer:'data',title:'Prepare search vectors for new entities and rankings',
  run:async()=>{await (await import('@/app/teams/schedule')).fillVectors();return {done:true};}},
 'data.progress':{layer:'data',title:'Refresh each class\'s build progress',
  run:async db=>({classes:await (await import('@/app/work/progress')).refreshClassProgress(db)})},
 'data.members':{layer:'data',title:'Refresh class membership after the tree changed',
  run:async db=>(await import('@/app/entity-db/members')).refreshMembers(db)},
 'data.demand':{layer:'data',title:'Score how much readers want each class',
  run:async db=>(await import('@/app/work/demand')).assessDemand(db)},
 'data.templates':{layer:'data',title:'Write the field template of classes that have none',
  run:async(db,a)=>(await import('@/app/work/template-init')).initTemplatesLocked(db,{limit:n(a.limit,300,2000),concurrency:n(a.concurrency,12,24)})},
 'data.social':{layer:'data',title:'Refresh follower counts from the official platform interfaces',
  run:async db=>(await import('@/app/sources/social')).refreshSocial(db)},
 'data.starter':{layer:'data',title:'Keep the starter loader running (first data for classes that wait)',
  run:async()=>({workers:await (await import('@/app/teams/schedule')).startFastLaneOnce()})},

 // ───────────── refinery ─────────────
 'refine.recompute':{layer:'refine',title:'Recompute the derived measures over a class ({class})',
  run:async(_db,a)=>{if(!a.class)throw new Error('refine.recompute needs {class}.');return {recomputed:await (await import('@/app/teams/schedule')).recomputeIndices(String(a.class))};}},
 'refine.rescale':{layer:'refine',title:'Rescale composite scores to 0–100',
  run:async db=>(await import('@/app/entity-db/repo')).rescaleComposites(db)},

 // ───────────── presentation ─────────────
 'page.rebuild':{layer:'present',title:'Rebuild the pages whose data changed and build the ones never built',
  run:async()=>(await import('@/app/teams/schedule')).refreshPageData()},
 'page.stats':{layer:'present',title:'Refresh the counts shown on directory pages',
  run:async db=>({topics:await (await import('@/app/entity-db/pages')).refreshTopicStats(db)})},
 'page.translate':{layer:'present',title:'Keep content translation running',
  run:async()=>({texts:await (await import('@/app/teams/schedule')).translateContent()})},
 'page.translate_landing':{layer:'present',title:'Queue the landing pages for translation ahead of readers',
  run:async()=>({queued:await (await import('@/app/teams/schedule')).pretranslateLanding()})},
 'page.intros':{layer:'present',title:'Fill missing introductions and pictures of entities',
  run:async()=>({entities:await (await import('@/app/teams/schedule')).enrichEntities()})},
 'page.topic_text':{layer:'present',title:'Write reader descriptions for directory nodes that lack one',
  run:async(db,a)=>{const m=await import('@/app/entity-db/topic-text');return {moved:await m.separateBriefs(db),written:await m.describeTopics(db,{limit:n(a.limit,60,500)})};}},
 'page.rehome':{layer:'present',title:'Put each class and ranking under the directory node named for it',
  run:async db=>{const m=await import('@/app/work/placement');const r=await m.rehomeClasses(db);return {classes:r.length,rankings:await m.rehomeRankings(db)};}},
 'page.placement':{layer:'present',title:'Review where pages sit in the site map (when switched on)',
  run:async(db,a)=>{if(!(await db.query(`select 1 from platform_state where key='placement.auto' and value = 'true'::jsonb`)).rows.length)return off('placement.auto');
   const out=await (await import('@/app/work/placement')).auditPlacement(db,{parents:n(a.parents,12,400)});return {moved:out.moved.length,failed:out.failed.length};}},
 'page.split':{layer:'present',title:'Judge how the next nodes of the tree divide (proposals only)',
  run:async(db,a)=>process.env.SPLIT_SWEEP!=='1'?off('SPLIT_SWEEP'):(await import('@/app/teams/trunk')).splitSweep(db,n(a.nodes,Number(process.env.SPLIT_SWEEP_NODES||12),100))},
 'page.country_subsets':{layer:'present',title:'Create per-country rankings where a class has enough members',
  run:async db=>(await import('@/app/entity-db/country-subsets')).countrySubsets(db)},

 // ───────────── audit ─────────────
 'audit.links':{layer:'audit',title:'Open a sample of pages and every link on them',
  run:async db=>(await import('@/app/ops/link-check')).linkCheck(db)},
 'audit.site_review':{layer:'audit',title:'Read one topic as a reader and record what is wrong',
  run:async()=>(await import('@/app/teams/site-review')).siteReviewOnce()},
 'audit.qa':{layer:'audit',title:'The quality gate over the next slice of rankings',
  run:async(db,a)=>{const r=await (await import('@/app/teams/qa')).qaSweep(db,()=>{},{limit:n(a.limit,150,2000)});return {checked:r.checked,held:r.held.length,released:r.released.length,queued:r.queued.length};}},
 'audit.framework':{layer:'audit',title:'Look for signs that the framework itself is failing',
  run:async db=>(await import('@/app/ops/framework-signals')).frameworkSignals(db)},

 // ───────────── orchestration ─────────────
 'work.triggers':{layer:'work',title:'Turn reports, issues and readers\' queries into tasks, then run every check',
  run:async db=>(await import('@/app/work/triggers')).runTriggers(db,undefined,{plan:false})},
 'work.digest':{layer:'work',title:'The digest of the whole build (for planning)',
  run:async db=>(await import('@/app/work/plan')).planDigest(db)},
 'work.cleanup':{layer:'work',title:'Drop old run reports and events',
  run:async(db,a)=>{const days=n(a.days,14,365);
   const r=await db.query<{n:number}>(`with d as (delete from job_runs where started_at < now() - $1::float8 * interval '1 day' returning 1) select count(*)::int n from d`,[days]);
   const e=await db.query<{n:number}>(`with d as (delete from platform_events where at < now() - $1::float8 * interval '1 day' returning 1) select count(*)::int n from d`,[Math.min(days,7)]);
   return {runs:r.rows[0]?.n??0,events:e.rows[0]?.n??0};}},
 // Waking an agent is a tool like any other: a job that calls it on a timer or an event is that agent's trigger.
 'task.set':{layer:'work',title:'Give an agent a task ({pool, kind, target, priority, payload})',
  run:async(db,a)=>{const pool=String(a.pool||''),kind=String(a.kind||'');
   if(!['collector','editor','reviewer','manager','keeper'].includes(pool))throw new Error('task.set: pool must be collector, editor, reviewer, manager or keeper.');
   if(!kind)throw new Error('task.set: kind is required.');
   const within=Number(a.notWithinDays)||0;const target=String(a.target||'');
   if(within>0&&(await db.query(`select 1 from work_tasks where kind=$1 and target=$2 and created_at > now() - $3::float8 * interval '1 day' limit 1`,[kind,target,within])).rows.length)return {created:false,skipped:'asked within the last '+within+' days'};
   const {enqueue}=await import('@/app/work/queue');
   return enqueue(db,{kind,pool:pool as 'collector',target,priority:n(a.priority,50,100),payload:(a.payload&&typeof a.payload==='object'&&!Array.isArray(a.payload)?a.payload:{}) as Record<string,unknown>,requestedBy:String(a.by||'job')});}},
};

// Who may call what. The four layers are ordered: a job uses its own layer's tools and the layers below. Audit and
// orchestration are modules beside the layers and reach all of them. Giving a task is open to every layer.
const ORDER:Layer[]=['source','data','refine','present'];
export function toolsFor(layer:Layer):string[]{
 const i=ORDER.indexOf(layer);
 return Object.keys(OPS).filter(k=>k==='task.set'||i<0||ORDER.indexOf(OPS[k].layer)>=0&&ORDER.indexOf(OPS[k].layer)<=i);
}
export const LAYERS:Layer[]=['source','data','refine','present','audit','work'];
