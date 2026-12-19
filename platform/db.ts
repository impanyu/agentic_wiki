import {AsyncLocalStorage} from 'node:async_hooks';
// The database as the platform sees it: one small interface. An application gives the platform a database that
// answers it (PostgreSQL in production, Postgres in WASM in tests); the platform never opens one itself.
export type Row=Record<string,unknown>;
export interface Queryable{query<T=Row>(sql:string,params?:unknown[]):Promise<{rows:T[]}>}
export interface Db extends Queryable{
 kind:'postgres'|'pglite';
 tx<T>(fn:(q:Queryable)=>Promise<T>):Promise<T>;
 close():Promise<void>;
}
// Whose work a write is: everything started inside authored() — however deep — is done for its task and by its author.
// The database an application gives the platform marks each write with them, so the history of the stored data
// records who changed what and for which task.
export type Author={task?:string;by?:string};
// One per process, also when the server's bundles load this file more than once.
const author=((globalThis as {__adpAuthor?:AsyncLocalStorage<Author>}).__adpAuthor??=new AsyncLocalStorage<Author>());
export function authored<T>(a:Author,fn:()=>T):T{return author.run({...(author.getStore()||{}),...a},fn);}
export const currentAuthor=():Author|null=>{const a=author.getStore();return a&&(a.task||a.by)?a:null;};
