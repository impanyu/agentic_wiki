import type {Db,Row} from './db';import type {Caller} from './layers';import type {Field} from './classes';
// Finding objects, beyond filtering their fields: by the words in them, by who points to whom, by nearness in
// meaning. A class says what it wants of each field (indexed, searchable, semantic, ref) and the platform does the
// rest with what the database has — an index for a field that is filtered and sorted by, a word index, a table of
// who points to whom kept by the database itself on every write (schema.ts), vectors a job fills when there is a
// model. Nobody who writes a class names an index or a database.
const NAME=/^[a-z][a-z0-9_]{0,62}$/;
const indexName=(kind:string,key:string)=>('ox_'+kind+'_'+key).slice(0,60);
export async function fieldsOf(db:Db,kind:string):Promise<Field[]>{
 return ((await db.query<{fields:Field[]}>('select fields from object_kinds where name=$1',[kind])).rows[0]?.fields)||[];
}
// A class's fields were written: its indexes follow what its fields now ask for, and what is kept beside its
// objects is read again when what is kept changed.
export async function fieldsChanged(db:Db,kind:string,before:Field[],after:Field[]):Promise<void>{
 if(!NAME.test(kind))return;
 const wants=(f:Field)=>!!(f.indexed||f.unique)&&f.type!=='json'&&f.type!=='list';
 for(const f of before)if(wants(f)&&!after.some(a=>a.key===f.key&&wants(a))&&NAME.test(f.key))await db.query(`drop index if exists "${indexName(kind,f.key)}"`);
 for(const f of after)if(wants(f)&&!before.some(b=>b.key===f.key&&wants(b))&&NAME.test(f.key)){
  const expr=f.type==='number'?`((case when jsonb_typeof(data->'${f.key}')='number' then (data->>'${f.key}')::float8 end))`:`((data->>'${f.key}'))`;
  await db.query(`create index if not exists "${indexName(kind,f.key)}" on objects (${expr}) where kind = '${kind}'`);}
 const kept=(fs:Field[])=>fs.filter(f=>f.searchable||f.type==='ref').map(f=>f.key+':'+(f.searchable?'s':'')+(f.ref||'')).sort().join(',');
 if(kept(before)!==kept(after))await db.query('update objects set data = data where kind = $1 or kind in (select name from object_kinds where parent = $1)',[kind]);
}
// The words a person typed, as a query on the word index: every word must be there, the last one may be its start.
export function wordsOf(q:string):string|null{
 const words=String(q).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0,12);
 return words.length?words.map(w=>w+':*').join(' & '):null;
}
export const isSearchable=(fields:Field[]):boolean=>fields.some(f=>f.searchable);

