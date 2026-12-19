import type {Db,Row} from './db';import type {Caller} from './layers';
// A user's own account at a source. Some sources hold what belongs to a user — their shop, their drive, their books —
// and are asked with that user's key, not the platform's. A connection says whose account it is; the key is kept
// sealed (AES-256-GCM under PLATFORM_SECRET_KEY, which is only where the platform is started), is handed to nothing
// but the door, and is never given back: not to its owner, not to an administrator, not to a program or an agent.
// What is asked through a connection belongs to its user: the rows are theirs alone to read (sources.ts, feeds.ts).
const NAME=/^[a-z][a-z0-9_]{1,40}$/,SETTING=/^[A-Za-z0-9]([A-Za-z0-9-]|\.(?!\.)){0,120}$/;
async function master():Promise<Buffer>{
 const k=process.env.PLATFORM_SECRET_KEY||'';if(k.length<24)throw new Error('The platform keeps no keys of users until PLATFORM_SECRET_KEY (24 characters or more) is set where it is started.');
 const {createHash}=await import('node:crypto');return createHash('sha256').update('adp-connections:'+k).digest();
}
async function seal(text:string):Promise<string>{const {createCipheriv,randomBytes}=await import('node:crypto');const iv=randomBytes(12);const c=createCipheriv('aes-256-gcm',await master(),iv);
 const body=Buffer.concat([c.update(text,'utf8'),c.final()]);return [iv,c.getAuthTag(),body].map(b=>b.toString('base64')).join('.');}
async function unseal(sealed:string):Promise<string>{const {createDecipheriv}=await import('node:crypto');const [iv,tag,body]=sealed.split('.').map(x=>Buffer.from(x,'base64'));
 const d=createDecipheriv('aes-256-gcm',await master(),iv);d.setAuthTag(tag);
 try{return Buffer.concat([d.update(body),d.final()]).toString('utf8');}catch{throw new Error('A stored key cannot be opened: PLATFORM_SECRET_KEY is not the one it was sealed under.');}}
