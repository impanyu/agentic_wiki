import type {Queryable,EntityDb} from '@/app/entity-db/client';
import {enqueue,type Pool} from './queue';
// Desired state, checked. Every object of the site (a class of the class tree, a page of the site map) should satisfy
// a set of checks; one loop runs them and turns every object that fails into a task for its owner (classes →
// collectors, pages → editors). A check is a row: a read-only query that returns the failing targets, the kind of
// task that fixes them, a severity and a cooldown. Built-in checks are written here; agents add their own
// (propose_check) when they find a kind of problem that can recur — a new check runs on trial (counted, no tasks)
// until a reviewer confirms its findings are real, and pauses itself if it suddenly flags most of the site.
// Events (reader reports, failed runs, issues, the calendar) still create tasks directly (triggers.ts); a state that
// can be seen in the data is a check.
type Row=Record<string,unknown>;
export type Check={id:string;object:'class'|'page';kind:string;title:string;severity:number;cooldown_days:number;sql:string;status:'trial'|'active'|'paused'|'retired';created_by:string;why?:string};

// Built-in checks. Each query returns rows {target, detail?}; for a class the target is the class key (page_build:
// "class:<key>"), for a page the topic slug.
const LEAF=`not exists (select 1 from entity_types c where c.schema->>'extends'=et.type and c.schema->>'kind'='class')`;
const DESCRIPTIVE_SQL=`(^|_)(year|years|date|founded|established|opened|launch|launched|release|released|since|inception|start|end|age)($|_)`;
export const BUILTIN:Omit<Check,'status'|'created_by'>[]=[
 {id:'class-empty',object:'class',kind:'class_members',title:'A class has no members',severity:40,cooldown_days:30,
  sql:`select et.type target, 'the class has no members' detail from entity_types et where et.schema->>'kind'='class' and ${LEAF}
   and coalesce((select c.members from class_counts c where c.type=et.type),0)=0 order by (et.topic_id is not null) desc, coalesce((et.schema->'universe'->>'expectedCount')::numeric,0) desc`},
 {id:'class-audit-due',object:'class',kind:'data_audit',title:'Ranked data not audited for 30 days',severity:60,cooldown_days:30,
  sql:`select distinct r.scope->>'type' target, 'acceptance audit of the data behind a published ranking' detail from rankings r join entity_types et on et.type=r.scope->>'type'
   where r.status='published' and coalesce(r.scope->'filters','{}'::jsonb)='{}'::jsonb and coalesce(et.schema->>'retiredInto','')=''
   and not exists (select 1 from work_tasks w where w.kind='data_audit' and w.target=r.scope->>'type' and w.created_at > now() - interval '30 days')`},
 {id:'class-no-page',object:'class',kind:'page_build',title:'A class has members and no page',severity:45,cooldown_days:30,
  sql:`select 'class:'||et.type target, count(*)||' members, no page' detail from entity_types et join entities e on e.type=et.type
   where et.schema->>'kind'='class' and et.topic_id is null group by et.type having count(*) >= 10 order by count(*) desc`},
 {id:'class-recipe-failing',object:'class',kind:'source_repair',title:'A collection rule fails',severity:65,cooldown_days:3,
  sql:`select type target, name||': '||left(coalesce(last_result->>'error',''),400) detail from recipes where status='active' and coalesce((last_result->>'ok')::boolean,true)=false`},
 // Curated sources only (app/raw/curated.ts): a rule reading an uncurated source (raw fetching, a portal, a catalogue lead)
 // is not run; the class's collector rewrites it on curated sources, or leaves the data waiting when none holds it.
 {id:'class-recipe-uncurated',object:'class',kind:'source_review',title:'A collection rule reads an uncurated source',severity:35,cooldown_days:14,
  sql:`select r.type target, 'Rewrite on curated sources (source_get): '||string_agg(r.name,', ' order by r.name) detail from recipes r
   where r.status='uncurated' or (r.status<>'paused' and exists (select 1 from jsonb_array_elements(r.steps) s
    where s->>'tool' in ('fetch_data','extract_tables','crawl_pages','browse_page','extract_fields','llm_extract','from_source')))
   group by r.type`},
 {id:'class-sources-unreviewed',object:'class',kind:'source_review',title:'Sources not reviewed for 90 days',severity:15,cooldown_days:90,
  sql:`select distinct r.type target, '90-day source review' detail from recipes r where r.status='active' and r.created_at < now() - interval '90 days'`},
 {id:'class-too-large',object:'class',kind:'class_evolution',title:'A class grew large without a split',severity:15,cooldown_days:30,
  sql:`select e.type target, count(*)||' members and no split' detail from entities e join entity_types et on et.type=e.type
   where et.schema->>'kind'='class' and coalesce(et.schema->>'splitBy','null')='null' group by e.type having count(*) > 20000`},
 {id:'class-unit-jumps',object:'class',kind:'data_verify',title:'A measure changes unit between years',severity:70,cooldown_days:7,sql:'fn:unitJumps'},
 {id:'class-narrow-spec',object:'class',kind:'class_spec',title:'A class declares too few fields',severity:35,cooldown_days:60,
  sql:`with recursive line(type, anc, d) as (select type, type, 0 from entity_types where schema->>'kind'='class'
     union all select l.type, p.schema->>'extends', l.d+1 from line l join entity_types p on p.type=l.anc where coalesce(p.schema->>'extends','')<>'' and l.d<30),
   spec as (select l.type, sum(case when jsonb_typeof(a.schema->'metrics')='array' then jsonb_array_length(a.schema->'metrics') else 0 end) metrics,
     sum(case when jsonb_typeof(a.schema->'attributes')='array' then jsonb_array_length(a.schema->'attributes') else 0 end) attrs from line l join entity_types a on a.type=l.anc group by l.type)
   select s.type target, 'declares '||s.metrics||' measures and '||s.attrs||' attributes (with inherited ones)' detail from spec s join entity_types et on et.type=s.type
   where coalesce(et.schema->>'retiredInto','')='' and (case when coalesce((et.schema->>'demand')::int,0)>=60 then s.metrics < 25 or s.metrics+s.attrs < 80 else s.metrics < 15 or s.metrics+s.attrs < 50 end)`},
 {id:'class-universe-unverified',object:'class',kind:'class_members',title:'A member list not confirmed by two independent lists',severity:35,cooldown_days:30,
  sql:`select et.type target, 'the member list is confirmed by '||coalesce(g.n,0)||' independent list(s) of the 2 needed: compare it with official registries, directories, federations or Wikidata and load what is missing' detail
   from entity_types et left join lateral (select count(*) n from jsonb_array_elements(case when jsonb_typeof(et.schema->'universe'->'checks')='array' then et.schema->'universe'->'checks' else '[]'::jsonb end) c
     where (c->>'at')::timestamptz > now() - interval '180 days' and (c->>'listed')::numeric > 0 and (c->>'matched')::numeric/(c->>'listed')::numeric >= 0.9) g on true
   where et.schema->>'kind'='class' and coalesce(g.n,0) < 2 and coalesce((select c.members from class_counts c where c.type=et.type),0)>0
   order by (et.topic_id is not null) desc, et.type`},
 {id:'class-over-expected',object:'class',kind:'data_verify',title:'More members than the class can have (duplicates or members that do not belong)',severity:85,cooldown_days:1,sql:'fn:overExpected'},
 {id:'class-source-scales',object:'class',kind:'data_verify',title:'One measure in different units across sources (medians 100x apart)',severity:85,cooldown_days:3,sql:'fn:sourceScales'},
 {id:'ranking-top-sanity',object:'class',kind:'data_verify',title:'What a reader sees first: totals, duplicates or artifacts at the top of a ranking',severity:90,cooldown_days:1,sql:'fn:topSanity'},
 {id:'class-outliers',object:'class',kind:'data_verify',title:'Impossible values (far outside the rest of the class)',severity:75,cooldown_days:7,sql:'fn:outliers'},
 {id:'class-thin-measures',object:'class',kind:'class_fields',title:'Fewer than half of the declared measures are collected',severity:45,cooldown_days:7,sql:'fn:classGaps'},
 {id:'ranking-thin',object:'class',kind:'class_fields',title:'A published ranking compares on fewer than 5 measures with data',severity:75,cooldown_days:7,
  sql:`select distinct r.scope->>'type' target, 'the ranking '||r.slug||' has fewer than 5 measures with data: load the class''s declared metrics' detail from rankings r
   where r.status='published' and coalesce(r.scope->'filters','{}'::jsonb)='{}'::jsonb and r.scope->>'type' is not null
    and (select count(*) from unnest(r.criteria) c where c !~ '${DESCRIPTIVE_SQL}'
      and exists (select 1 from observations o join entities e on e.id=o.entity_id where e.type=r.scope->>'type' and o.metric=split_part(c,'@',1) limit 1)) < 5`},
 // A ranking narrowed by a field its members do not hold (or under a name that is not its class's field) shows only
 // the few members that happen to carry that key: the field must be the template's and held by the members.
 {id:'ranking-filter-fields',object:'class',kind:'data_verify',title:'A ranking filters on a field its members do not hold',severity:80,cooldown_days:3,
  sql:`with f as (select r.slug, r.scope->>'type' t, k from rankings r, jsonb_object_keys(case when jsonb_typeof(r.scope->'filters')='object' then r.scope->'filters' else '{}'::jsonb end) k
     where r.status='published' and r.scope->>'type' is not null),
    held as (select t, k, exists (select 1 from class_fields c where c.type=tk.t and c.key=tk.k) field,
      (select count(*) filter (where s.attributes ? tk.k)::float/nullif(count(*),0) from (select attributes from entities e where e.type=tk.t limit 2000) s) share
     from (select distinct t, k from f) tk)
   select distinct f.t target, 'the ranking '||f.slug||' filters on "'||f.k||'"'||case when not h.field then ', which is not a field of the class template' else ', which only '||round(coalesce(h.share,0)*100)||'% of members hold' end
     ||': put the value under the template field every member has' detail
   from f join held h on h.t=f.t and h.k=f.k where not h.field or coalesce(h.share,0) < 0.5`},
 // Members tagged into a class (also_types) beside its own: when they reach 30% of its own members the tag is
 // usually wrong (cities and states tagged "country"); each class gets a review.
 // A subclass that holds no members of its own while rankings are defined on it is a view of its parent (a continent,
 // a theme): its rankings belong on the parent with a filter on one attribute, and the empty class is folded in.
 {id:'class-empty-view',object:'class',kind:'class_evolution',title:'An empty subclass carries rankings: fold it into its parent as a filter',severity:65,cooldown_days:14,
  sql:`select et.type target, 'The class '||et.type||' (a kind of '||(et.schema->>'extends')||') has no members but '||count(r.*)||' rankings: define them on '||(et.schema->>'extends')||' with a filter on one of its attributes (e.g. continent), then retire '||et.type||'.' detail
   from entity_types et join rankings r on r.scope->>'type'=et.type left join class_counts c on c.type=et.type
   where coalesce(et.schema->>'extends','') not in ('','thing') and coalesce(c.members,0)=0 and et.created_at < now() - interval '3 days'
   group by et.type, et.schema->>'extends'`},
 {id:'class-also-types',object:'class',kind:'data_verify',title:'Many members of other classes are tagged into this class',severity:70,cooldown_days:7,
  sql:`with t as (select x.c, e.type, count(*) n from entities e, unnest(e.also_types) x(c) where e.type <> x.c group by 1,2),
    own as (select type, count(*) n from entities where type in (select c from t) group by type)
   select t.c target, sum(t.n)||' members of other classes are tagged '||t.c||' ('||string_agg(t.type||' '||t.n, ', ' order by t.n desc)||') beside its '||coalesce(max(own.n),0)||' own members: remove the tags that are wrong' detail
   from t left join own on own.type=t.c group by t.c having sum(t.n) >= greatest(10, 0.3*coalesce(max(own.n),0))`},
 // An alias that is another member's name sends readers and lookups to the wrong member (a first name on every
 // player, a region's cities on one city), or the two are one thing under two records: either way, the class is
 // reviewed (wrong aliases removed, duplicates merged). Names that are identifiers are counted too.
 {id:'class-alias-collision',object:'class',kind:'data_verify',title:'Aliases that are other members\' names, or names that are identifiers',severity:75,cooldown_days:7,
  sql:`with a as (select e.id, e.type, e.name, x a, ent_norm(x) k from entities e, unnest(e.aliases) x where e.has_page and length(x) > 1 and ent_norm(x) <> ent_norm(e.name)),
    n as (select id, type, ent_norm(name) k from entities where has_page),
    c as (select a.type, count(*) n, left(string_agg(distinct a.name||' → "'||a.a||'"', '; '),400) ex from a join n on n.type=a.type and n.k=a.k and n.id<>a.id group by a.type),
    i as (select type, count(*) n from entities where has_page and name ~* '^(\\d{5,}|Q\\d+|tt\\d+|nm\\d+)$' group by type)
   select coalesce(c.type,i.type) target, concat_ws('; ', case when c.n>0 then c.n||' members carry an alias that is another member''s name (e.g. '||left(c.ex,300)||'): remove wrong aliases, merge duplicates' end,
     case when i.n>0 then i.n||' members are named by an identifier: give them their real names' end) detail
   from c full join i on i.type=c.type where coalesce(c.n,0) >= 5 or coalesce(i.n,0) >= 1`},
 {id:'page-thin-ranking',object:'page',kind:'page_refresh',title:'A page ranks by too few meaningful measures',severity:55,cooldown_days:7,
  sql:`select distinct t.slug target, r.slug||' ranks by fewer than 5 measures with data: choose criteria readers compare (never a year or date)' detail from rankings r join topics t on t.id=r.topic_id
   where r.status='published' and coalesce(r.scope->'filters','{}'::jsonb)='{}'::jsonb
    and (select count(*) from unnest(r.criteria) c where c !~ '${DESCRIPTIVE_SQL}'
      and exists (select 1 from observations o join entities e on e.id=o.entity_id where e.type=r.scope->>'type' and o.metric=split_part(c,'@',1) limit 1)) < 5`},
 {id:'page-empty',object:'page',kind:'page_retire',title:'A page has had nothing to show for 30 days',severity:20,cooldown_days:60,
  sql:`select t.slug target, 'nothing to show for 30 days' detail from topics t where t.status<>'archived' and exists (select 1 from rankings r where r.topic_id=t.id and r.status<>'archived')
   and not exists (select 1 from rankings r join ranking_members m on m.ranking_id=r.id where r.topic_id=t.id)
   and not exists (select 1 from rankings r where r.topic_id=t.id and (r.members_at is null or r.updated_at > now() - interval '30 days'))`},
 // Patrols: every class and page is looked at by its owner in turn, not only when a check above fails — 30 days for
 // what readers see, 90 otherwise; never patrolled first, then parents before children.
 {id:'class-patrol',object:'class',kind:'class_patrol',title:'Scheduled full check of a class',severity:10,cooldown_days:30,
  sql:`with recursive tree(type, depth) as (select type, 0 from entity_types where schema->>'kind'='class' and coalesce(schema->>'extends','')=''
     union all select c.type, t.depth+1 from entity_types c join tree t on c.schema->>'extends'=t.type where c.schema->>'kind'='class' and t.depth < 30),
   info as (select t.type, t.depth, et.topic_id is not null or coalesce((select c.members from class_counts c where c.type=t.type),0)>0 seen,
     (select max(created_at) from work_tasks w where w.kind='class_patrol' and w.target=t.type) last from tree t join entity_types et on et.type=t.type)
   select type target, 'scheduled patrol' detail from info where coalesce(last,'epoch'::timestamptz) < now() - make_interval(days => case when seen then 30 else 90 end)
    and not exists (select 1 from work_tasks w where w.target=info.type and w.pool='collector' and w.created_at > now() - interval '7 days')
   order by (last is null) desc, seen desc, depth, type`},
 {id:'page-patrol',object:'page',kind:'page_patrol',title:'Scheduled full check of a page',severity:10,cooldown_days:30,
  sql:`with recursive tree(id, depth) as (select id, 0 from topics where parent_id is null and status<>'archived'
     union all select c.id, t.depth+1 from topics c join tree t on c.parent_id=t.id where c.status<>'archived' and t.depth < 30),
   info as (select tp.slug, t.depth, exists (select 1 from rankings r where r.topic_id=tp.id and r.status='published') live,
     (select max(created_at) from work_tasks w where w.kind='page_patrol' and w.target=tp.slug) last from tree t join topics tp on tp.id=t.id)
   select slug target, 'scheduled patrol' detail from info where coalesce(last,'epoch'::timestamptz) < now() - make_interval(days => case when live then 30 else 90 end)
    and not exists (select 1 from work_tasks w where w.target=info.slug and w.pool='editor' and w.created_at > now() - interval '7 days')
   order by (last is null) desc, live desc, depth, slug`},
];

