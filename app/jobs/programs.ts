import type {EntityDb} from '@/app/entity-db/client';
import type {Value} from '@/platform/language/interpreter';
// The platform's own operations: each an action of a class, named "<class>.<action>". Every background program the platform runs is one of these operations (the
// work itself, written in the host language) called from a job script (app/jobs/builtin.ts: when it runs, in what
// order, with what parameters). Nothing runs in the background outside a job, so every program can be seen, run by
// hand, rescheduled or paused with the same three job tools the agents use for their own scripts.
export type Layer='io_in'|'data'|'refine'|'io_out'|'audit'|'work';
// Who is calling: the layers it writes, the layers it reads, its name (app/objects/store.ts).
export type Caller={writes:string[];sees:string[];by:string;user?:string;seen?:{readers:string[]|null};depth?:number;readonly?:string;task?:string};
// An operation is an action of a class: its name is "<class>.<action>" (app/objects). Most act on the whole class (like
// a static method); id says it acts on one object ('required') or on one or all ('optional'). open: callable from every layer.
export type Op={layer:Layer;title:string;args?:string;id?:'required'|'optional';open?:boolean;run:(db:EntityDb,args:Record<string,Value>,by?:Caller)=>Promise<unknown>};
export const n=(v:Value|undefined,d:number,max=1e9)=>{const x=Number(v);return Number.isFinite(x)&&x>0?Math.min(max,x):d;};
export const off=(name:string)=>({skipped:'switched off ('+name+')'});
// The context an operation's work runs in, from who calls: the project's owner, and the calling agent (what it saved —
// a dataset — is its own, and there for its next call).
export const contextOf=(c?:Caller)=>{const [actor,agent]=String(c?.by||'').split(' → ')[0].split(':');
 return {userId:'rankwiki-team',ownerId:'rankwiki-team',language:'en',visibility:'public',...(agent?{agent:{id:agent}}:{}),actor:actor||'program',layers:c?.writes,seen:c?.seen};};

