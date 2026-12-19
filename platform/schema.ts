import type {Db} from './db';
// The platform's own tables, for a database that has none of them: classes, objects and their change records, jobs,
// messages and the queues. An application's tables are the application's business (it runs its own migrations).
// Every statement can be run again without harm, so a database that already has these tables (an application that
// carried them before the platform had a schema of its own) is left as it is.
// Later changes are added as further entries; each runs once, in order, recorded in platform_schema.
type Step={version:number;name:string;statements:string[]};
const STEPS:Step[]=[
 {version:1,name:'classes, objects, change records, jobs, messages, queues',statements:[
  // Classes: every class is a row — the platform's own, an application's native ones (origin platform, with where
  // their objects are stored) and those agents define. class_wiring: a class's methods and what it sends and hears.
  `create table if not exists object_kinds(name text primary key, layer text not null, title text not null default '', means text not null default '',
    fields jsonb not null default '[]'::jsonb, history text not null default 'limited' check (history in ('full','limited','none')),
    owner text not null default '', updated_by text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
    parent text, origin text not null default 'agent', storage jsonb, writable boolean not null default true, layer_field text, seq integer not null default 0)`,
  `create table if not exists class_wiring(name text primary key, emits jsonb not null default '[]'::jsonb, subscribes jsonb not null default '[]'::jsonb,
    marks jsonb not null default '[]'::jsonb, methods jsonb not null default '[]'::jsonb)`,
  // Objects of the classes agents define, with who may read and write each.
  `create table if not exists objects(kind text not null, id text not null, data jsonb not null default '{}'::jsonb, version integer not null default 1,
    created_by text not null default '', updated_by text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
    readers jsonb, writers jsonb not null default '[]'::jsonb, primary key (kind, id))`,
  'create index if not exists objects_recent on objects(kind, updated_at desc)',
  // Every write leaves a change record: which fields, from what to what, who, why, for which task.
  `create table if not exists object_changes(n bigserial primary key, kind text not null, object_id text not null, version integer not null, action text not null,
    changes jsonb not null default '{}'::jsonb, by text not null default '', reason text not null default '', at timestamptz not null default now(), task text)`,
  'create index if not exists object_changes_object on object_changes(kind, object_id, version desc)',
  'create index if not exists object_changes_at on object_changes(at)',
  'create index if not exists object_changes_kind_at on object_changes(kind, at)',
  'create index if not exists object_changes_task on object_changes(task) where task is not null',
  // A yes/no another layer has given an object (an approval), for the version it was given to.
  `create table if not exists object_marks(kind text not null, object_id text not null, mark text not null, version integer not null default 0,
    by text not null default '', reason text not null default '', at timestamptz not null default now(), primary key (kind, object_id, mark))`,
  // Jobs: stored scripts with their triggers; default_*: what an application's own job was before it was changed.
  `create table if not exists jobs(id text primary key, layer text not null, title text not null default '', description text not null default '',
    script text not null, default_script text, triggers jsonb not null default '[]'::jsonb, default_triggers jsonb,
    status text not null default 'active' check (status in ('active','paused')), owner text not null default 'platform', budget jsonb not null default '{}'::jsonb,
    last_run_at timestamptz, last_status text, running_until timestamptz, updated_by text not null default '',
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(), on_kind text, action text)`,
  // Messages: what was sent, once per sending.
  `create table if not exists messages(id bigserial primary key, topic text not null, body jsonb not null default '{}'::jsonb, at timestamptz not null default now(),
    about text not null default '', sender text not null default '', priority integer not null default 50)`,
  'create index if not exists messages_at on messages(at)',
  'create index if not exists messages_topic on messages(topic, id)',
  // The queues: one per recipient (an agent, a job, the administrators); a task is one piece of work in a queue.
  `create table if not exists work_tasks(id uuid primary key default gen_random_uuid(), kind text not null, pool text not null, target text not null default '',
    priority integer not null default 50, status text not null default 'queued' check (status in ('queued','running','done','failed','returned','cancelled')),
    payload jsonb not null default '{}'::jsonb, parent_id uuid references work_tasks(id) on delete set null, requested_by text not null default 'trigger',
    attempts integer not null default 0, worker text, lease_until timestamptz, result jsonb, comments jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now(), started_at timestamptz, finished_at timestamptz, messages jsonb not null default '[]'::jsonb)`,
  `create unique index if not exists work_tasks_waiting_pool on work_tasks(pool, kind, target) where status = 'queued'`,
  `create index if not exists work_tasks_next on work_tasks(pool, priority desc, created_at) where status = 'queued'`,
  `create index if not exists work_tasks_running on work_tasks(kind, target) where status = 'running'`,
  'create index if not exists work_tasks_target on work_tasks(target, created_at desc)',
  'create index if not exists work_tasks_pool_started on work_tasks(pool, started_at desc)',
  'create index if not exists work_tasks_messages on work_tasks using gin (messages jsonb_path_ops)',
 ]},
 // Keys: how a user proves who it is. Only a key's hash is kept; it is not an object and no class reads it.
 {version:2,name:'keys',statements:[
  `create table if not exists platform_keys(hash text primary key, user_id text not null, note text not null default '', made_at timestamptz not null default now(), last_used_at timestamptz, revoked_at timestamptz)`,
  'create index if not exists platform_keys_user on platform_keys(user_id)',
 ]},
 {version:3,name:'how much each model is used',statements:[
  `create table if not exists platform_usage(day date not null, resource text not null, purpose text not null, by text not null default '', calls integer not null default 0, tokens_in bigint not null default 0, tokens_out bigint not null default 0, primary key (day, resource, purpose, by))`,
 ]},
 // What is kept beside the objects so they can be found: who points to whom (every ref field, every object of class
 // "link"), and the words of the fields marked searchable. The database keeps both itself, on every write of an
 // object whatever wrote it (a change, an undo, a restore), so they cannot fall behind.
 {version:4,name:'relations and words, kept by the database on every write',statements:[
  `create table if not exists object_links(by_kind text not null, by_id text not null, from_kind text not null, from_id text not null, rel text not null, to_kind text not null, to_id text not null,
    primary key (by_kind, by_id, from_kind, from_id, rel, to_kind, to_id))`,
  'create index if not exists object_links_from on object_links(from_kind, from_id)',
  'create index if not exists object_links_to on object_links(to_kind, to_id)',
  'create table if not exists object_search(kind text not null, id text not null, tsv tsvector not null, primary key (kind, id))',
  'create index if not exists object_search_tsv on object_search using gin(tsv)',
  `create table if not exists object_vectors(kind text not null, id text not null, vec real[] not null, model text not null default '', of text not null default '', at timestamptz not null default now(), primary key (kind, id))`,
  `create or replace function adp_index() returns trigger language plpgsql as $f$
declare f jsonb; fs jsonb; txt text := ''; v jsonb; a text; b text;
begin
 if tg_op <> 'INSERT' then delete from object_links where by_kind=old.kind and by_id=old.id; delete from object_search where kind=old.kind and id=old.id; end if;
 if tg_op = 'DELETE' then delete from object_vectors where kind=old.kind and id=old.id; return old; end if;
 if new.kind = 'link' then
  a := new.data->>'from'; b := new.data->>'to';
  if position(':' in coalesce(a,'')) > 1 and position(':' in coalesce(b,'')) > 1 then
   insert into object_links values (new.kind, new.id, split_part(a,':',1), substr(a, position(':' in a)+1), coalesce(nullif(new.data->>'rel',''),'related'), split_part(b,':',1), substr(b, position(':' in b)+1)) on conflict do nothing;
  end if;
 end if;
 with recursive up(name, fields, parent, n) as (select k.name, k.fields, k.parent, 0 from object_kinds k where k.name=new.kind
   union all select k.name, k.fields, k.parent, up.n+1 from object_kinds k join up on k.name=up.parent where up.n < 8)
  select jsonb_agg(e) into fs from up, jsonb_array_elements(up.fields) e;
 if fs is null then return new; end if;
 for f in select * from jsonb_array_elements(fs) loop
  v := new.data->(f->>'key');
  if v is null or jsonb_typeof(v)='null' then continue; end if;
  if f->>'type'='ref' and jsonb_typeof(v)='string' and (v#>>'{}') <> '' then insert into object_links values (new.kind, new.id, new.kind, new.id, f->>'key', f->>'ref', v#>>'{}') on conflict do nothing; end if;
  if coalesce((f->>'searchable')::boolean, false) then txt := txt||' '||(case when jsonb_typeof(v)='string' then v#>>'{}' else v::text end); end if;
 end loop;
 if txt <> '' then insert into object_search(kind, id, tsv) values (new.kind, new.id, to_tsvector('simple', new.id||' '||txt)); end if;
 return new;
end $f$`,
  'drop trigger if exists objects_index on objects',
  'create trigger objects_index after insert or update or delete on objects for each row execute function adp_index()',
  // What was written before this step is read once.
  'update objects set data = data',
 ]},
 {version:5,name:'when each feed last ran',statements:[
  `create table if not exists feed_runs(feed text primary key, at timestamptz not null default now(), ok boolean not null default true, failures integer not null default 0, result jsonb not null default '{}'::jsonb)`,
 ]},
 {version:6,name:'sealed keys of users\' own accounts',statements:[
  `create table if not exists secrets(id text primary key, sealed text not null, at timestamptz not null default now())`,
 ]},
];
export async function migratePlatform(db:Db):Promise<{applied:number[];version:number}>{
 await db.query('create table if not exists platform_schema(version integer primary key, name text not null, applied_at timestamptz not null default now())');
 const applied:number[]=[];
 for(const s of STEPS){
  if((await db.query('select 1 from platform_schema where version=$1',[s.version])).rows.length)continue;
  await db.tx(async q=>{
   await q.query('select pg_advisory_xact_lock(727274)');
   if((await q.query('select 1 from platform_schema where version=$1',[s.version])).rows.length)return;
   for(const sql of s.statements)await q.query(sql);
   await q.query('insert into platform_schema(version,name) values ($1,$2)',[s.version,s.name]);applied.push(s.version);});
 }
 return {applied,version:STEPS[STEPS.length-1].version};
}