type Edge={class:string;id:string;rel:string;direction:'out'|'in';depth:number;via:string};
// Who an object is related to: what it points to (out), what points to it (in), through ref fields and links, up to a
// few steps away. Only classes the caller's layers reach are followed and returned.
export async function related(db:Db,c:Caller,a:{class?:string;id?:unknown;rel?:unknown;direction?:unknown;depth?:unknown;to?:unknown;limit?:unknown}):Promise<{of:string;rows:Edge[];more?:boolean}>{
 const kind=String(a.class||''),id=String(a.id??'');if(!id)throw new Error('Name the object: {id}.');
 const depth=Math.min(4,Math.max(1,Math.floor(Number(a.depth)||1))),limit=Math.min(500,Math.max(1,Math.floor(Number(a.limit)||100)));
 const dir=a.direction===undefined||a.direction===null?'both':String(a.direction);if(!['out','in','both'].includes(dir))throw new Error('direction is out (what it points to), in (what points to it) or both.');
 const rels=a.rel===undefined||a.rel===null?null:(Array.isArray(a.rel)?a.rel:[a.rel]).map(String);
 const kinds=(await db.query<{name:string;layer:string;layer_field:string|null}>('select name, layer, layer_field from object_kinds')).rows;
 const seen=kinds.filter(k=>k.layer_field||c.sees.includes(k.layer as never)).map(k=>k.name);
 if(!seen.includes(kind))throw new Error('No class "'+kind+'" that you read.');
 const params:unknown[]=[kind,id,depth,seen];const relCond=rels?(params.push(rels),` and l.rel = any($${params.length}::text[])`):'';
 const dirs=dir==='both'?['out','in']:[dir];params.push(dirs);const dirN=params.length;
 const to=a.to===undefined||a.to===null?null:String(a.to);if(to)params.push(to);
 // Every relation read both ways, so a walk may go out along one and in along the next.
 const sql=`with recursive w(kind, id, rel, direction, depth, via, path) as (
   select $1::text, $2::text, ''::text, ''::text, 0, ''::text, array[$1::text||':'||$2::text]
   union all
   select l.b_kind, l.b_id, l.rel, l.dir, w.depth+1, w.kind||':'||w.id, w.path||(l.b_kind||':'||l.b_id)
   from w join (select from_kind a_kind, from_id a_id, rel, 'out'::text dir, to_kind b_kind, to_id b_id from object_links
          union all select to_kind, to_id, rel, 'in'::text, from_kind, from_id from object_links) l on l.a_kind=w.kind and l.a_id=w.id
   where w.depth < $3 and l.dir = any($${dirN}::text[]) and l.b_kind = any($4::text[]) and not (l.b_kind||':'||l.b_id) = any(w.path)${relCond})
  select distinct on (kind, id) kind as class, id, rel, direction, depth, via from w where depth > 0${to?` and kind = $${params.length}`:''} order by kind, id, depth limit ${limit+1}`;
 const rows=(await db.query<Edge>(sql,params)).rows;
 rows.sort((x,y)=>x.depth-y.depth||x.class.localeCompare(y.class)||x.id.localeCompare(y.id));
 return {of:kind+':'+id,rows:rows.slice(0,limit),...(rows.length>limit?{more:true}:{})};
}
// What a link may say: two objects that are there, named "<class>:<id>".
export async function checkLink(db:Db,next:Row):Promise<void>{
 for(const side of ['from','to']){const v=String(next[side]||'');const i=v.indexOf(':');
  if(i<1||i===v.length-1)throw new Error(side+' names an object as "<class>:<id>", for example "part:B-1".');
  const kind=v.slice(0,i),id=v.slice(i+1);
  const k=(await db.query<{storage:unknown}>('select storage from object_kinds where name=$1',[kind])).rows[0];if(!k)throw new Error('No class "'+kind+'" ('+side+').');
  if(!k.storage&&!(await db.query('select 1 from objects where kind=$1 and id=$2',[kind,id])).rows.length)throw new Error('No '+kind+' "'+id+'" ('+side+').');}
 if(next.rel!==undefined&&next.rel!==null&&!/^[a-z][a-z0-9_]{1,40}$/.test(String(next.rel)))throw new Error('rel is a lowercase word for how they are related, for example fits or supplied_by.');
}
// Nearness in meaning. The texts of the fields marked semantic are turned into vectors by a model (purpose: embed)
// and kept beside the objects; a job brings them up to date, a few hundred at a time, and does nothing when there
// is no model.
const textOf=(fields:Field[],id:string,data:Row):string=>fields.filter(f=>f.semantic).map(f=>{const v=data[f.key];return v===undefined||v===null?'':Array.isArray(v)?v.join(', '):String(v);}).filter(Boolean).join('\n').slice(0,6000);
const hash=async(t:string):Promise<string>=>(await import('node:crypto')).createHash('sha256').update(t).digest('hex').slice(0,32);
export async function embedPending(db:Db,c:Caller,a:{class?:unknown;limit?:unknown}={}):Promise<{classes:number;embedded:number;left:number;note?:string}>{
 const {modelsFor,embed}=await import('./models');
 // A class has the fields of the class it extends too.
 const all=(await db.query<{name:string;fields:Field[];parent:string|null}>('select name, fields, parent from object_kinds')).rows;const byName=new Map(all.map(k=>[k.name,k]));
 const whole=(name:string,n=0):Field[]=>{const k=byName.get(name);return !k||n>8?[]:[...(k.parent?whole(k.parent,n+1):[]),...(k.fields||[])];};
 const kinds=all.map(k=>({name:k.name,fields:whole(k.name)})).filter(k=>k.fields.some(f=>f.semantic)&&(!a.class||k.name===String(a.class))).sort((x,y)=>x.name.localeCompare(y.name));
 if(!kinds.length)return {classes:0,embedded:0,left:0};
 if(!(await modelsFor(db,'embed')).length)return {classes:kinds.length,embedded:0,left:-1,note:'No model serves "embed": nearness in meaning falls back to words until one does.'};
 let budget=Math.min(2000,Math.max(1,Math.floor(Number(a.limit)||500))),embedded=0,left=0;
 for(const k of kinds){
  const rows=(await db.query<{id:string;data:Row;of:string|null}>('select o.id, o.data, v.of from objects o left join object_vectors v on v.kind=o.kind and v.id=o.id where o.kind=$1 order by v.at nulls first limit 4000',[k.name])).rows;
  const stale:{id:string;text:string;of:string}[]=[];
  for(const r of rows){const text=textOf(k.fields,r.id,r.data||{});if(!text)continue;const of=await hash(text);if(of!==r.of)stale.push({id:r.id,text,of});}
  for(let i=0;i<stale.length;i+=64){const part=stale.slice(i,i+64);if(budget<part.length){left+=stale.length-i;break;}
   const r=await embed(db,c,{texts:part.map(p=>p.text)});
   for(const [n,p] of part.entries())await db.query(`insert into object_vectors(kind,id,vec,model,of,at) values ($1,$2,$3::real[],$4,$5,now()) on conflict (kind,id) do update set vec=excluded.vec, model=excluded.model, of=excluded.of, at=now()`,[k.name,p.id,r.vectors[n],r.model,p.of]);
   embedded+=part.length;budget-=part.length;}
 }
 return {classes:kinds.length,embedded,left};
}
// The vector of what a person asked, or null when no model can give one (the caller then searches by words).
export async function queryVector(db:Db,c:Caller,text:string):Promise<number[]|null>{
 const {modelsFor,embed}=await import('./models');if(!(await modelsFor(db,'embed')).length)return null;
 try{return (await embed(db,c,{texts:[text.slice(0,2000)]})).vectors[0];}catch{return null;}
}
export const NEAR_SQL=(vecParam:string)=>`(select sum(x*y)/nullif(sqrt(sum(x*x))*sqrt(sum(y*y)),0) from unnest(v.vec, ${vecParam}::real[]) as t(x,y))`;
