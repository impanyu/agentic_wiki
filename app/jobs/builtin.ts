import type {Layer} from './programs';
import type {Trigger} from './store';
// The platform's own background programs, as job scripts. Each says what runs, in what order, with what parameters
// and when; the work itself is the operation each line calls (./programs.ts). They are stored in the jobs table at
// start, shown on each layer's board, and can be run by hand, rescheduled, changed or paused like any other job.
export type Builtin={id:string;layer:Layer;title:string;description?:string;triggers:Trigger[];script:string;budget?:Record<string,number>};
const mins=(env:string,d:number)=>{const v=Number(process.env[env]??d);return v>0?[{every:Math.max(1,Math.round(v))+'m'}]:[];};
// Several steps where one failing must not stop the rest: each is tried, and the run stops at the end with the failures.
const steps=(lines:[string,string][])=>'let out = {}\nlet failed = []\n'+lines.map(([k,call])=>`try { out.${k} = ${call} } catch (e) { push(failed, {step: "${k}", error: e}) }`).join('\n')+'\nif (len(failed) > 0) { stop("some steps failed", {failed: failed, done: out}) }\nreturn out\n';

export const BUILTIN:Builtin[]=[
 // ───────────── source layer ─────────────
 {id:'source.daily_check',layer:'source',title:'Daily: sync the specifications, check every source live, map stored source names',triggers:[{every:'1d'}],
  script:`source.sync({})
let checked = source.check({})
let names = source.aliases({})
if (len(checked.failed) > 0) { print(str(len(checked.failed)) + " sources failed their check") }
return {checked: checked.checked, failed: len(checked.failed), names: names}
`},
 {id:'source.health',layer:'source',title:'Hourly: health figures of the sources in use; profile new candidates',triggers:[{every:'1h'}],
  script:steps([['registry','source.registry({})'],['onboard','source.onboard({})']])},
 {id:'source.site_index',layer:'source',title:'Read pending pages of known source sites',triggers:[{every:'1m'}],script:'return source.site_index({budgetMs: 50000})\n'},

 // ───────────── data layer ─────────────
 {id:'data.collect',layer:'data',title:'Run the collection rules that are due',triggers:[{every:'1m'}],script:'return data.rules({})\n'},
 {id:'data.starter',layer:'data',title:'First data for classes that wait',triggers:[{every:'1m'}],script:'return data.starter({})\n'},
 {id:'data.search_vectors',layer:'data',title:'Search vectors for new entities and rankings',triggers:[{every:'1m'}],script:'return data.embed({})\n'},
 {id:'data.duplicates',layer:'data',title:'Hourly: merge certain duplicates, find likely ones, judge them',triggers:[{every:'1h'}],
  script:steps([['merged','data.dedup({limit: 300})'],['found','data.dedup_find({limit: 2000})'],['judged','data.dedup_judge({})']])},
 {id:'data.cleaning',layer:'data',title:'Hourly: countries, names, units and unit scales',triggers:[{every:'1h'}],
  script:steps([['countries','data.countries({})'],['names','data.names({})'],['wikidata_units','data.wd_units({})'],['unit_scale','data.unit_scale({limit: 5000})']])},
 {id:'data.scale_review',layer:'data',title:'Daily: whole sources in another scale, isolated extremes',triggers:[{every:'1d'}],script:'return data.source_scale({})\n'},
 {id:'data.template_fields',layer:'data',title:'Every six hours: allowed fields per class, realign writes outside the template',triggers:[{every:'6h'}],script:'return data.fields({limit: 10})\n'},
 {id:'data.counts',layer:'data',title:'Members and pages per class',triggers:[{every:'20m'}],script:'return data.counts({})\n'},
 {id:'data.health',layer:'data',title:'Hourly: measure summaries and build progress per class',triggers:[{every:'1h'}],
  script:steps([['measures','data.measures({})'],['progress','data.progress({})']])},
 {id:'data.planning',layer:'data',title:'Hourly: what readers want, then templates for classes without one',triggers:[{every:'1h'}],
  script:`let demand = data.demand({})
let templates = data.templates({limit: 300, concurrency: 12})
return {demand: demand, templates: templates}
`},
 {id:'data.social',layer:'data',title:'Hourly: follower counts',triggers:[{every:'1h'}],script:'return data.social({})\n'},

 // ───────────── refinery ─────────────
 // A message job: everything that changed within the burst arrives as one message listing the classes (20 at most).
 {id:'refine.on_new_data',layer:'refine',title:'When a class gets new data: recompute its derived measures',triggers:[{on:'data.changed',merge:'topic',max:20,settle:'30s'}],
  script:`let done = {}
for (c of args.message.targets) { done[c] = refine.recompute({class: c}).recomputed }
return done
`},
 {id:'refine.composites',layer:'refine',title:'Hourly: composite scores on a 0–100 scale',triggers:[{every:'1h'}],script:'return refine.rescale({})\n'},

 // ───────────── presentation ─────────────
 {id:'page.rebuild',layer:'present',title:'Rebuild pages whose data changed',triggers:[{every:'1m'}],script:'return page.rebuild({})\n'},
 {id:'page.directory_counts',layer:'present',title:'Counts on the directory pages',triggers:[{every:'3m'}],script:'return page.stats({})\n'},
 {id:'page.translation',layer:'present',title:'Keep content translation running',triggers:[{every:'1m'}],script:'return page.translate({})\n'},
 {id:'page.landing_translation',layer:'present',title:'Hourly: landing pages translated ahead of readers',triggers:[{every:'1h'}],script:'return page.translate_landing({})\n'},
 {id:'page.introductions',layer:'present',title:'Introductions and pictures of entities',triggers:[{every:'1m'}],script:'return page.intros({})\n'},
 {id:'page.directory_text',layer:'present',title:'Hourly: descriptions of directory nodes',triggers:[{every:'1h'}],script:'return page.topic_text({limit: 60})\n'},
 {id:'page.site_map',layer:'present',title:'Hourly: classes and rankings under their own nodes, placement review, per-country rankings',triggers:[{every:'1h'}],
  script:steps([['rehome','page.rehome({})'],['placement','page.placement({parents: 12})'],['countries','page.country_subsets({})']])},
 {id:'page.tree_division',layer:'present',title:'How the next nodes of the tree divide; refresh membership',triggers:[{every:'15m'}],
  script:steps([['split','page.split({})'],['members','data.members({})']])},

 // ───────────── audit ─────────────
 {id:'audit.links',layer:'audit',title:'Every link readers can click must open',triggers:mins('LINK_CHECK_MINUTES',60),script:'return audit.links({})\n'},
 {id:'audit.reader_review',layer:'audit',title:'Read one topic as a reader',triggers:mins('SITE_REVIEW_MINUTES',20),script:'return audit.site_review({})\n'},
 {id:'audit.quality_gate',layer:'audit',title:'The quality gate, a slice at a time',triggers:[{every:'3m'}],script:'return audit.qa({limit: 150})\n'},
 {id:'audit.framework',layer:'audit',title:'Hourly: signs that the framework itself is failing',triggers:[{every:'1h'}],script:'return audit.framework({})\n'},

 // ───────────── orchestration ─────────────
 {id:'work.triggers',layer:'work',title:'Reports, issues and readers\' queries become tasks; every check runs',triggers:[{every:'15m'}],script:'return work.triggers({})\n'},
 // An agent woken by a timer: every six hours a message goes to the manager's queue, with the digest of the whole build.
 {id:'work.manager_plan',layer:'work',title:'Every six hours: wake the manager to plan, with the digest of the build',triggers:[{every:'6h'}],
  script:`let digest = work.digest({})
return msg.send({topic: "manager_plan", target: "build", priority: 85, body: {digest: digest}, notWithinDays: 0.25})
`},
 {id:'work.cleanup',layer:'work',title:'Daily: drop old run reports and events',triggers:[{every:'1d'}],script:'return work.cleanup({days: 14})\n'},
];
