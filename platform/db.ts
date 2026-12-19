// The database as the platform sees it: one small interface. An application gives the platform a database that
// answers it (PostgreSQL in production, Postgres in WASM in tests); the platform never opens one itself.
export type Row=Record<string,unknown>;
export interface Queryable{query<T=Row>(sql:string,params?:unknown[]):Promise<{rows:T[]}>}
export interface Db extends Queryable{
 kind:'postgres'|'pglite';
 tx<T>(fn:(q:Queryable)=>Promise<T>):Promise<T>;
 close():Promise<void>;
}
