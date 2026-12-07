import {entityDb} from '@/app/entity-db/client';
import {addRoadmapItem,listRoadmap} from '@/app/entity-db/repo';
import {listRecipes,getEntityType,embedRankings,type Recipe} from './config';
import {embedPending} from '@/app/entity-db/repo';
import {getEmbedder,setEmbedder} from '@/app/entity-db/embeddings';
import {storedEmbedDim} from '@/app/entity-db/schema';
import {embedder as llmEmbedder} from '@/app/llm';
import {runRecipe} from './recipes';
import {topicEditorId} from './tools';
// The crawler's schedule: every minute (the live-agent heartbeat) it runs recipes whose schedule is due, one at
// a time. A failed or drifting run (a site redesign: far fewer rows, a field suddenly empty) marks the recipe
// failed and adds a "refresh" item to the topic plan so the collector repairs it — no person in the loop.
const INTERVAL:Record<string,number>={hourly:3600e3,daily:86400e3,weekly:7*86400e3,monthly:30*86400e3,quarterly:91*86400e3,yearly:365*86400e3};
export function due(r:Pick<Recipe,'schedule'|'status'|'lastRunAt'>,now=Date.now()){
 const every=INTERVAL[r.schedule];if(!every||r.status==='paused'||r.status==='uncurated')return false;
 if(!r.lastRunAt)return true;
 // A failed recipe is retried after a day at most (the collector is repairing it meanwhile).
 const gap=r.status==='failed'?Math.min(every,86400e3):every;
 return now-new Date(r.lastRunAt).getTime()>=gap;
}
// Up to CRAWLER_CONCURRENCY recipes run at once (default 3); each heartbeat starts what is due into free slots.
let running=false,lastRan='';const active=new Set<string>();
const activeTypes=new Set<string>();
export async function runDueRecipes(limit=Math.max(1,Number(process.env.CRAWLER_CONCURRENCY||3))){
 if(running)return {ran:0};running=true;
 try{
  // A long bulk load continuing over many ticks takes turns with the other due recipes.
  // One recipe per entity type at a time: two loads writing the same entities (217 countries from twelve indicator
  // recipes) deadlock each other; different types run side by side.
  const db=await entityDb();const ready=(await listRecipes(db)).filter(r=>due(r)&&!active.has(r.id)&&!activeTypes.has(r.type)).sort((a,b)=>Number(a.id===lastRan)-Number(b.id===lastRan));let ran=0;
  for(const r of ready){
   if(active.size>=limit)break;if(activeTypes.has(r.type))continue;
   lastRan=r.id;active.add(r.id);activeTypes.add(r.type);ran++;
   void runOne(db,r).finally(()=>{active.delete(r.id);activeTypes.delete(r.type);});
  }
  return {ran};
 }finally{running=false;}
}
async function runOne(db:Awaited<ReturnType<typeof entityDb>>,r:Recipe){
 const result=await runRecipe(db,r).catch(e=>({ok:false,steps:[],error:(e as Error).message}));
 // Waiting for our own model: due again in an hour, not a failure.
 if((result as {deferred?:boolean}).deferred){
  const every=INTERVAL[r.schedule]||86400e3;
  await db.query('update recipes set last_run_at = now() - make_interval(secs => $2::double precision) where id=$1::uuid',[r.id,Math.max(0,every-3600e3)/1000]);
  console.log('[crawler]',r.type+'/'+r.name,'deferred (our own model is offline)');return;
 }
 if(!result.ok)await reportFailure(r,result).catch(e=>console.error('crawler: report failed',(e as Error).message));
 // Fresh data: the editors' indices over this type are recomputed from it at once.
 // (With jobs on, the event data.changed starts the job refine.on_new_data, which recomputes them.)
 else if(!(result as {partial?:boolean}).partial){const {jobsOn,emit}=await import('@/app/jobs/store');
  if(jobsOn()&&workQueueOn())await emit(db,'data.changed',{class:r.type,rule:r.name,by:'rule'});
  else await recomputeIndices(r.type).catch(e=>console.error('crawler: index recompute failed',(e as Error).message));}
 console.log('[crawler]',r.type+'/'+r.name,result.ok?((result as {partial?:boolean}).partial?'partial (continues next tick)':'ok'):'failed');
}
async function reportFailure(r:Recipe,result:{steps?:{id:string;ok:boolean;error?:string}[];drift?:string[];error?:string}){
 const db=await entityDb();const t=await getEntityType(db,r.type);const editorId=await topicEditorId(db,t?.topicId??null);if(!editorId)return;
 const title='Repair recipe '+r.type+'/'+r.name;
 // Failing again before the editor's team repaired it: the operators hear of it (one issue per recipe).
 if((await listRoadmap(db,editorId)).some(i=>i.title===title&&(i.status==='pending'||i.status==='running'))){
  const {raiseIssue}=await import('@/app/ops/issues');const f=result.steps?.find(s=>!s.ok);
  await raiseIssue(db,{to:'data',source:'crawler',topic:r.type,severity:'major',title:'Recipe keeps failing: '+r.type+'/'+r.name,
   detail:'It failed again while its repair is still waiting for the team.\nFailed step: '+(f?.id??'-')+'\nError: '+String(f?.error||result.error||'-')+(result.drift?.length?'\nDrift: '+result.drift.join('; '):''),fingerprint:'recipe:'+r.type+'/'+r.name}).catch(()=>{});
  return;}
 const failed=result.steps?.find(s=>!s.ok);
 await addRoadmapItem(db,{editorId,kind:'refresh',title,priority:85,origin:'review',
  spec:{recipe:r.name,type:r.type,failedStep:failed?.id,error:failed?.error||result.error||null,drift:result.drift||null,
   advice:'The source may have changed (redesign, moved URL, renamed fields). Inspect a sample page or response again, fix the steps, save_recipe, run_recipe, then close this item.'}});
}