// A query an agent wrote must be one read-only SELECT over the site's tables.
const FORBIDDEN=/;|--|\/\*|\b(insert|update|delete|drop|alter|create|grant|revoke|truncate|copy|call|do|vacuum|analyze|lock|listen|notify|set|reset|prepare|execute|pg_sleep|pg_read|pg_ls|pg_stat_file|lo_\w+|dblink|pg_terminate|pg_cancel|set_config|pg_reload|current_setting)\b/i;
export function checkSqlProblem(sql:string):string|undefined{
 const s=sql.trim();
 if(!/^(select|with)\b/i.test(s))return 'A check is one SELECT (or WITH … SELECT) query.';
 if(FORBIDDEN.test(s))return 'Only a plain read-only SELECT: no semicolons, comments, writes, settings or server functions.';
 if(s.length>6000)return 'The query is too long (6000 characters at most).';
 return undefined;
}
// Run a check's query: read-only, time-limited, at most `limit` rows {target, detail}.
async function runSql(db:Queryable,sql:string,limit:number,timeout='30s'):Promise<{target:string;detail:string}[]>{
 const q=`select * from (${sql}) q limit ${Math.max(1,Math.min(2000,limit))}`;
 const rows=typeof (db as Partial<EntityDb>).tx==='function'?await (db as EntityDb).tx(async t=>{await t.query('set transaction read only');await t.query(`set local statement_timeout = '${timeout}'`);return (await t.query<Row>(q)).rows;})
  :(await db.query<Row>(q)).rows;
 if(rows.length&&!('target' in rows[0]))throw Error('A check query must return a column named target.');
 return rows.map(r=>({target:String(r.target??'').trim(),detail:String(r.detail??'').slice(0,800)})).filter(r=>r.target);
}
async function runFn(db:Queryable,name:string,limit:number):Promise<{target:string;detail:string;payload?:Row}[]>{
 if(name==='classGaps'){
  // Classes with members whose members mostly lack the declared measures (checked 60 at a time, classes with pages
  // and large classes first; a class checked in the last 7 days waits).
  const rows=(await db.query<{type:string}>(`select et.type from entity_types et where et.schema->>'kind'='class' and coalesce((select c.members from class_counts c where c.type=et.type),0)>0
    and not exists (select 1 from work_tasks w where w.target=et.type and w.kind in ('class_fields','class_members') and w.created_at > now() - interval '7 days')
   order by (et.topic_id is not null) desc, coalesce((select c.members from class_counts c where c.type=et.type),0) desc limit $1::int`,[Math.min(limit,60)])).rows;
  const out:{target:string;detail:string;payload?:Row}[]=[];
  for(const r of rows){const g=await classGapsOf(db,r.type);if(!g||g.metricsCovered>=wantCovered(g.metrics))continue;
   out.push({target:r.type,detail:`only ${g.metricsCovered} of ${g.metrics} declared measures are collected for most members: collect every one a source has`,payload:{missingMetrics:g.missingMetrics}});}
  return out;
 }
 if(name==='unitJumps'){
  // The same entity's measure from one year (or one source) to the next jumping 20-fold for most entities of a class:
  // a unit or scale differs between sources or loads (a share as 0–1 against a percentage, billions against units,
  // a table column read wrong) — rankings mix them. Compared entity by entity, so a list that grew is not a jump.
  const rows=(await db.query<{type:string;metric:string;pp:string;period:string;med:number;n:number;ps:string;source:string}>(`with o as (select e.type, o.metric, o.entity_id, o.period, o.source, o.value
     from observations o join entities e on e.id=o.entity_id where o.value>0 and o.period ~ '^\\d{4}$' and o.source not like 'derived:%' and o.metric !~ '(growth|change|_yoy|inflation|return|rank)'),
   p as (select type, metric, period, source, value, lag(value) over w prev, lag(period) over w pp, lag(source) over w ps from o window w as (partition by entity_id, metric order by period, source)),
   r as (select type, metric, pp, period, ps, source, percentile_cont(0.5) within group (order by value/prev) med, count(*)::int n from p where prev>0 group by 1,2,3,4,5,6 having count(*)>=10)
   select * from r where med>20 or med<0.05 order by n desc limit $1::int`,[limit])).rows;
  const by=new Map<string,string[]>();for(const r of rows){const l=by.get(r.type)||[];l.push(`${r.metric}: for ${r.n} entities the value from "${r.source}" (${r.period}) is ${Number(r.med).toPrecision(3)} times the value from "${r.ps}" (${r.pp})`);by.set(r.type,l);}
  return [...by].map(([target,l])=>({target,detail:'Values cannot be compared — a unit, scale or column differs between sources: '+l.join('; ')+'. Put every value of each measure in one unit (convert or retract the wrong ones), fix the recipe that loaded them, and keep different definitions under different measures.'}));
 }
 if(name==='outliers'){
  // A value 50 times the class's 99th percentile (or below a fiftieth of its 1st percentile, for positive measures)
  // is almost always a unit or parsing error (square metres read as km², a code read as a number): the top of a
  // ranking is where readers look first.
  const rows=(await db.query<{type:string;metric:string;n:number;names:string}>(`with v as (select e.type, o.metric, o.value, e.name from observations o join entities e on e.id=o.entity_id
     where o.value > 0 and o.source not like 'derived:%' and o.metric !~ '(year|date|_id$|code|rank)'),
   q as (select type, metric, percentile_cont(0.99) within group (order by value) p99, percentile_cont(0.01) within group (order by value) p01, count(*) c from v group by 1,2 having count(*) >= 30)
   select v.type, v.metric, count(*)::int n, string_agg(v.name||' ('||v.value||')', ', ' order by v.value desc) names from v join q using (type, metric)
   where v.value > 50*q.p99 or v.value < q.p01/50 group by 1,2 order by 3 desc limit $1::int`,[limit])).rows;
  const by=new Map<string,string[]>();for(const r of rows){const l=by.get(r.type)||[];l.push(`${r.metric}: ${r.n} value(s) far outside the class (${String(r.names).slice(0,300)})`);by.set(r.type,l);}
  return [...by].map(([target,l])=>({target,detail:'Values that cannot be right — check each against its source, fix the unit or parsing in the recipe, and retract what is wrong: '+l.join('; ')}));
 }
 if(name==='overExpected'){
  // A class whose expected count is known (50 states and DC, 193 UN members) holding 20% more: a load created
  // duplicates or took in things that do not belong (territories, cities, a "United States" row).
  const rows=(await db.query<{type:string;n:number;expected:number}>(`select et.type, count(e.id)::int n, (et.schema->'universe'->>'expectedCount')::int expected
    from entity_types et join entities e on e.type=et.type where et.schema->'universe'->>'expectedCount' ~ '^[0-9]+$' and (et.schema->'universe'->>'expectedCount')::int between 1 and 100000
    group by et.type, et.schema having count(e.id) > 1.2*(et.schema->'universe'->>'expectedCount')::int + 2 order by count(e.id)::float/(et.schema->'universe'->>'expectedCount')::int desc limit $1::int`,[limit])).rows;
  return rows.map(r=>({target:r.type,detail:`${r.n} members where about ${r.expected} exist: find the duplicates (the same thing under another id or spelling) and the members that do not meet the class's admission rule; merge or move them, and fix the load that created them.`}));
 }
 if(name==='sourceScales'){
  // One measure of one class whose sources' typical values are 100 times apart: one source gives millions or billions
  // where another gives units, or a local currency where another gives USD (revenue 127 = billions next to 6e11).
  const rows=(await db.query<{type:string;metric:string;detail:string}>(`with v as (select e.type, o.metric, o.source, o.value from observations o join entities e on e.id=o.entity_id
     where o.value > 0 and o.source not like 'derived:%' and o.metric !~ '(year|date|_id$|code|rank|growth|change|_yoy|inflation|return)'),
   m as (select type, metric, source, percentile_cont(0.5) within group (order by value) med, count(*) n from v group by 1,2,3 having count(*) >= 5),
   r as (select type, metric, max(med)/nullif(min(med),0) ratio, string_agg(left(source,50)||' ≈ '||round(med::numeric,2), '; ' order by med) detail from m group by 1,2 having count(*) >= 2)
   select type, metric, detail from r where ratio > 100 order by ratio desc limit $1::int`,[limit])).rows;
  const by=new Map<string,string[]>();for(const r of rows){const l=by.get(r.type)||[];l.push(`${r.metric}: typical values by source — ${String(r.detail).slice(0,400)}`);by.set(r.type,l);}
  return [...by].map(([target,l])=>({target,detail:'Sources give one measure in different units or scales, so the ranking mixes them: '+l.join(' | ')+'. Convert every value to the measure\'s unit (or retract the wrong source) and fix the recipe that loaded it.'}));
 }
 if(name==='topSanity'){
  // The first rows of every published ranking, as a reader sees them: a total or aggregate row ("Totals", "World"),
  // a name carrying a source's markup ("Great Britain[GBR]"), or one thing listed twice (same name, and the same
  // country or nearly the same value).
  const rows=(await db.query<{type:string;slug:string;metric:string;names:string}>(`with r as (select slug, scope->>'type' type, split_part(criteria[1],'@',1) metric from rankings
     where status='published' and slug is not null and array_length(criteria,1)>0 and coalesce(scope->'filters','{}'::jsonb)='{}'::jsonb),
   v as (select r.type, r.slug, r.metric, t.name, t.k, t.value, t.c, row_number() over (partition by r.slug order by t.value desc) rn from r cross join lateral (
     select e.name, ent_norm(e.name) k, coalesce(e.attributes->>'country_iso3','') c, max(o.value) value from observations o join entities e on e.id=o.entity_id
     where o.metric=r.metric and e.type=r.type group by e.id, e.name, e.attributes->>'country_iso3' order by 4 desc limit 30) t)
   select type, slug, metric, string_agg(name, ', ') names from v where name ~* '^(totals?|grand total|world|all|others?|overall|sum|unknown)$' or name ~ '\\[[A-Z]{2,3}\\]$'
     or exists (select 1 from v w where w.slug=v.slug and w.k=v.k and w.rn<>v.rn and ((w.c=v.c and v.c<>'') or abs(w.value-v.value)<=0.02*greatest(abs(v.value),1e-9)))
   group by 1,2,3 limit $1::int`,[limit])).rows;
  return rows.map(r=>({target:r.type,detail:`The top of the ranking ${r.slug} (by ${r.metric}) shows rows a reader would see as wrong: ${String(r.names).slice(0,400)}. Merge duplicates (one thing, one entity), remove totals and aggregates, clean names, and fix the recipe that produced them.`}));
 }
 throw Error('Unknown built-in check '+name);
}
// How many of a class's declared measures must be collected for most members: at least half (and at least 5).
export const wantCovered=(declared:number)=>Math.min(declared,Math.max(5,Math.ceil(declared*Number(process.env.CLASS_MIN_COVERAGE||0.5))));
export async function classGapsOf(db:Queryable,type:string){
 const {effectiveType}=await import('@/app/entity-db/inherit');const eff=await effectiveType(db,type).catch(()=>null);
 const metrics=(Array.isArray((eff?.schema as Row|undefined)?.metrics)?(eff!.schema as Row).metrics as Row[]:[]).map(m=>String(m.key));
 const n=Number((await db.query<{n:number}>('select count(*)::int n from entities where type=$1',[type])).rows[0]?.n||0);if(!n)return null;
 const have=new Map((await db.query<{metric:string;n:number}>(`select o.metric, count(distinct o.entity_id)::int n from observations o join entities e on e.id=o.entity_id where e.type=$1 and o.metric=any($2::text[]) group by 1`,[type,metrics])).rows.map(r=>[r.metric,r.n]));
 const covered=metrics.filter(k=>(have.get(k)||0)>=0.5*n);
 return {metrics:metrics.length,metricsCovered:covered.length,missingMetrics:metrics.filter(k=>!covered.includes(k)).slice(0,40)};
}

