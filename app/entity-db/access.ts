import type {Queryable} from './client';
import {PUBLIC,isTenant} from './scope';
// Access to data, to the data point (framework: every project of the Autonomous Data Platform).
//
// Modelled on how operating systems guard files, one level finer: the guarded unit is not a file but each data point
// (a member, one value of a measure, a relation, one attribute value, a dataset, a file).
//  - Unix gives every file an owner, a group and read/write bits for owner, group and everyone; access control lists
//    add named users and groups; a folder's default list is inherited by what is created in it.
//  - Windows (NTFS) stores each distinct security descriptor (owner + list of who may do what) once and gives every
//    file only the descriptor's number, so millions of files cost a few thousand descriptors.
// Here: an access descriptor {owner, read, write} is stored once (table acls) and a data point holds its number (column
// acl). No number means public: everyone reads, only the platform writes — the open data, which is almost all rows,
// so the column costs nothing there.
//
// Principals: users (u_…), groups (g_…: a team, an organization), tenants (t_…: a customer, itself a group of users),
// "public" (everyone, Unix's "other") and "platform" (the system's own writers).
// Rules:
//  - The owner always reads and writes and alone changes the descriptor (chmod/chown belong to the owner).
//  - Whoever may write may read.
//  - Created data inherits the descriptor of where it came from (a tenant's upload, its connected Drive folder, a
//    dataset), like a file created in a folder with a default list.
//  - Derived data (an index, a sum, a merge of sources) may be read only by those who may read every input: its readers
//    are the intersection of its inputs' readers, its owner is whoever derived it, and if no one could read all inputs
//    nothing is stored. (The rule "mixed public and private follows the private side" is the case of two inputs.)
export type Principal=string;
export type Access={owner:Principal;read:Principal[];write:Principal[]};
export const PLATFORM='platform';
const PRINCIPAL=/^(public|platform|[ugt]_[a-z0-9]{6,40})$/;
export const isPrincipal=(p:string)=>PRINCIPAL.test(p);

// The descriptor in canonical form: owner in read and write, writers among readers, sorted, no duplicates.
export function normalizeAccess(a:Access):Access{
 const owner=String(a.owner||'');if(!isPrincipal(owner)||owner===PUBLIC)throw Error('An owner must be a user, group, tenant or the platform: '+owner+'.');
 const bad=[...a.read,...a.write].find(p=>!isPrincipal(String(p)));if(bad)throw Error('Unknown principal '+bad+'.');
 if(a.write.includes(PUBLIC))throw Error('Everyone may read public data, never write it.');
 const write=[...new Set([owner,...a.write])].sort();
 const read=a.read.includes(PUBLIC)?[PUBLIC]:[...new Set([owner,...a.read,...write])].sort();
 return {owner,read,write};
}
export const accessKey=(a:Access)=>{const n=normalizeAccess(a);return JSON.stringify([n.owner,n.read,n.write]);};
// The descriptor of public data (no number on the row).
export const PUBLIC_ACCESS:Access={owner:PLATFORM,read:[PUBLIC],write:[PLATFORM]};
export const isPublic=(a:Access|null|undefined)=>!a||a.read.includes(PUBLIC);
// A tenant's private data before sharing: the tenant owns it, reads and writes it.
export function tenantAccess(tenant:string):Access{if(!isTenant(tenant))throw Error('Unknown tenant '+tenant+'.');return {owner:tenant,read:[tenant],write:[tenant]};}

// Who a reader is: the user, its groups and tenants, and everyone.
export type Reader={principals:Principal[]};
export function canRead(a:Access|null|undefined,r:Reader):boolean{return isPublic(a)||a!.read.some(p=>r.principals.includes(p));}
export function canWrite(a:Access|null|undefined,r:Reader):boolean{return a?a.write.some(p=>r.principals.includes(p)):r.principals.includes(PLATFORM);}
export function canChange(a:Access|null|undefined,r:Reader):boolean{return a?r.principals.includes(a.owner):r.principals.includes(PLATFORM);}

// Derived data: readers are those who may read every input (groups expanded to their users through members, so a
// user of tenant T who is also named on another input counts). Public inputs restrict nothing. The one deriving must
// itself read every input.
export function combineAccess(inputs:(Access|null|undefined)[],actor:Principal,members:(group:Principal)=>Principal[]=()=>[]):{access:Access|null}|{error:string}{
 const lists=inputs.filter(a=>!isPublic(a)).map(a=>a!.read);
 if(!lists.length)return {access:null};
 const expand=(l:Principal[])=>new Set(l.flatMap(p=>[p,...members(p)]));
 const sets=lists.map(expand);
 let common=[...sets[0]].filter(p=>sets.every(s=>s.has(p)));
 // A group named on every input stays as itself (its members read every input); users only where no group covers them.
 common=common.filter(p=>p.startsWith('g_')||p.startsWith('t_')||!common.some(g=>(g.startsWith('g_')||g.startsWith('t_'))&&members(g).includes(p)));
 const actorSet=new Set([actor,...lists.flat().filter(g=>members(g).includes(actor))]);
 if(!sets.every(s=>[...actorSet].some(p=>s.has(p))))return {error:actor+' may not read every input, so it may not derive from them'};
 if(!common.length)return {error:'no one may read every input, so nothing derived from them is stored'};
 return {access:normalizeAccess({owner:actor,read:common,write:[actor]})};
}

// ───────────── storage ─────────────
// A descriptor's number (stored once; the same descriptor always has the same number).
export async function accessId(db:Queryable,a:Access|null|undefined):Promise<number|null>{
 if(isPublic(a))return null;
 const n=normalizeAccess(a!),key=accessKey(n);
 const r=(await db.query<{id:number}>(`insert into acls(key, owner, read, write) values ($1::text,$2::text,$3::text[],$4::text[])
   on conflict (key) do update set key=excluded.key returning id`,[key,n.owner,n.read,n.write])).rows[0];
 return Number(r.id);
}
export async function accessOf(db:Queryable,id:number|null|undefined):Promise<Access|null>{
 if(id==null)return null;
 const r=(await db.query<{owner:string;read:string[];write:string[]}>('select owner, read, write from acls where id=$1::int',[id])).rows[0];
 return r?{owner:r.owner,read:r.read,write:r.write}:null;
}
// A user's principals: itself, its groups and tenants (memberships), everyone.
export async function readerOf(db:Queryable,user:Principal):Promise<Reader>{
 const groups=(await db.query<{grp:string}>(`with recursive g(p) as (select $1::text union select m.grp from memberships m join g on m.member=g.p) select p grp from g`,[user])).rows.map(r=>r.grp);
 return {principals:[...new Set([user,...groups,PUBLIC])]};
}
// The descriptor numbers a reader may read (a reader's queries filter rows with "acl is null or acl = any(…)").
export async function readableIds(db:Queryable,r:Reader):Promise<number[]>{
 return (await db.query<{id:number}>(`select id from acls where read && $1::text[] or owner = any($1::text[])`,[r.principals])).rows.map(x=>Number(x.id));
}
export async function writableIds(db:Queryable,r:Reader):Promise<number[]>{
 return (await db.query<{id:number}>(`select id from acls where write && $1::text[]`,[r.principals])).rows.map(x=>Number(x.id));
}
