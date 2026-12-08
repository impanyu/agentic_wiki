import type {Queryable} from '@/app/entity-db/client';
// What the agents cannot fix from inside the framework, surfaced to its designers (admin → issues, source
// "framework"). Instances are the agents' work; patterns are the framework's: a kind of task that keeps failing the same
// way, an audit check failing in many classes (a gap in a tool, a standard or a generator, not in one class), tasks
// interrupted repeatedly (the platform, not the work). Hourly; each pattern is one issue, updated while it lasts.
type Row=Record<string,unknown>;
export const signature=(error:string)=>String(error||'').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g,'#').replace(/\d+/g,'#').replace(/\s+/g,' ').trim().slice(0,160);
export async function frameworkSignals(db:Queryable):Promise<{raised:number}>{
 const {raiseIssue}=await import('./issues');let raised=0;
 const raise=async(key:string,severity:'major'|'minor',title:string,detail:string)=>{await raiseIssue(db,{source:'framework',severity,fingerprint:'framework:'+key,title,detail}).then(()=>raised++).catch(()=>{});};
 // 1. A kind of task failing ≥25 % over 3 days (≥8 failures), by failure signature.
 const kinds=(await db.query<{kind:string;done:number;failed:number}>(`select kind, count(*) filter (where status in ('done','returned'))::int done, count(*) filter (where status='failed')::int failed
   from work_tasks where position('.' in pool)=0 and finished_at > now()-interval '3 days' group by 1`)).rows;
 for(const k of kinds){const total=k.done+k.failed;if(k.failed<8||k.failed<0.25*total)continue;
  const sigs=(await db.query<{error:string;n:number}>(`select coalesce(result->>'error','') error, count(*)::int n from work_tasks where kind=$1 and status='failed' and finished_at > now()-interval '3 days' group by 1 order by 2 desc limit 30`,[k.kind])).rows;
  const by=new Map<string,number>();for(const s of sigs){const g=signature(s.error);by.set(g,(by.get(g)||0)+s.n);}
  const top=[...by].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([g,n])=>`${n}× ${g||'(no message)'}`).join('; ');
  await raise('kind-failing:'+k.kind,'major',`Tasks of kind ${k.kind} fail ${Math.round(100*k.failed/total)}% (${k.failed} of ${total} in 3 days)`,`Top failure signatures: ${top}. A kind failing this often is a framework gap (its instructions, budget, tools, gate or the platform), not the agents' work.`);}
 // 2. An audit check failing in ≥5 classes over 7 days.
 const checks=(await db.query<{check:string;n:number;classes:string[]}>(`select f->>'check' "check", count(distinct w.target)::int n, (array_agg(distinct w.target))[1:12] classes
   from work_tasks w, jsonb_array_elements(coalesce(w.result->'programFindings','[]'::jsonb)) f where w.kind='data_audit' and w.finished_at > now()-interval '7 days' and f->>'severity'='blocker' group by 1`).catch(()=>({rows:[]}))).rows;
 for(const c of checks)if(c.n>=5)await raise('audit-pattern:'+c.check,'major',`Audit check "${c.check}" fails in ${c.n} classes`,`Classes: ${c.classes.join(', ')}. The same defect across classes comes from a shared cause (a source tool, a loader, a template or generator rule): fix it in the framework, the classes' rework only treats the symptoms.`);
 // 3. Tasks interrupted again and again (the platform restarting or a worker failing).
 const intr=Number((await db.query<{n:number}>(`select count(*)::int n from work_tasks where coalesce((payload->>'interrupted')::int,0)>=2 and created_at > now()-interval '2 days'`)).rows[0]?.n||0);
 if(intr>=10)await raise('interruptions','major',`${intr} tasks interrupted twice or more in 2 days`,'Running tasks lose their worker (a deploy that restarts instead of draining, a worker out of memory): fix the platform; each interruption restarts an agent\'s work from the beginning.');
 // 4. Escapes from readers waiting for a framework fix (counted, so the trend shows).
 const esc=Number((await db.query<{n:number}>(`select count(*)::int n from issues where source='escape' and status='open'`)).rows[0]?.n||0);
 if(esc)await raise('escapes','minor',`${esc} escaped defect(s) waiting for a framework fix`,'Defects readers found that no check caught: each needs a framework change (a check, a standard, a generator fix) so its kind cannot recur.');
 return {raised};
}