// How much readers would gain: a class or page readers see, and how much it is read.
async function impact(db:Queryable,object:'class'|'page',targets:string[]):Promise<Map<string,number>>{
 const keys=targets.map(t=>t.startsWith('class:')?t.slice(6):t);
 const rows=(await db.query<{k:string;seen:boolean;views:number;demand:number}>(object==='class'
  ?`select et.type k, et.topic_id is not null seen, coalesce((select sum(v.n) from rankings r join ranking_views v on v.slug=r.slug where r.topic_id=et.topic_id and v.day > current_date - 30),0)::int views, coalesce((et.schema->>'demand')::int,30) demand from entity_types et where et.type = any($1::text[])`
  :`select t.slug k, exists (select 1 from rankings r where r.topic_id=t.id and r.status='published') seen, coalesce((select sum(v.n) from rankings r join ranking_views v on v.slug=r.slug where r.topic_id=t.id and v.day > current_date - 30),0)::int views, coalesce((select max((et.schema->>'demand')::int) from entity_types et where et.topic_id=t.id),30) demand from topics t where t.slug = any($1::text[])`,[keys])).rows;
 // Reader demand first (what people search and buy: up to 35 points), then the site's own traffic, then a page already seen.
 const m=new Map(rows.map(r=>[r.k,Math.round(0.35*Number(r.demand??30))+(r.seen?10:0)+Math.min(20,Math.round(6*Math.log10(1+Number(r.views||0))))]));
 return new Map(targets.map((t,i)=>[t,m.get(keys[i])||0]));
}