// The framework's operations: what any project on the platform has.
const FRAMEWORK_OPS:Record<string,Op>={
 // ───────────── source layer ─────────────
 'source.sync':{layer:'io_in',title:'Sync the source specifications from code into the registry',
  run:async db=>(await import('@/app/raw/registry')).syncRawSources(db)},
 'source.check':{layer:'io_in',title:'Live check of every source (or {only:[ids]}); failures become tasks',
  run:async(db,a)=>(await import('@/app/raw/registry')).checkRawSources(db,{only:Array.isArray(a.only)?a.only.map(String):undefined})},
 'source.map_names':{layer:'io_in',title:'Map stored source names to their studied source; queue re-sourcing',
  run:async db=>{const m=await import('@/app/raw/aliases');return {...await m.mapSourceAliases(db),...await m.queueResourcing(db)};}},
 'source_profile.refresh':{layer:'io_in',title:'Refresh the health figures of every source in use',
  run:async db=>(await import('@/app/sources/registry')).refreshSourceRegistry(db)},
 'source_profile.onboard':{layer:'io_in',title:'Profile candidate sources; rebuild the source index when new ones are verified',
  run:async db=>{const r=await (await import('@/app/sources/profiles')).onboardSources(db);
   if(Number(r.verified||0)>0)return {...r,index:await (await import('@/app/framework/source-catalog')).buildSourceIndex(db)};return r;}},
 'source.read_sites':{layer:'io_in',title:'Read pending pages of known source sites into our site index',
  run:async(db,a)=>process.env.SITE_INDEX_FETCH==='0'?off('SITE_INDEX_FETCH'):{fetched:await (await import('@/app/search/site-index')).fetchPending(db,{budgetMs:n(a.budgetMs,50_000,600_000)})}},

 // What every layer may ask of the sources (reading them is open; changing them is the source layer's).
 'source.find':{layer:'io_in',open:true,title:'Find sources by subject ({what, kind?, country?}): the catalogue of studied sources',
  run:async(db,a)=>(await import('@/app/framework/source-catalog')).searchCatalog(db,{what:String(a.what||''),kind:String(a.kind||''),country:String(a.country||''),curated:true},20)},
 'source.studied':{layer:'io_in',open:true,title:'The studied sources ({query?, country?}), each with its operations in short',
  run:async(db,a)=>(await import('@/app/raw/registry')).listStudied(db,{query:String(a.query||''),country:String(a.country||''),kind:'provider'})},
 'source.spec':{layer:'io_in',open:true,id:'required',title:'The full specification of one studied source ({id}): its operations, their parameters, what they return, its licence',
  run:async(db,a)=>(await import('@/app/raw/registry')).rawSpec(db,String(a.id||''))},
 'source.describe':{layer:'io_in',open:true,id:'required',title:'What one source offers right now ({id}): its operations and their parameters',
  run:async(_db,a)=>{await (await import('@/app/raw/curated')).requireCurated(String(a.id||''));return (await import('@/app/sources/get')).describeSource(String(a.id||'').trim());}},
 'source.define':{layer:'io_in',args:'{spec}',title:'Define a source of your own, or change one you defined ({spec}): a specification like the ones source.spec shows — id, name, publisher, firstHand (or copyOf), homepage, docs, terms {licence, use, attribution}, access {auth: "none"|"key", keyEnv, rateLimit}, updates, coverage, operations {<name>: {means, params {<name>: {type, means, example, required}}, returns {shape: "records", fields [{name, means, unit, type}]}, examples [{args, finds}], pitfalls, call {url, format, select, pages, nextPage}}}, check {operation, args, expect {minRows, fields}}. call says how the operation is called: url is an https address with each parameter as {name} (a parameter without a value is left out of the query), format one of auto, json, csv, tsv, xml, html_table, jsonl, select a JSONata expression that turns the response into the list of records with the fields the spec names. No code is written. It is saved, then checked live at once: the other layers can use it only when the check passes',
  run:async(db,a,c)=>(await import('@/app/raw/declared')).defineSource(db,a.spec as never,c?.by||'job')},
 'source.remove':{layer:'io_in',id:'required',title:'Remove a source you defined ({id}); a source written in code is not removed from the platform',
  run:async(db,a)=>(await import('@/app/raw/declared')).removeSource(db,String(a.id||''))},
 'source.fetch':{layer:'io_in',open:true,id:'required',title:'Get data from a studied source ({id, operation, params, select?}): one of its documented operations with parameters',
  run:async(_db,a,c)=>{await (await import('@/app/raw/curated')).requireCurated(String(a.id||''));
   return (await import('@/app/sources/get')).sourceGet({source:String(a.id||'').trim(),operation:String(a.operation||'').trim(),params:(a.params&&typeof a.params==='object'&&!Array.isArray(a.params)?a.params:{}) as Record<string,unknown>,select:String(a.select||'')},
    contextOf(c) as never);}},

 // ───────────── data layer ─────────────
 'entity.query':{layer:'data',open:true,title:'Ask the stored data a question ({query: {…}}): the query language of the data layer (filters, sorts, aggregates over classes and their measures)',
  run:async(db,a)=>{const {queryProblem}=await import('@/app/framework/query');const bad=queryProblem(a.query);if(bad)throw new Error(bad);return (await import('@/app/framework/data-interpreter')).answerFromStore(db,a.query as never);}},
 'recipe.run_due':{layer:'data',title:'Run the collection rules that are due',
  run:async()=>(await import('@/app/teams/schedule')).runDueRecipes()},
 'entity.merge_duplicates':{layer:'data',title:'Merge certain duplicates (same identifiers, twin measures)',
  run:async(db,a)=>{const d=await import('@/app/entity-db/dedup');const s=await d.dedupSweep(db,n(a.limit,300,5000));const t=await d.measureTwins(db);return {merged:s.merged,twins:t.merged};}},
 'entity.find_duplicates':{layer:'data',title:'Find likely duplicates for judging',
  run:async(db,a)=>({candidates:await (await import('@/app/entity-db/dedup')).findCandidates(db,n(a.limit,2000,20000))})},
 'entity.judge_duplicates':{layer:'data',title:'Judge likely duplicates with the model and merge the confirmed ones',
  run:async(db,a)=>(await import('@/app/entity-db/dedup')).resolveCandidates(db,n(a.limit,Number(process.env.DEDUP_RESOLVE_PER_HOUR||1500),20000))},
 'domain_field.refresh':{layer:'data',title:'Refresh each class\'s allowed fields and realign recent writes outside the template',
  run:async(db,a)=>{const m=await import('@/app/framework/class-fields');const r=await m.refreshClassFields(db);return {refreshed:r,realigned:await m.realignViolations(db,{limit:n(a.limit,10,200)})};}},
 'domain_class.count':{layer:'data',title:'Count members and pages per class',
  run:async db=>({done:await (await import('@/app/framework/data-internal')).refreshClassCounts(db).then(()=>true)})},
 'measure.summarize':{layer:'data',title:'Summarize each class\'s measures (fill rate, range)',
  run:async db=>({summarized:await (await import('@/app/framework/data-internal')).refreshClassMeasures(db)})},
 'value.fix_unit_scale':{layer:'data',title:'Resolve values recorded in the wrong unit scale',
  run:async(db,a)=>(await import('@/app/framework/unit-scale')).resolveScaleConflicts(db,{limit:n(a.limit,5000,20000)})},
 'value.fix_source_scale':{layer:'data',title:'Find whole sources in another scale and isolated extreme values',
  run:async db=>{const m=await import('@/app/framework/unit-scale');const r=await m.resolveSourceScales(db);const x=await m.resolveIsolatedExtremes(db);return {sources:r.found.length,extremes:x.found.length};}},
 'entity.embed':{layer:'data',title:'Prepare search vectors for new entities and rankings',
  run:async()=>{await (await import('@/app/teams/schedule')).fillVectors();return {done:true};}},
 'domain_class.progress':{layer:'data',title:'Refresh each class\'s build progress',
  run:async db=>({classes:await (await import('@/app/work/progress')).refreshClassProgress(db)})},
 'domain_class.refresh_members':{layer:'data',title:'Refresh class membership after the tree changed',
  run:async db=>(await import('@/app/entity-db/members')).refreshMembers(db)},
 'domain_class.write_templates':{layer:'data',title:'Write the field template of classes that have none',
  run:async(db,a)=>(await import('@/app/work/template-init')).initTemplatesLocked(db,{limit:n(a.limit,300,2000),concurrency:n(a.concurrency,12,24)})},

 // ───────────── refinery ─────────────
 'measure.recompute':{layer:'refine',title:'Recompute the derived measures over a class ({class})',
  run:async(_db,a)=>{if(!a.class)throw new Error('measure.recompute needs {class}.');return {recomputed:await (await import('@/app/teams/schedule')).recomputeIndices(String(a.class))};}},
 'measure.rescale':{layer:'refine',title:'Rescale composite scores to 0–100',
  run:async db=>(await import('@/app/entity-db/repo')).rescaleComposites(db)},

 // ───────────── presentation ─────────────
 'page.rebuild':{layer:'io_out',title:'Rebuild the pages whose data changed and build the ones never built',
  run:async()=>(await import('@/app/teams/schedule')).refreshPageData()},
 'topic.count':{layer:'io_out',title:'Refresh the counts shown on directory pages',
  run:async db=>({topics:await (await import('@/app/entity-db/pages')).refreshTopicStats(db)})},
 'translation.run':{layer:'io_out',title:'Keep content translation running',
  run:async()=>({texts:await (await import('@/app/teams/schedule')).translateContent()})},
 'translation.queue_landing':{layer:'io_out',title:'Queue the landing pages for translation ahead of readers',
  run:async()=>({queued:await (await import('@/app/teams/schedule')).pretranslateLanding()})},
 'page.write_intros':{layer:'io_out',title:'Fill missing introductions and pictures of entities',
  run:async()=>({entities:await (await import('@/app/teams/schedule')).enrichEntities()})},
 'topic.describe':{layer:'io_out',title:'Write reader descriptions for directory nodes that lack one',
  run:async(db,a)=>{const m=await import('@/app/entity-db/topic-text');return {moved:await m.separateBriefs(db),written:await m.describeTopics(db,{limit:n(a.limit,60,500)})};}},

 // ───────────── audit ─────────────
 'page.check_links':{layer:'audit',title:'Open a sample of pages and every link on them',
  run:async db=>(await import('@/app/ops/link-check')).linkCheck(db)},
 'page.review':{layer:'audit',title:'Read one topic as a reader and record what is wrong',
  run:async()=>(await import('@/app/teams/site-review')).siteReviewOnce()},
 'page.quality_gate':{layer:'audit',title:'The quality gate over the next slice of rankings',
  run:async(db,a)=>{const r=await (await import('@/app/teams/qa')).qaSweep(db,()=>{},{limit:n(a.limit,150,2000)});return {checked:r.checked,held:r.held.length,released:r.released.length,queued:r.queued.length};}},
 'issue.framework_signals':{layer:'audit',title:'Look for signs that the framework itself is failing',
  run:async db=>(await import('@/app/ops/framework-signals')).frameworkSignals(db)},

 // ───────────── orchestration ─────────────
 'task.from_signals':{layer:'work',title:'Turn reports, issues and readers\' queries into tasks, then run every check',
  run:async db=>(await import('@/app/work/triggers')).runTriggers(db,undefined,{plan:false})},
 'task.digest':{layer:'work',title:'The digest of the whole build (for planning)',
  run:async db=>(await import('@/app/work/plan')).planDigest(db)},
 'task.cleanup':{layer:'work',title:'Drop the old runs of jobs and old messages nobody received; take messages nobody read in time out of the queues',
  run:async(db,a)=>{const days=n(a.days,14,365);
   const r=await db.query<{n:number}>(`with d as (delete from work_tasks where position('.' in pool)>0 and status in ('done','failed','cancelled') and finished_at < now() - $1::float8 * interval '1 day' returning 1) select count(*)::int n from d`,[days]);
   const e=await db.query<{n:number}>(`with d as (delete from messages m where m.at < now() - $1::float8 * interval '1 day' and not exists (select 1 from work_tasks w where w.messages @> to_jsonb(m.id)) returning 1) select count(*)::int n from d`,[Math.min(days,7)]);
   return {runs:r.rows[0]?.n??0,messages_dropped:e.rows[0]?.n??0,expired:(await (await import('./store')).expireMessages(db)).expired,history_dropped:await (await import('@/app/entity-db/history')).pruneDataHistory(db,90)};}},
 'task.undo':{layer:'work',open:true,id:'required',args:'{id, reason, dry?}',title:'Undo everything one task changed ({id, reason}): each object goes back to how it was before the task (one it made is removed); an object changed again since is left and reported; {dry: true} only says what would happen',
  run:async(db,a,by)=>(await import('@/app/objects/store')).undoTask(db,by||{writes:[],sees:[],by:'?'},{id:a.id as string,reason:a.reason as string,dry:a.dry===true})},
 'change.back_to':{layer:'work',args:'{at, reason, dry?}',title:'Put all the stored data back to how it was at a moment ({at: "-2h" or a date, reason}): undoes, newest first, every change recorded since, in the data tables and in the classes agents made; {dry: true} only counts what would be undone. The data tables go back up to 90 days',
  run:async(db,a,by)=>(await import('@/app/objects/store')).backTo(db,by||{writes:[],sees:[],by:'?'},{at:a.at,reason:a.reason as string,dry:a.dry===true})},
 'class.define':{layer:'work',open:true,args:'{source, reason}',title:'Define classes and jobs in the platform\'s language: class <name> [extends <class>] { fields, methods } and job <layer>.<name> [on <message>] [every <period>] { script }; each is made, or brought up to what the text says',
  run:async(db,a,by)=>(await import('@/app/objects/store')).define(db,by||{writes:[],sees:[],by:'?'},{source:a.source,reason:a.reason})},
 'message.map':{layer:'work',open:true,title:'Who listens to what: every notice jobs wait for (a class\'s changes, the platform\'s own), which jobs, and what does not connect',
  run:async db=>(await import('@/app/objects/store')).messageMap(db)},
 // The one way to ask for anything: send a message. Routing decides who gets it — the agents of the layer that does
 // that kind of work (one of them takes it), and any job listening to the topic. A job that sends on a timer is how an
 // agent is woken at set times; one that sends on another message is how it is woken when something happens.
 // ───────────── what the presentation layer is built from ─────────────
 'page.offer':{layer:'io_out',open:true,title:'What pages and programs can show: the data APIs, the page assemblies, the page classes and APIs already defined',
  run:async db=>{const p=await import('@/app/framework/presentation');const d=await import('@/app/framework/data-api');return {dataApis:d.DATA_APIS,projectApis:await d.projectApis(db),assemblies:p.ASSEMBLIES,frameworkPages:p.FRAMEWORK_PAGES,projectPages:await p.projectPages(db)};}},
 'page.define_class':{layer:'io_out',title:'Define a class of pages ({def: {…}}): what it shows and from which data',
  run:async(db,a,by)=>{const r=await (await import('@/app/framework/presentation')).savePageClass(db,a.def as never,by?.by||'job');if(r.problems.length)throw new Error(r.problems.join(' '));return {saved:r.name};}},
 'page.define_api':{layer:'io_out',title:'Define a data API of this project ({def: {…}}): a named, parameterized question served at /api/v1/<name>',
  run:async(db,a,by)=>{const r=await (await import('@/app/framework/data-api')).saveProjectApi(db,a.def as never,by?.by||'job');if(r.problems.length)throw new Error(r.problems.join(' '));return {saved:r.name,address:'/api/v1/'+r.name};}},
 'job.run':{layer:'work',open:true,id:'required',title:'Run a job of your layer now ({id, args?}) and return its report',
  run:async(db,a,by)=>{const m=await import('./store');const job=await m.getJob(db,String(a.id||''));if(!job)throw new Error('No job "'+String(a.id||'')+'". job.list({}) lists the jobs.');
   if(by&&!by.writes.includes(job.layer))throw new Error('Job "'+job.id+'" belongs to the '+job.layer+' layer; you write '+by.writes.join(' and ')+'. Ask that layer with a request.');
   const args=(a.args&&typeof a.args==='object'&&!Array.isArray(a.args)?a.args:{}) as Record<string,Value>;
   return (await m.runJob(db,job,{trigger:'manual',args:{trigger:'manual',message:null,...args},by:by?.by||'job'}))||{running:true,note:'The job is already running; task.list({where: {pool: "'+job.id+'"}, sort: "-started_at"}) shows its runs.'};}},
 'message.send':{layer:'work',open:true,title:'Send a message ({topic, to?, target, body, priority}): published to every subscriber of the topic, or to one layer when {to} names it',
  run:async(db,a,c)=>{if(String(a.to||'')==='admin'&&!c?.writes.includes('work'))throw new Error('Only the manager (the work layer) writes to the site\'s administrators. Tell the manager what you found and it decides: emit request({to: "work", about: "<an object>", body: {…}}).');
   return (await import('./store')).send(db,{topic:String(a.topic||''),to:a.to?String(a.to):undefined,target:a.target===undefined?'':String(a.target),priority:a.priority===undefined?undefined:n(a.priority,50,100),
   body:(a.body&&typeof a.body==='object'&&!Array.isArray(a.body)?a.body:{}) as Record<string,unknown>,from:String(a.from||'job'),chain:Number(a.chain)||0,notWithinDays:Number(a.notWithinDays)||0});}},

};
// With this project's own operations (./project.ts): same mechanism, owned by the project.
import {PROJECT_OPS} from './project';
export const OPS:Record<string,Op>={...FRAMEWORK_OPS,...PROJECT_OPS};
export const isProjectOp=(name:string)=>name in PROJECT_OPS;

