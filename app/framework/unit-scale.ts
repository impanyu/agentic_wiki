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

// A whole source in another scale: on the members it shares with the class's other sources, its values are a power of
// ten apart from theirs, consistently (the median ratio within 2 % of 100 for a UNESCO dump giving parks' areas in
// hectares as km²). The source covering fewer members is rescaled (its originals archived); a factor its unit cannot
// be mixed up by is left alone. Run daily (it compares sources member by member).
export async function resolveSourceScales(db:Queryable,{dryRun=false}:{dryRun?:boolean}={}):Promise<{found:{type:string;metric:string;source:string;factor:number;members:number}[];rescaled:number}>{
 const rows=(await db.query<{type:string;metric:string;source:string;n:number;r:number;own:number;others:number}>(`
  with a as (select e.type, o.metric, o.source, o.entity_id, o.period, o.value from observations o join entities e on e.id=o.entity_id
    where o.value > 0 and o.scope='public' and o.source not like 'derived:%' and e.type not in ('thing','place','organization','person','product','event','creative_work')),
   s as (select a.type, a.metric, a.source, count(distinct a.entity_id)::int n, percentile_cont(0.5) within group (order by a.value/b.value) r
    from a join a b on b.entity_id=a.entity_id and b.metric=a.metric and b.source<>a.source
     and (b.period=a.period or b.period in ('','latest') or a.period in ('','latest'))
    group by 1,2,3 having count(distinct a.entity_id) >= 10),
   c as (select type, metric, source, count(distinct entity_id)::int m from a group by 1,2,3)
  select s.type, s.metric, s.source, s.n, s.r::float8 r, c.m own,
   (select coalesce(sum(c2.m),0)::int from c c2 where c2.type=s.type and c2.metric=s.metric and c2.source<>s.source) others
  from s join c using (type, metric, source) where s.r > 50 or s.r < 0.02`)).rows;
 const units=new Map((await db.query<{key:string;unit:string}>(`select distinct on (key) key, coalesce(unit,'') unit from metrics where key = any($1::text[]) order by key, version desc`,[[...new Set(rows.map(r=>r.metric))]])).rows.map(r=>[r.key,r.unit.toLowerCase()]));
 const allowed=(metric:string)=>{const u=units.get(metric)||'';const area=/km2|km²|m2|m²|hectare|\bha\b|acre|sq/.test(u)||/(^|_)area($|_)/.test(metric);
  const pct=/%|percent|pct|share|ratio|rate/.test(u)||/(_pct|_rate|_share|accuracy)$/.test(metric);return new Set([3,6,...(area?[2,4]:[]),...(pct?[2]:[])]);};
 const found:{type:string;metric:string;source:string;factor:number;members:number}[]=[];let rescaled=0;
 for(const r of rows){
  const k=Math.log10(r.r),n=Math.round(k);
  if(Math.abs(k-n)>0.01||!allowed(r.metric).has(Math.abs(n))||r.own>=r.others)continue;
  const factor=10**n;found.push({type:r.type,metric:r.metric,source:r.source,factor,members:r.own});
  if(dryRun)continue;
  const moved=(await db.query<{entity_id:string}>(`with t as (select o.entity_id, o.metric, o.period, o.source, o.value, o.retrieved_at from observations o join entities e on e.id=o.entity_id
     where e.type=$1::text and o.metric=$2::text and o.source=$3::text),
    arch as (insert into observation_archive(entity_id,metric,value,period,source,retrieved_at) select entity_id,metric,value,period,source,retrieved_at from t returning 1)
    update observations o set value = o.value / $4::float8 from t where o.entity_id=t.entity_id and o.metric=t.metric and o.period=t.period and o.source=t.source returning o.entity_id`,
    [r.type,r.metric,r.source,factor])).rows;
  rescaled+=moved.length;
  if(moved.length){const {syncLatest}=await import('@/app/entity-db/repo');await syncLatest(db,[...new Set(moved.map(m=>m.entity_id))],[{key:r.metric,version:0}]).catch(()=>{});}
 }
 return {found,rescaled};
}

// An isolated extreme: a class's largest value more than five times the next largest, from a single source, among
// at least 50 members with values ("Spiekeroog, 18,250,000 km²", eight times Greenland). It is a recording error, not a
// record: archived (restorable), and the class's collectors are asked to verify it. Up to three per class and measure
// a pass (the next largest may be one too).
export async function resolveIsolatedExtremes(db:Queryable,{dryRun=false,limit=200}:{dryRun?:boolean;limit?:number}={}):Promise<{found:{type:string;metric:string;name:string;value:number;next:number}[]}>{
 const pairs=(await db.query<{type:string;metric:string}>(`select type, metric from class_measures where entities >= 50 and not derived order by entities desc limit $1::int`,[limit])).rows;
 const found:{type:string;metric:string;name:string;value:number;next:number}[]=[];
 for(const p of pairs){
  for(let round=0;round<3;round++){
   const top=(await db.query<{entity_id:string;name:string;value:number;sources:number}>(`select l.entity_id, e.name, l.value::float8 value,
     (select count(distinct o.source)::int from observations o where o.entity_id=l.entity_id and o.metric=$2::text and o.scope='public') sources
    from (select distinct on (o.entity_id) o.entity_id, o.value from observations o join entities e on e.id=o.entity_id
     where e.type=$1::text and o.metric=$2::text and o.value>0 and o.scope='public' order by o.entity_id, o.period desc) l join entities e on e.id=l.entity_id
    order by l.value desc limit 2`,[p.type,p.metric])).rows;
   if(top.length<2||!(top[0].value>5*top[1].value)||top[0].sources!==1)break;
   found.push({type:p.type,metric:p.metric,name:top[0].name,value:top[0].value,next:top[1].value});
   if(dryRun)break;
   await db.query(`with gone as (delete from observations where entity_id=$1::uuid and metric=$2::text returning *)
     insert into observation_archive(entity_id,metric,value,period,source,retrieved_at) select entity_id,metric,value,period,source,retrieved_at from gone`,[top[0].entity_id,p.metric]);
   const {syncLatest}=await import('@/app/entity-db/repo');await syncLatest(db,[top[0].entity_id],[{key:p.metric,version:0}]).catch(()=>{});
   const {enqueue}=await import('@/app/work/queue');
   await enqueue(db,{kind:'data_verify',pool:'collector',target:p.type,priority:6,requestedBy:'refinery',payload:{finding:`${top[0].name}'s ${p.metric} was ${top[0].value}, more than five times the next largest (${top[1].value}), from one source: archived as a recording error. Check it against the source and record the right value.`}}).catch(()=>{});
  }
 }
 return {found};
}