// Search vectors are prepared ahead of queries: on save, and here on the heartbeat for anything still missing
// (entities loaded by recipes, rankings whose embedding failed at save time).
let embedding=false;
export async function fillVectors(){
 if(embedding)return;embedding=true;
 try{const db=await entityDb();if(!getEmbedder())setEmbedder(t=>llmEmbedder()(t));const e=getEmbedder();if(!e)return;
  await embedRankings(db,e,await storedEmbedDim(db),20);
  await embedPending(db,1000);
 }catch(err){console.warn('vectors: fill failed',(err as Error).message);}finally{embedding=false;}
}

// The manager's daily review and the team queue, on the same heartbeat (one review at a time).
let reviewing=false,lastMaintenance=0,sweeping=false,lastSweep=0,lastSiteReview=0,lastLinkCheck=0,linkChecking=false,lastFieldsRefresh=0,fieldsRefreshing=false;
let lastTriggers=0,triggering=false,siteFetching=false;
export const workQueueOn=()=>process.env.WORK_TASKS==='1';
export async function manageTeams(){
 const {entityDb}=await import('@/app/entity-db/client');const {managerDue,runManagerDaily,runTeamQueue}=await import('./manager');
 const {llmSpend}=await import('@/app/llm');
 const db=await entityDb();
 // The work queue (app/work): triggers every 15 minutes, the pools on every heartbeat. It replaces the topic teams.
 if(workQueueOn()){
  if(!triggering&&Date.now()-lastTriggers>15*60_000){lastTriggers=Date.now();triggering=true;const {runTriggers}=await import('@/app/work/triggers');void runTriggers(db).catch(e=>console.error('[work:triggers] failed',(e as Error).message)).finally(()=>{triggering=false;});}
  // The pools run in the team worker processes (rankwiki-teams@N); here only when WORK_IN_WORKER=1 (a single-process setup).
  if(process.env.WORK_IN_WORKER==='1'){const {runWork}=await import('@/app/work/runner');const started=await runWork().catch(e=>{console.error('[work] failed',(e as Error).message);return [];});if(started.length)console.log('[work] started',started.join(', '));}
 }
 if(!workQueueOn()&&!reviewing&&await managerDue(db)){reviewing=true;void runManagerDaily(e=>console.log('[manager]',JSON.stringify(e))).catch(e=>console.error('[manager] failed',(e as Error).message)).finally(()=>{reviewing=false;});}
 // Every 15 minutes, one sweep at a time: the next nodes of the tree get their division judged (proposals only).
 if(!sweeping&&Date.now()-lastSweep>15*60_000){sweeping=true;lastSweep=Date.now();const {splitSweep}=await import('./trunk');void (process.env.SPLIT_SWEEP!=='1'?Promise.resolve({judged:0}):splitSweep(db,Number(process.env.SPLIT_SWEEP_NODES||12),e=>console.log('[tree]',JSON.stringify(e)))).then(async()=>{const {refreshMembers}=await import('@/app/entity-db/members');const m=await refreshMembers(db);if(m.refreshed)console.log('[members] refreshed',m.refreshed);}).catch(e=>console.error('[tree] sweep failed',(e as Error).message)).finally(()=>{sweeping=false;});}
 // Our site index: pending pages of known data-source sites are read in the background (one request per site at a time).
 if(!siteFetching&&process.env.SITE_INDEX_FETCH!=='0'){siteFetching=true;const {fetchPending}=await import('@/app/search/site-index');
  void fetchPending(db,{budgetMs:50_000}).then(n=>{if(n)console.log('[site-index] fetched',n);}).catch(e=>console.error('[site-index] failed',(e as Error).message)).finally(()=>{siteFetching=false;});}
 // The database's copy of every class's allowed fields (template enforcement), every six hours.
 if(!fieldsRefreshing&&Date.now()-lastFieldsRefresh>6*3600e3){lastFieldsRefresh=Date.now();fieldsRefreshing=true;const {refreshClassFields}=await import('@/app/framework/class-fields');
  // After the refresh, the classes with the most recent writes outside their templates are aligned again (the rework
  // half of the loop: renamed, added as defined fields, or archived), and their counts cleared.
  void refreshClassFields(db).then(async r=>{console.log('[class-fields]',JSON.stringify(r));
   const {realignViolations}=await import('@/app/framework/class-fields');const a=await realignViolations(db,{limit:10});if(a.classes)console.log('[class-fields] realigned',JSON.stringify(a));})
   .catch(e=>console.error('[class-fields] failed',(e as Error).message)).finally(()=>{fieldsRefreshing=false;});}
 // Every link readers can click must open: a sample of pages and all their links, every hour.
 {const every=Number(process.env.LINK_CHECK_MINUTES??60);if(every>0&&!linkChecking&&Date.now()-lastLinkCheck>every*60_000){lastLinkCheck=Date.now();linkChecking=true;const {linkCheck}=await import('@/app/ops/link-check');
  void linkCheck(db).then(r=>console.log('[links]',JSON.stringify(r))).catch(e=>console.error('[links] failed',(e as Error).message)).finally(()=>{linkChecking=false;});}}
 // The site reviewer reads one topic as a reader every SITE_REVIEW_MINUTES (default 20; 0 turns it off).
 {const every=Number(process.env.SITE_REVIEW_MINUTES??20);if(every>0&&Date.now()-lastSiteReview>every*60_000){lastSiteReview=Date.now();const {siteReviewOnce}=await import('./site-review');
  void siteReviewOnce(e=>console.log('[site-review]',JSON.stringify(e))).catch(e=>console.error('[site-review] failed',(e as Error).message));}}
 // Every few hours the manager tends one branch of the tree (missing subtopics, duplicates).
 if(!workQueueOn()&&!reviewing){const {tendTree}=await import('./manager');reviewing=true;void tendTree(e=>console.log('[manager]',JSON.stringify(e))).catch(e=>console.error('[manager] tend failed',(e as Error).message)).finally(()=>{reviewing=false;});}
 // At most hourly: teams return to topics that need them.
 const now=Date.now();if(now-lastMaintenance>3600_000){lastMaintenance=now;
  // Planning first (what to build, the templates to build it from): not behind the slow sweeps below.
  {const {assessDemand}=await import('@/app/work/demand');const {initTemplatesLocked}=await import('@/app/work/template-init');
   void assessDemand(db).then(r=>console.log('[demand]',JSON.stringify(r))).catch(e=>console.error('[demand] failed',(e as Error).message))
    .then(()=>initTemplatesLocked(db,{limit:300,concurrency:12})).then(r=>console.log('[templates]',JSON.stringify(r))).catch(e=>console.error('[templates] failed',(e as Error).message));}
  const {scheduleMaintenance}=await import('./manager');const {dedupSweep,findCandidates,resolveCandidates}=await import('@/app/entity-db/dedup');await dedupSweep(db,300).then(r=>r.merged&&console.log('[dedup] merged',r.merged)).catch(e=>console.error('[dedup] failed',(e as Error).message));{const {measureTwins}=await import('@/app/entity-db/dedup');await measureTwins(db).then(r=>r.merged&&console.log('[dedup] twins merged',r.merged)).catch(e=>console.error('[dedup] twins failed',(e as Error).message));}
  await findCandidates(db,2000).then(n=>n&&console.log('[dedup] candidates',n)).catch(e=>console.error('[dedup] candidates failed',(e as Error).message));
  void resolveCandidates(db,Number(process.env.DEDUP_RESOLVE_PER_HOUR||1500)).then(r=>r.judged&&console.log('[dedup] judged',r.judged,'merged',r.merged)).catch(e=>console.error('[dedup] resolve failed',(e as Error).message));{const cs=await import('@/app/entity-db/country-subsets');await cs.normalizeCountries(db).catch(e=>console.error('[subsets] countries failed',(e as Error).message));await cs.countrySubsets(db).then(r=>r.created&&console.log('[subsets] country rankings created',r.created)).catch(e=>console.error('[subsets] failed',(e as Error).message));}{const {refreshClassProgress}=await import('@/app/work/progress');void refreshClassProgress(db).then(n=>n&&console.log('[progress] classes',n)).catch(e=>console.error('[progress] failed',(e as Error).message));}{const {refreshSourceRegistry}=await import('@/app/sources/registry');void refreshSourceRegistry(db).then(r=>console.log('[sources]',JSON.stringify(r))).catch(e=>console.error('[sources] failed',(e as Error).message));}{const {frameworkSignals}=await import('@/app/ops/framework-signals');void frameworkSignals(db).then(r=>r.raised&&console.log('[framework]',JSON.stringify(r))).catch(e=>console.error('[framework] failed',(e as Error).message));}{const {resolveIdNames,resolveImdbNames,resolveOpenAlexNames}=await import('@/app/sources/wikidata-labels');void resolveIdNames(db).then(()=>resolveImdbNames(db)).then(()=>resolveOpenAlexNames(db)).then(async()=>{const {resolveEnglishNames}=await import('@/app/sources/wikidata-labels');await resolveEnglishNames(db);}).catch(e=>console.error('[wd-labels] failed',(e as Error).message));
  // Attribute values still written as identifiers (country "Q833") are named on their own, not behind the slower name jobs.
  void import('@/app/sources/wikidata-labels').then(async m=>{for(let i=0;i<20;i++){const r=await m.resolveIdAttributeValues(db,{limit:400});if(!r.values)break;}}).catch(e=>console.error('[id-attributes] failed',(e as Error).message));}{const {fixWikidataUnits}=await import('@/app/sources/wikidata-units');void fixWikidataUnits(db).then(r=>console.log('[wd-units]',JSON.stringify(r))).catch(e=>console.error('[wd-units] failed',(e as Error).message));}{const {onboardSources}=await import('@/app/sources/profiles');void onboardSources(db).then(async r=>{console.log('[profiles]',JSON.stringify(r));if(Number(r.verified||0)>0){const {buildSourceIndex}=await import('@/app/framework/source-catalog');console.log('[source-index]',JSON.stringify(await buildSourceIndex(db)));}}).catch(e=>console.error('[profiles] failed',(e as Error).message));}{const {refreshSocial}=await import('@/app/sources/social');void refreshSocial(db).then(r=>console.log('[social]',JSON.stringify(r))).catch(e=>console.error('[social] failed',(e as Error).message));}{const {rescaleComposites}=await import('@/app/entity-db/repo');await rescaleComposites(db).then(r=>r.recomputed.length&&console.log('[composites] rescaled to 0–100',r.recomputed.join(', '))).catch(e=>console.error('[composites] failed',(e as Error).message));}/* the quality gate runs in slices on the stats tick (refreshStats) */const q=workQueueOn()?[]:await scheduleMaintenance(db).catch(e=>{console.error('[queue] maintenance failed',(e as Error).message);return [];});if(q.length)console.log('[queue] queued',q.join(', '));}
 if(!workQueueOn()&&Number(process.env.TEAM_CONCURRENCY||0)>0){const started=await runTeamQueue(async()=>(await llmSpend()).spentUsd,(slug,e)=>console.log('[team:'+slug+']',JSON.stringify(e)));
  if(started.length)console.log('[queue] started',started.join(', '));}
}
// A team worker process (RANKWIKI_ROLE=teams): only runs teams from the shared queue; maintenance stays in the worker.
export async function runTeams(){
 if(workQueueOn()){const {runWork}=await import('@/app/work/runner');const started=await runWork().catch(e=>{console.error('[work] failed',(e as Error).message);return [];});if(started.length)console.log('[work] started',started.join(', '));return;}
 const {runTeamQueue}=await import('./manager');const {llmSpend}=await import('@/app/llm');
 const started=await runTeamQueue(async()=>(await llmSpend()).spentUsd,(slug,e)=>console.log('[team:'+slug+']',JSON.stringify(e)));
 if(started.length)console.log('[queue] started',started.join(', '));
}

