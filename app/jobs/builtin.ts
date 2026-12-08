import type {Layer} from './programs';
import type {Trigger} from './store';
// The platform's own background programs, as job scripts. Each says what runs, in what order, with what parameters
// and when; the work itself is the operation each line calls (./programs.ts). They are stored in the jobs table at
// start, shown on each layer's board, and can be run by hand, rescheduled, changed or paused like any other job.
// project: a job of this project (./project.ts), not of the framework.
export type Builtin={project?:boolean;id:string;layer:Layer;title:string;description?:string;triggers:Trigger[];script:string;budget?:Record<string,number>};
const mins=(env:string,d:number)=>{const v=Number(process.env[env]??d);return v>0?[{every:Math.max(1,Math.round(v))+'m'}]:[];};
// Several steps where one failing must not stop the rest: each is tried, and the run stops at the end with the failures.
const steps=(lines:[string,string][])=>'let out = {}\nlet failed = []\n'+lines.map(([k,call])=>`try { out.${k} = ${call} } catch (e) { push(failed, {step: "${k}", error: e}) }`).join('\n')+'\nif (len(failed) > 0) { stop("some steps failed", {failed: failed, done: out}) }\nreturn out\n';

const FRAMEWORK_JOBS:Builtin[]=[
 // ───────────── source layer ─────────────
 {id:'source.daily_check',layer:'source',title:'Daily: sync the specifications, check every source live, map stored source names',triggers:[{every:'1d'}],
  script:`source.sync({})
let checked = source.check({})
let names = source.map_names({})
if (len(checked.failed) > 0) { print(str(len(checked.failed)) + " sources failed their check") }
return {checked: checked.checked, failed: len(checked.failed), names: names}
`},
 {id:'source.health',layer:'source',title:'Hourly: health figures of the sources in use; profile new candidates',triggers:[{every:'1h'}],
  script:steps([['registry','source_profile.refresh({})'],['onboard','source_profile.onboard({})']])},
 {id:'source.site_index',layer:'source',title:'Read pending pages of known source sites',triggers:[{every:'1m'}],script:'return source.read_sites({budgetMs: 50000})\n'},

 // ───────────── data layer ─────────────
 {id:'data.collect',layer:'data',title:'Run the collection rules that are due',triggers:[{every:'1m'}],script:'return recipe.run_due({})\n'},
 {id:'data.search_vectors',layer:'data',title:'Search vectors for new entities and rankings',triggers:[{every:'1m'}],script:'return entity.embed({})\n'},
 {id:'data.duplicates',layer:'data',title:'Hourly: merge certain duplicates, find likely ones, judge them',triggers:[{every:'1h'}],
  script:steps([['merged','entity.merge_duplicates({limit: 300})'],['found','entity.find_duplicates({limit: 2000})'],['judged','entity.judge_duplicates({})']])},
 {id:'data.unit_scale',layer:'data',title:'Hourly: values recorded in the wrong unit scale',triggers:[{every:'1h'}],script:'return value.fix_unit_scale({limit: 5000})\n'},
 {id:'data.scale_review',layer:'data',title:'Daily: whole sources in another scale, isolated extremes',triggers:[{every:'1d'}],script:'return value.fix_source_scale({})\n'},
 {id:'data.template_fields',layer:'data',title:'Every six hours: allowed fields per class, realign writes outside the template',triggers:[{every:'6h'}],script:'return domain_field.refresh({limit: 10})\n'},
 {id:'data.counts',layer:'data',title:'Members and pages per class',triggers:[{every:'20m'}],script:'return domain_class.count({})\n'},
 {id:'data.health',layer:'data',title:'Hourly: measure summaries and build progress per class',triggers:[{every:'1h'}],
  script:steps([['measures','measure.summarize({})'],['progress','domain_class.progress({})']])},
 // ───────────── refinery ─────────────
 // A message job: everything that changed within the burst arrives as one message listing the classes (20 at most).
 {id:'refine.on_new_data',layer:'refine',title:'When a class gets new data: recompute its derived measures',triggers:[{on:'data.changed',merge:'topic',max:20,settle:'30s'}],
  script:`let done = {}
for (c of args.message.targets) { done[c] = measure.recompute({class: c}).recomputed }
return done
`},
 {id:'refine.composites',layer:'refine',title:'Hourly: composite scores on a 0–100 scale',triggers:[{every:'1h'}],script:'return measure.rescale({})\n'},

 // ───────────── presentation ─────────────
 {id:'page.rebuild',layer:'present',title:'Rebuild pages whose data changed',triggers:[{every:'1m'}],script:'return page.rebuild({})\n'},
 {id:'page.directory_counts',layer:'present',title:'Counts on the directory pages',triggers:[{every:'3m'}],script:'return topic.count({})\n'},
 {id:'page.translation',layer:'present',title:'Keep content translation running',triggers:[{every:'1m'}],script:'return translation.run({})\n'},
 {id:'page.landing_translation',layer:'present',title:'Hourly: landing pages translated ahead of readers',triggers:[{every:'1h'}],script:'return translation.queue_landing({})\n'},
 {id:'page.introductions',layer:'present',title:'Introductions and pictures of entities',triggers:[{every:'1m'}],script:'return page.write_intros({})\n'},
 {id:'page.directory_text',layer:'present',title:'Hourly: descriptions of directory nodes',triggers:[{every:'1h'}],script:'return topic.describe({limit: 60})\n'},
 // ───────────── audit ─────────────
 {id:'audit.links',layer:'audit',title:'Every link readers can click must open',triggers:mins('LINK_CHECK_MINUTES',60),script:'return page.check_links({})\n'},
 {id:'audit.reader_review',layer:'audit',title:'Read one topic as a reader',triggers:mins('SITE_REVIEW_MINUTES',20),script:'return page.review({})\n'},
 {id:'audit.quality_gate',layer:'audit',title:'The quality gate, a slice at a time',triggers:[{every:'3m'}],script:'return page.quality_gate({limit: 150})\n'},
 {id:'audit.framework',layer:'audit',title:'Hourly: signs that the framework itself is failing',triggers:[{every:'1h'}],script:'return issue.framework_signals({})\n'},

 // ───────────── orchestration ─────────────
 {id:'work.triggers',layer:'work',title:'Reports, issues and readers\' queries become tasks; every check runs',triggers:[{every:'15m'}],script:'return task.from_signals({})\n'},
 // An agent woken by a timer: every six hours a message goes to the manager's queue, with the digest of the whole build.
 {id:'work.manager_plan',layer:'work',title:'Every six hours: wake the manager to plan, with the digest of the build',triggers:[{every:'6h'}],
  script:`let digest = task.digest({})
return message.send({topic: "manager_plan", target: "build", priority: 85, body: {digest: digest}, notWithinDays: 0.25})
`},
 {id:'work.cleanup',layer:'work',title:'Daily: drop old runs of jobs and old messages nobody received, expire messages nobody read in time',triggers:[{every:'1d'}],script:'return task.cleanup({days: 14})\n'},
];
import {PROJECT_JOBS} from './project';
export const BUILTIN:Builtin[]=[...FRAMEWORK_JOBS,...PROJECT_JOBS.map(j=>({...j,project:true}))];
