import type {EntityDb} from '@/app/entity-db/client';
// The framework's system classes: what every project has, fixed by the framework and the same everywhere. A project's
// curator designs only its own domain classes. Each system class names where its records live (its own table, whose
// columns the database enforces) and the fields every record has; the catalog row (entity_types, kind "system") makes
// the layer describe itself, and the storage check reports a table that no longer matches its class.
export type SysField={key:string;type:'text'|'number'|'date'|'json'|'list'|'flag'|'id'|'url';level:'required'|'expected'|'optional';means:string;column?:string};
export type SysClass={label:string;group:'structure'|'sources'|'production'|'audit'|'presentation'|'usage';means:string;storage:{engine:'postgres'|'files'|'sqlite';table:string};fields:SysField[]};
const f=(key:string,type:SysField['type'],level:SysField['level'],means:string,column?:string):SysField=>({key,type,level,means,...(column?{column}:{})});

export const SYSTEM_CLASSES:Record<string,SysClass>={
 // The structure of the data itself.
 class:{label:'Class',group:'structure',means:'A kind of thing the layer stores; its template is the schema of its members.',storage:{engine:'postgres',table:'entity_types'},fields:[
  f('type','id','required','The class key.'),f('label','text','required','Its name.'),f('description','text','expected','What its members are.'),
  f('schema','json','required','Its template: parent, fields (attributes and measures) with meanings and match rules.'),f('template','json','optional','Its page layout.'),f('updated_at','date','required','Last change.')]},
 field:{label:'Field',group:'structure',means:'One allowed field of a class (its own or inherited), as the database enforces it.',storage:{engine:'postgres',table:'class_fields'},fields:[
  f('type','id','required','The class.'),f('key','id','required','The field.'),f('kind','text','required','attribute or metric.')]},
 measure:{label:'Measure',group:'structure',means:'The definition of a measured quantity: unit, direction, method; versioned.',storage:{engine:'postgres',table:'metrics'},fields:[
  f('key','id','required','The measure key.'),f('version','number','required','Definition version.'),f('label','text','required','Its name.'),f('unit','text','expected','Its unit.'),
  f('description','text','expected','What it measures.'),f('methodology','text','optional','How it is computed.'),f('kind','text','required','observed or derived.')]},
 mapping:{label:'Field mapping',group:'structure',means:'A fixed alignment decision: a source column to a class field.',storage:{engine:'postgres',table:'field_mappings'},fields:[
  f('source','id','required','The source (and shape).'),f('type','id','required','The class.'),f('column_name','text','required','The source column.'),
  f('field','text','required','The template field, or empty when it maps to none.'),f('decided_by','text','required','template, program, model or curator.')]},
 // Where data comes from.
 source:{label:'Source',group:'sources',means:'An outside source: how to reach it, what it holds, whether it works.',storage:{engine:'postgres',table:'source_profiles'},fields:[
  f('url','url','required','Its address.'),f('host','text','required','Its site.'),f('name','text','expected','Its name.'),f('access','text','required','api, download, page…'),
  f('method','json','required','How to fetch it.'),f('native_fields','json','expected','Its own fields with meanings and units.'),f('terms','text','expected','Its terms of use.'),
  f('status','text','required','pending, verified, failed, changed.'),f('verified_at','date','expected','When it last worked.')]},
 dataset:{label:'Dataset',group:'sources',means:'One batch of rows fetched from a source, with its provenance.',storage:{engine:'postgres',table:'datasets'},fields:[
  f('id','id','required','The dataset id.'),f('title','text','required','What it is.'),f('source','text','required','Where it came from.'),f('columns','json','required','Its columns.'),
  f('row_count','number','required','Rows.'),f('bytes','number','required','Size.'),f('storage_key','text','required','Where the rows are kept (files).'),f('created_at','date','required','When fetched.'),f('expires_at','date','expected','When the rows are dropped (fingerprint kept).')]},
 file:{label:'File',group:'sources',means:'A stored file: a download, a document, media; the record is the address of its body.',storage:{engine:'postgres',table:'files'},fields:[
  f('key','id','required','Its storage key.'),f('name','text','required','Its file name.'),f('mime','text','required','Its type.'),f('bytes','number','required','Its size.'),
  f('sha256','text','expected','Its checksum.'),f('source_url','url','expected','Where it came from.'),f('created_at','date','required','When stored.'),f('kept_until','date','optional','When it may be dropped.')]},
 // How data is produced.
 recipe:{label:'Recipe',group:'production',means:'A fixed series of tool calls that fills or refreshes data, on a schedule.',storage:{engine:'postgres',table:'recipes'},fields:[
  f('id','id','required','The recipe id.'),f('type','id','required','The class it fills.'),f('name','text','required','Its name.'),f('steps','json','required','Its tool calls.'),
  f('schedule','text','required','How often it runs.'),f('status','text','required','active, paused, failed.'),f('last_run_at','date','expected','Last run.'),f('last_result','json','expected','Last result.')]},
 run:{label:'Run',group:'production',means:'One agent run: who, what task, its calls, cost and outcome.',storage:{engine:'postgres',table:'team_runs'},fields:[
  f('id','id','required','The run id.'),f('role','text','required','The agent role.'),f('task','text','required','What it was asked.'),f('status','text','required','Outcome.'),
  f('summary','text','expected','What it did.'),f('calls','json','expected','Its tool calls.'),f('cost_usd','number','expected','What it cost.'),f('started_at','date','required','Start.'),f('finished_at','date','expected','End.')]},
 task:{label:'Task',group:'production',means:'A unit of work in the queue for an agent pool.',storage:{engine:'postgres',table:'work_tasks'},fields:[
  f('id','id','required','The task id.'),f('kind','text','required','What kind of work.'),f('pool','text','required','Which pool does it.'),f('target','text','required','What it is about.'),
  f('priority','number','required','Order.'),f('status','text','required','open, leased, done, failed.'),f('payload','json','expected','Its brief.'),f('result','json','expected','Its result.')]},
 method:{label:'Analysis method',group:'production',means:'An analysis of the Refinery: which tool, on which inputs, with which parameters, producing which classes and fields; its results are data whose provenance is this method.',storage:{engine:'postgres',table:'analysis_methods'},fields:[
  f('id','id','required','The method id.'),f('name','text','required','Its name.'),f('tool','text','required','The analysis tool (built-in or third-party).'),f('inputs','json','required','The classes and fields it reads.'),
  f('params','json','expected','Its parameters.'),f('outputs','json','required','The classes and fields it writes.'),f('version','number','required','Definition version.'),f('schedule','text','expected','When it reruns.'),f('status','text','required','draft, active, paused.')]},
 // Checks and findings.
 check:{label:'Check',group:'audit',means:'A standing rule the Auditor runs over classes or pages.',storage:{engine:'postgres',table:'checks'},fields:[
  f('id','id','required','The check id.'),f('object','text','required','class or page.'),f('title','text','required','What it checks.'),f('sql','text','required','How.'),
  f('status','text','required','active, trial, paused.'),f('last_run','date','expected','Last run.'),f('last_count','number','expected','Failures found.')]},
 issue:{label:'Issue',group:'audit',means:'A problem found, with its owner and resolution.',storage:{engine:'postgres',table:'issues'},fields:[
  f('id','id','required','The issue id.'),f('source','text','required','Who found it.'),f('severity','text','required','How bad.'),f('title','text','required','What.'),
  f('status','text','required','open or resolved.'),f('resolution','text','expected','How it was resolved.')]},
 // What readers see.
 page:{label:'Page',group:'presentation',means:'A page readers open (or an API answer): its page class and its fixed query.',storage:{engine:'postgres',table:'rankings'},fields:[
  f('slug','id','required','Its address.'),f('title','text','required','Its title.'),f('scope','json','required','Its fixed query (class and conditions).'),
  f('criteria','list','expected','Its ordering measures.'),f('status','text','required','draft, published, retired.')]},
 api:{label:'Data API',group:'presentation',means:'A named, versioned query with parameters (framework or project); pages and outside programs call it.',storage:{engine:'postgres',table:'presentation_defs'},fields:[
  f('kind','text','required','api.'),f('name','id','required','Its name (its address).'),f('def','json','required','Its parameters, query template, public or internal, cache time.'),f('status','text','required','published or retired.')]},
 page_class:{label:'Page class',group:'presentation',means:'A page template whose parts name the APIs that fill them.',storage:{engine:'postgres',table:'presentation_defs'},fields:[
  f('kind','text','required','page_class.'),f('name','id','required','Its name.'),f('def','json','required','Its address pattern, outputs and parts.'),f('status','text','required','published or retired.')]},
 translation:{label:'Translation',group:'presentation',means:'A text in a reader language.',storage:{engine:'postgres',table:'translations'},fields:[
  f('lang','id','required','Language.'),f('hash','id','required','Source text hash.'),f('source','text','required','The text.'),f('text','text','expected','Its translation.'),f('status','text','required','pending or done.')]},
 // Who uses it.
 question:{label:'Question',group:'usage',means:'What a reader searched for or asked, and whether it was answered.',storage:{engine:'postgres',table:'search_log'},fields:[
  f('query','text','required','What was asked.'),f('locale','text','expected','Reader language.'),f('results','number','required','How many results.'),f('handled','flag','required','Whether it was handled.'),f('at','date','required','When.')]},
 report:{label:'Reader report',group:'usage',means:'A reader\'s report of a problem on a page.',storage:{engine:'postgres',table:'reader_reports'},fields:[
  f('path','text','required','The page.'),f('kind','text','required','What kind of problem.'),f('text','text','required','What the reader wrote.'),f('status','text','required','open or handled.')]},
 user:{label:'User',group:'usage',means:'A signed-in person; history and settings belong to them.',storage:{engine:'sqlite',table:'users'},fields:[
  f('id','id','required','The user id.'),f('email','text','required','Sign-in address (private).'),f('created_at','date','required','When joined.')]},
};

