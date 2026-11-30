import type {Queryable,Row} from '@/app/entity-db/client';
// The Data layer's internal API: functions for programs in the server (the Presentation layer's page assemblies, the
// Refinery, agents' tools). Richer than the REST service (structured arguments, page-sized reads) and never served
// outside; the REST service (data-api.ts) covers what outside programs read. The layers above read data only through
// these and dataApi, never with their own queries.
import {metricTable,getEntity,RANK_LIMIT} from '@/app/entity-db/repo';
export {RANK_LIMIT};
const obj=(v:unknown):Row=>v&&typeof v==='object'&&!Array.isArray(v)?v as Row:{};
const iso=(d:unknown)=>d instanceof Date?d.toISOString():d==null?null:String(d);

export type TableArgs={type?:string;topicId?:string;filters?:Record<string,unknown>;metrics:string[];period?:string;limit?:number};
// A table of members by measures: each member's value, rank, period and source per measure (period "all": every
// period, long form), the members ranked within the top `limit` on at least one measure.
export const table=(db:Queryable,a:TableArgs)=>metricTable(db,a);

// Members' display basics: a grouping attribute, a short code, their attributes (for pictures).
export async function memberCards(db:Queryable,ids:string[],group=''):Promise<Map<string,{group:string|null;code:string|null;attributes:Row}>>{
 if(!ids.length)return new Map();
 const r=await db.query<Row>(`select id, case when $2::text <> '' then attributes->>$2::text end as g, coalesce(ids->>'iso3', attributes->>'iso3', attributes->>'code', ids->>'iso2') as code, attributes
   from entities where id = any($1::uuid[])`,[ids,group]);
 return new Map(r.rows.map(x=>[String(x.id),{group:(x.g as string)||null,code:(x.code as string)||null,attributes:obj(x.attributes)}]));
}

export type Fact={metric:string;version?:number;value:number;period:string;source:string;retrievedAt:string|null;rank?:number;of?:number};
export type MemberFacts={entity:Row&{id:string;name:string;type:string;relations:{outgoing:Row[];incoming:Row[]}};
 measures:Record<string,{version:number;value:number;period:string;source?:string;retrievedAt:string|null;rank:number|null;of:number|null;history:{period:string;value:number}[]}>;
 updatedAt:string|null;num:string};
// Everything about one member: names, identifiers, attributes, relations, and each measure's latest value (a derived
// measure's newest version) with its rank in its class and its history.
export async function memberFacts(db:Queryable,id:string):Promise<MemberFacts|null>{
 const e=await getEntity(db,id) as (Row&{id:string;name:string;type:string;facts:Fact[];relations:{outgoing:Row[];incoming:Row[]}})|null;if(!e)return null;
 const snap=(await db.query<{latest:Row;updated_at:unknown;num:string}>('select latest, updated_at, num from entities where id = $1::uuid',[e.id])).rows[0];
 const snapMetrics=obj(obj(snap?.latest).metrics);
 const ranks=new Map((await db.query<{slot:string;rank:number;of:number}>('select slot, rank, of from metric_ranks where entity_id = $1::uuid',[e.id]).catch(()=>({rows:[]}))).rows.map(r=>[r.slot,r]));
 const latest=new Map<string,Fact&{version:number}>();
 for(const f of e.facts){const v=f.version||0,prev=latest.get(f.metric);if(!prev||v>prev.version)latest.set(f.metric,{...f,version:v});}
 const hist=await db.query<{metric:string;metric_version:number;period:string;value:number}>(`select distinct on (metric, metric_version, period) metric, metric_version, period, value from observations
  where entity_id = $1::uuid and period <> '' order by metric, metric_version, period, retrieved_at desc limit 5000`,[e.id]);
 const measures:MemberFacts['measures']={};
 for(const [k,f] of latest){const slot=f.version?k+'@'+f.version:k;const s=obj(snapMetrics[slot]);const rk=ranks.get(slot);
  measures[k]={version:f.version,value:f.value,period:String(f.period||''),source:f.source||undefined,retrievedAt:f.retrievedAt,
   rank:rk?.rank||Number(s.rank)||f.rank||null,of:rk?.of||Number(s.of)||f.of||null,
   history:hist.rows.filter(h=>h.metric===k&&Number(h.metric_version)===f.version).map(h=>({period:String(h.period),value:Number(h.value)}))};}
 return {entity:e,measures,updatedAt:iso(snap?.updated_at),num:String(snap?.num??'')};
}
