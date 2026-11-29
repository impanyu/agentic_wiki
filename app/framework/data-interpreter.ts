import type {Queryable} from '@/app/entity-db/client';
import type {DataQuery} from './query';
// The Data layer's interpreter: answers a query from our own stores — entities and their attributes (tables), measured
// values with period and source (series), relations (graph), similarity (vectors) — and returns the framework's
// envelope. The asker never names a store. Every measured value comes with its unit, period and source.
type Row=Record<string,unknown>;
const CORE=new Set(['name','description','image','ids','type']);
async function classOf(db:Queryable,find:string):Promise<string|null>{
 const k=find.trim().toLowerCase().replace(/\s+/g,'_');
 const r=(await db.query<{type:string}>(`select et.type from entity_types et where coalesce(et.schema->>'retiredInto','')='' and
   (et.type=$1 or lower(et.label)=lower($2) or lower(et.plural)=lower($2) or lower(et.label) like lower($2)||'%')
   order by (et.type=$1) desc, (lower(et.label)=lower($2) or lower(et.plural)=lower($2)) desc, (select count(*) from entities e where e.type=et.type) desc limit 1`,[k,find.trim()])).rows[0];
 return r?.type||null;
}
export async function answerFromStore(db:Queryable,q:DataQuery):Promise<Row>{
 const at=new Date().toISOString();
 const type=await classOf(db,q.find);
 if(!type)return {shape:'records',data:[],count:0,provenance:{source:'local',adapter:'store',operation:'query',params:q,retrievedAt:at},paging:{complete:true},note:'No class matches "'+q.find+'".'};
 const fields=(q.fields||[]).map(f=>f.trim()).filter(Boolean);
 const known=new Map((await db.query<{key:string;unit:string;label:string}>(`select distinct on (key) key, unit, label from metrics where key = any($1::text[]) order by key, version desc`,[fields])).rows.map(r=>[r.key,r]));
 const metrics=fields.filter(f=>known.has(f)),attrs=fields.filter(f=>!known.has(f)&&!CORE.has(f));
 const limit=Math.min(1000,Math.max(1,Number(q.limit)||100));
 // Narrowing by the graph (members related to one entity) or by similarity (nearest to one entity).
 let only:Set<string>|null=null;let order:string[]|null=null;
 const {withSubtypes}=await import('@/app/entity-db/inherit');const types=await withSubtypes(db,type);
 if(q.related?.to){const t=(await db.query<{id:string}>(`select id from entities where lower(name)=lower($1) order by (ids ? 'wikidata') desc limit 1`,[q.related.to])).rows[0];
  const rel=t?(await db.query<{id:string}>(`select case when subject_id=$1 then object_id else subject_id end id from relations where (subject_id=$1 or object_id=$1) and ($2::text='' or predicate=$2)`,[t.id,q.related.by||''])).rows:[];
  only=new Set(rel.map(r=>r.id));}
 if(q.like){const near=(await db.query<{id:string}>(`with t as (select embedding from entities where lower(name)=lower($1) and embedding is not null limit 1)
   select e.id from entities e, t where e.type = any($2::text[]) and e.embedding is not null and lower(e.name)<>lower($1) order by e.embedding <=> t.embedding limit $3`,[q.like,types,limit])).rows;
  order=near.map(r=>r.id);only=new Set([...order].filter(id=>!only||only.has(id)));}
 // Rows: measured values (series) when asked, else the class's members by the conditions (table).
 let rows:Row[]=[];
 if(metrics.length){const {metricTable}=await import('@/app/entity-db/repo');
  const t=await metricTable(db,{type,filters:q.where,metrics,period:q.period||'latest',limit:5000});
  const cols=new Map(t.metrics.map(m=>[m.key,m.column]));
  rows=t.rows.filter(r=>!only||only.has(String(r.entity_id))).map(r=>{const o:Row={id:r.entity_id,name:r.name};
   for(const m of metrics){const c=cols.get(m)||m;if(r[c]==null)continue;o[m]={value:r[c],unit:known.get(m)?.unit||undefined,period:r[c+'_period']??r.period??undefined,source:r[c+'_source']||undefined};}
   return o;});
 }else{const {entitySearchIds}=await import('@/app/entity-db/repo');
  const ids=(await entitySearchIds(db,{type,filters:q.where} as never,5000)).filter(id=>!only||only.has(id));
  rows=ids.map(id=>({id}));}
 // Attributes and core fields of the members returned.
 const ids=rows.map(r=>String(r.id));
 if(ids.length){const e=new Map((await db.query<Row>(`select id, name, description, image, ids, attributes from entities where id = any($1::uuid[])`,[ids.slice(0,5000)])).rows.map(r=>[String(r.id),r]));
  rows=rows.map(r=>{const x=e.get(String(r.id));if(!x)return r;const o:Row={...r,name:x.name};const a=(x.attributes||{}) as Row;
   for(const f of attrs)if(a[f]!==undefined)o[f]=a[f];for(const f of fields)if(CORE.has(f)&&f!=='name')o[f]=x[f];return o;});}
 // Sort and limit.
 if(order){const pos=new Map(order.map((id,i)=>[id,i]));rows.sort((a,b)=>(pos.get(String(a.id))??1e9)-(pos.get(String(b.id))??1e9));}
 if(q.sort){const [f,dir]=String(q.sort).split(' ');const v=(r:Row)=>{const x=r[f];return x&&typeof x==='object'&&'value' in (x as Row)?(x as Row).value:x;};
  rows.sort((a,b)=>{const x=v(a),y=v(b);if(x==null)return 1;if(y==null)return -1;const c=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y));return /desc/i.test(dir||'')?-c:c;});}
 const count=rows.length;rows=rows.slice(0,limit);
 const {inferSchema,mergeSchema}=await import('@/app/sources/get');
 const schema=rows.slice(0,100).map(r=>inferSchema(r)).reduce(mergeSchema,{type:'null'} as never);
 return {shape:'records',data:rows,count,schema,class:type,provenance:{source:'local',adapter:'store',operation:'query',params:q,retrievedAt:at},paging:{complete:count<=limit,...(count>limit?{next:{limit,offset:limit}}:{})},
  ...(attrs.length&&!rows.some(r=>attrs.some(a=>r[a]!==undefined))?{note:'No member has '+attrs.join(', ')+' (not a measure or attribute of this class).'}:{})};
}