// Recomputes every published derived metric (an editor's index) whose scope is this entity type or a type it extends
// (an index invented higher in the tree is computed for every subtype's entities too).
export async function recomputeIndices(type:string):Promise<string[]>{
 const {computeDerivedMetric}=await import('@/app/entity-db/repo');
 const db=await entityDb();
 const rows=(await db.query<{key:string;version:number}>(`select distinct on (key) key, version from metrics where kind = 'derived' and status = 'published'
  and definition->'scope'->>'type' = any($1::text[]) order by key, version desc`,[(await (await import('@/app/entity-db/inherit')).typeChain(db,type)).map(t=>t.type).concat(type)])).rows;
 const done:string[]=[];
 for(const m of rows){try{await computeDerivedMetric(db,m.key,m.version);done.push(m.key);}catch(e){console.warn('index',m.key,(e as Error).message);}}
 if(done.length)console.log('[crawler] recomputed indices',type,done.join(', '));
 return done;
}

// Content translation on the heartbeat: the texts readers met in other languages since the last tick, a few batches
// a minute (CONTENT_TRANSLATE_BATCHES, default 6; 0 stops it).
export async function translateContent(){
 const batches=Number(process.env.CONTENT_TRANSLATE_BATCHES??20);if(!(batches>0))return 0;
 const db=await entityDb();const {queueTreeTranslations}=await import('@/app/i18n/content');
 // Once a day the topic tree's names and descriptions are queued for the most-read languages.
 {const {getState,setState}=await import('./manager');const st=await getState(db,'translate.tree').catch(()=>null);
  if(!st||Date.now()-Date.parse(String(st.at))>20*3600_000){await setState(db,'translate.tree',{at:new Date().toISOString()});void queueTreeTranslations(db).then(q=>console.log('[translate] queued',q,'tree texts')).catch(e=>console.error('[translate] queue failed',(e as Error).message));}}
 const {startTranslationPool}=await import('@/app/i18n/content');startTranslationPool(db,Number(process.env.CONTENT_TRANSLATE_WORKERS||6));const n=0;
 if(n)console.log('[translate]',n,'texts');
 return n;
}

