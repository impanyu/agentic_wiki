import type {Queryable} from './client';
// Precomputed pages. Each ranking and entity page's data is computed once, when its data changes, and stored in
// page_data; a page view reads that one row instead of querying observations. The worker keeps the rows current
// (app/entity-db/snapshot-refresh.ts): a page is rebuilt after its data changes (observations of its type, the entity
// itself, its relations, its ranking definition, type template or metric definitions); a weekly refresh when the
// server is idle covers the rest. A page with no row yet is built on its first view and stored.
export type SnapshotKind='ranking'|'entity';
// The version of a stored page. Raised when what a page holds changes:
//  - its content only (which members are listed, how a text is cleaned): older copies are still served, at once, and
//    rebuilt in the background (stale while revalidating) — readers never wait for the change;
//  - its shape (fields removed or renamed): raise PAGE_SHAPE_MIN too, so copies older than it are rebuilt before
//    they are shown.
export const PAGE_DATA_VERSION=4;
export const PAGE_SHAPE_MIN=2;
export async function readSnapshot<T>(db:Queryable,kind:SnapshotKind,key:string):Promise<T|null>{
 const r=await readStored<T>(db,kind,key);return r&&!r.stale?r.data:null;
}
async function readStored<T>(db:Queryable,kind:SnapshotKind,key:string):Promise<{data:T;stale:boolean}|null>{
 try{const r=await db.query<{data:T;version:number}>('select data, version from page_data where kind = $1::text and key = $2::text',[kind,key]);const d=r.rows[0];
  if(!d||d.data==null)return null;const v=Number(d.version);
  return v===PAGE_DATA_VERSION?{data:d.data,stale:false}:v>=PAGE_SHAPE_MIN?{data:d.data,stale:true}:null;}
 catch{return null;}// before the migration: no snapshots
}
const rebuilding=new Set<string>();
export async function saveSnapshot(db:Queryable,kind:SnapshotKind,key:string,type:string,data:unknown):Promise<void>{
 await db.query(`insert into page_data(kind, key, type, data, built_at, version) values ($1::text, $2::text, $3::text, $4::jsonb, now(), $5::int)
  on conflict (kind, key) do update set type = excluded.type, data = excluded.data, built_at = now(), version = excluded.version`,[kind,key,type||'',JSON.stringify(data),PAGE_DATA_VERSION]);
}
export async function dropSnapshot(db:Queryable,kind:SnapshotKind,key:string):Promise<void>{
 await db.query('delete from page_data where kind = $1::text and key = $2::text',[kind,key]).catch(()=>{});
}
// The stored page, or (none yet, or fresh asked for) built now and stored. typeOf names the page's entity type (what
// makes it stale when that type's data changes).
export async function snapshot<T>(db:Queryable,kind:SnapshotKind,key:string,build:()=>Promise<T|null>,typeOf:(v:T)=>string,fresh=false):Promise<T|null>{
 if(!fresh){const hit=await readStored<T>(db,kind,key);
  if(hit&&!hit.stale)return hit.data;
  // An older copy of the same shape: served now, rebuilt behind it (one rebuild per page at a time).
  if(hit){const id=kind+':'+key;if(!rebuilding.has(id)){rebuilding.add(id);
   void build().then(v=>v?saveSnapshot(db,kind,key,typeOf(v),v):dropSnapshot(db,kind,key)).catch(()=>{}).finally(()=>rebuilding.delete(id));}
   return hit.data;}}
 const v=await build();
 if(v)await saveSnapshot(db,kind,key,typeOf(v),v).catch(e=>console.warn('[snapshot] save failed',kind,key,(e as Error).message));
 else await dropSnapshot(db,kind,key);
 return v;
}