// Who may call what: a layer runs its own operations and the ones open to all; the manager (work) runs every one.
// To have another layer do something, send a message.
export function toolsFor(layer:Layer):string[]{
 const sees=seenFrom([layer]);return Object.keys(OPS).filter(k=>sees.includes(OPS[k].layer)&&(OPS[k].open||layer==='work'||OPS[k].layer===layer));
}
export const LAYERS:Layer[]=['io_in','data','refine','io_out','audit','work'];
// The layers do not reach each other: the data layer is the hub. The I/O layer has two sides — what comes in from
// outside (io_in: sources, files, what people and programs send) and what goes out (io_out: pages, APIs, answers) —
// and with the refinery they are the spokes: a spoke reads itself and the data layer, never another spoke. So nothing
// passes from the way in to the way out, or into an analysis, without having been stored in the data layer first.
// The auditor and the manager (audit, work) are not on the path of the data: they read every layer.
export const SPOKES=['io_in','refine','io_out'];
export const seenFrom=(writes:string[]):string[]=>writes.length&&writes.every(l=>SPOKES.includes(l))?LAYERS.filter(l=>!SPOKES.includes(l)||writes.includes(l)):[...LAYERS];
export const noReach=(layer:string,from:string[])=>'The '+layer+' layer is not reached from '+(from.join(' and ')||'outside')+': layers meet only in the data layer. Read what you need from the data layer, or ask that layer with a message.';
// What a job of a layer may touch: it writes its own layer and reads what its layer reaches; the manager (work) writes every layer.
export function callerFor(layer:Layer,by:string):Caller{const writes=layer==='work'?[...LAYERS]:[layer];return {writes,sees:seenFrom(writes),by};}