// Landing pages in every language ahead of readers: the home page (top-level subjects and popular rankings) first
// (priority 3), then each subject's page (its children, priority 2). Every hour; only new or waiting texts are touched.
let landingAt=0;
export async function pretranslateLanding(){
 if(Date.now()-landingAt<60*60_000)return 0;landingAt=Date.now();
 const db=await entityDb();
 const {pathMaps,nodeChildren,popularRankings}=await import('@/app/entity-db/pages');
 const {queueTexts}=await import('@/app/i18n/content');const {LOCALES}=await import('@/app/i18n/locales');
 const langs=LOCALES.map(l=>l.code);
 try{
  const maps=await pathMaps(db);const top=nodeChildren(maps,'');
  const popular=await popularRankings(db,maps,'').catch(()=>[]);
  let n=await queueTexts(db,{v:top,p:popular},langs,3);
  for(const t of top)n+=await queueTexts(db,{v:nodeChildren(maps,t.href)},langs,2);
  if(n)console.log('[translate] landing pages queued',n);
  return n;
 }catch(e){console.error('[translate] landing failed',(e as Error).message);landingAt=0;return 0;}
}

// Wikidata starter (app/teams/fastlane.ts): topics without a ranking get a first ranking and entity pages from
// Wikidata while they wait for their team; the team's workflow then deepens them. FASTLANE_WORKERS (default 2).
export async function startFastLaneOnce(){
 const n=Number(process.env.FASTLANE_WORKERS??2);if(!(n>0))return 0;
 const db=await entityDb();const {startFastLane}=await import('./fastlane');return startFastLane(db,n);
}

