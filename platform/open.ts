import type {Db,Queryable,Row} from './db';import {migratePlatform} from './schema';
// Opening a database for the platform when it runs on its own: PostgreSQL by its address, or Postgres in memory
// (for trying it out and for tests). An application that brings its own database gives the platform that one instead.
// numeric and bigint come back as numbers on both.
const NUMERIC=1700,INT8=20;const toNumber=(v:string)=>Number(v);
export async function openDb(o:{url?:string;memory?:boolean;dir?:string}={}):Promise<Db>{
 const url=o.memory?undefined:o.url??process.env.PLATFORM_DB_URL;let db:Db;
 if(url){
  const {default:pg}=await import('pg');const builtin=pg.types;
  const types={getTypeParser:((oid:number,format?:'text'|'binary')=>oid===NUMERIC||oid===INT8?toNumber:builtin.getTypeParser(oid,format as 'text')) as never};
  const pool=new pg.Pool({connectionString:url,max:Number(process.env.PLATFORM_DB_POOL)||10,idleTimeoutMillis:30_000,types});
  db={kind:'postgres',query:async<T=Row>(sql:string,params?:unknown[])=>({rows:(await pool.query(sql,params as never[])).rows as T[]}),
   tx:async<T>(fn:(q:Queryable)=>Promise<T>)=>{const c=await pool.connect();
    try{await c.query('begin');const r=await fn({query:async<U=Row>(sql:string,params?:unknown[])=>({rows:(await c.query(sql,params as never[])).rows as U[]})});await c.query('commit');return r;}
    catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}},
   close:()=>pool.end()};
 }else{
  const {PGlite}=await import('@electric-sql/pglite');const options={parsers:{[NUMERIC]:toNumber,[INT8]:toNumber}};
  const lite=o.dir?await PGlite.create(o.dir,options):await PGlite.create(options);
  db={kind:'pglite',query:async<T=Row>(sql:string,params?:unknown[])=>({rows:(await lite.query(sql,params as never[])).rows as T[]}),
   tx:<T>(fn:(q:Queryable)=>Promise<T>)=>lite.transaction(t=>fn({query:async<U=Row>(sql:string,params?:unknown[])=>({rows:(await t.query(sql,params as never[])).rows as U[]})})) as Promise<T>,
   close:()=>lite.close()};
 }
 await migratePlatform(db);return db;
}