// Keep the built-in checks in the table (their text may change with the code; their status is kept).
export async function syncBuiltins(db:Queryable){
 for(const c of BUILTIN)await db.query(`insert into checks(id, object, kind, title, severity, cooldown_days, sql, status, created_by) values ($1,$2,$3,$4,$5,$6,$7,'active','system')
  on conflict (id) do update set object=excluded.object, kind=excluded.kind, title=excluded.title, severity=excluded.severity, cooldown_days=excluded.cooldown_days, sql=excluded.sql
  where checks.created_by='system'`,[c.id,c.object,c.kind,c.title,c.severity,c.cooldown_days,c.sql]);
}

const poolSizes=():Record<string,number>=>{const out:Record<string,number>={collector:2,editor:1,reviewer:1,manager:1};
 for(const p of String(process.env.WORK_POOLS||'').split(',')){const [k,v]=p.split(':');if(k&&Number(v)>0)out[k.trim()]=Number(v);}return out;};

// The loop: run every active and trial check, rank all failures by severity × what readers gain, and give each pool
// only as much as it can do in the next rounds (the rest are found again next time — checks look at state).
// Checks over every member's names and aliases: weekly, with ten minutes.
const WEEKLY=['class-alias-collision'];
export async function runChecks(db:Queryable,log:(e:Row)=>void=e=>console.log('[work:checks]',JSON.stringify(e))):Promise<Row>{
 const {KINDS}=await import('./kinds');
 await syncBuiltins(db);
 {const {retired}=await pruneChecks(db).catch(()=>({retired:[] as string[]}));if(retired.length)log({event:'checks_retired',retired});}
 // Heavy checks (fn:unitJumps compares every observation with the entity's previous one) run once a week; one that
 // never ran runs now (a missing last run once kept them from ever running).
 const checks=(await db.query<Check>(`select id, object, kind, title, severity, cooldown_days, sql, status, created_by from checks where status in ('active','trial')
  and not ((sql in ('fn:unitJumps','fn:outliers') or id = any($1::text[])) and coalesce(last_run,'epoch') > now() - interval '7 days') and not (sql in ('fn:sourceScales') and coalesce(last_run,'epoch') > now() - interval '3 days') order by id`,[WEEKLY])).rows;
 const objects={class:Number((await db.query<{n:number}>(`select count(*)::int n from entity_types where schema->>'kind'='class'`)).rows[0]?.n||0),
  page:Number((await db.query<{n:number}>(`select count(*)::int n from topics where status<>'archived'`)).rows[0]?.n||0)};
 type Cand={check:Check;target:string;detail:string;payload?:Row;priority:number};
 const cands:Cand[]=[];const stats:Row={};
 for(const c of checks){
  const def=KINDS[c.kind];if(!def)continue;
  let found:{target:string;detail:string;payload?:Row}[]=[];
  try{found=c.sql.startsWith('fn:')?await runFn(db,c.sql.slice(3),200):await runSql(db,c.sql,c.status==='trial'?2000:400,WEEKLY.includes(c.id)?'600s':c.created_by==='system'?'180s':'30s');}
  catch(e){await db.query(`update checks set last_run=now(), last_error=$2 where id=$1`,[c.id,String((e as Error).message).slice(0,500)]);stats[c.id]='error';continue;}
  await db.query(`update checks set last_run=now(), last_error=null, last_count=$2, sample=$3::jsonb where id=$1`,[c.id,found.length,JSON.stringify(found.slice(0,10))]);
  stats[c.id]=found.length;
  // An agent's check that flags most of the site is more likely wrong than the site: pause it, tell the operators.
  if(c.created_by!=='system'&&found.length>100&&found.length>0.5*objects[c.object]){
   await db.query(`update checks set status='paused' where id=$1`,[c.id]);
   const {raiseIssue}=await import('@/app/ops/issues');
   await raiseIssue(db,{source:'checks',severity:'major',title:'Check paused: '+c.title,detail:`The check ${c.id} (by ${c.created_by}) flagged ${found.length} of ${objects[c.object]} ${c.object}es, so it was paused. Query: ${c.sql}`}).catch(()=>{});
   continue;
  }
  if(c.status==='trial')continue;
  const imp=await impact(db,c.object,found.map(f=>f.target));
  for(const f of found)cands.push({check:c,target:f.target,detail:f.detail,payload:f.payload,priority:Math.min(99,c.severity+(imp.get(f.target)||0))});
 }
 // Room per pool: the queue holds about two rounds of its workers' work.
 const sizes=poolSizes();
 const queued=new Map((await db.query<{pool:string;n:number}>(`select pool, count(*)::int n from work_tasks where status='queued' group by pool`)).rows.map(r=>[r.pool,r.n]));
 const room:Record<string,number>={};for(const p of Object.keys(sizes))room[p]=Math.max(0,2*Math.max(2,sizes[p])-(queued.get(p)||0));
 cands.sort((a,b)=>b.priority-a.priority);
 const made:Record<string,number>={};
 for(const c of cands){
  const pool=KINDS[c.check.kind].pool as Pool;if(!(room[pool]>0))continue;
  if((await db.query(`select 1 from work_tasks where kind=$1 and target=$2 and created_at > now() - make_interval(days => $3::int) limit 1`,[c.check.kind,c.target,c.check.cooldown_days])).rows.length)continue;
  const r=await enqueue(db,{kind:c.check.kind,pool,target:c.target,priority:c.priority,requestedBy:'check:'+c.check.id,payload:{why:c.detail||c.check.title,check:c.check.id,...(c.payload||{})}});
  if(r.created){room[pool]--;made[c.check.id]=(made[c.check.id]||0)+1;}
 }
 log({event:'checked',found:stats,made});
 return made;
}

