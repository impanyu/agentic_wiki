import {background} from '@/app/entity-db/client';
import {teamAuthorized} from '@/app/teams/auth';
import {entityDb} from '@/app/entity-db/client';
// The tree as the index, for operators (TEAM_ADMIN_TOKEN): {action:"split", slugs:[…]} judges those nodes' splits again;
// {action:"convert", slugs:[…]} turns view subtopics with entities of their own into queries of their parents;
// {action:"place"} places entities; {action:"show", slug} returns a node's index.
export const dynamic='force-dynamic';
// Operator work runs in the background lane (its own database connections, never the readers').
export function POST(request:Request){return background(()=>handlePost(request));}
async function handlePost(request:Request){
 if(!teamAuthorized(request))return Response.json({error:'Not allowed.'},{status:403});
 const b=await request.json().catch(()=>({})) as {action?:string;slugs?:string[];slug?:string};
 const db=await entityDb();const log:Record<string,unknown>[]=[];
 try{
  // Jobs (app/jobs): {action:"jobs", layer?} the board; {action:"job", id} one job with its last runs;
  // {action:"job_run", id, args?, wait?} run it by hand; {action:"job_set", id, script?, triggers?, status?, restore?};
  // {action:"message", name, payload?} publish a message.
  // Operator: the object model (app/objects). {action:"obj", op:"class|get|list|create|update|delete|history|restore|act", args:{…}}
  if(b.action==='obj'){
   const o=await import('@/app/objects/store');const {entityDb}=await import('@/app/entity-db/client');const db=await entityDb();
   const all=['source','data','refine','present','audit','work'];const bo=b as {op?:string;args?:unknown;user?:string};
   // user: the call is made for that outside user (what the platform's exit does): they read and change only what is theirs.
   const c={writes:all,sees:all,by:bo.user?'user:'+String(bo.user):'operator',...(bo.user?{user:String(bo.user)}:{})};const args=(bo.args||{}) as never;
   const fn={class:o.describe,get:o.get,list:o.list,create:o.create,update:o.update,delete:o.remove,history:o.history,restore:o.restore,act:o.act,call:(d:typeof db,cc:never,x:{tool?:string;args?:Record<string,unknown>})=>o.callTool(d,cc,String(x.tool||''),x.args||{})}[String(bo.op||'')];
   if(!fn)return Response.json({error:'op: class, get, list, create, update, delete, history, restore or act'},{status:400});
   try{return Response.json({result:await (fn as (d:typeof db,c:unknown,a:unknown)=>Promise<unknown>)(db,c,args)});}catch(e){return Response.json({error:String((e as Error).message)},{status:400});}
  }
  if(b.action==='jobs'||b.action==='job'||b.action==='job_run'||b.action==='job_set'||b.action==='message'){
   const m=await import('@/app/jobs/store');const x=b as {id?:string;layer?:string;args?:unknown;wait?:boolean;script?:string;triggers?:unknown;status?:string;restore?:boolean;title?:string;name?:string;payload?:Record<string,unknown>;runs?:number};
   if(b.action==='jobs'){await m.syncBuiltins(db);return Response.json({jobs:await m.jobBoard(db,x.layer)});}
   if(b.action==='message'){if(!x.name)return Response.json({error:'name'},{status:400});await m.emit(db,String(x.name),x.payload||{});return Response.json({emitted:x.name});}
   if(b.action==='job_set')return Response.json(await m.setJob(db,{id:String(x.id||''),layer:x.layer,title:x.title,script:x.script,triggers:x.triggers,status:x.status,restore:x.restore,by:'operator'}));
   const job=await m.getJob(db,String(x.id||''));if(!job)return Response.json({error:'No such job.'},{status:404});
   if(b.action==='job')return Response.json({job,queue:await m.jobQueue(db,job.id),runs:await m.jobRuns(db,job.id,Number(x.runs)||5)});
   const args=(x.args??{trigger:'manual',message:null}) as import('@/app/jobs/script').Value;
   if(x.wait===false){void m.runJob(db,job,{trigger:'manual',args,by:'operator'}).catch(()=>{});return Response.json({started:job.id});}
   const r=await m.runJob(db,job,{trigger:'manual',args,by:'operator'});return Response.json(r??{error:'The job is already running.'});
  }
  if(b.action==='split'){
   const slugs=(b.slugs||[]).map(String).slice(0,40);
   await db.query(`update topics set scope=scope-'split' where slug = any($1::text[])`,[slugs]);
   const {splitSweep}=await import('@/app/teams/trunk');
   const r=await splitSweep(db,slugs.length,e=>log.push(e),slugs);
   return Response.json({...r,log});
  }
  if(b.action==='convert'){
   const {convertView}=await import('@/app/teams/trunk');const out:Record<string,unknown>={};
   for(const s of (b.slugs||[]).map(String).slice(0,40))out[s]=await convertView(db,s).catch(e=>({ok:false,reason:(e as Error).message}));
   return Response.json(out);
  }
  if(b.action==='import'){
   // The initialised class tree, from a file on this machine ({path, dryRun}).
   const {readFile}=await import('node:fs/promises');const path=String((b as {path?:string}).path||'');
   if(!/^\/home\/[a-z]+\/[a-z0-9_.-]+\.json$/.test(path))return Response.json({error:'path: /home/<user>/<file>.json'},{status:400});
   const spec=JSON.parse(await readFile(path,'utf8'));const {importClassTree}=await import('@/app/entity-db/class-tree');
   const dryRun=(b as {dryRun?:boolean}).dryRun!==false;
   if(dryRun)return Response.json(await importClassTree(db,spec,{dryRun,log:e=>{if(log.length<400)log.push(e);}}).then(r=>({...r,log})));
   // The migration runs for a while: started here, followed in the log ([class-tree] lines).
   void importClassTree(db,spec,{}).catch(e=>console.error('[class-tree] failed',(e as Error).message));
   return Response.json({started:true});
  }
  // The site map's placement pass ({parents, dryRun}); {undo: slug} puts a moved node back.
  if(b.action==='placement'){const pl=await import('@/app/work/placement');const o=b as {parents?:number;dryRun?:boolean;undo?:string;slugs?:string[]};
   if(o.undo)return Response.json({undone:await pl.undoPlacement(db,String(o.undo))});
   return Response.json(await pl.auditPlacement(db,{parents:Math.min(400,Number(o.parents)||12),dryRun:o.dryRun!==false,slugs:o.slugs?.map(String)}));}
  // The quality gate's findings for named rankings ({slugs}), without changing anything.
  // Values recorded in the wrong unit scale ({limit, dryRun}): app/framework/unit-scale.ts.
  if(b.action==='unit_scale'){const {resolveScaleConflicts}=await import('@/app/framework/unit-scale');const x=b as {limit?:number;dryRun?:boolean};
   return Response.json(await resolveScaleConflicts(db,{limit:Math.min(20000,Number(x.limit)||2000),dryRun:x.dryRun!==false}));}
  if(b.action==='raw_aliases'){const m=await import('@/app/raw/aliases');const a=await m.mapSourceAliases(db);return Response.json({...a,...(b as {queue?:boolean}).queue?await m.queueResourcing(db):{}});}
  if(b.action==='raw_sources'){const m=await import('@/app/raw/registry');const s=await m.syncRawSources(db);const c=await m.checkRawSources(db,{only:(b as {only?:string[]}).only});return Response.json({...s,...c});}
  if(b.action==='extremes'){const {resolveIsolatedExtremes}=await import('@/app/framework/unit-scale');const x=b as {dryRun?:boolean;limit?:number};
   return Response.json(await resolveIsolatedExtremes(db,{dryRun:x.dryRun!==false,limit:Math.min(2000,Number(x.limit)||200)}));}
  if(b.action==='source_scale'){const {resolveSourceScales}=await import('@/app/framework/unit-scale');
   return Response.json(await resolveSourceScales(db,{dryRun:(b as {dryRun?:boolean}).dryRun!==false}));}
  if(b.action==='qa'){const {checkRanking}=await import('@/app/teams/qa');const {listRankingDefs}=await import('@/app/teams/config');
   const want=new Set(((b as {slugs?:string[]}).slugs||[]).map(String).slice(0,20));const out:Record<string,unknown>={};
   for(const d of (await listRankingDefs(db)).filter(x=>want.has(x.slug)))out[d.slug]=await checkRanking(db,d).catch(e=>({error:(e as Error).message}));
   return Response.json(out);}
  if(b.action==='audit'){const {classGaps}=await import('@/app/work/audit');return Response.json(await classGaps(db));}
  if(b.action==='enqueue'){
   // Operator-created work: [{kind, target, priority, payload}].
   const {enqueue}=await import('@/app/work/queue');const {KINDS}=await import('@/app/work/kinds');const made:string[]=[];
   for(const t of ((b as {tasks?:{kind:string;target:string;priority?:number;payload?:Record<string,unknown>}[]}).tasks||[]).slice(0,5000)){
    const k=KINDS[t.kind];if(!k||!t.target)continue;const r=await enqueue(db,{kind:t.kind,pool:k.pool,target:t.target,priority:t.priority,payload:t.payload,requestedBy:'operator'});if(r.created)made.push(t.kind+':'+t.target);}
   return Response.json({created:made.length,made:made.slice(0,50)});
  }
  if(b.action==='checks'){const {syncBuiltins}=await import('@/app/work/checks');await syncBuiltins(db);
   const c=b as {id?:string;status?:string};if(c.id&&c.status&&['active','paused','retired','trial'].includes(c.status))await db.query('update checks set status=$2 where id=$1',[c.id,c.status]);
   return Response.json((await db.query('select id, object, kind, status, created_by, severity, last_run, last_count, last_error, title from checks order by status, id')).rows);}
  // Country rankings now (otherwise hourly), and ranking pages rebuilt now ({slugs} or {type}: every ranking of it).
  // Duplicates merged ({pairs:[[keepId, dropId]]}): facts, relations, ids and aliases move to the kept entity.
  if(b.action==='merge'){const {mergeEntities}=await import('@/app/entity-db/dedup');const pairs=((b as {pairs?:string[][]}).pairs||[]).slice(0,2000);let n=0;const failed:string[]=[];
   for(const [k,d] of pairs){try{await mergeEntities(db,k,d);n++;}catch(e){failed.push(d+': '+(e as Error).message);}}
   return Response.json({merged:n,failed:failed.slice(0,20)});}
  // The structures the admin pages show ({type} for one class; else sizes of the site map and class tree).
  if(b.action==='structure'){const st=await import('@/app/ops/structure');const t=String((b as {type?:string}).type||'');
   if(t)return Response.json(await st.classDetail(db,t));
   const [s1,c1,f1]=await Promise.all([st.siteTree(db),st.classTree(db),st.fieldSearch(db,{problem:'no-source'})]);
   return Response.json({siteNodes:s1.nodes,siteRoots:s1.roots.length,classes:c1.classes,classRoots:c1.roots.length,fieldsWithoutSource:f1.length});}
  if(b.action==='progress'){const {refreshClassProgress}=await import('@/app/work/progress');return Response.json({classes:await refreshClassProgress(db,{limit:Number((b as {limit?:number}).limit)||400})});}
  if(b.action==='subsets'){const cs=await import('@/app/entity-db/country-subsets');await cs.normalizeCountries(db);return Response.json(await cs.countrySubsets(db));}
  // A type's member pages and ranks rebuilt now ({entityType}): values, ranks within the type, every member page.
  if(b.action==='rebuild'&&(b as {entityType?:string}).entityType){const t=String((b as {entityType?:string}).entityType);
   const {rerankType}=await import('@/app/entity-db/repo');const {loadEntityPageByNum}=await import('@/app/entity-db/pages');const rr=await rerankType(db,t);
   const nums=(await db.query<{num:string}>(`select num::text num from entities where type=$1::text and has_page limit 5000`,[t])).rows.map(x=>x.num);let pages=0;
   for(const n of nums){try{if(await loadEntityPageByNum(db,n,{fresh:true}))pages++;}catch{}}
   return Response.json({...rr,pages});}
  if(b.action==='rebuild'){const r=b as {slugs?:string[];type?:string};const {loadRankingPage}=await import('@/app/entity-db/pages');
   const slugs=r.slugs?.length?r.slugs.slice(0,200):r.type?(await db.query<{slug:string}>(`select slug from rankings where slug is not null and status='published' and scope->>'type'=$1::text limit 300`,[r.type])).rows.map(x=>x.slug):[];
   const done:string[]=[],failed:string[]=[];for(const s of slugs){try{await loadRankingPage(db,s,{fresh:true});done.push(s);}catch(e){failed.push(s+': '+(e as Error).message);}}
   return Response.json({done:done.length,failed});}
  // A class's saved recipes run again now ({type, names?}), in the background.
  if(b.action==='rerun_recipes'){const x=b as {type?:string;names?:string[]};const {runRecipe}=await import('@/app/teams/recipes');
   const {listRecipes}=await import('@/app/teams/config');const recs=(await listRecipes(db,String(x.type||''))).filter(r=>!x.names?.length||x.names.includes(r.name));
   void (async()=>{for(const rec of recs){const r=await runRecipe(db,rec).catch(e=>({ok:false,error:String((e as Error).message)}));console.log('[rerun-recipe]',rec.type,rec.name,JSON.stringify(r).slice(0,600));}})();
   return Response.json({running:recs.map(r=>r.name)});}
  if(b.action==='recipe'){
   // An operator's recipe ({type, name, description, steps, run}): saved like a collector's; run=true runs it now in
   // the background, again while the source is only partly loaded (bulk files load over several runs).
   const r=b as {type?:string;name?:string;description?:string;steps?:Record<string,unknown>[];run?:boolean};
   const {saveRecipe}=await import('@/app/teams/config');const {runRecipe,checkRecipe,parseSteps}=await import('@/app/teams/recipes');
   const problems=checkRecipe(parseSteps(r.steps));if(problems.length)return Response.json({error:problems.join(' ')},{status:400});
   const rec=await saveRecipe(db,{type:String(r.type),name:String(r.name),description:String(r.description||''),steps:r.steps||[],createdBy:'operator'});
   if(r.run)void (async()=>{for(let i=0;i<30;i++){const x=await runRecipe(db,rec).catch(e=>({ok:false,error:String((e as Error).message)}) as Record<string,unknown>);
    console.log('[operator-recipe]',rec.type,rec.name,JSON.stringify(x).slice(0,1500));if(!(x as {partial?:boolean}).partial)break;}})();
   return Response.json({saved:rec.name,type:rec.type,running:!!r.run});
  }
  if(b.action==='sitemap'){
   // The initialised site map, from a file on this machine ({path, dryRun}); a real run continues in the background.
   const {readFile}=await import('node:fs/promises');const path=String((b as {path?:string}).path||'');
   if(!/^\/home\/[a-z]+\/[a-z0-9_.-]+\.json$/.test(path))return Response.json({error:'path: /home/<user>/<file>.json'},{status:400});
   const spec=JSON.parse(await readFile(path,'utf8'));const {importSiteMap}=await import('@/app/entity-db/site-map');
   if((b as {dryRun?:boolean}).dryRun!==false)return Response.json(await importSiteMap(db,spec,{dryRun:true}));
   void importSiteMap(db,spec,{dryRun:false,log:e=>console.log('[site-map]',JSON.stringify(e))}).then(r=>console.log('[site-map]',JSON.stringify({event:'done',...r,problems:r.problems.slice(0,50)}))).catch(e=>console.error('[site-map] failed',(e as Error).message));
   return Response.json({started:true});
  }
  if(b.action==='classspecs'){
   // The researched class specifications (member sources and fields per class), from a file on this machine ({path, dryRun}).
   const {readFile}=await import('node:fs/promises');const path=String((b as {path?:string}).path||'');
   if(!/^\/home\/[a-z]+\/[a-z0-9_.-]+\.json$/.test(path))return Response.json({error:'path: /home/<user>/<file>.json'},{status:400});
   const {importClassSpecs}=await import('@/app/entity-db/class-specs');
   return Response.json(await importClassSpecs(db,JSON.parse(await readFile(path,'utf8')),{dryRun:(b as {dryRun?:boolean}).dryRun!==false}));
  }
  if(b.action==='site_search'){const r=b as {site?:string;query?:string;count?:number};const {siteSearch}=await import('@/app/search/site-index');return Response.json(await siteSearch(db,String(r.site||''),String(r.query||''),Number(r.count)||10));}
  if(b.action==='tool'){
   // An entity tool as the crawler runs it ({name, args}): define_metric, compute_metric, metric_table, entity_get…
   const r=b as {name?:string;args?:Record<string,unknown>};const {runEntityTool}=await import('@/app/entity-db/tools');const {crawlerContext}=await import('@/app/teams/recipes');
   return Response.json(await runEntityTool(String(r.name),r.args||{},crawlerContext({type:'operator',name:'tool'})));
  }
  if(b.action==='init_templates'){const {initTemplatesLocked}=await import('@/app/work/template-init');const o=b as {limit?:number;concurrency?:number};void initTemplatesLocked(db,{limit:Number(o.limit)||3500,concurrency:Number(o.concurrency)||16}).then(r=>console.log('[templates] run',JSON.stringify(r))).catch(e=>console.error('[templates] failed',(e as Error).message));return Response.json({started:true});}
  if(b.action==='llm_probe'){
   // Every chat model of the catalog, one tiny call each: answers, latency, or the error.
   const {loadCatalog}=await import('@/app/llm/catalog');const {respond}=await import('@/app/llm');
   const c=loadCatalog(process.env.LLM_CATALOG_OVERRIDES);
   const ids=Object.values(c.models as Record<string,{id:string;embed?:unknown}>).filter(m=>!m.embed&&m.id!=='openai').map(m=>m.id);
   const out=await Promise.all(ids.map(async id=>{const t=Date.now();
    try{const r=await respond({class:'fast',onlyModel:id,store:false,input:'Reply with the single word OK.',max_output_tokens:20} as never);
     const text=((r as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(o=>o.content||[]).map(x=>x.text||'').join('').trim();
     return {id,ok:true,ms:Date.now()-t,reply:text.slice(0,20)};}
    catch(e){return {id,ok:false,ms:Date.now()-t,error:String((e as Error).message).slice(0,160)};}}));
   return Response.json(out);
  }
  if(b.action==='onboard_sources'){const {onboardSources}=await import('@/app/sources/profiles');const o=b as {limit?:number;concurrency?:number};void onboardSources(db,{limit:Number(o.limit)||600,concurrency:Number(o.concurrency)||12}).then(async r=>{console.log('[profiles] run',JSON.stringify(r));const {buildSourceIndex}=await import('@/app/framework/source-catalog');console.log('[source-index]',JSON.stringify(await buildSourceIndex(db)));}).catch(e=>console.error('[profiles] failed',(e as Error).message));return Response.json({started:true});}
  if(b.action==='query_try'){const {queryProblem}=await import('@/app/framework/query');const q=(b as {query?:unknown}).query;const bad=queryProblem(q);if(bad)return Response.json({error:bad});
   const {answerFromStore}=await import('@/app/framework/data-interpreter');try{return Response.json(await answerFromStore(db,q as never));}catch(e){return Response.json({error:String((e as Error).message).slice(0,500)});}}
  if(b.action==='template_clean'){const x=b as Record<string,unknown>;const {cleanTemplates}=await import('@/app/framework/template-clean');
   const opts={limit:Number(x.limit)||500,concurrency:Number(x.concurrency)||8,model:x.model!==false,dryRun:x.dryRun===true};
   if(opts.dryRun)return Response.json(await cleanTemplates(db,opts));
   void cleanTemplates(db,opts).then(r=>console.log('[template-clean] done',JSON.stringify({...r,sample:undefined}))).catch(e=>console.error('[template-clean] failed',(e as Error).message));return Response.json({started:true});}
  if(b.action==='data_align'){const x=b as Record<string,unknown>;const {alignAllData,alignClassData}=await import('@/app/framework/data-align');
   if(typeof x.type==='string')return Response.json(await alignClassData(db,x.type,{model:x.model!==false,dryRun:x.dryRun===true}));
   const opts={limit:Number(x.limit)||5000,concurrency:Number(x.concurrency)||6,model:x.model!==false,dryRun:x.dryRun===true};
   void alignAllData(db,opts).then(r=>console.log('[data-align] done',JSON.stringify({...r,sample:undefined}))).catch(e=>console.error('[data-align] failed',(e as Error).message));return Response.json({started:true});}
  if(b.action==='class_fields'){const x=b as Record<string,unknown>;const cf=await import('@/app/framework/class-fields');
   if(x.mode==='off'||x.mode==='record'||x.mode==='enforce'){await cf.setEnforcementMode(db,x.mode);return Response.json({mode:x.mode});}
   if(x.violations){return Response.json({mode:await cf.enforcementMode(db),violations:(await db.query(`select type, key, kind, n, last_at from template_violations order by n desc limit 100`)).rows});}
   void cf.refreshClassFields(db).then(r=>console.log('[class-fields]',JSON.stringify(r))).catch(e=>console.error('[class-fields] failed',(e as Error).message));return Response.json({started:true});}
  if(b.action==='common_classes'){const {syncCommonClasses}=await import('@/app/framework/common-classes');const {syncSystemClasses}=await import('@/app/framework/system-classes');return Response.json({system:await syncSystemClasses(db),common:await syncCommonClasses(db)});}
  if(b.action==='align_try'){const {alignMapping}=await import('@/app/framework/alignment');const x=b as Record<string,unknown>;
   return Response.json(await alignMapping(db,{type:String(x.type),nameColumn:'name',attributeColumns:(x.attributes||[]) as string[],metricColumns:Object.fromEntries(((x.metrics||[]) as string[]).map(c=>[c,{metric:c}]))},{source:String(x.source||'try'),rows:(x.rows||[]) as Record<string,unknown>[],model:x.model!==false}));}
  if(b.action==='source_index'){const {buildSourceIndex}=await import('@/app/framework/source-catalog');void buildSourceIndex(db).then(r=>console.log('[source-index]',JSON.stringify(r))).catch(e=>console.error('[source-index] failed',(e as Error).message));return Response.json({started:true});}
  // Names that are Wikidata ids resolved to their labels now (the hourly job's pass, larger): {batch}.
  if(b.action==='id_names'){const {resolveIdNames}=await import('@/app/sources/wikidata-labels');const {setState}=await import('@/app/teams/manager');
   await setState(db,'wd-labels.cursor',{after:null});const n=Number((b as {batch?:number}).batch)||20000;
   void (async()=>{for(let i=0;i<20;i++){const r=await resolveIdNames(db,{batch:n});if(!r.named&&!r.failed&&!r.left)break;if(r.failed&&!r.named)break;}
    const {resolveImdbNames}=await import('@/app/sources/wikidata-labels');
    for(let i=0;i<40;i++){const r=await resolveImdbNames(db,{batch:4000});if(!r.named&&!r.pairs)break;}
    const {resolveOpenAlexNames}=await import('@/app/sources/wikidata-labels');for(let i=0;i<20;i++){const r=await resolveOpenAlexNames(db,{batch:5000});if(!r.named)break;}
    const {resolveIdAttributeValues}=await import('@/app/sources/wikidata-labels');for(let i=0;i<60;i++){const r=await resolveIdAttributeValues(db,{limit:400});if(!r.values)break;}})().catch(e=>console.error('[wd-labels] failed',(e as Error).message));
   return Response.json({started:true});}
  if(b.action==='source_catalog'){const {searchCatalog}=await import('@/app/framework/source-catalog');const x=b as Record<string,unknown>;
   return Response.json(await searchCatalog(db,{what:String(x.what||''),kind:String(x.kind||''),country:String(x.country||'')},Number(x.limit)||20));}
  if(b.action==='source_try'){const {sourceGet,describeSource}=await import('@/app/sources/get');const {crawlerContext}=await import('@/app/teams/recipes');const o=b as {source?:string;operation?:string;params?:Record<string,unknown>;describe?:boolean};
   try{return Response.json(o.describe?await describeSource(String(o.source||'')):await sourceGet({source:String(o.source||''),operation:String(o.operation||''),params:o.params||{}},crawlerContext({type:'operator',name:'source_try'})));}
   catch(e){return Response.json({error:String((e as Error).message).slice(0,500)});}}
  if(b.action==='audit_class'){const {auditClass}=await import('@/app/audit/data');return Response.json(await auditClass(db,String((b as {type?:string}).type||'')));}
  if(b.action==='queue'){const {queueState}=await import('@/app/work/queue');return Response.json(await queueState(db));}
  if(b.action==='place'){const {placeEntities}=await import('@/app/entity-db/tree-index');return Response.json(await placeEntities(db));}
  if(b.action==='show'&&b.slug){const t=(await db.query<{id:string}>('select id from topics where slug=$1::text',[b.slug])).rows[0];if(!t)return Response.json({error:'no such node'},{status:404});
   const {nodeIndex}=await import('@/app/entity-db/tree-index');return Response.json(await nodeIndex(db,t.id));}
  return Response.json({error:'action: split | convert | place | show'},{status:400});
 }catch(e){return Response.json({error:(e as Error).message,log},{status:500});}
}
