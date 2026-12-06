import type {EntityDb} from '@/app/entity-db/client';
import type {Value} from './script';
// The platform's own operations as tools. Every background program the platform runs is one of these operations (the
// work itself, written in the host language) called from a job script (app/jobs/builtin.ts: when it runs, in what
// order, with what parameters). Nothing runs in the background outside a job, so every program can be seen, run by
// hand, rescheduled or paused with the same three job tools the agents use for their own scripts.
export type Layer='source'|'data'|'refine'|'present'|'audit'|'work';
// Who is calling: the layers it writes, the layers it reads, its name (app/objects/store.ts).
export type Caller={writes:string[];sees:string[];by:string};
// on: the class this operation is an action of (app/objects). open: callable from every layer.
export type Op={layer:Layer;title:string;args?:string;on?:string;open?:boolean;run:(db:EntityDb,args:Record<string,Value>,by?:Caller)=>Promise<unknown>};
export const n=(v:Value|undefined,d:number,max=1e9)=>{const x=Number(v);return Number.isFinite(x)&&x>0?Math.min(max,x):d;};
export const off=(name:string)=>({skipped:'switched off ('+name+')'});

const who=(c?:Caller):Caller=>c||{writes:[],sees:[],by:'unknown'};
// The framework's operations: what any project on the platform has.
const FRAMEWORK_OPS:Record<string,Op>={
 // ───────────── source layer ─────────────
 'source.sync':{layer:'source',on:'source',title:'Sync the source specifications from code into the registry',
  run:async db=>(await import('@/app/raw/registry')).syncRawSources(db)},
 'source.check':{layer:'source',on:'source',title:'Live check of every source (or {only:[ids]}); failures become tasks',
  run:async(db,a)=>(await import('@/app/raw/registry')).checkRawSources(db,{only:Array.isArray(a.only)?a.only.map(String):undefined})},
 'source.aliases':{layer:'source',on:'source',title:'Map stored source names to their studied source; queue re-sourcing',
  run:async db=>{const m=await import('@/app/raw/aliases');return {...await m.mapSourceAliases(db),...await m.queueResourcing(db)};}},
 'source.registry':{layer:'source',on:'source_profile',title:'Refresh the health figures of every source in use',
  run:async db=>(await import('@/app/sources/registry')).refreshSourceRegistry(db)},
 'source.onboard':{layer:'source',on:'source_profile',title:'Profile candidate sources; rebuild the source index when new ones are verified',
  run:async db=>{const r=await (await import('@/app/sources/profiles')).onboardSources(db);
   if(Number(r.verified||0)>0)return {...r,index:await (await import('@/app/framework/source-catalog')).buildSourceIndex(db)};return r;}},
 'source.site_index':{layer:'source',title:'Read pending pages of known source sites into our site index',
  run:async(db,a)=>process.env.SITE_INDEX_FETCH==='0'?off('SITE_INDEX_FETCH'):{fetched:await (await import('@/app/search/site-index')).fetchPending(db,{budgetMs:n(a.budgetMs,50_000,600_000)})}},

 // ───────────── data layer ─────────────
 'data.rules':{layer:'data',on:'recipe',title:'Run the collection rules that are due',
  run:async()=>(await import('@/app/teams/schedule')).runDueRecipes()},
 'data.dedup':{layer:'data',title:'Merge certain duplicates (same identifiers, twin measures)',
  run:async(db,a)=>{const d=await import('@/app/entity-db/dedup');const s=await d.dedupSweep(db,n(a.limit,300,5000));const t=await d.measureTwins(db);return {merged:s.merged,twins:t.merged};}},
 'data.dedup_find':{layer:'data',title:'Find likely duplicates for judging',
  run:async(db,a)=>({candidates:await (await import('@/app/entity-db/dedup')).findCandidates(db,n(a.limit,2000,20000))})},
 'data.dedup_judge':{layer:'data',title:'Judge likely duplicates with the model and merge the confirmed ones',
  run:async(db,a)=>(await import('@/app/entity-db/dedup')).resolveCandidates(db,n(a.limit,Number(process.env.DEDUP_RESOLVE_PER_HOUR||1500),20000))},
 'data.fields':{layer:'data',on:'domain_field',title:'Refresh each class\'s allowed fields and realign recent writes outside the template',
  run:async(db,a)=>{const m=await import('@/app/framework/class-fields');const r=await m.refreshClassFields(db);return {refreshed:r,realigned:await m.realignViolations(db,{limit:n(a.limit,10,200)})};}},
 'data.counts':{layer:'data',on:'domain_class',title:'Count members and pages per class',
  run:async db=>({done:await (await import('@/app/framework/data-internal')).refreshClassCounts(db).then(()=>true)})},
 'data.measures':{layer:'data',on:'measure',title:'Summarize each class\'s measures (fill rate, range)',
  run:async db=>({summarized:await (await import('@/app/framework/data-internal')).refreshClassMeasures(db)})},
 'data.unit_scale':{layer:'data',title:'Resolve values recorded in the wrong unit scale',
  run:async(db,a)=>(await import('@/app/framework/unit-scale')).resolveScaleConflicts(db,{limit:n(a.limit,5000,20000)})},
 'data.source_scale':{layer:'data',title:'Find whole sources in another scale and isolated extreme values',
  run:async db=>{const m=await import('@/app/framework/unit-scale');const r=await m.resolveSourceScales(db);const x=await m.resolveIsolatedExtremes(db);return {sources:r.found.length,extremes:x.found.length};}},
 'data.embed':{layer:'data',title:'Prepare search vectors for new entities and rankings',
  run:async()=>{await (await import('@/app/teams/schedule')).fillVectors();return {done:true};}},
 'data.progress':{layer:'data',on:'domain_class',title:'Refresh each class\'s build progress',
  run:async db=>({classes:await (await import('@/app/work/progress')).refreshClassProgress(db)})},
 'data.members':{layer:'data',on:'domain_class',title:'Refresh class membership after the tree changed',
  run:async db=>(await import('@/app/entity-db/members')).refreshMembers(db)},
 'data.templates':{layer:'data',on:'domain_class',title:'Write the field template of classes that have none',
  run:async(db,a)=>(await import('@/app/work/template-init')).initTemplatesLocked(db,{limit:n(a.limit,300,2000),concurrency:n(a.concurrency,12,24)})},

 // ───────────── refinery ─────────────
 'refine.recompute':{layer:'refine',on:'measure',title:'Recompute the derived measures over a class ({class})',
  run:async(_db,a)=>{if(!a.class)throw new Error('refine.recompute needs {class}.');return {recomputed:await (await import('@/app/teams/schedule')).recomputeIndices(String(a.class))};}},
 'refine.rescale':{layer:'refine',on:'measure',title:'Rescale composite scores to 0–100',
  run:async db=>(await import('@/app/entity-db/repo')).rescaleComposites(db)},

 // ───────────── presentation ─────────────
 'page.rebuild':{layer:'present',on:'page',title:'Rebuild the pages whose data changed and build the ones never built',
  run:async()=>(await import('@/app/teams/schedule')).refreshPageData()},
 'page.stats':{layer:'present',on:'page',title:'Refresh the counts shown on directory pages',
  run:async db=>({topics:await (await import('@/app/entity-db/pages')).refreshTopicStats(db)})},
 'page.translate':{layer:'present',on:'translation',title:'Keep content translation running',
  run:async()=>({texts:await (await import('@/app/teams/schedule')).translateContent()})},
 'page.translate_landing':{layer:'present',on:'translation',title:'Queue the landing pages for translation ahead of readers',
  run:async()=>({queued:await (await import('@/app/teams/schedule')).pretranslateLanding()})},
 'page.intros':{layer:'present',title:'Fill missing introductions and pictures of entities',
  run:async()=>({entities:await (await import('@/app/teams/schedule')).enrichEntities()})},
 'page.topic_text':{layer:'present',title:'Write reader descriptions for directory nodes that lack one',
  run:async(db,a)=>{const m=await import('@/app/entity-db/topic-text');return {moved:await m.separateBriefs(db),written:await m.describeTopics(db,{limit:n(a.limit,60,500)})};}},

 // ───────────── audit ─────────────
 'audit.links':{layer:'audit',on:'page',title:'Open a sample of pages and every link on them',
  run:async db=>(await import('@/app/ops/link-check')).linkCheck(db)},
 'audit.site_review':{layer:'audit',title:'Read one topic as a reader and record what is wrong',
  run:async()=>(await import('@/app/teams/site-review')).siteReviewOnce()},
 'audit.qa':{layer:'audit',on:'page',title:'The quality gate over the next slice of rankings',
  run:async(db,a)=>{const r=await (await import('@/app/teams/qa')).qaSweep(db,()=>{},{limit:n(a.limit,150,2000)});return {checked:r.checked,held:r.held.length,released:r.released.length,queued:r.queued.length};}},
 'audit.framework':{layer:'audit',title:'Look for signs that the framework itself is failing',
  run:async db=>(await import('@/app/ops/framework-signals')).frameworkSignals(db)},

 // ───────────── orchestration ─────────────
 'work.triggers':{layer:'work',on:'task',title:'Turn reports, issues and readers\' queries into tasks, then run every check',
  run:async db=>(await import('@/app/work/triggers')).runTriggers(db,undefined,{plan:false})},
 'work.digest':{layer:'work',title:'The digest of the whole build (for planning)',
  run:async db=>(await import('@/app/work/plan')).planDigest(db)},
 'work.cleanup':{layer:'work',on:'job_run',title:'Drop old run reports and events',
  run:async(db,a)=>{const days=n(a.days,14,365);
   const r=await db.query<{n:number}>(`with d as (delete from job_runs where started_at < now() - $1::float8 * interval '1 day' returning 1) select count(*)::int n from d`,[days]);
   const e=await db.query<{n:number}>(`with d as (delete from platform_events where at < now() - $1::float8 * interval '1 day' returning 1) select count(*)::int n from d`,[Math.min(days,7)]);
   return {runs:r.rows[0]?.n??0,events:e.rows[0]?.n??0,changes:await (await import('@/app/objects/store')).pruneHistory(db)};}},
 // The one way to ask for anything: send a message. Routing decides who gets it — the agents of the layer that does
 // that kind of work (one of them takes it), and any job listening to the topic. A job that sends on a timer is how an
 // agent is woken at set times; one that sends on another message is how it is woken when something happens.
 'msg.send':{layer:'work',on:'message',open:true,title:'Send a message ({topic, to?, target, body, priority}): published to every subscriber of the topic, or to one layer when {to} names it',
  run:async(db,a)=>(await import('./store')).send(db,{topic:String(a.topic||''),to:a.to?String(a.to):undefined,target:a.target===undefined?'':String(a.target),priority:a.priority===undefined?undefined:n(a.priority,50,100),
   body:(a.body&&typeof a.body==='object'&&!Array.isArray(a.body)?a.body:{}) as Record<string,unknown>,from:String(a.from||'job'),chain:Number(a.chain)||0,notWithinDays:Number(a.notWithinDays)||0})},

 // ───────────── objects (app/objects/store.ts) ─────────────
 // Everything the platform holds is an object of a class; these general actions serve every class. A class belongs to
 // a layer: that layer writes it, the layers above read it. Every write names its reason and leaves a change record.
 'obj.class':{layer:'work',open:true,title:'The classes: {} lists them (layer, meaning, own actions); {name} gives one class\'s fields, what may be done to its objects, and its own actions',
  run:async(db,a,by)=>(await import('@/app/objects/store')).describe(db,who(by),{name:a.name?String(a.name):undefined})},
 'obj.get':{layer:'work',open:true,title:'One object ({class, id}), or null',
  run:async(db,a,by)=>(await import('@/app/objects/store')).get(db,who(by),a as never)},
 'obj.list':{layer:'work',open:true,title:'Objects of a class ({class, where: {field: value | {gt|gte|lt|lte|ne|in|contains|prefix|empty: …}, or: […]}, q: "words", sort: ["-field"], fields: […], limit, offset, count: true}); statistics with {group: [fields], agg: {total: "sum:field", n: "count"}}',
  run:async(db,a,by)=>(await import('@/app/objects/store')).list(db,who(by),a as never)},
 'obj.create':{layer:'work',open:true,title:'Add an object ({class, id?, data: {field: value}, reason}) or up to 500 at once ({class, items: [{id?, data}], reason}); creating an object of class "class" adds a class',
  run:async(db,a,by)=>(await import('@/app/objects/store')).create(db,who(by),a as never)},
 'obj.update':{layer:'work',open:true,title:'Change fields of an object ({class, id, data: {field: value; null removes}, reason})',
  run:async(db,a,by)=>(await import('@/app/objects/store')).update(db,who(by),a as never)},
 'obj.delete':{layer:'work',open:true,title:'Delete an object ({class, id, reason})',
  run:async(db,a,by)=>(await import('@/app/objects/store')).remove(db,who(by),a as never)},
 'obj.history':{layer:'work',open:true,title:'The versions of an object ({class, id}): which fields changed from what to what, who, why',
  run:async(db,a,by)=>(await import('@/app/objects/store')).history(db,who(by),a as never)},
 'obj.restore':{layer:'work',open:true,title:'Put an object back to an earlier version ({class, id, version, reason})',
  run:async(db,a,by)=>(await import('@/app/objects/store')).restore(db,who(by),a as never)},
 'obj.act':{layer:'work',open:true,title:'Run one of a class\'s own actions ({class, action, id?, args}); obj.class({name}) lists them',
  run:async(db,a,by)=>(await import('@/app/objects/store')).act(db,who(by),a as never)},
};
// With this project's own operations (./project.ts): same mechanism, owned by the project.
import {PROJECT_OPS} from './project';
export const OPS:Record<string,Op>={...FRAMEWORK_OPS,...PROJECT_OPS};
export const isProjectOp=(name:string)=>name in PROJECT_OPS;

// Who may call what. The four layers are ordered: a job uses its own layer's tools and the layers below. Audit and
// orchestration are modules beside the layers and reach all of them. Sending a message is open to every layer.
const ORDER:Layer[]=['source','data','refine','present'];
export function toolsFor(layer:Layer):string[]{
 const i=ORDER.indexOf(layer);
 return Object.keys(OPS).filter(k=>OPS[k].open||i<0||ORDER.indexOf(OPS[k].layer)>=0&&ORDER.indexOf(OPS[k].layer)<=i);
}
export const LAYERS:Layer[]=['source','data','refine','present','audit','work'];
// What a job of a layer may touch: it writes its own layer and reads the layers below (audit and work read all).
export function callerFor(layer:Layer,by:string):Caller{const i=ORDER.indexOf(layer);return {writes:[layer],sees:i<0?[...LAYERS]:ORDER.slice(0,i+1),by};}