// An agent adds a check: validated, tried on the data, put on trial, and a reviewer asked to confirm its findings.
// What makes a check a check: it finds a kind of problem everywhere (not one class's issue — that is a task), it finds
// something now, it is not a query for looking around (test, list, get), it is not already there, and the agents'
// checks stay few (40): a new one replaces an old one. The same rules prune the existing agent checks.
const STOP=new Set(['a','an','the','of','for','with','in','to','and','or','that','are','is','be','check','checks','must','have','has','no','not','entity','entities','class','classes','types','type','rankings','ranking']);
const words=(t:string)=>new Set(t.toLowerCase().replace(/[^a-z0-9 ]+/g,' ').split(/\s+/).filter(w=>w.length>2&&!STOP.has(w)));
export const similar=(a:string,b:string)=>{const x=words(a),y=words(b);if(!x.size||!y.size)return 0;let n=0;for(const w of x)if(y.has(w))n++;return n/Math.min(x.size,y.size);};
const normSql=(q:string)=>q.toLowerCase().replace(/\s+/g,' ').replace(/limit \d+/,'').trim();
export function checkProposalProblem(c:{title:string;sql:string;found:number},existing:{id:string;title:string;sql:string;created_by:string}[]):string|null{
 if(/\b(test|testing|list all|list of|get all|get full|get the|understand|explore|debug|confirm|trial|specific)\b/i.test(c.title)||/^(get|remove|confirm|refine|verify|list|show|count|find out)\b/i.test(c.title.trim()))return 'A check finds a kind of problem; this looks like a query for looking around (test, list, get). Use query_data for that.';
 if(/\b(type|scope->>'type'|target|slug|et\.type|e\.type|r\.slug|t\.slug)\s*(=|in\s*\()\s*'[a-z0-9_ -]+'/i.test(c.sql))return 'The query names one class or page: a problem of one class is a task for it (request it), not a check. A check finds its kind of problem in every class or page.';
 if(c.found===0)return 'The query finds nothing now: a check must catch a problem that exists (propose it when you see the problem).';
 const n=normSql(c.sql);const dup=existing.find(e=>normSql(e.sql)===n||similar(e.title,c.title)>=0.6);
 if(dup)return `A check for this exists already: ${dup.id} ("${dup.title}"). Improve the problem it finds through its owner rather than adding a twin.`;
 if(existing.filter(e=>e.created_by!=='system').length>=40)return 'The agents\' checks are at their limit (40): a new check replaces one that no longer finds real problems.';
 return null;
}
// Agent checks that break the rules above (made before them) are retired; of near-twins the one finding more stays.
export async function pruneChecks(db:Queryable):Promise<{retired:string[]}>{
 const rows=(await db.query<{id:string;title:string;sql:string;created_by:string;last_count:number|null}>(`select id, title, sql, created_by, last_count from checks where status in ('active','trial') and created_by<>'system' order by coalesce(last_count,0) desc, id`)).rows;
 const kept:typeof rows=[];const retired:string[]=[];
 for(const r of rows){const why=checkProposalProblem({title:r.title,sql:r.sql,found:Number(r.last_count??1)},kept.map(k=>({...k})));
  if(why||kept.length>=40)retired.push(r.id);else kept.push(r);}
 if(retired.length)await db.query(`update checks set status='retired' where id = any($1::text[])`,[retired]);
 // Work a retired check queued and nobody started is dropped with it.
 if(retired.length)await db.query(`delete from work_tasks where status='queued' and requested_by = any($1::text[])`,[retired.map(r=>'check:'+r)]);
 return {retired};
}
export async function proposeCheck(db:Queryable,a:{title:string;object:string;kind:string;sql:string;why:string;severity?:number},by:string):Promise<Row>{
 const {KINDS}=await import('./kinds');
 const object=a.object==='page'?'page':a.object==='class'?'class':'';if(!object)throw Error('object must be "class" or "page".');
 const def=KINDS[a.kind];if(!def||def.target!==object)throw Error(`kind must be a task kind on a ${object} (one of: ${Object.entries(KINDS).filter(([,k])=>k.target===object).map(([n])=>n).join(', ')}).`);
 const p=checkSqlProblem(a.sql);if(p)throw Error(p);
 const sample=await runSql(db,a.sql,2000);
 const existing=(await db.query<{id:string;title:string;sql:string;created_by:string}>(`select id, title, sql, created_by from checks where status in ('active','trial')`)).rows;
 const why=checkProposalProblem({title:a.title,sql:a.sql,found:sample.length},existing);if(why)throw Error(why);
 const id='agent-'+String(a.title).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,50);
 const severity=Math.max(0,Math.min(60,Math.round(Number(a.severity)||30)));
 const r=(await db.query<{id:string}>(`insert into checks(id, object, kind, title, severity, cooldown_days, sql, status, created_by, why, last_count, sample) values ($1,$2,$3,$4,$5,14,$6,'trial',$7,$8,$9,$10::jsonb)
  on conflict (id) do nothing returning id`,[id,object,a.kind,String(a.title).slice(0,200),severity,a.sql,by,String(a.why||'').slice(0,1000),sample.length,JSON.stringify(sample.slice(0,10))])).rows[0];
 if(!r)throw Error('A check with this title exists already ('+id+').');
 await enqueue(db,{kind:'check_trial',pool:'reviewer',target:'check:'+id,priority:50,requestedBy:by,payload:{check:{id,title:a.title,object,kind:a.kind,why:a.why,sql:a.sql},flagged:sample.length,sample:sample.slice(0,10)}});
 return {id,status:'trial',flagged:sample.length,sample:sample.slice(0,5)};
}
