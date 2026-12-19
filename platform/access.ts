import {createHash,randomBytes} from 'node:crypto';
import type {Db,Row} from './db';import {callerFor,LAYERS,type Caller,type Layer} from './layers';
// Who is calling. A user (an object of class "user") proves who it is with a key; from its role comes what it may
// do — the same thing the platform asks of an agent or a job: the layers it writes and the layers it reads.
//   admin: every layer (as the manager).   a layer's name: that layer.   member: from outside — it calls the methods
//   open to it and gets the objects it may read (each object says who may read and write it).
// Only a key's hash is stored, and it is shown once, when it is made.
const hashOf=(key:string)=>createHash('sha256').update(key).digest('hex');
const SYSTEM:Caller={...callerFor('work','platform'),by:'platform'};
export function callerOfUser(u:{id:string;role:string}):Caller{
 if(u.role==='admin')return callerFor('work','user:'+u.id);
 if(LAYERS.includes(u.role as Layer)&&u.role!=='work')return callerFor(u.role as Layer,'user:'+u.id);
 return {writes:[],sees:['io_out'],by:'user:'+u.id,user:u.id};
}
export async function addUser(db:Db,by:Caller,u:{id:string;name:string;role:string}):Promise<Row>{
 if(u.role!=='admin'&&u.role!=='member'&&!(LAYERS.includes(u.role as Layer)&&u.role!=='work'))throw new Error('role is admin, member, or the layer the user works in (io_in, data, refine, io_out, audit).');
 const {create}=await import('./objects');return await create(db,by,{class:'user',id:u.id,data:{name:u.name,role:u.role,status:'active'},reason:'user added'}) as Row;
}
// A new key for a user: returned once, never stored.
export async function issueKey(db:Db,by:Caller,userId:string,note=''):Promise<string>{
 if(!by.writes.includes('work'))throw new Error('Only the manager (an admin) gives out keys.');
 const {get}=await import('./objects');const u=await get(db,by,{class:'user',id:userId}).catch(()=>null);if(!u)throw new Error('No user "'+userId+'".');
 const key='adp_'+randomBytes(32).toString('base64url');
 await db.query('insert into platform_keys(hash,user_id,note) values ($1,$2,$3)',[hashOf(key),userId,note.slice(0,200)]);return key;
}
export async function revokeKeys(db:Db,by:Caller,userId:string):Promise<number>{
 if(!by.writes.includes('work'))throw new Error('Only the manager (an admin) takes keys back.');
 return (await db.query('update platform_keys set revoked_at=now() where user_id=$1 and revoked_at is null returning 1',[userId])).rows.length;
}
// The caller a key stands for; null when the key is unknown, taken back, or its user is gone or suspended.
export async function callerOfKey(db:Db,key:string):Promise<Caller|null>{
 if(typeof key!=='string'||!key.startsWith('adp_')||key.length>200)return null;
 const k=(await db.query<{user_id:string}>('update platform_keys set last_used_at=now() where hash=$1 and revoked_at is null returning user_id',[hashOf(key)])).rows[0];if(!k)return null;
 const u=(await db.query<{id:string;data:{role?:string;status?:string}}>(`select id, data from objects where kind='user' and id=$1`,[k.user_id])).rows[0];
 if(!u||u.data.status==='suspended')return null;return callerOfUser({id:u.id,role:String(u.data.role||'member')});
}
// A platform with no user yet gets its first administrator, and that administrator's key (shown this once).
export async function firstAdmin(db:Db):Promise<string|null>{
 if((await db.query(`select 1 from objects where kind='user' limit 1`)).rows.length)return null;
 await addUser(db,SYSTEM,{id:'admin',name:'The first administrator',role:'admin'});return issueKey(db,SYSTEM,'admin','made at first start');
}
