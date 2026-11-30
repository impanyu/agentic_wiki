import type {Queryable} from '@/app/entity-db/client';
// Refinery: values recorded in the wrong unit scale. The same member, measure and period from two sources, one a
// power of ten apart that unit mix-ups make (100: hectares and km²; 1,000: m and km, kg and t; 10,000: hectares and
// m²; 1,000,000: m² and km²), is one value in two scales: "0.681 km²" and "680,581" (its square metres) for a pond.
// An undated value and one dated "latest" count as the same period.
// The value that fits the class's range (the log distance to the median of the other members' values) is kept;
// the other is archived (observation_archive, restorable), and the member's latest values are refreshed.
const SCALES=[2,3,4,6];
// Broad classes mix very different members (a country and a garden are both places): their median decides nothing.
const BROAD=new Set(['thing','place','organization','person','product','event','creative_work','entity']);
export async function resolveScaleConflicts(db:Queryable,{limit=2000,dryRun=false}:{limit?:number;dryRun?:boolean}={}):Promise<{checked:number;archived:number;sample:string[]}>{
 const pairs=(await db.query<{entity_id:string;type:string;metric:string;period:string;lo:number;hi:number}>(`
   select o.entity_id, e.type, o.metric, case when o.period in ('','latest') then 'latest' else o.period end period, min(o.value)::float8 lo, max(o.value)::float8 hi
   from observations o join entities e on e.id=o.entity_id
   where o.value > 0 and o.scope='public' and o.source not like 'derived:%'
   group by 1,2,3,4 having count(distinct o.value) > 1 and max(o.value) / min(o.value) > 50 limit $1::int`,[limit])).rows;
 // Which factors a unit can be mixed up by: an area by 100 (ha/km²), 10,000 (ha/m²) and 1,000,000 (m²/km²); a percent
 // by 100 (a share written as a fraction); anything by 1,000 and 1,000,000 (m/km, kg/t, thousands and millions).
 const units=new Map((await db.query<{key:string;unit:string}>(`select distinct on (key) key, coalesce(unit,'') unit from metrics where key = any($1::text[]) order by key, version desc`,[[...new Set(pairs.map(p=>p.metric))]])).rows.map(r=>[r.key,r.unit.toLowerCase()]));
 const factors=(metric:string)=>{const u=units.get(metric)||'';const area=/km2|km²|m2|m²|hectare|\bha\b|acre|sq/.test(u)||/(^|_)area($|_)/.test(metric);
  const pct=/%|percent|pct|share|ratio|rate/.test(u)||/(_pct|_rate|_share|accuracy)$/.test(metric);
  return new Set([3,6,...(area?[2,4]:[]),...(pct?[2]:[])]);};
 const scaled=pairs.filter(p=>{const k=Math.log10(p.hi/p.lo);const n=Math.round(k);return SCALES.includes(n)&&Math.abs(k-n)<0.01&&!BROAD.has(p.type)&&factors(p.metric).has(n);});
 const medians=new Map<string,number|null>();let archived=0;const sample:string[]=[];const touched=new Map<string,Set<string>>();
 for(const p of scaled){
  const key=p.type+'\u0000'+p.metric;
  if(!medians.has(key))medians.set(key,Number((await db.query<{m:number|null}>(`select percentile_cont(0.5) within group (order by l.value) m from (
    select distinct on (o.entity_id) o.value from observations o join entities e on e.id=o.entity_id where e.type=$1::text and o.metric=$2::text and o.value>0 and o.scope='public'
    order by o.entity_id, o.period desc) l`,[p.type,p.metric])).rows[0]?.m)||null);
  const med=medians.get(key);if(!med)continue;
  const wrong=Math.abs(Math.log10(p.hi/med))>Math.abs(Math.log10(p.lo/med))?p.hi:p.lo;
  // Only when the median clearly sides with one value (a member near the boundary is left for the auditor).
  if(Math.abs(Math.abs(Math.log10(p.hi/med))-Math.abs(Math.log10(p.lo/med)))<1)continue;
  if(dryRun){archived++;if(sample.length<40)sample.push(p.type+'/'+p.metric+' '+p.period+': drop '+wrong+', keep '+(wrong===p.hi?p.lo:p.hi)+' (class median '+Math.round(med*1000)/1000+')');continue;}
  const r=await db.query(`with gone as (delete from observations where entity_id=$1::uuid and metric=$2::text and (period=$3::text or ($3::text='latest' and period='')) and value::float8 between $4::float8*0.999 and $4::float8*1.001 returning *)
    insert into observation_archive(entity_id,metric,value,period,source,retrieved_at) select entity_id,metric,value,period,source,retrieved_at from gone returning 1`,[p.entity_id,p.metric,p.period,wrong]);
  archived+=r.rows.length;
  if(r.rows.length){const s=touched.get(p.entity_id)||new Set<string>();s.add(p.metric);touched.set(p.entity_id,s);if(sample.length<10)sample.push(p.type+'/'+p.metric+': '+wrong+' (kept '+(wrong===p.hi?p.lo:p.hi)+')');}
 }
 if(touched.size){const {syncLatest}=await import('@/app/entity-db/repo');
  const metrics=[...new Set([...touched.values()].flatMap(s=>[...s]))].map(key=>({key,version:0}));
  await syncLatest(db,[...touched.keys()],metrics).catch(()=>{});}
 return {checked:scaled.length,archived,sample};
}
