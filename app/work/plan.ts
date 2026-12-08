import type {Queryable} from '@/app/entity-db/client';
// The manager's view of the whole build, every few hours (the hub: everyone's work reports to it, it assigns work).
// Every class moves through one lifecycle — template → members → fields → audit → page → live — and the tree grows by
// splitting classes that are broad or large (class_evolution). The digest says how many classes are at each stage,
// which high-demand classes are not moving (no open work), what the pools are doing, what failed, what the Auditor
// returned, and what the agents reported.
type Row=Record<string,unknown>;
export async function planDigest(db:Queryable):Promise<Row>{
 const {MIN_FIELDS}=await import('./completeness');
 const stages=(await db.query<Row>(`with c as (select et.type, coalesce((et.schema->>'demand')::int,30) demand,
    jsonb_array_length(case when jsonb_typeof(et.schema->'metrics')='array' then et.schema->'metrics' else '[]' end)+jsonb_array_length(case when jsonb_typeof(et.schema->'attributes')='array' then et.schema->'attributes' else '[]' end) fields,
    exists (select 1 from entities e where e.type=et.type) members,
    exists (select 1 from rankings r where r.scope->>'type'=et.type and r.status='published') live,
    (select w.result->>'accepted' from work_tasks w where w.kind='data_audit' and w.target=et.type and w.status in ('done','returned') order by w.finished_at desc limit 1) audit
   from entity_types et where et.schema->>'kind'='class' and coalesce(et.schema->>'retiredInto','')='')
   select case when live then '6 live' when audit='true' then '5 accepted, page pending' when members and audit is not null then '4 audited, rework' when members then '3 members, not audited'
     when fields>=$1 then '2 template, no members' else '1 template thin' end stage, count(*)::int classes, round(avg(demand))::int avg_demand from c group by 1 order by 1`,[Math.round(MIN_FIELDS/2)])).rows;
 const idle=(await db.query<Row>(`select et.type, coalesce((et.schema->>'demand')::int,30) demand, exists (select 1 from entities e where e.type=et.type) members
   from entity_types et where et.schema->>'kind'='class' and coalesce(et.schema->>'retiredInto','')='' and not exists (select 1 from rankings r where r.scope->>'type'=et.type and r.status='published')
   and not exists (select 1 from work_tasks w where w.target=et.type and w.status in ('queued','running')) order by 2 desc limit 25`)).rows;
 const queue=(await db.query<Row>(`select pool, kind, count(*) filter (where status='queued')::int queued, count(*) filter (where status='running')::int running from work_tasks where position('.' in pool)=0 and status in ('queued','running') group by 1,2 order by 3 desc limit 20`)).rows;
 const day=(await db.query<Row>(`select kind, count(*) filter (where status='done')::int done, count(*) filter (where status='returned')::int returned, count(*) filter (where status='failed')::int failed from work_tasks where position('.' in pool)=0 and finished_at > now()-interval '24 hours' group by 1 order by 2 desc limit 20`)).rows;
 const reports=(await db.query<Row>(`select kind, target, status, left(coalesce(result->>'summary',result->>'error',''),240) summary from work_tasks where position('.' in pool)=0 and finished_at > now()-interval '6 hours' and kind<>'manager_plan' order by finished_at desc limit 25`)).rows;
 const framework=(await db.query<Row>(`select title from issues where status='open' and source in ('framework','escape') order by created_at desc limit 10`).catch(()=>({rows:[]}))).rows.map(r=>r.title);
 return {stages,idleHighDemand:idle,queue,last24h:day,recentReports:reports,frameworkIssues:framework};
}
