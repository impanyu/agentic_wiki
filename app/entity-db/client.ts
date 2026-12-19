import {resolve} from 'node:path';
import {migrate} from './schema';
import {migratePlatform} from '@/platform/schema';
// This application's process names, given to the platform under the platform's own names (read when its queue first loads).
if(process.env.RANKWIKI_INSTANCE)process.env.PLATFORM_INSTANCE??=process.env.RANKWIKI_INSTANCE;if(process.env.RANKWIKI_ROLE)process.env.PLATFORM_ROLE??=process.env.RANKWIKI_ROLE;
import {AsyncLocalStorage} from 'node:async_hooks';
// The entity database client. One small interface over two engines:
// - ENTITY_DB_URL=postgres://… → a node-postgres Pool (production: PostgreSQL 16 + pgvector);
// - otherwise PGlite (Postgres in WASM with pgvector) persisted at ${DATA_DIR}/entity-db, or in memory for tests.
// The same SQL runs on both. numeric and bigint come back as JS numbers on both engines.
export type {Row,Queryable} from '@/platform/db';
import type {Db,Queryable} from '@/platform/db';
export type EntityDb=Db;
const NUMERIC=1700,INT8=20;
// Readers and background work use separate connection pools, so long jobs (alignment, imports, refreshers, collectors)
// can never take every connection while a reader waits for a page. Work started inside background() — and everything
// it starts, however deep — uses the background pool; everything else (requests) the reader pool.
const lane=new AsyncLocalStorage<'background'>();
export function background<T>(fn:()=>T):T{return lane.run('background',fn);}
export const inBackground=()=>lane.getStore()==='background';
// Writes made inside authored() carry its task and author on the connection (app.task, app.by), which the history of
// the stored data records with each change (data_history). Only statements that write are marked.
// Whose work a write is: everything started inside authored() — however deep — writes with its task and author 
// (the database client marks each of its writes with them: client.ts).
export {authored,currentAuthor,type Author} from '@/platform/db';
import {currentAuthor,type Author} from '@/platform/db';
const WRITES=/^\s*(insert|update|delete|merge)\b|^\s*with\b[\s\S]*?\b(insert\s+into|update\s+\S+\s+set|delete\s+from)\b/i;
const MARK='select set_config(\'app.task\',$1::text,$3::boolean), set_config(\'app.by\',$2::text,$3::boolean)';
const mark=(a:Author|null,local:boolean)=>[a?.task||'',a?.by||'',local];
const toNumber=(v:unknown)=>v==null?v:Number(v);

async function postgresDb(url:string):Promise<EntityDb>{
 const pg=await import('pg');
 const Pool=pg.Pool||(pg as unknown as {default:typeof pg}).default.Pool;
 const builtin=pg.types||(pg as unknown as {default:typeof pg}).default.types;
 const types={getTypeParser:((oid:number,format?:'text'|'binary')=>oid===NUMERIC||oid===INT8?toNumber:builtin.getTypeParser(oid,format as 'text')) as never};
 const readers=new Pool({connectionString:url,max:Number(process.env.ENTITY_DB_POOL)||10,idleTimeoutMillis:30_000,types});
 const jobs=new Pool({connectionString:url,max:Number(process.env.ENTITY_DB_BG_POOL)||8,idleTimeoutMillis:30_000,types});
 for(const p of [readers,jobs])p.on('error',e=>console.error('entity-db pool error',e));
 const poolFor=()=>inBackground()?jobs:readers;
 const wrap=(c:{query:(s:string,p:unknown[])=>Promise<{rows:unknown[]}>}):Queryable=>({query:async<T>(s:string,p:unknown[]=[])=>({rows:(await c.query(s,p)).rows as T[]})});
 const retryable=(e:unknown)=>['40P01','40001'].includes(String((e as {code?:string})?.code||''));
 const pause=(n:number)=>new Promise(r=>setTimeout(r,200*(n+1)+Math.random()*300));
 // Single statements outside a transaction retry the same way.
 // A write by an author takes one connection for the mark, the statement and the mark's removal (the connection goes
 // back to the pool unmarked).
 const marked=async<T>(a:Author,s:string,p:unknown[])=>{const c=await poolFor().connect();
  try{await c.query(MARK,mark(a,false));return {rows:(await c.query(s,p)).rows as T[]};}
  finally{await c.query(MARK,mark(null,false)).catch(()=>{});c.release();}};
 const poolQuery=async<T>(s:string,p:unknown[]=[])=>{const a=currentAuthor();const one=a&&WRITES.test(s)?()=>marked<T>(a,s,p):async()=>({rows:(await poolFor().query(s,p)).rows as T[]});
  for(let attempt=0;;attempt++){try{return await one();}catch(e){if(retryable(e)&&attempt<4){await pause(attempt);continue;}throw e;}}};
 return {kind:'postgres',query:poolQuery,
  // A deadlock or serialization failure (concurrent loads touching the same rows) is retried a few times: Postgres
  // aborts one side, and the retry succeeds once the other has committed.
  async tx(fn){
   for(let attempt=0;;attempt++){const c=await poolFor().connect();
    try{await c.query('BEGIN');const a=currentAuthor();if(a)await c.query(MARK,mark(a,true));const out=await fn(wrap(c));await c.query('COMMIT');return out;}
    catch(e){await c.query('ROLLBACK').catch(()=>{});if(retryable(e)&&attempt<4){await pause(attempt);continue;}throw e;}
    finally{c.release();}}},
  close:()=>Promise.all([readers.end(),jobs.end()]).then(()=>{})};
}