// Only this file writes connections: the object says whose account, and that a key is kept.
const inside=new WeakSet<Caller>();
export function checkConnection(c:Caller):void{if(!inside.has(c))throw new Error('A connection is made by its user: connection.connect({source, secret}); and ended with connection.disconnect({id}).');}
const personOf=(c:Caller):string=>c.user||(c.by.startsWith('user:')?c.by.slice(5):'');
async function writer(by:string):Promise<Caller>{const c=(await import('./layers')).callerFor('io_in',by);inside.add(c);return c;}
const shown=(r:Row):Row=>({id:r.id,source:r.source,user:r.user,settings:r.settings||{},status:r.status,connected_at:r.connected_at,note:r.note});
export async function connect(db:Db,c:Caller,a:{source?:unknown;secret?:unknown;settings?:unknown;user?:unknown;note?:unknown}):Promise<Row>{
 const o=await import('./objects');const me=personOf(c);if(!me)throw new Error('Only a person connects an account: a program or an agent does not hold a user\'s key.');
 const admin=c.writes.includes('work');const user=a.user!==undefined&&a.user!==null&&String(a.user)!==me?String(a.user):me;
 if(user!==me&&!admin)throw new Error('You connect your own account; only an administrator connects one for another user.');
 const w=await writer(c.by);const s=await o.get(db,w,{class:'source',id:String(a.source||'')}).catch(()=>null) as Row|null;
 if(!s)throw new Error('No source "'+String(a.source||'')+'". source.list({}) shows the sources here.');
 if(s.per_user!==true)throw new Error('The source "'+s.id+'" is not asked with a user\'s own account.');
 const secret=String(a.secret??'');if(secret.length<8||secret.length>8000)throw new Error('secret is the key or token the source gave you for your account.');
 const settings=(a.settings&&typeof a.settings==='object'&&!Array.isArray(a.settings)?a.settings:{}) as Row;
 for(const [k,v] of Object.entries(settings))if(!NAME.test(k)||!SETTING.test(String(v)))throw new Error('settings are plain names of your account, for example {"shop": "my-shop"}: letters, digits, "-" and ".".');
 for(const need of [...String(s.base).matchAll(/\{([a-z][a-z0-9_]*)\}/g)].map(m=>m[1]))if(settings[need]===undefined)throw new Error('The source "'+s.id+'" needs {settings: {"'+need+'": "…"}}: its address is '+s.base+'.');
 const id=s.id+'.'+user;const sealed=await seal(secret);
 const data={source:s.id,user,settings,status:'on',connected_at:new Date().toISOString(),...(a.note?{note:String(a.note).slice(0,300)}:{})};
 const cur=await o.get(db,w,{class:'connection',id}).catch(()=>null);
 if(cur)await o.update(db,w,{class:'connection',id,data,reason:'connected again'});else await o.create(db,w,{class:'connection',id,data,reason:'account connected',readers:[user],writers:[user]});
 await db.query('insert into secrets(id,sealed) values ($1,$2) on conflict (id) do update set sealed=excluded.sealed, at=now()',['connection:'+id,sealed]);
 // the classes here that are filled from this source get a feed for this account
 const feeds=(await (await import('./packs')).feedsOfAccounts(db,(await import('./layers')).callerFor('data',c.by),{connection:id})).feeds;
 return {connected:shown({id,...data}),...(feeds.length?{feeds}:{}),note:'The key is kept sealed and is not shown again. What is asked through this connection is '+user+'\'s alone to read.'};
}
async function mineOrThrow(db:Db,c:Caller,id:string):Promise<{w:Caller;row:Row}>{
 const o=await import('./objects');const w=await writer(c.by);const row=await o.get(db,w,{class:'connection',id}).catch(()=>null) as Row|null;const me=personOf(c);
 if(!row||(c.user&&row.user!==me))throw new Error('No connection "'+id+'" of yours.');
 return {w,row};
}
export async function disconnect(db:Db,c:Caller,a:{id?:unknown}):Promise<Row>{
 const o=await import('./objects');const {w,row}=await mineOrThrow(db,c,String(a.id||''));
 if(row.user!==personOf(c)&&!c.writes.includes('work'))throw new Error('A connection is ended by its user or an administrator.');
 await db.query('delete from secrets where id=$1',['connection:'+row.id]);
 await o.update(db,w,{class:'connection',id:String(row.id),data:{status:'off'},reason:'account disconnected'});
 return {disconnected:row.id,note:'The key is gone. What was already taken in stays, and stays '+row.user+'\'s alone to read.'};
}
// A person's own connections (a member sees no layer of the platform, but sees these); an administrator sees all.
export async function mine(db:Db,c:Caller):Promise<Row>{
 const me=personOf(c);const all=c.writes.includes('work');
 const rows=(await db.query<{id:string;data:Row}>(`select id, data from objects where kind='connection' order by id limit 1000`)).rows.map(r=>({id:r.id,...r.data} as Row)).filter(r=>all||r.user===me);
 // and the sources an account can be connected at, with the settings each address needs
 const offered=(await db.query<{id:string;data:Row}>(`select id, data from objects where kind='source' and data->>'per_user'='true' and coalesce(data->>'status','trial')<>'off' order by id limit 500`)).rows
  .map(r=>({id:r.id,title:r.data.title||r.id,needs:[...String(r.data.base||'').matchAll(/\{([a-z][a-z0-9_]*)\}/g)].map(m=>m[1]),note:r.data.note||''}));
 return {total:rows.length,rows:rows.map(shown),offered};
}
// For the door only: the key of a connection, whose it is, and its settings.
export async function keyOf(db:Db,c:Caller,sourceId:string,id:string):Promise<{secret:string;user:string;settings:Row}>{
 const {row}=await mineOrThrow(db,c,id);
 if(row.source!==sourceId)throw new Error('The connection "'+id+'" is to the source "'+row.source+'", not "'+sourceId+'".');
 if(row.status!=='on')throw new Error('The connection "'+id+'" is ended: its user connects again with connection.connect({source, secret}).');
 const s=(await db.query<{sealed:string}>('select sealed from secrets where id=$1',['connection:'+id])).rows[0];if(!s)throw new Error('The connection "'+id+'" has no key: its user connects again.');
 return {secret:await unseal(s.sealed),user:String(row.user),settings:(row.settings||{}) as Row};
}
