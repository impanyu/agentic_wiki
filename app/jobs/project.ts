import type {Op} from './programs';
import type {Builtin} from './builtin';
import type {Value} from '@/platform/language/interpreter';
import {TOOL_OPS} from './project-tools';
// This project's own operations and jobs (RankWiki). The framework (./programs.ts, ./builtin.ts) holds what any project
// on the platform has; a project registers what only it does here, with the same mechanism: operations are tools,
// jobs are scripts with triggers. Another project would have its own file and none of these.
const n=(v:Value|undefined,d:number,max=1e9)=>{const x=Number(v);return Number.isFinite(x)&&x>0?Math.min(max,x):d;};
const off=(name:string)=>({skipped:'switched off ('+name+')'});
export const PROJECT_OPS:Record<string,Op>={
 ...TOOL_OPS,
 'entity.normalize_countries':{layer:'data',title:'Normalize country values to the country entities',
  run:async db=>({normalized:await (await import('@/app/entity-db/country-subsets')).normalizeCountries(db)})},
 'entity.resolve_names':{layer:'data',title:'Name values and entities still written as identifiers',
  run:async db=>{const m=await import('@/app/sources/wikidata-labels');let values=0;
   for(let i=0;i<20;i++){const r=await m.resolveIdAttributeValues(db,{limit:400});if(!r.values)break;values+=Number(r.values)||0;}
   await m.resolveIdNames(db);await m.resolveImdbNames(db);await m.resolveOpenAlexNames(db);await m.resolveEnglishNames(db);return {values};}},
 'value.fix_wikidata_units':{layer:'data',title:'Fix units of values that came from Wikidata',
  run:async db=>(await import('@/app/sources/wikidata-units')).fixWikidataUnits(db)},
 'domain_class.assess_demand':{layer:'data',title:'Score how much readers want each class',
  run:async db=>(await import('@/app/work/demand')).assessDemand(db)},
 'value.refresh_social':{layer:'data',title:'Refresh follower counts from the official platform interfaces',
  run:async db=>(await import('@/app/sources/social')).refreshSocial(db).catch(e=>{if(/quota|rate.?limit|\b429\b/i.test(String((e as Error).message)))return {waiting:'the platform\'s daily quota is used up'};throw e;})},
 'domain_class.start_loader':{layer:'data',title:'Keep the starter loader running (first data for classes that wait)',
  run:async()=>({workers:await (await import('@/app/teams/schedule')).startFastLaneOnce()})},
 'topic.rehome':{layer:'io_out',title:'Put each class and ranking under the directory node named for it',
  run:async db=>{const m=await import('@/app/work/placement');const r=await m.rehomeClasses(db);return {classes:r.length,rankings:await m.rehomeRankings(db)};}},
 'topic.review_placement':{layer:'io_out',title:'Review where pages sit in the site map (when switched on)',
  run:async(db,a)=>{if(!(await db.query(`select 1 from platform_state where key='placement.auto' and value = 'true'::jsonb`)).rows.length)return off('placement.auto');
   const out=await (await import('@/app/work/placement')).auditPlacement(db,{parents:n(a.parents,12,400)});return {moved:out.moved.length,failed:out.failed.length};}},
 'topic.judge_split':{layer:'io_out',title:'Judge how the next nodes of the tree divide (proposals only)',
  run:async(db,a)=>process.env.SPLIT_SWEEP!=='1'?off('SPLIT_SWEEP'):(await import('@/app/teams/trunk')).splitSweep(db,n(a.nodes,Number(process.env.SPLIT_SWEEP_NODES||12),100))},
 'page.country_subsets':{layer:'io_out',title:'Create per-country rankings where a class has enough members',
  run:async db=>(await import('@/app/entity-db/country-subsets')).countrySubsets(db)},
};
const steps=(lines:[string,string][])=>'let out = {}\nlet failed = []\n'+lines.map(([k,call])=>`try { out.${k} = ${call} } catch (e) { push(failed, {step: "${k}", error: e}) }`).join('\n')+'\nif (len(failed) > 0) { stop("some steps failed", {failed: failed, done: out}) }\nreturn out\n';
export const PROJECT_JOBS:Builtin[]=[
 {id:'data.starter',layer:'data',title:'First data for classes that wait',triggers:[{every:'1m'}],script:'return domain_class.start_loader({})\n'},
 {id:'data.cleaning',layer:'data',title:'Hourly: countries, names, units of values from Wikidata',triggers:[{every:'1h'}],
  script:steps([['countries','entity.normalize_countries({})'],['names','entity.resolve_names({})'],['wikidata_units','value.fix_wikidata_units({})']])},
 {id:'data.planning',layer:'data',title:'Hourly: what readers want, then templates for classes without one',triggers:[{every:'1h'}],
  script:`let demand = domain_class.assess_demand({})
let templates = domain_class.write_templates({limit: 300, concurrency: 12})
return {demand: demand, templates: templates}
`},
 {id:'data.social',layer:'data',title:'Hourly: follower counts',triggers:[{every:'1h'}],script:'return value.refresh_social({})\n'},
 {id:'page.site_map',layer:'io_out',title:'Hourly: classes and rankings under their own nodes, placement review, per-country rankings',triggers:[{every:'1h'}],
  script:steps([['rehome','topic.rehome({})'],['placement','topic.review_placement({parents: 12})'],['countries','page.country_subsets({})']])},
 {id:'page.tree_division',layer:'io_out',title:'How the next nodes of the tree divide; refresh membership',triggers:[{every:'15m'}],
  script:steps([['split','topic.judge_split({})']])},
 {id:'data.class_members',layer:'data',title:'Refresh which entities belong to each class',triggers:[{every:'15m'}],script:'return domain_class.refresh_members({})\n'},
];
