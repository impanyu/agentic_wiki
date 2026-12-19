import type {Queryable,EntityDb} from './client';
// Versioned, idempotent migrations for the entity database. Each migration is a list of single
// statements run in one transaction under an advisory lock, recorded in schema_version.
// Works on PostgreSQL 16 + pgvector and on PGlite. The embedding dimension is fixed when the
// schema is created (ENTITY_EMBED_DIM, default 768) and recorded in entity_meta.
const MIGRATION_LOCK=724_001;
// Standard identifier keys with a uniqueness guarantee. wikidata is global (a QID names one thing
// whatever its type); the others are unique within an entity type (iso3 "GEO" the country vs. a language code).
export const GLOBAL_ID_KEYS=['wikidata'] as const;
export const TYPED_ID_KEYS=['iso3','iso2','ticker','isin','lei','isbn','doi','imdb','osm','geonames','iata','icao','ror','orcid','fifa','un_m49'] as const;
export const STANDARD_ID_KEYS:readonly string[]=[...GLOBAL_ID_KEYS,...TYPED_ID_KEYS];

type Migration={version:number;name:string;statements:(dim:number)=>string[]};
const audit='created_at timestamptz not null default now(), updated_at timestamptz not null default now()';
// The stored data whose history is kept: its key, the columns that are data (compared and kept as they were), and the
// JSON columns of fields, kept field by field. Every other column is worked out from these and is not history.
export const DATA_TABLES:{table:string;key:string[];cols:string[];fields?:string[]}[]=[
 {table:'entities',key:['id'],cols:['topic_id','type','name','aliases','description','ids','image','also_types','scope','acl'],fields:['attributes']},
 {table:'observations',key:['entity_id','metric','period','source'],cols:['metric_version','value','scope','acl']},
 {table:'relations',key:['subject_id','predicate','object_id','period'],cols:['qualifiers','source','scope','acl']},
 {table:'entity_types',key:['type'],cols:['topic_id','label','plural','description','status'],fields:['schema','template']},
 {table:'metrics',key:['key','version'],cols:['label','unit','description','methodology','sort_order','format','kind','definition','status']},
 {table:'topics',key:['id'],cols:['parent_id','slug','name','description','scope','status']},
 {table:'rankings',key:['id'],cols:['topic_id','title','scope','criteria','slug','config','status']},
 {table:'recipes',key:['id'],cols:['type','name','description','steps','schedule','status']},
];
// A failure to record never fails the write itself (it is warned about instead).
function historyTriggers(t:{table:string;key:string[];cols:string[];fields?:string[]}):string[]{
 const T=t.table,fn='history_'+T,fields=t.fields||[],all=[...t.cols,...fields];
 const keyOf=(a:string)=>'jsonb_build_array('+t.key.map(k=>a+'.'+k).join(', ')+')';
 const row=(a:string)=>'jsonb_build_object('+[...t.key,...all].map(c=>"'"+c+"', "+a+'.'+c).join(', ')+')';
 const differs='('+all.map(c=>'o.'+c).join(', ')+') is distinct from ('+all.map(c=>'n.'+c).join(', ')+')';
 const was='('+[
   "(select coalesce(jsonb_object_agg(x.key, x.value),'{}'::jsonb) from jsonb_each(jsonb_build_object("+t.cols.map(c=>"'"+c+"', o."+c).join(', ')+")) x where x.value is distinct from (jsonb_build_object("+t.cols.map(c=>"'"+c+"', n."+c).join(', ')+")->x.key))",
   ...fields.map(c=>"jsonb_build_object('"+c+"', (select coalesce(jsonb_object_agg(k, coalesce(o."+c+"->k,'null'::jsonb)),'{}'::jsonb) from jsonb_object_keys(coalesce(o."+c+",'{}'::jsonb)||coalesce(n."+c+",'{}'::jsonb)) k where (o."+c+"->k) is distinct from (n."+c+"->k)))"),
  ].join(' || ')+')';
 const into="insert into data_history(tbl,action,task,by,rows,data) select '"+T+"', ";
 const who="nullif(current_setting('app.task',true),''), nullif(current_setting('app.by',true),'')";
 const guard=(body:string)=>'begin '+body+'; exception when others then raise warning \'history of '+T+' not recorded: %\', sqlerrm; end; return null;';
 return [
  `create or replace function ${fn}_ins() returns trigger language plpgsql as $f$ begin ${guard(into+"'insert', "+who+", count(*)::int, jsonb_agg("+keyOf('n')+") from changed n having count(*) > 0")} end $f$`,
  `create or replace function ${fn}_upd() returns trigger language plpgsql as $f$ begin ${guard(into+"'update', "+who+", count(*)::int, jsonb_agg(jsonb_build_object('key', "+keyOf('o')+", 'was', "+was+")) from was o join changed n on "+t.key.map(k=>'o.'+k+' = n.'+k).join(' and ')+" where "+differs+" having count(*) > 0")} end $f$`,
  `create or replace function ${fn}_del() returns trigger language plpgsql as $f$ begin ${guard(into+"'delete', "+who+", count(*)::int, jsonb_agg("+row('o')+") from was o having count(*) > 0")} end $f$`,
  `drop trigger if exists ${fn}_ins on ${T}`,`create trigger ${fn}_ins after insert on ${T} referencing new table as changed for each statement execute function ${fn}_ins()`,
  `drop trigger if exists ${fn}_upd on ${T}`,`create trigger ${fn}_upd after update on ${T} referencing old table as was new table as changed for each statement execute function ${fn}_upd()`,
  `drop trigger if exists ${fn}_del on ${T}`,`create trigger ${fn}_del after delete on ${T} referencing old table as was for each statement execute function ${fn}_del()`,
 ];
}
export const MIGRATIONS:Migration[]=[
 {version:1,name:'entity database',statements:dim=>[
  'create extension if not exists vector',
  'create table if not exists entity_meta(key text primary key, value text not null)',
  `insert into entity_meta(key,value) values ('embed_dim','${dim}') on conflict (key) do nothing`,
  // Name normalisation used by identity resolution: lower case, single spaces, straight quotes.
  `create or replace function ent_norm(t text) returns text language sql immutable parallel safe as $$
    select lower(regexp_replace(btrim(translate(coalesce(t,''), '’‘“”', '''''""')), '\\s+', ' ', 'g')) $$`,
  `create or replace function ent_keys(n text, a text[]) returns text[] language sql immutable parallel safe as $$
    select coalesce(array(select distinct ent_norm(x) from unnest(array_prepend(n, coalesce(a,'{}'::text[]))) x where ent_norm(x) <> ''), '{}'::text[]) $$`,
  // Aliases: deduplicated by normalised form, never equal to the name, first spelling kept.
  `create or replace function ent_merge_aliases(n text, a text[]) returns text[] language sql immutable parallel safe as $$
    select coalesce(array(select x from (select distinct on (ent_norm(x)) x, o from unnest(coalesce(a,'{}'::text[])) with ordinality u(x,o)
      where ent_norm(x) <> '' and ent_norm(x) <> ent_norm(n) order by ent_norm(x), o) s order by o), '{}'::text[]) $$`,
  // 'simple' configuration: no stemming, works for any language.
  `create or replace function ent_tsv(n text, a text[], d text) returns tsvector language sql immutable parallel safe as $$
    select setweight(to_tsvector('simple', coalesce(n,'')), 'A') || setweight(to_tsvector('simple', array_to_string(coalesce(a,'{}'::text[]), ' ')), 'B') || setweight(to_tsvector('simple', coalesce(d,'')), 'C') $$`,
  `create or replace function ent_num(t text) returns double precision language sql immutable parallel safe as $$
    select case when t ~ '^\\s*[-+]?[0-9]*\\.?[0-9]+([eE][-+]?[0-9]+)?\\s*$' then t::double precision end $$`,

  `create table if not exists topics(id uuid primary key default gen_random_uuid(), parent_id uuid references topics(id) on delete set null,
    slug text not null unique, name text not null, description text not null default '', scope jsonb not null default '{}'::jsonb,
    embedding vector(${dim}), status text not null default 'active' check (status in ('active','splitting','archived')), ${audit})`,
  'create index if not exists topics_parent on topics(parent_id)',
  'create index if not exists topics_embedding on topics using hnsw (embedding vector_cosine_ops)',

  `create table if not exists editors(id uuid primary key default gen_random_uuid(), topic_id uuid not null references topics(id) on delete cascade,
    brief jsonb not null default '{}'::jsonb, memory jsonb not null default '[]'::jsonb,
    state text not null default 'idle' check (state in ('idle','running','paused','retired')),
    lease_id uuid, lease_until timestamptz, next_shift_at timestamptz not null default now(), stats jsonb not null default '{}'::jsonb, ${audit})`,
  'create index if not exists editors_topic on editors(topic_id)',
  "create index if not exists editors_due on editors(next_shift_at) where state in ('idle','running')",

  `create table if not exists roadmap_items(id uuid primary key default gen_random_uuid(), editor_id uuid not null references editors(id) on delete cascade,
    area text not null default '', kind text not null check (kind in ('source','ingest','entity_pages','ranking','refresh','review')),
    title text not null, spec jsonb not null default '{}'::jsonb, priority integer not null default 50, cadence text not null default '',
    status text not null default 'pending' check (status in ('pending','running','done','failed','cancelled')),
    due_at timestamptz not null default now(), origin text not null default 'plan' check (origin in ('plan','query','review')),
    attempts integer not null default 0, last_result jsonb, last_run_at timestamptz, ${audit})`,
  'create index if not exists roadmap_due on roadmap_items(editor_id, status, due_at)',

  `create table if not exists inbox(id uuid primary key default gen_random_uuid(), editor_id uuid not null references editors(id) on delete cascade,
    query text not null, language text not null default '', page_id text, served boolean not null default false,
    created_at timestamptz not null default now(), triaged_at timestamptz, note text)`,
  'create index if not exists inbox_open on inbox(editor_id, created_at) where triaged_at is null',

  `create table if not exists entities(id uuid primary key default gen_random_uuid(), topic_id uuid references topics(id) on delete set null,
    type text not null, name text not null, aliases text[] not null default '{}'::text[], description text not null default '',
    ids jsonb not null default '{}'::jsonb, attributes jsonb not null default '{}'::jsonb, image text, page_id text,
    embedding vector(${dim}),
    name_keys text[] generated always as (ent_keys(name, aliases)) stored,
    tsv tsvector generated always as (ent_tsv(name, aliases, description)) stored, ${audit})`,
  // Members of a class in name order, id and name included: listing a class's members, counting them and finding its same-name members read the index alone.
  'create index if not exists entities_type_norm on entities(type, ent_norm(name)) include (id, name)',
  'create index if not exists entities_topic on entities(topic_id)',
  'create index if not exists entities_ids on entities using gin (ids)',
  'create index if not exists entities_attributes on entities using gin (attributes)',
  'create index if not exists entities_name_keys on entities using gin (name_keys)',
  'create index if not exists entities_tsv on entities using gin (tsv)',
  'create index if not exists entities_embedding on entities using hnsw (embedding vector_cosine_ops)',
  // Name uniqueness only binds entities that carry no standard id (those are told apart by their ids).
  "create unique index if not exists entities_type_name on entities(type, ent_norm(name)) where ids = '{}'::jsonb",
  ...GLOBAL_ID_KEYS.map(k=>`create unique index if not exists entities_id_${k} on entities((ids->>'${k}')) where ids ? '${k}'`),
  ...TYPED_ID_KEYS.map(k=>`create unique index if not exists entities_id_${k} on entities(type, (ids->>'${k}')) where ids ? '${k}'`),

  // Metric definitions are public. (key, version) is immutable in meaning once used or published:
  // a change to unit, order, kind or definition creates the next version.
  `create table if not exists metrics(key text not null, version integer not null default 1, label text not null, unit text not null default '',
    description text not null default '', methodology text not null default '',
    sort_order text not null default 'desc' check (sort_order in ('desc','asc')), format text not null default '',
    kind text not null default 'observed' check (kind in ('observed','derived')), definition jsonb,
    created_by text not null default 'system', status text not null default 'published' check (status in ('draft','published','retired')),
    used boolean not null default false, ${audit}, primary key (key, version))`,

  // Facts and time series. metric_version is 0 for observed values and the definition version for derived ones
  // (whose source is 'derived:<key>@v<version>').
  `create table if not exists observations(entity_id uuid not null references entities(id) on delete cascade, metric text not null,
    metric_version integer not null default 0, value numeric not null, period text not null default '', source text not null default '',
    retrieved_at timestamptz not null default now(), primary key (entity_id, metric, period, source))`,
  'create index if not exists observations_metric on observations(metric, metric_version, period)',
  'create index if not exists observations_source on observations(source)',
  // Latest value per entity of one metric (ranks, rankings): an index-ordered scan instead of a sort.
  'create index if not exists observations_metric_entity on observations(metric, metric_version, entity_id, period desc, retrieved_at desc) include (value)',

  `create table if not exists rankings(id uuid primary key default gen_random_uuid(), topic_id uuid references topics(id) on delete set null,
    title text not null default '', scope jsonb not null default '{}'::jsonb, criteria text[] not null default '{}'::text[], page_id text, built_at timestamptz not null default now())`,
  `create table if not exists sources(id uuid primary key default gen_random_uuid(), topic_id uuid references topics(id) on delete cascade,
    url text not null, kind text not null default '', notes text not null default '', last_ok_at timestamptz, created_at timestamptz not null default now())`,
  "create unique index if not exists sources_topic_url on sources(coalesce(topic_id::text, ''), url)",
 ]},
 // Relations between entities: one row per (subject, predicate, object, period), with its source.
 // "Chanel No. 5 —brand→ Chanel", "Paris —country→ France", "France —part_of→ Europe".
 {version:2,name:'entity relations',statements:()=>[
  `create table if not exists relations(subject_id uuid not null references entities(id) on delete cascade, predicate text not null,
    object_id uuid not null references entities(id) on delete cascade, period text not null default '', qualifiers jsonb not null default '{}'::jsonb,
    source text not null default '', retrieved_at timestamptz not null default now(), primary key (subject_id, predicate, object_id, period),
    check (subject_id <> object_id))`,
  'create index if not exists relations_object on relations(object_id, predicate)',
  'create index if not exists relations_predicate on relations(predicate)',
 ]},
 // Snapshot of each entity's latest metric values (with rank among its type) and outgoing relations, derived from
 // observations and relations and kept current on every write, so a page is rendered from one row. Never a source:
 // rebuildLatest() recreates it. {metrics:{population:{value,period,source,retrievedAt,rank,of}}, relations:{brand:[{id,name}]}}
 {version:3,name:'entity latest snapshot',statements:()=>[
  "alter table entities add column if not exists latest jsonb not null default '{}'::jsonb",
 ]},
 // Topic teams' configuration (written by agents through tools, read by the page renderer and the crawler):
 // entity_types: an editor's template and a collector's schema per entity type; rankings gain a public slug and
 // their definition; recipes: a collector's declarative fetch-and-load rules, run without an agent;
 // team_runs: what each agent of a team did, for the operations page.
 {version:4,name:'topic team configuration',statements:()=>[
  `create table if not exists entity_types(type text primary key, topic_id uuid references topics(id) on delete set null,
    label text not null default '', plural text not null default '', description text not null default '',
    schema jsonb not null default '{}'::jsonb, template jsonb not null default '{}'::jsonb,
    status text not null default 'draft' check (status in ('draft','published')), updated_by text not null default '', ${audit})`,
  "alter table rankings add column if not exists slug text",
  "alter table rankings add column if not exists config jsonb not null default '{}'::jsonb",
  "alter table rankings add column if not exists status text not null default 'draft'",
  "alter table rankings add column if not exists updated_at timestamptz not null default now()",
  'create unique index if not exists rankings_slug on rankings(slug) where slug is not null',
  `create table if not exists recipes(id uuid primary key default gen_random_uuid(), type text not null, name text not null,
    description text not null default '', steps jsonb not null default '[]'::jsonb, schedule text not null default '',
    status text not null default 'active' check (status in ('active','paused','failed')), created_by text not null default '',
    last_run_at timestamptz, last_result jsonb, ${audit}, unique (type, name))`,
  `create table if not exists team_runs(id uuid primary key default gen_random_uuid(), topic_id uuid references topics(id) on delete cascade,
    role text not null, task text not null default '', status text not null default 'running', summary text not null default '',
    calls jsonb not null default '[]'::jsonb, cost_usd numeric not null default 0, started_at timestamptz not null default now(), finished_at timestamptz)`,
  'create index if not exists team_runs_topic on team_runs(topic_id, started_at desc)',
 ]},
 // Rankings are found by meaning too: the router compares a query with each ranking's title, scope and criteria.
 {version:5,name:'ranking embeddings',statements:dim=>[
  `alter table rankings add column if not exists embedding vector(${dim})`,
  'create index if not exists rankings_embedding on rankings using hnsw (embedding vector_cosine_ops)',
 ]},
 // One vector per ranking view: the ranking as a whole (criterion '') and each criterion ("Country Rankings by
 // CO2 emissions per capita"), so a query about one measure finds that view directly.
 {version:6,name:'ranking view vectors',statements:dim=>[
  `create table if not exists ranking_vectors(ranking_id uuid not null references rankings(id) on delete cascade, criterion text not null default '',
    text text not null, embedding vector(${dim}) not null, created_at timestamptz not null default now(), primary key (ranking_id, criterion))`,
  'create index if not exists ranking_vectors_embedding on ranking_vectors using hnsw (embedding vector_cosine_ops)',
 ]},
 // Whether an entity has a page: its type has a page template and the entity meets the template's threshold
 // (template.page.minMetrics, default 1) — a stub that only has a name (created as the far end of a relation)
 // gets no page until data arrives. Kept current on every write; links, the sitemap and the router use it.
 {version:7,name:'entity pages',statements:()=>[
  'alter table entities add column if not exists has_page boolean not null default false',
  'create index if not exists entities_pages on entities(type) where has_page',
 ]},
 // A short, permanent number per entity: its page address is /e/<num>/<slug> (the slug is only for reading).
 {version:8,name:'entity numbers',statements:()=>[
  'alter table entities add column if not exists num bigint generated by default as identity',
  'create unique index if not exists entities_num on entities(num)',
 ]},
 // Reader views of ranking pages per day (counted from browsers, once per page per session): what is popular.
 {version:9,name:'ranking views',statements:()=>[
  'create table if not exists ranking_views(slug text not null, day date not null default current_date, n integer not null default 0, primary key (slug, day))',
 ]},
 // What readers searched for and how many pages answered: the manager reads it to grow the topic tree.
 {version:10,name:'search log',statements:()=>[
  `create table if not exists search_log(id bigserial primary key, query text not null, norm text not null, locale text not null default 'en',
    results integer not null default 0, handled boolean not null default false, at timestamptz not null default now())`,
  'create index if not exists search_log_open on search_log(at) where not handled',
 ]},
 // Topic teams waiting to run (the scheduler starts them within the concurrency and budget limits), and small
 // platform state (when the manager last ran).
 {version:11,name:'team queue',statements:()=>[
  `create table if not exists team_queue(slug text primary key, name text not null, brief text not null, parent_slug text, priority integer not null default 0,
    status text not null default 'queued' check (status in ('queued','running','done','failed')), note text not null default '',
    created_at timestamptz not null default now(), started_at timestamptz, finished_at timestamptz)`,
  'create index if not exists team_queue_next on team_queue(priority desc, created_at) where status = \'queued\'',
  'create table if not exists platform_state(key text primary key, value jsonb not null default \'{}\'::jsonb, updated_at timestamptz not null default now())',
 ]},
 // Problems the agents and the automation cannot solve themselves, for the operators (one row per distinct
 // problem; a repeat raises its count), and reader views of every kind of page per day.
 {version:12,name:'issues and page views',statements:()=>[
  `create table if not exists issues(id bigserial primary key, fingerprint text not null unique, source text not null, topic text not null default '',
    severity text not null default 'major' check (severity in ('blocker','major','minor')), title text not null, detail text not null default '',
    status text not null default 'open' check (status in ('open','resolved','ignored')), occurrences integer not null default 1,
    resolution text not null default '', resolved_by text not null default '', notified_at timestamptz,
    created_at timestamptz not null default now(), last_seen_at timestamptz not null default now(), resolved_at timestamptz)`,
  'create index if not exists issues_open on issues(last_seen_at desc) where status = \'open\'',
  'create table if not exists page_views(kind text not null, key text not null, day date not null default current_date, n integer not null default 0, primary key (kind, key, day))',
 ]},
 // Calls to external services other than the models (search providers, public data APIs): per day, for the admin
 // page and for daily caps on pay-as-you-go services.
 {version:13,name:'service usage',statements:()=>[
  'create table if not exists service_usage(day date not null default current_date, service text not null, calls integer not null default 0, errors integer not null default 0, primary key (day, service))',
 ]},
 // Content translations: each page text (a title, a label, a sentence) once per language, translated in the background
 // when a page in that language first shows it (status pending → done).
 {version:14,name:'content translations',statements:()=>[
  `create table if not exists translations(lang text not null, hash text not null, source text not null, text text, status text not null default 'pending',
    attempts integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), primary key (lang, hash))`,
  "create index if not exists translations_pending on translations(created_at) where status = 'pending'",
 ]},
 // Texts a reader met go before pre-translation (priority 1 over 0); each topic's counts over its subtree are kept
 // in topic_stats by the worker, so a page reads its own rows instead of counting the whole tree.
 {version:15,name:'translation priority and topic stats',statements:()=>[
  'alter table translations add column if not exists priority integer not null default 0',
  "create index if not exists translations_queue on translations(priority desc, created_at) where status = 'pending'",
  `create table if not exists topic_stats(id uuid primary key, rankings integer not null default 0, types integer not null default 0,
    pages integer not null default 0, updated_at timestamptz not null default now())`,
 ]},
 // Model pool: our own GPUs (a lab machine, HCC Swan jobs) answer agents' model calls by pulling them from this queue
 // over outbound HTTPS (no inbound ports or tunnels on their side).
 {version:16,name:'model pool',statements:()=>[
  `create table if not exists llm_jobs(id uuid primary key default gen_random_uuid(), model text not null, body jsonb not null, status text not null default 'queued',
    claimed_by text, claimed_at timestamptz, result jsonb, error text, created_at timestamptz not null default now(), finished_at timestamptz)`,
  "create index if not exists llm_jobs_queued on llm_jobs(model, created_at) where status = 'queued'",
  'create table if not exists llm_workers(id text primary key, models text[] not null, info jsonb not null default \'{}\'::jsonb, last_seen timestamptz not null default now())',
 ]},
 // Background jobs find their next batch through small partial indexes instead of reading the whole entities table
 // each minute (embeddings still missing; entities still missing an introduction, picture or links).
 {version:17,name:'background job indexes',statements:()=>[
  'create index if not exists entities_embed_pending on entities(updated_at) where embedding is null',
  `create index if not exists entities_intro_due on entities((attributes->>'intro_checked_at') nulls first)
    where has_page and (description = '' or image is null or not (attributes ? 'wikipedia') or not (attributes ? 'website'))
    and (ids ?| array['wikidata','orcid','openalex','imdb'] or attributes ? 'wikipedia')`,
 ]},
 // Precomputed pages (app/entity-db/snapshots.ts): each ranking and entity page's data, built when its data changes.
 // data_changes notes when a type's observations changed (any writer: recipes, agents, bulk loads), from triggers
 // on observations, so the worker knows which pages to rebuild; at most one row per type per minute.
 {version:18,name:'precomputed pages',statements:()=>[
  `create table if not exists page_data(kind text not null, key text not null, type text not null default '', data jsonb not null,
    built_at timestamptz not null default now(), primary key (kind, key))`,
  'create index if not exists page_data_type on page_data(kind, type, built_at)',
  'create index if not exists page_data_built on page_data(kind, built_at)',
  'create index if not exists entities_page_updated on entities(updated_at) where has_page',
  'create index if not exists entities_page_ids on entities(id) where has_page',
  'create table if not exists data_changes(type text not null, at timestamptz not null default now())',
  'create index if not exists data_changes_type on data_changes(type, at desc)',
  `create or replace function note_data_change() returns trigger language plpgsql as $f$
   begin
    insert into data_changes(type) select distinct e.type from changed c join entities e on e.id = c.entity_id
     where not exists (select 1 from data_changes d where d.type = e.type and d.at > now() - interval '1 minute');
    return null;
   end $f$`,
  'drop trigger if exists observations_changed_ins on observations',
  'create trigger observations_changed_ins after insert on observations referencing new table as changed for each statement execute function note_data_change()',
  'drop trigger if exists observations_changed_upd on observations',
  'create trigger observations_changed_upd after update on observations referencing new table as changed for each statement execute function note_data_change()',
  'drop trigger if exists observations_changed_del on observations',
  'create trigger observations_changed_del after delete on observations referencing old table as changed for each statement execute function note_data_change()',
 ]},
 // Page dependencies beyond a type's observations: a relation added or removed changes both entities' pages
 // (dirty_entities, read by the page refresher); a metric's definition (label, unit, description, order) changes the
 // pages of every type that has values of it (data_changes). Append-only notes, no row locks.
 {version:19,name:'page dependencies',statements:()=>[
  'create table if not exists dirty_entities(id uuid not null, at timestamptz not null default now())',
  'create index if not exists dirty_entities_at on dirty_entities(at)',
  `create or replace function note_relation_change() returns trigger language plpgsql as $f$
   begin
    insert into dirty_entities(id) select subject_id from changed union select object_id from changed;
    return null;
   end $f$`,
  'drop trigger if exists relations_changed_ins on relations',
  'create trigger relations_changed_ins after insert on relations referencing new table as changed for each statement execute function note_relation_change()',
  'drop trigger if exists relations_changed_upd on relations',
  'create trigger relations_changed_upd after update on relations referencing new table as changed for each statement execute function note_relation_change()',
  'drop trigger if exists relations_changed_del on relations',
  'create trigger relations_changed_del after delete on relations referencing old table as changed for each statement execute function note_relation_change()',
  `create or replace function note_metric_change() returns trigger language plpgsql as $f$
   begin
    insert into data_changes(type) select distinct e.type from n join o on o.key = n.key and o.version = n.version
     and (to_jsonb(o) - array['updated_at','created_at','used']) is distinct from (to_jsonb(n) - array['updated_at','created_at','used'])
     join observations ob on ob.metric = n.key join entities e on e.id = ob.entity_id;
    return null;
   end $f$`,
  'drop trigger if exists metrics_changed on metrics',
  'create trigger metrics_changed after update on metrics referencing old table as o new table as n for each statement execute function note_metric_change()',
 ]},
 {version:20,name:'model extraction cache',statements:()=>[
  'create table if not exists extract_cache(key text primary key, result jsonb not null, model text not null default \'\', created_at timestamptz not null default now())',
  'create index if not exists extract_cache_created on extract_cache(created_at)',
 ]},
 // A merged duplicate's page address keeps working: its number points at the entity that absorbed it.
 {version:21,name:'entity redirects',statements:()=>[
  'create table if not exists entity_redirects(num bigint primary key, to_id uuid not null references entities(id) on delete cascade)',
 ]},
 // One record per real thing across the system: an entity may also be of other types (overlapping topics), and pairs
 // that may be the same thing wait in entity_candidates until the resolver judges them.
 {version:22,name:'entity identity',statements:()=>[
  "alter table entities add column if not exists also_types text[] not null default '{}'",
  'create index if not exists entities_also_types on entities using gin(also_types)',
  'create index if not exists entities_norm_name on entities(ent_norm(name))',
  'create table if not exists entity_candidates(a uuid not null references entities(id) on delete cascade, b uuid not null references entities(id) on delete cascade, reason text not null default \'\', verdict text, judged_at timestamptz, created_at timestamptz not null default now(), primary key(a,b))',
  'create index if not exists entity_candidates_pending on entity_candidates(created_at) where verdict is null',
 ]},
 // Team runs are leased: several team worker processes take queued teams (competing consumers); a lease whose holder
 // stopped renewing it (a crash, a restart) goes back to the queue.
 {version:23,name:'team queue leases',statements:()=>[
  'alter table team_queue add column if not exists worker text',
  'alter table team_queue add column if not exists heartbeat_at timestamptz',
 ]},
 // A signed-in reader's browsing history (their profile lists it, newest first); one row per page, last visit kept.
 {version:24,name:'reader history',statements:()=>[
  'create table if not exists reader_history(user_id text not null, href text not null, title text not null, kind text not null, at timestamptz not null default now(), primary key(user_id, href))',
  'create index if not exists reader_history_recent on reader_history(user_id, at desc)',
 ]},
 // A pool request's size, so a worker takes only what fits its context per slot (a V100 llama.cpp slot holds 16k).
 {version:25,name:'pool request size',statements:()=>[
  'alter table llm_jobs add column if not exists est_tokens integer not null default 0',
 ]},
 // A pool request's priority (its task class: interactive first, translation last): GPUs take the highest first.
 {version:26,name:'pool request priority',statements:()=>[
  'alter table llm_jobs add column if not exists priority integer not null default 3',
  'create index if not exists llm_jobs_next on llm_jobs(model, priority desc, created_at) where status = \'queued\'',
 ]},
 // The topic tree is the index of all entities: each entity sits at one node (the deepest its attributes lead to);
 // the nodes above it are its classes (app/entity-db/tree-index.ts).
 {version:27,name:'entity tree node',statements:()=>[
  'alter table entities add column if not exists node_id uuid references topics(id) on delete set null',
  'create index if not exists entities_node on entities(node_id)',
 ]},
 // The tree as the database keeps hierarchies: a closure table (every ancestor–descendant pair with its distance),
 // rebuilt by the database whenever a node is added, moved or removed, so a node's whole subtree is one indexed join.
 // A ranking's members (its stored query's result) are kept in ranking_members, like a materialized view: refreshed
 // when entities of its class change (app/entity-db/members.ts), read by pages in one lookup.
 {version:28,name:'tree closure and ranking members',statements:()=>[
  'create table if not exists topic_closure(ancestor uuid not null references topics(id) on delete cascade, descendant uuid not null references topics(id) on delete cascade, depth integer not null, primary key(ancestor, descendant))',
  'create index if not exists topic_closure_descendant on topic_closure(descendant)',
  `create or replace function rebuild_topic_closure() returns void language sql as $f$
    delete from topic_closure;
    insert into topic_closure(ancestor, descendant, depth)
     with recursive c(ancestor, descendant, depth) as (select id, id, 0 from topics union all select c.ancestor, t.id, c.depth + 1 from c join topics t on t.parent_id = c.descendant where c.depth < 40)
     select ancestor, descendant, min(depth) from c group by ancestor, descendant;
   $f$`,
  `create or replace function topic_tree_changed() returns trigger language plpgsql as $f$ begin perform rebuild_topic_closure(); return null; end $f$`,
  'drop trigger if exists topics_tree_ins on topics',
  'create trigger topics_tree_ins after insert on topics for each statement execute function topic_tree_changed()',
  'drop trigger if exists topics_tree_upd on topics',
  'create trigger topics_tree_upd after update of parent_id on topics for each statement execute function topic_tree_changed()',
  'drop trigger if exists topics_tree_del on topics',
  'create trigger topics_tree_del after delete on topics for each statement execute function topic_tree_changed()',
  'select rebuild_topic_closure()',
  'create table if not exists ranking_members(ranking_id uuid not null references rankings(id) on delete cascade, entity_id uuid not null references entities(id) on delete cascade, primary key(ranking_id, entity_id))',
  'create index if not exists ranking_members_entity on ranking_members(entity_id)',
  'alter table rankings add column if not exists members_at timestamptz',
 ]},
 // The work queue (app/work): every piece of agent work is one task of a kind, on one target (a class of the class
 // tree or a page of the site map), done by one pool (collector, editor, reviewer, manager), by priority. Tasks are
 // created by triggers, by other tasks finishing, or by an agent asking another pool; one open task per kind and target.
 {version:29,name:'work queue',statements:()=>[
  `create table if not exists work_tasks(id uuid primary key default gen_random_uuid(), kind text not null, pool text not null, target text not null default '',
    priority integer not null default 50, status text not null default 'queued' check (status in ('queued','running','done','failed','returned','cancelled')),
    payload jsonb not null default '{}'::jsonb, parent_id uuid references work_tasks(id) on delete set null, requested_by text not null default 'trigger',
    attempts integer not null default 0, worker text, lease_until timestamptz, result jsonb, comments jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now(), started_at timestamptz, finished_at timestamptz)`,
  "create unique index if not exists work_tasks_open on work_tasks(kind, target) where status in ('queued','running')",
  "create index if not exists work_tasks_next on work_tasks(pool, priority desc, created_at) where status = 'queued'",
  'create index if not exists work_tasks_target on work_tasks(target, created_at desc)',
  // Readers report a wrong value or a page problem, or ask for something to be taken down.
  `create table if not exists reader_reports(id uuid primary key default gen_random_uuid(), path text not null, kind text not null check (kind in ('error','takedown','other')),
    text text not null, class text, page text, status text not null default 'new', created_at timestamptz not null default now())`,
 ]},
 // Checks (app/work/checks): the desired state of classes and pages as read-only queries that return what fails;
 // one loop turns failures into tasks. Built-in checks and checks agents add (on trial until a reviewer confirms).
 {version:30,name:'checks',statements:()=>[
  `create table if not exists checks(id text primary key, object text not null check (object in ('class','page')), kind text not null, title text not null,
    severity integer not null default 30, cooldown_days integer not null default 7, sql text not null,
    status text not null default 'trial' check (status in ('trial','active','paused','retired')), created_by text not null default 'system', why text,
    last_run timestamptz, last_count integer, last_error text, sample jsonb, created_at timestamptz not null default now())`,
 ]},
 // Our own search inside data-source websites (app/search/site-index): a site's pages, listed from its sitemaps or
 // Common Crawl, fetched politely, searched in a full-text index — page-level searches without a search engine.
 {version:31,name:'site index',statements:()=>[
  `create table if not exists site_domains(domain text primary key, status text not null default 'discovering', urls integer not null default 0, source text,
    robots jsonb, error text, created_at timestamptz not null default now(), refreshed_at timestamptz)`,
  `create table if not exists site_pages(url text primary key, domain text not null, priority smallint not null default 0, status text not null default 'pending',
    title text, body text, extra text, content_type text, data_links text[], fetched_at timestamptz,
    tsv tsvector generated always as (to_tsvector('simple', regexp_replace(url, '[^[:alnum:]]+', ' ', 'g') || ' ' || coalesce(title,'') || ' ' || coalesce(extra,'') || ' ' || coalesce(body,''))) stored)`,
  'create index if not exists site_pages_domain on site_pages(domain)',
  "create index if not exists site_pages_pending on site_pages(domain, priority desc) where status = 'pending'",
  'create index if not exists site_pages_tsv on site_pages using gin(tsv)',
 ]},
 // Progress of every class with a published ranking (app/work/progress): rows, columns, sources, checks — the
 // operators' view of how complete the data is.
 {version:32,name:'class progress',statements:()=>[
  `create table if not exists class_progress(type text primary key, label text not null default '', ranking text, members integer not null default 0,
    expected integer, declared integer not null default 0, covered integer not null default 0, any_data integer not null default 0,
    sources integer not null default 0, member_lists integer not null default 0, single_source_metrics integer not null default 0,
    open_problems integer not null default 0, problems text[] not null default '{}', updated_at timestamptz not null default now())`,
 ]},
 // The Raw data layer (app/sources): per-host health of every outside request, and the registry of sources — what
 // each feeds, how it is reached, whether it is open, and the backups when it is not.
 {version:33,name:'source registry',statements:()=>[
  `create table if not exists source_health(host text not null, day date not null default current_date, calls integer not null default 0,
    ok integer not null default 0, denied integer not null default 0, limited integer not null default 0, failed integer not null default 0,
    last_status integer, last_error text not null default '', last_ok_at timestamptz, last_at timestamptz, primary key(host, day))`,
  `create table if not exists source_registry(host text primary key, name text not null default '', access text not null default 'page',
    status text not null default 'unknown', classes text[] not null default '{}', fields integer not null default 0, recipes integer not null default 0,
    failing_recipes integer not null default 0, calls7 integer not null default 0, ok7 integer not null default 0, denied7 integer not null default 0,
    limited7 integer not null default 0, failed7 integer not null default 0, last_ok_at timestamptz, last_error text not null default '',
    backups jsonb not null default '[]'::jsonb, needs text not null default '', note text not null default '', updated_at timestamptz not null default now())`,
 ]},
 // Raw data layer: one profile per source (a page, an API endpoint, a download): how to reach and fetch it, what it holds
 // in its own terms (native fields), a verified sample. Made once by the platform's onboarding, reused by every project.
 {version:34,name:'source profiles',statements:()=>[
  `create table if not exists source_profiles(url text primary key, host text not null, name text not null default '', access text not null default 'page',
    format text not null default '', method jsonb not null default '{}'::jsonb, native_fields jsonb not null default '[]'::jsonb, rows_seen integer not null default 0,
    coverage text not null default '', updates text not null default '', terms text not null default '', sample jsonb not null default '[]'::jsonb,
    classes text[] not null default '{}', status text not null default 'pending', error text not null default '', verified_at timestamptz,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  'create index if not exists source_profiles_host on source_profiles(host)',
  'create index if not exists source_profiles_status on source_profiles(status)',
 ]},
 // The platform's catalog in the profiles: the world directory's sources with their kind, topics, countries and notes.
 {version:35,name:'source catalog',statements:()=>[
  `alter table source_profiles add column if not exists catalog_id text, add column if not exists kind text not null default '',
    add column if not exists topics text[] not null default '{}', add column if not exists countries text[] not null default '{}', add column if not exists notes text not null default ''`,
 ]},
 // The Raw data layer's data map: one row per thing a source offers (a connector operation, a profiled source, each
 // dataflow of a statistics agency), searched by what it is about.
 {version:36,name:'source index',statements:()=>[
  `create table if not exists source_index(source text not null, item text not null default '', name text not null, operation text not null default 'get',
    params jsonb not null default '{}'::jsonb, kind text not null default '', countries text[] not null default '{}', updated_at timestamptz not null default now(), primary key(source,item))`,
  `create index if not exists source_index_text on source_index using gin(to_tsvector('simple', name))`,
 ]},
 // Alignment of outside data to the templates (app/framework/alignment.ts): the fixed decision per source, class and
 // column ('' = no field: not stored), and the match words learned from confirmed decisions.
 {version:37,name:'field alignment',statements:()=>[
  `create table if not exists field_mappings(source text not null, type text not null, column_name text not null, field text not null default '',
    decided_by text not null default '', updated_at timestamptz not null default now(), primary key(source,type,column_name))`,
  `create table if not exists field_words(field text not null, word text not null, created_at timestamptz not null default now(), primary key(field,word))`,
 ]},
 // Template cleanup's record: a class's field merged into another, or renamed to the standard spelling.
 {version:38,name:'field renames',statements:()=>[
  `create table if not exists field_renames(type text not null, from_key text not null, to_key text not null, kind text not null default '', why text not null default '',
    at timestamptz not null default now(), primary key(type,from_key))`,
 ]},
 // Values that fit no field of their class's template, moved out of the live data (never deleted).
 {version:39,name:'data archive',statements:()=>[
  `create table if not exists attribute_archive(entity_id uuid not null, type text not null default '', key text not null, value jsonb, at timestamptz not null default now(), primary key(entity_id,key))`,
  `create table if not exists observation_archive(entity_id uuid not null, metric text not null, value numeric, period text not null default '', source text not null default '',
    retrieved_at timestamptz, at timestamptz not null default now())`,
  'create index if not exists observation_archive_entity on observation_archive(entity_id)',
 ]},
 // The templates enforced by the database itself (app/framework/class-fields.ts): each class's allowed fields, and
 // statement triggers on entities and observations that count (record) or refuse (enforce) fields outside them.
 {version:40,name:'template enforcement',statements:()=>[
  `create table if not exists class_fields(type text not null, key text not null, kind text not null default 'attribute', primary key(type,key,kind))`,
  'create index if not exists class_fields_key on class_fields(key)',
  `create table if not exists template_violations(type text not null, key text not null, kind text not null, n bigint not null default 0,
    first_at timestamptz not null default now(), last_at timestamptz not null default now(), primary key(type,key,kind))`,
  `create or replace function template_violation(m text, t text, k text, kd text, c bigint) returns void language plpgsql as $f$
   begin
    if m='enforce' then raise exception 'Field "%" is not in the template of class %', k, t using errcode='23514'; end if;
    insert into template_violations(type,key,kind,n) values (t,k,kd,c) on conflict (type,key,kind) do update set n=template_violations.n+excluded.n, last_at=now();
   end $f$`,
  `create or replace function template_check_entities_insert() returns trigger language plpgsql as $f$
   declare m text; v record;
   begin
    select value->>'mode' into m from platform_state where key='templates.enforce';
    if coalesce(m,'off')='off' then return null; end if;
    for v in select n.type t, k, count(*) c from changed n cross join lateral jsonb_object_keys(n.attributes) k
      where k <> all(array['intro_checked_at','description_source'])
      and exists (select 1 from class_fields cf where cf.type=n.type)
      and not exists (select 1 from class_fields cf where cf.key=k and (cf.type=n.type or cf.type = any(n.also_types)))
      group by 1,2 loop
     perform template_violation(m, v.t, v.k, 'attribute', v.c);
    end loop;
    return null;
   end $f$`,
  `create or replace function template_check_entities_update() returns trigger language plpgsql as $f$
   declare m text; v record;
   begin
    select value->>'mode' into m from platform_state where key='templates.enforce';
    if coalesce(m,'off')='off' then return null; end if;
    for v in select n.type t, k, count(*) c from changed n cross join lateral jsonb_object_keys(n.attributes) k
      where k <> all(array['intro_checked_at','description_source'])
      and not exists (select 1 from prior b where b.id=n.id and b.attributes ? k and b.type=n.type)
      and exists (select 1 from class_fields cf where cf.type=n.type)
      and not exists (select 1 from class_fields cf where cf.key=k and (cf.type=n.type or cf.type = any(n.also_types)))
      group by 1,2 loop
     perform template_violation(m, v.t, v.k, 'attribute', v.c);
    end loop;
    return null;
   end $f$`,
  'drop trigger if exists entities_template_insert on entities',
  'create trigger entities_template_insert after insert on entities referencing new table as changed for each statement execute function template_check_entities_insert()',
  'drop trigger if exists entities_template_update on entities',
  'create trigger entities_template_update after update on entities referencing new table as changed old table as prior for each statement execute function template_check_entities_update()',
  `create or replace function template_check_observations() returns trigger language plpgsql as $f$
   declare m text; v record;
   begin
    select value->>'mode' into m from platform_state where key='templates.enforce';
    if coalesce(m,'off')='off' then return null; end if;
    for v in select e.type t, n.metric k, count(*) c from changed n join entities e on e.id=n.entity_id
      where exists (select 1 from class_fields cf where cf.type=e.type)
      and not exists (select 1 from class_fields cf where cf.key=n.metric and (cf.type=e.type or cf.type = any(e.also_types)))
      group by 1,2 loop
     perform template_violation(m, v.t, v.k, 'metric', v.c);
    end loop;
    return null;
   end $f$`,
  'drop trigger if exists observations_template_insert on observations',
  'create trigger observations_template_insert after insert on observations referencing new table as changed for each statement execute function template_check_observations()',
 ]},
 // System classes' records that had none: fetched datasets and stored files (app/framework/system-classes.ts).
 {version:41,name:'datasets and files',statements:()=>[
  `create table if not exists datasets(id text primary key, title text not null default '', source text not null default '', columns jsonb not null default '[]'::jsonb,
    row_count integer not null default 0, bytes bigint not null default 0, storage_key text not null default '', created_at timestamptz not null default now(), expires_at timestamptz)`,
  'create index if not exists datasets_created on datasets(created_at)',
  `create table if not exists files(key text primary key, name text not null default '', mime text not null default '', bytes bigint not null default 0, sha256 text not null default '',
    source_url text not null default '', created_at timestamptz not null default now(), kept_until timestamptz)`,
 ]},
 // The Presentation layer's project parts (app/framework/presentation.ts): an editor's data APIs and page classes.
 {version:42,name:'presentation definitions',statements:()=>[
  `create table if not exists presentation_defs(kind text not null, name text not null, def jsonb not null, status text not null default 'published',
    updated_by text not null default '', updated_at timestamptz not null default now(), primary key(kind,name))`,
 ]},
 // Ranks live in a narrow table of their own: a new value moves many members' ranks, and rewriting each member's wide
 // row (snapshot, vector, texts) for that filled the disk with dead row versions and held the writers for hours.
 {version:43,name:'ranks table',statements:()=>[
  `create table if not exists metric_ranks(entity_id uuid not null, slot text not null, type text not null, rank int not null, of int not null,
    primary key(entity_id, slot))`,
  'create index if not exists metric_ranks_type on metric_ranks(type, slot)',
 ]},
 // The Refinery's analyses: each a definition (tool, inputs, parameters, outputs, version) whose results are written to
 // the Data layer with this method as their provenance.
 {version:44,name:'analysis methods',statements:()=>[
  `create table if not exists analysis_methods(id text primary key, name text not null, tool text not null, inputs jsonb not null default '{}'::jsonb,
    params jsonb not null default '{}'::jsonb, outputs jsonb not null default '{}'::jsonb, version int not null default 1, schedule text not null default '',
    status text not null default 'draft', created_by text not null default '', last_run_at timestamptz, last_result jsonb, updated_at timestamptz not null default now())`,
 ]},
 // Tenancy (app/framework/tenancy.ts): every data point's scope — "public" or a tenant's id. Adding a column with a
 // constant default is instant. Row-level security policies are
 // enabled for connections other than the platform's own (the table owner); tenant-facing reads use a role bound by them.
 {version:45,name:'tenancy',statements:()=>[
  `create table if not exists tenants(id text primary key check (id ~ '^t_[a-z0-9]{6,40}$'), name text not null default '', created_at timestamptz not null default now())`,
  // Each change takes its table's lock for a moment: it waits at most 3 s at a time and tries again, so a long query
  // on a busy table never queues every other query behind the migration.
  `do $$ declare st text; done boolean; begin
    foreach st in array array[
     'alter table entities add column if not exists scope text not null default ''public''',
     'alter table observations add column if not exists scope text not null default ''public''',
     'alter table relations add column if not exists scope text not null default ''public''',
     'alter table datasets add column if not exists scope text not null default ''public''',
     'alter table files add column if not exists scope text not null default ''public'''] loop
     done:=false;
     for i in 1..200 loop
      begin perform set_config('lock_timeout','3s',true); execute st; done:=true; exit;
      exception when lock_not_available then perform pg_sleep(2); end;
     end loop;
     if not done then raise exception 'could not take the lock for: %', st; end if;
    end loop; end $$`,
  // (Indexes on private rows are built without a lock — create index concurrently — when the first tenant arrives:
  // inside this migration they would scan the large tables while holding them.)
  // A tenant's attributes of any member (its own, or a public one's: never written into the public record).
  `create table if not exists tenant_attributes(entity_id uuid not null references entities(id) on delete cascade, scope text not null, key text not null,
    value jsonb, source text not null default '', at timestamptz not null default now(), primary key(entity_id, scope, key))`,
  `do $$ declare t text; begin
    foreach t in array array['entities','observations','relations','datasets','files','tenant_attributes'] loop
     for i in 1..200 loop begin perform set_config('lock_timeout','3s',true); execute format('alter table %I enable row level security', t); exit;
      exception when lock_not_available then perform pg_sleep(2); end; end loop;
     if not exists (select 1 from pg_policies where tablename=t and policyname='scope_visible') then
      execute format($q$create policy scope_visible on %I using (scope = 'public' or scope = current_setting('app.tenant', true)) with check (scope = 'public' or scope = current_setting('app.tenant', true))$q$, t);
     end if;
    end loop; end $$`,
 ]},
 // The version of a stored page's shape (app/entity-db/snapshots.ts), so stale copies are found by index.
 {version:46,name:'page data version',statements:()=>[
  "alter table page_data add column if not exists version integer not null default 1",
  'create index if not exists page_data_version on page_data(kind, version)',
 ]},
 // Members and pages per class, counted by a background pass: pages read these instead of counting the entities table.
 {version:47,name:'class counts',statements:()=>[
  `create table if not exists class_counts(type text primary key, members integer not null default 0, pages integer not null default 0, counted_at timestamptz not null default now())`,
 ]},
 // The meaning index covers members with a page only, at half precision (a quarter of the old index; the full-precision
 // index over every member was 10 GB and every new vector rewrote it). Built concurrently by hand on large databases first.
 {version:48,name:'page vectors',statements:(dim)=>[
  `create index if not exists entities_embedding_page on entities using hnsw ((embedding::halfvec(${dim})) halfvec_cosine_ops) where has_page and embedding is not null`,
 ]},
 // The translation queue skips items that failed three times (1.2 M of them sat in front of the queue's index).
 {version:49,name:'translation queue index',statements:()=>[
  "create index if not exists translations_ready on translations(priority desc, created_at) where status = 'pending' and attempts < 3",
 ]},
 // Access to the data point (app/entity-db/access.ts): principals, memberships, access descriptors stored once, and
 // each data point's descriptor number (none = public). Adding a column without a default changes no row; each table's
 // lock is taken for a moment, retried as in migration 45. Row-level security reads the descriptor numbers a
 // tenant-facing connection may read and write (set per connection: app.acls, app.write_acls).
 {version:50,name:'data point access',statements:()=>[
  `create table if not exists principals(id text primary key check (id ~ '^(public|platform|[ugt]_[a-z0-9]{6,40})$'), kind text not null, name text not null default '', created_at timestamptz not null default now())`,
  `create table if not exists memberships(member text not null, grp text not null, primary key(member, grp))`,
  'create index if not exists memberships_grp on memberships(grp)',
  `create table if not exists acls(id serial primary key, key text not null unique, owner text not null, read text[] not null, write text[] not null, created_at timestamptz not null default now())`,
  'create index if not exists acls_read on acls using gin(read)',
  'create index if not exists acls_write on acls using gin(write)',
  `do $$ declare t text; done boolean; begin
    foreach t in array array['entities','observations','relations','datasets','files','tenant_attributes'] loop
     done:=false;
     for i in 1..200 loop
      begin
       if exists (select 1 from information_schema.columns where table_name=t and column_name='acl') then done:=true; exit; end if;
       perform set_config('lock_timeout','3s',true); execute format('alter table %I add column if not exists acl integer', t); done:=true; exit;
      exception when lock_not_available then perform pg_sleep(2); end;
     end loop;
     if not done then raise exception 'could not take the lock of %', t; end if;
    end loop; end $$`,
  `do $$ declare t text; begin
    foreach t in array array['entities','observations','relations','datasets','files','tenant_attributes'] loop
     continue when exists (select 1 from pg_policies where tablename=t and policyname='access_visible');
     for i in 1..200 loop begin perform set_config('lock_timeout','3s',true);
       execute format('drop policy if exists access_visible on %I', t);
       execute format($q$create policy access_visible on %I using ((scope = 'public' and acl is null) or scope = current_setting('app.tenant', true)
         or acl = any(string_to_array(nullif(current_setting('app.acls', true), ''), ',')::int[]))
        with check ((scope = 'public' and acl is null) or scope = current_setting('app.tenant', true)
         or acl = any(string_to_array(nullif(current_setting('app.write_acls', true), ''), ',')::int[]))$q$, t);
       execute format('drop policy if exists scope_visible on %I', t);
       exit;
      exception when lock_not_available then perform pg_sleep(2); end; end loop;
    end loop; end $$`,
 ]},
 // Each class's measures summarized by a background pass (app/framework/data-internal.ts refreshClassMeasures): the
 // agents' tools read it instead of scanning every value of the class on each call (calls of minutes, dozens at once).
 {version:51,name:'class measures',statements:()=>[
  `create table if not exists class_measures(type text not null, metric text not null, entities integer not null, first text, last text, periods integer not null default 0,
    observations integer not null default 0, derived boolean not null default false, counted_at timestamptz not null default now(), primary key(type, metric))`,
 ]},
 // The Raw data layer's source database (app/raw/registry.ts): each studied source's spec, its live check, the keeper's notes.
 {version:52,name:'raw sources',statements:()=>[
  `create table if not exists raw_sources(id text primary key, spec jsonb not null, problems text[] not null default '{}', status text not null default 'unchecked',
    error text not null default '', rows_seen integer not null default 0, checked_at timestamptz, ok_at timestamptz, notes jsonb not null default '[]'::jsonb,
    updated_at timestamptz not null default now())`,
 ]},
 // Each stored source name mapped to the studied source it came from (app/raw/aliases.ts), with its value count.
 {version:53,name:'raw source aliases',statements:()=>[
  `create table if not exists raw_source_aliases(source text primary key, raw_id text, copy boolean not null default false, observations bigint not null default 0,
    updated_at timestamptz not null default now())`,
  'create index if not exists raw_source_aliases_raw on raw_source_aliases(raw_id)',
 ]},
 // Jobs: every background program of the platform and every program an agent writes is a job — a script of tool calls
 // (platform/language/interpreter.ts) with triggers (a timer, an event, by hand). job_runs keeps each run's report; platform_events is
 // the event log the triggers read.
 {version:54,name:'jobs, runs and events',statements:()=>[
  `create table if not exists jobs(id text primary key, layer text not null, title text not null default '', description text not null default '',
    script text not null, default_script text, triggers jsonb not null default '[]'::jsonb, default_triggers jsonb,
    status text not null default 'active' check (status in ('active','paused')), owner text not null default 'platform',
    budget jsonb not null default '{}'::jsonb, event_cursor bigint not null default 0, last_run_at timestamptz, last_status text,
    running_until timestamptz, updated_by text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  `create table if not exists job_runs(id uuid primary key default gen_random_uuid(), job_id text not null, trigger text not null default 'manual',
    trigger_detail jsonb, status text not null default 'running', report jsonb, started_at timestamptz not null default now(), finished_at timestamptz)`,
  'create index if not exists job_runs_job on job_runs(job_id, started_at desc)',
  `create table if not exists platform_events(id bigserial primary key, name text not null, payload jsonb not null default '{}'::jsonb, at timestamptz not null default now())`,
  'create index if not exists platform_events_name on platform_events(name, id)',
 ]},
 // A job's own message queue. Merging happens on arrival: `target` is the merge key (the object; '*' when a whole
 // topic merges; a sealed or never-merged message has a key of its own), `objects` the objects merged and how often.
 {version:55,name:'job message queues',statements:()=>[
  `create table if not exists job_messages(id bigserial primary key, job_id text not null, topic text not null, target text not null default '',
    objects jsonb not null default '{}'::jsonb, items jsonb not null default '[]'::jsonb, merged integer not null default 1, priority integer not null default 50,
    status text not null default 'waiting' check (status in ('waiting','running','dead')), attempts integer not null default 0,
    first_at timestamptz not null default now(), last_at timestamptz not null default now(), error text)`,
  "create unique index if not exists job_messages_waiting on job_messages(job_id, topic, target) where status = 'waiting'",
  'create index if not exists job_messages_job on job_messages(job_id, status, priority desc, first_at)',
 ]},
 // The agents' queues follow the same rule as the jobs' queues: an arriving message joins one that is still waiting,
 // never one being processed (what arrives meanwhile waits as a new message, so nothing is missed).
 // In two steps, so that workers still finishing on the previous build keep working: this version adds the new index;
 // the old one (work_tasks_open, which also forbids a waiting task beside a running one) is dropped by the next
 // version, once every process runs the code below. Until then the queue behaves as before.
 {version:56,name:'work queue: merge into waiting only',statements:()=>[
  "create unique index if not exists work_tasks_waiting on work_tasks(kind, target) where status = 'queued'",
  "create index if not exists work_tasks_running on work_tasks(kind, target) where status = 'running'",
 ]},
 // Second step of version 56: every process now merges into waiting tasks only, so the old index goes.
 {version:57,name:'work queue: drop the old open-task index',statements:()=>['drop index if exists work_tasks_open']},
 // The object model (app/objects): classes agents add, their objects, and the change record of every class.
 {version:58,name:'objects, classes and change records',statements:()=>[
  `create table if not exists object_kinds(name text primary key, layer text not null, title text not null default '', means text not null default '',
    fields jsonb not null default '[]'::jsonb, history text not null default 'limited' check (history in ('full','limited','none')),
    owner text not null default '', updated_by text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  `create table if not exists objects(kind text not null, id text not null, data jsonb not null default '{}'::jsonb, version integer not null default 1,
    created_by text not null default '', updated_by text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), primary key (kind, id))`,
  'create index if not exists objects_recent on objects(kind, updated_at desc)',
  `create table if not exists object_changes(n bigserial primary key, kind text not null, object_id text not null, version integer not null, action text not null,
    changes jsonb not null default '{}'::jsonb, by text not null default '', reason text not null default '', at timestamptz not null default now())`,
  'create index if not exists object_changes_object on object_changes(kind, object_id, version desc)',
  'create index if not exists object_changes_at on object_changes(at)',
  'alter table jobs add column if not exists on_kind text',
  'alter table jobs add column if not exists action text',
 ]},
 // What each class sends and listens to (the platform's own classes and those agents add).
 {version:59,name:'class wiring',statements:()=>[
  `create table if not exists class_wiring(name text primary key, emits jsonb not null default '[]'::jsonb, subscribes jsonb not null default '[]'::jsonb)`,
 ]},
 // Marks: what an object's version was given (an approval, say), and the marks each class names.
 {version:60,name:'marks',statements:()=>[
  `alter table class_wiring add column if not exists marks jsonb not null default '[]'::jsonb`,
  `create table if not exists object_marks(kind text not null, object_id text not null, mark text not null, version integer not null default 0, by text not null default '',
    reason text not null default '', at timestamptz not null default now(), primary key (kind, object_id, mark))`,
 ]},
 // Who may read and write each object: lists of outside users (readers null = everyone). Kept by the platform.
 {version:61,name:'readers and writers',statements:()=>[
  `alter table objects add column if not exists readers jsonb`,
  `alter table objects add column if not exists writers jsonb not null default '[]'::jsonb`,
 ]},
 // A class's methods: scripts in the platform's language, written in the class.
 {version:62,name:'methods',statements:()=>[
  `alter table class_wiring add column if not exists methods jsonb not null default '[]'::jsonb`,
 ]},
 // The class a class extends.
 {version:63,name:'class extends',statements:()=>[
  `alter table object_kinds add column if not exists parent text`,
 ]},
 // A source the source layer's agent declared (origin 'agent'), beside those written in code.
 {version:64,name:'declared sources',statements:()=>[
  `alter table raw_sources add column if not exists origin text not null default 'code'`,
  `alter table raw_sources add column if not exists made_by text`,
 ]},
 // One queue for every recipient: a job's waiting messages and its runs are pieces of work like an agent's (pool = the
 // job's id). One waiting piece of work per pool, kind and target. What job_messages and job_runs held is carried over;
 // those tables are no longer written.
 {version:65,name:'one queue for agents and jobs',statements:()=>[
  "create unique index if not exists work_tasks_waiting_pool on work_tasks(pool, kind, target) where status = 'queued'",
  'drop index if exists work_tasks_waiting',
  'drop index if exists work_tasks_open',
  'create index if not exists work_tasks_pool_started on work_tasks(pool, started_at desc)',
  `insert into work_tasks(kind,pool,target,priority,payload,requested_by,created_at)
    select 'message', job_id, topic||':'||target, priority, jsonb_build_object('topic',topic,'objects',objects,'items',items,'merged',merged,'last_at',last_at), 'message', first_at
    from job_messages where status in ('waiting','running') on conflict do nothing`,
  `insert into work_tasks(id,kind,pool,target,status,payload,requested_by,result,attempts,created_at,started_at,finished_at)
    select id, case when trigger in ('timer','manual') then trigger else 'message' end, job_id, '', case status when 'ok' then 'done' when 'failed' then 'failed' when 'stopped' then 'failed' else 'cancelled' end,
     coalesce(trigger_detail,'{}'::jsonb), coalesce(trigger_detail->>'by',trigger), report, 1, started_at, started_at, coalesce(finished_at,started_at)
    from job_runs on conflict do nothing`,
 ]},
 // Messages and tasks: a message is what was sent (once per sending); a task is what a recipient does about it and
 // names the messages that caused it. The log of the router becomes the messages; "event" is no longer a word here.
 {version:66,name:'messages and tasks',statements:()=>[
  'alter table if exists platform_events rename to messages',
  'alter table messages rename column name to topic',
  'alter table messages rename column payload to body',
  "alter table messages add column if not exists about text not null default ''",
  "alter table messages add column if not exists sender text not null default ''",
  'alter table messages add column if not exists priority integer not null default 50',
  'alter index if exists platform_events_name rename to messages_topic',
  'create index if not exists messages_at on messages(at)',
  "alter table work_tasks add column if not exists messages jsonb not null default '[]'::jsonb",
  'create index if not exists work_tasks_messages on work_tasks using gin(messages jsonb_path_ops)',
  'alter table jobs drop column if exists event_cursor',
 ]},
 // Versions: a change names the task that made it (one task's changes can be seen and undone together), and a class
 // can be read as it was at a moment.
 {version:67,name:'changes by task and by time',statements:()=>[
  'alter table object_changes add column if not exists task text',
  'create index if not exists object_changes_task on object_changes(task) where task is not null',
  'create index if not exists object_changes_kind_at on object_changes(kind, at)',
  "update object_kinds set history='full' where history='limited'",
 ]},
 // The history of the stored data (the tables written before the object model, by many programs): the database itself
 // records every change, whoever writes, so no path is left out. One record per statement, holding only the difference:
 // the keys of the rows added; for rows changed, what the changed columns were before (for a JSON column of fields,
 // only the fields that changed); the rows removed. A write that changes no data column (bookkeeping: search vectors,
 // page flags, timestamps) leaves nothing. From these the data goes back to any moment still kept.
 {version:68,name:'data history',statements:()=>[
  `create table if not exists data_history(n bigserial primary key, at timestamptz not null default now(), tbl text not null, action text not null,
    task text, by text, rows integer not null default 0, data jsonb not null)`,
  'create index if not exists data_history_at on data_history(at)',
  'create index if not exists data_history_tbl on data_history(tbl, n)',
  `do $f$ begin execute 'alter table data_history alter column data set compression lz4'; exception when others then null; end $f$`,
  ...DATA_TABLES.flatMap(historyTriggers),
 ]},
 // Jobs' runs and waiting messages live in work_tasks (version 65 carried them over): the two old tables go.
 {version:69,name:'old job tables removed',statements:()=>['drop table if exists job_messages','drop table if exists job_runs']},
 // Every search by vector reads the half-precision index over members with a page (entities_embedding_page). The
 // full-precision index over every entity served no query, yet every write to an entity updated it and every vacuum
 // of the table walked it (13 GB for two million entities).
 {version:70,name:'unused vector index removed',statements:()=>['drop index if exists entities_embedding']},
 // A class's members in name order with id and name: listing, counting and same-name checks read the index alone.
 {version:71,name:'class index carries the name',statements:()=>['create index if not exists entities_type_norm on entities(type, ent_norm(name)) include (id, name)','drop index if exists entities_type']},
 // Vectors of members with a page live in their own table. Kept on the entity row, every write to an entity added to
 // the meaning index, and cleaning that index up took longer than the time between writes: the table's clean-up never
 // finished and nine rows in ten were dead. Built and filled by hand on large databases first.
 {version:72,name:'page vectors in their own table',statements:(dim)=>[
  `create table if not exists entity_vectors(entity_id uuid primary key references entities(id) on delete cascade, embedding halfvec(${dim}) not null, at timestamptz not null default now())`,
  'create index if not exists entity_vectors_embedding on entity_vectors using hnsw (embedding halfvec_cosine_ops)',
  'drop index if exists entities_embedding_page','drop index if exists entities_embed_pending',
 ]}, // The vector column of the entity row is read by nothing since version 72 (8.7 GB).
 {version:73,name:'entity vector column removed',statements:()=>['alter table entities drop column if exists embedding']},
 // A topic's decisions are records of their own. They were one list inside the topic's settings: each new decision
 // rewrote the whole list (4,099 decisions and 4.4 MB on the general topic), the topic's history kept a full copy per
 // change (about 1 GB a day) and every reading of the topic carried them all.
 {version:74,name:'topic decisions as records',statements:()=>[
  `create table if not exists topic_decisions(n bigserial primary key, topic_id uuid not null references topics(id) on delete cascade, at timestamptz not null default now(),
    by text not null default '', conflict text not null default '', decision text not null default '', why text not null default '')`,
  'create index if not exists topic_decisions_topic on topic_decisions(topic_id, n desc)',
  `insert into topic_decisions(topic_id, at, by, conflict, decision, why)
    select t.id, case when d->>'at' ~ '^\\d{4}-\\d{2}-\\d{2}T' then (d->>'at')::timestamptz else now() end, coalesce(d->>'by',''), coalesce(d->>'conflict',''), coalesce(d->>'decision',''), coalesce(d->>'why','')
    from topics t, jsonb_array_elements(case when jsonb_typeof(t.scope->'decisions')='array' then t.scope->'decisions' else '[]'::jsonb end) with ordinality x(d, i)
    where not exists (select 1 from topic_decisions) order by t.id, x.i`,
  "update topics set scope = scope - 'decisions' where scope ? 'decisions'",
 ]},
 // The source layer and the presentation layer are the two sides of one I/O layer: io_in (what comes in from outside)
 // and io_out (what goes out). Stored layer names follow.
 {version:75,name:'the I/O layer: source → io_in, present → io_out',statements:()=>[
  "update jobs set layer = case layer when 'source' then 'io_in' else 'io_out' end where layer in ('source','present')",
  `update jobs set script = replace(replace(script, 'to: "present"', 'to: "io_out"'), 'to: "source"', 'to: "io_in"') where script like '%to: "present"%' or script like '%to: "source"%'`,
  "update object_kinds set layer = case layer when 'source' then 'io_in' else 'io_out' end where layer in ('source','present')",
  `update object_kinds set fields = replace(replace(fields::text, '"by": "present"', '"by": "io_out"'), '"by": "source"', '"by": "io_in"')::jsonb where fields::text like '%"by": "present"%' or fields::text like '%"by": "source"%'`,
  `update objects set data = jsonb_set(data, '{works_in}', (select coalesce(jsonb_agg(case w when 'source' then 'io_in' when 'present' then 'io_out' else w end), '[]'::jsonb) from jsonb_array_elements_text(data->'works_in') w))
    where kind='agent' and jsonb_typeof(data->'works_in')='array' and (data->'works_in' ? 'source' or data->'works_in' ? 'present')`,
  "delete from objects where kind='layer' and id in ('source','present')",
 ]},
 // Every class is a row of object_kinds: the platform's own too (written at start from the code that holds their
 // native methods), not only the ones agents define. origin says which; storage: the table a platform class's objects
 // live in; writable: whether create/update/delete act on it; layer_field: its objects name their own layer; seq: the
 // platform's order.
 {version:76,name:'platform classes are rows of the class table',statements:()=>[
  "alter table object_kinds add column if not exists origin text not null default 'agent'",
  'alter table object_kinds add column if not exists storage jsonb',
  'alter table object_kinds add column if not exists writable boolean not null default true',
  'alter table object_kinds add column if not exists layer_field text',
  'alter table object_kinds add column if not exists seq integer not null default 0',
 ]},
];
export const SCHEMA_VERSION=MIGRATIONS[MIGRATIONS.length-1].version;

export async function migrate(db:EntityDb,{embedDim}:{embedDim:number}):Promise<{applied:number[];version:number;embedDim:number}>{
 if(!Number.isInteger(embedDim)||embedDim<1||embedDim>16000)throw Error('Invalid embedding dimension '+embedDim+'.');
 await db.query('create table if not exists schema_version(version integer primary key, name text not null, applied_at timestamptz not null default now())');
 const applied:number[]=[];
 for(const m of MIGRATIONS){
  const done=await db.query('select 1 from schema_version where version=$1',[m.version]);
  if(done.rows.length)continue;
  await db.tx(async(q:Queryable)=>{
   await q.query('select pg_advisory_xact_lock($1)',[MIGRATION_LOCK]);
   if((await q.query('select 1 from schema_version where version=$1',[m.version])).rows.length)return;
   for(const s of m.statements(embedDim))await q.query(s);
   await q.query('insert into schema_version(version,name) values ($1,$2)',[m.version,m.name]);
   applied.push(m.version);
  });
 }
 const stored=Number((await db.query<{value:string}>("select value from entity_meta where key='embed_dim'")).rows[0]?.value);
 if(stored&&stored!==embedDim)console.warn(`entity-db: embeddings are ${stored}-dimensional (fixed at creation); ENTITY_EMBED_DIM=${embedDim} is ignored.`);
 return {applied,version:SCHEMA_VERSION,embedDim:stored||embedDim};
}
export async function storedEmbedDim(db:Queryable):Promise<number>{
 return Number((await db.query<{value:string}>("select value from entity_meta where key='embed_dim'")).rows[0]?.value)||0;
}