// Writes the system classes into the catalog and reports storage that no longer matches its class.
export async function syncSystemClasses(db:EntityDb):Promise<{classes:number;problems:string[]}>{
 const problems:string[]=[];
 for(const [type,c] of Object.entries(SYSTEM_CLASSES)){
  await db.query(`insert into entity_types(type,label,plural,description,schema,updated_by) values ($1,$2,$3,$4,$5::jsonb,'framework')
    on conflict (type) do update set schema = case when entity_types.schema->>'kind' in ('class','interface') then entity_types.schema else excluded.schema end, updated_by='framework', updated_at=now()`,
   ['sys_'+type,c.label,c.label+'s',c.means,JSON.stringify({kind:'system',framework:true,group:c.group,storage:c.storage,attributes:c.fields.map(x=>({...x,kind:'attribute'}))})]);
  if(c.storage.engine!=='postgres')continue;
  const cols=new Set((await db.query<{c:string}>(`select column_name c from information_schema.columns where table_schema='public' and table_name=$1`,[c.storage.table])).rows.map(r=>r.c));
  if(!cols.size){problems.push(type+': table '+c.storage.table+' is missing');continue;}
  for(const x of c.fields)if(x.level==='required'&&!cols.has(x.column||x.key))problems.push(type+': '+c.storage.table+' has no column '+(x.column||x.key));
 }
 return {classes:Object.keys(SYSTEM_CLASSES).length,problems};
}

// Records written by the framework's own tools (best effort: a record never blocks the work).
export async function recordDataset(d:{id:string;title:string;source:string;columns:string[];rowCount:number;bytes:number;storageKey:string;ttlMs:number}):Promise<void>{
 try{const {entityDb}=await import('@/app/entity-db/client');const db=await entityDb();
  await db.query(`insert into datasets(id,title,source,columns,row_count,bytes,storage_key,expires_at) values ($1,$2,$3,$4::jsonb,$5,$6,$7,now() + make_interval(secs => $8::double precision)) on conflict (id) do nothing`,
   [d.id,d.title,d.source,JSON.stringify(d.columns),d.rowCount,d.bytes,d.storageKey,d.ttlMs/1000]);}catch{}
}
export async function recordFile(x:{key:string;name:string;mime:string;bytes:number;sha256?:string;sourceUrl?:string}):Promise<void>{
 try{const {entityDb}=await import('@/app/entity-db/client');const db=await entityDb();
  await db.query(`insert into files(key,name,mime,bytes,sha256,source_url) values ($1,$2,$3,$4,$5,$6) on conflict (key) do nothing`,[x.key,x.name,x.mime,x.bytes,x.sha256||'',x.sourceUrl||'']);}catch{}
}