// Topic counts (rankings, types, pages over each subtree) for the tree pages, every three minutes.
let statsAt=0;
let countsAt=0,measuresAt=0,qaRunning=false,sourceScaleAt=Date.now();
export async function refreshStats(){
 if(Date.now()-statsAt<3*60_000)return 0;statsAt=Date.now();
 const db=await entityDb();
 // Members and pages per class: one scan every 20 minutes (pages read the counts, never count on a request).
 if(Date.now()-countsAt>20*60_000){countsAt=Date.now();const {refreshClassCounts}=await import('@/app/framework/data-internal');
  void refreshClassCounts(db).catch(e=>console.error('[counts] failed',(e as Error).message));
  if(Date.now()-measuresAt>60*60_000){measuresAt=Date.now();const {refreshClassMeasures}=await import('@/app/framework/data-internal');
   void import('@/app/framework/unit-scale').then(m=>m.resolveScaleConflicts(db,{limit:5000})).then(r=>{if(r.archived)console.log('[unit-scale]',JSON.stringify(r));}).catch(e=>console.error('[unit-scale] failed',(e as Error).message));
   // Whole sources in another scale: once a day (it compares sources member by member).
   if(Date.now()-sourceScaleAt>24*3600_000){sourceScaleAt=Date.now();
    // The Raw data layer, daily: specs synced from code, each source's live check (failures go to the keeper), and
    // every stored source name mapped to the studied source it came from.
    void import('@/app/raw/registry').then(async m=>{await m.syncRawSources(db);const r=await m.checkRawSources(db);if(r.failed.length)console.log('[raw-check]',JSON.stringify(r).slice(0,1500));
     const al=await import('@/app/raw/aliases');const a=await al.mapSourceAliases(db);const q=await al.queueResourcing(db);console.log('[raw-aliases]',JSON.stringify({...a,...q}));}).catch(e=>console.error('[raw-check] failed',(e as Error).message));void import('@/app/framework/unit-scale').then(async m=>{const r=await m.resolveSourceScales(db);if(r.found.length)console.log('[source-scale]',JSON.stringify(r).slice(0,1500));const x=await m.resolveIsolatedExtremes(db);if(x.found.length)console.log('[extremes]',JSON.stringify(x).slice(0,1500));}).catch(e=>console.error('[source-scale] failed',(e as Error).message));}
   void refreshClassMeasures(db).then(n=>console.log('[measures] summarized',n)).catch(e=>console.error('[measures] failed',(e as Error).message));}
  // Directory nodes: a brief written as a description is moved to the brief; nodes without a reader description get one.
  void import('@/app/entity-db/topic-text').then(async m=>{const moved=await m.separateBriefs(db);const written=await m.describeTopics(db,{limit:60});
   if(moved||written)console.log('[topic-text]',JSON.stringify({moved,written}));}).catch(e=>console.error('[topic-text] failed',(e as Error).message));
  // Each class's home node is the node named for it (its members' breadcrumb).
  void import('@/app/work/placement').then(async m=>{const r=await m.rehomeClasses(db);if(r.length)console.log('[rehome]',JSON.stringify(r).slice(0,2000));const n=await m.rehomeRankings(db);if(n)console.log('[rehome] rankings out of general',n);}).catch(e=>console.error('[rehome] failed',(e as Error).message));
  // The site map's placement pass, once the operator has switched it on (platform_state 'placement.auto').
  void db.query(`select 1 from platform_state where key='placement.auto' and value = 'true'::jsonb`).then(async r=>{if(!r.rows.length)return;
   const {auditPlacement}=await import('@/app/work/placement');const out=await auditPlacement(db,{parents:12});
   if(out.moved.length||out.failed.length)console.log('[placement]',JSON.stringify(out).slice(0,2000));}).catch(e=>console.error('[placement] failed',(e as Error).message));}const {refreshTopicStats}=await import('@/app/entity-db/pages');
 // The quality gate, a slice at a time (it continues where it stopped; a whole pass takes hours).
  if(!qaRunning){qaRunning=true;const {qaSweep}=await import('./qa');
   void qaSweep(db,e=>console.log('[qa]',JSON.stringify(e).slice(0,1500)),{limit:150}).catch(e=>console.error('[qa] sweep failed',(e as Error).message)).finally(()=>{qaRunning=false;});}
 return refreshTopicStats(db).catch(e=>{console.error('[stats] failed',(e as Error).message);return 0;});
}

// Precomputed pages: rebuild the ranking and entity pages whose data changed, and build the ones never built.
export async function refreshPageData(){
 const db=await entityDb();const {refreshSnapshots}=await import('@/app/entity-db/snapshot-refresh');
 const r=await refreshSnapshots(db).catch(e=>{console.error('[pages] refresh failed',(e as Error).message);return null;});
 if(r&&(r.built||r.failed))console.log('[pages] rebuilt',r.built,'failed',r.failed,'due',r.due);return r;
}

// Entity introductions and pictures from Wikipedia where collectors left them out (a few each minute).
let enriching=false;
export async function enrichEntities(){
 if(enriching)return 0;enriching=true;
 try{
 const db=await entityDb();const {fillIntroductions}=await import('./enrich');
 const n=await fillIntroductions(db,Number(process.env.INTRO_PER_TICK||40)).catch(e=>{console.error('[intro] failed',(e as Error).message);return 0;});
 if(n)console.log('[intro]',n,'entities');return n;
 }finally{enriching=false;}
}