async function pgliteDb(dataDir?:string):Promise<EntityDb>{
 const {PGlite}=await import('@electric-sql/pglite');
 const {vector}=await import('@electric-sql/pglite-pgvector');
 const options={extensions:{vector},parsers:{[NUMERIC]:toNumber,[INT8]:toNumber}};
 const db=dataDir?await PGlite.create(dataDir,options):await PGlite.create(options);
 return {kind:'pglite',
  query:async<T>(s:string,p:unknown[]=[])=>{const a=currentAuthor();
   if(a&&WRITES.test(s))return db.transaction(async t=>{await t.query(MARK,mark(a,true));return {rows:(await t.query<T>(s,p)).rows};});
   return {rows:(await db.query<T>(s,p)).rows};},
  tx:fn=>db.transaction(async t=>{const a=currentAuthor();if(a)await t.query(MARK,mark(a,true));return fn({query:async<T>(s:string,p:unknown[]=[])=>({rows:(await t.query<T>(s,p)).rows})});}),
  close:()=>db.close()};
}

export type EntityDbOptions={url?:string;dataDir?:string;memory?:boolean;embedDim?:number;migrate?:boolean};
export const embedDimFromEnv=()=>{const n=Number(process.env.ENTITY_EMBED_DIM||768);if(!Number.isInteger(n)||n<1||n>16000)throw Error('ENTITY_EMBED_DIM must be an integer between 1 and 16000.');return n;};
// Factory: explicit options win over the environment. memory:true gives a throwaway PGlite (tests).
export async function createEntityDb(options:EntityDbOptions={}):Promise<EntityDb>{
 const url=options.memory?'':options.url??process.env.ENTITY_DB_URL??'';
 const db=url?await postgresDb(url):await pgliteDb(options.memory?undefined:options.dataDir||resolve(process.env.DATA_DIR||'./data','entity-db'));
 // This application's own migrations, then the platform's (its tables were made by this application's migrations
 // before the platform had a schema of its own; from here on the platform changes them itself).
 if(options.migrate!==false){await migrate(db,{embedDim:options.embedDim??embedDimFromEnv()});await migratePlatform(db);}
 return db;
}
// Process-wide instance, created and migrated on first use (kept on globalThis to survive dev reloads).
const state=globalThis as typeof globalThis&{entityDb?:Promise<EntityDb>};
export function entityDb():Promise<EntityDb>{
 // With the database, the application is named to the platform (app/application.ts): the platform loads it before it
 // first reads what is installed.
 return state.entityDb??=import('@/platform/application').then(p=>{p.startWith(()=>import('@/app/application'));return createEntityDb();}).catch(e=>{state.entityDb=undefined;throw e;});
}
// For tests and tooling: use this database as the process-wide instance.
export function setEntityDb(db:EntityDb|null){state.entityDb=db?Promise.resolve(db):undefined;}
