import type {Queryable} from '@/app/entity-db/client';
// The Auditor's program checks on one class's data: what any acceptance of collected data starts from. They are
// deterministic and cheap, run on every audit (and before the auditor agent looks), and none depends on the class's
// own distribution being mostly right (a class full of square metres read as km² still fails):
//  1. cross-source disagreement: two sources giving one entity's measure 3× or more apart;
//  2. physical bounds: values no real thing can have, by the metric's unit and kind (an area beyond the Earth's);
//  3. declared bounds: a field's range in the class template (field.range {min,max});
//  4. robust outliers: a value 1,000× the class median;
//  5. twins: two members with the same core name (Lake X / X), one of them unlinked;
//  6. the top of the main ranking, for the auditor to judge against an independent list.
type Row=Record<string,unknown>;
export type Finding={check:string;severity:'blocker'|'major'|'minor';count:number;detail:string;examples:string[]};

import {physicalLimit} from '@/app/entity-db/repo';
export {physicalLimit,outOfBounds,PHYSICAL} from '@/app/entity-db/repo';

export async function auditClass(db:Queryable,type:string):Promise<{type:string;members:number;findings:Finding[];top:Row[];passed:boolean}>{
 const {withSubtypes,effectiveType}=await import('@/app/entity-db/inherit');
 const types=await withSubtypes(db,type);
 const members=Number((await db.query<{n:number}>(`select count(*)::int n from entities where type = any($1::text[])`,[types])).rows[0]?.n||0);
 const findings:Finding[]=[];
 const add=(f:Finding)=>{if(f.count>0)findings.push(f);};
 // 1. Sources 3× apart on one entity's measure (the same period or none).
 {const r=(await db.query<{metric:string;n:number;ex:string[]}>(`with o as (select o.entity_id, o.metric, o.period, o.source, o.value from observations o join entities e on e.id=o.entity_id
    where e.type = any($1::text[]) and o.value>0 and o.source not like 'derived:%' and o.metric !~ '(growth|change|_yoy|inflation|return|rank|year|date)'),
   p as (select entity_id, metric, max(value) hi, min(value) lo, count(distinct source) s from o group by entity_id, metric, case when period ~ '^\\d{4}$' then period else '' end having count(distinct source)>=2)
   select p.metric, count(*)::int n, (array_agg(e.name||': '||p.lo||' vs '||p.hi order by p.hi/p.lo desc))[1:5] ex from p join entities e on e.id=p.entity_id where p.hi>=3*p.lo group by 1 order by 2 desc limit 20`,[types])).rows;
  for(const x of r)add({check:'sources-disagree',severity:x.n>=5?'blocker':'major',count:x.n,detail:`${x.metric}: ${x.n} member(s) whose sources differ 3× or more (a unit, scale, definition or a wrong match)`,examples:x.ex});}
 // 2–3. Physical and declared bounds.
 {const eff=await effectiveType(db,type).catch(()=>null);const fields=(Array.isArray(eff?.schema?.metrics)?eff!.schema.metrics:[]) as Row[];
  const declared=new Map(fields.filter(f=>f.range&&typeof f.range==='object').map(f=>[String(f.key),f.range as {min?:number;max?:number}]));
  const metrics=(await db.query<{metric:string}>(`select distinct o.metric from observations o join entities e on e.id=o.entity_id where e.type = any($1::text[])`,[types])).rows.map(x=>x.metric);
  for(const m of metrics){
   const p=physicalLimit(m);const d=declared.get(m);if(!p&&!d)continue;
   const lo=Math.max(p?.min??-Infinity,Number.isFinite(Number(d?.min))?Number(d!.min):-Infinity),hi=Math.min(p?.max??Infinity,Number.isFinite(Number(d?.max))?Number(d!.max):Infinity);
   const r=(await db.query<{n:number;ex:string[]}>(`select count(*)::int n, (array_agg(e.name||' = '||o.value||' ('||o.source||')' order by o.value desc))[1:5] ex from observations o join entities e on e.id=o.entity_id
     where e.type = any($1::text[]) and o.metric=$2 and (o.value < $3 or o.value > $4)`,[types,m,Number.isFinite(lo)?lo:-1e308,Number.isFinite(hi)?hi:1e308])).rows[0];
   if(r?.n)add({check:'out-of-bounds',severity:'blocker',count:r.n,detail:`${m}: ${r.n} value(s) outside ${d?'the declared range':''}${d&&p?' / ':''}${p?p.what:''}`,examples:r.ex||[]});
  }}
 // 4. 1,000× the class median (robust: holds while most values are right).
 {const r=(await db.query<{metric:string;n:number;ex:string[]}>(`with v as (select o.metric, o.value, e.name from observations o join entities e on e.id=o.entity_id
    where e.type = any($1::text[]) and o.value>0 and o.source not like 'derived:%' and o.metric !~ '(year|date|_id$|code|rank|revenue|usd|value|assets|market_cap|gdp|budget|views|followers|subscribers|downloads|population)'),
   m as (select metric, percentile_cont(0.5) within group (order by value) med, count(*) c from v group by 1 having count(*)>=20)
   select v.metric, count(*)::int n, (array_agg(v.name||' = '||v.value order by v.value desc))[1:5] ex from v join m using (metric) where v.value > 1000*m.med or v.value < m.med/1000 group by 1 order by 2 desc limit 20`,[types])).rows;
  for(const x of r)add({check:'far-outliers',severity:'minor',count:x.n,detail:`${x.metric}: ${x.n} value(s) 1,000× from the class median (a unit or parsing error unless the measure truly spans that range)`,examples:x.ex});}
 // 5. Twins: the same core name twice in the class.
 {const r=(await db.query<{n:number;ex:string[]}>(`with c as (select id, name, (ids ? 'wikidata') wd, regexp_replace(regexp_replace(ent_norm(name),
    '^(lake|lago|lac|loch|lough|laguna|mount|mt\\.?|monte|mont|river|rio|río|isla|island|cape|glacier|the) ', ''), ' (lake|river|island|mountain|reservoir|glacier|volcano|inc\\.?|ltd\\.?|corp\\.?|plc|ag|sa|gmbh)$', '') k from entities where type = any($1::text[]))
   select count(*)::int n, (array_agg(a.name||' / '||b.name))[1:5] ex from c a join c b on a.k=b.k and a.id<b.id and length(a.k)>=3 and a.wd<>b.wd`,[types])).rows[0];
  if(r?.n)add({check:'twins',severity:r.n>=10?'major':'minor',count:r.n,detail:`${r.n} pair(s) of members with the same core name, one linked to Wikidata and one not: the same thing loaded twice, or different things that need distinct names`,examples:r.ex||[]});}
 // Names that are identifiers (Q1244908): readers see a code where a name belongs.
 // Names the platform resolves itself (a Wikidata link: hourly) do not hold the collectors' work; ids with no link do.
 {const r=(await db.query<{n:number;ex:string[]}>(`select count(*)::int n, (array_agg(name))[1:5] ex from entities where type = any($1::text[]) and name ~ '^Q[0-9]+$' and not (ids ? 'wikidata' and ids->>'wikidata'=name)`,[types])).rows[0];
  if(r?.n)add({check:'id-as-name',severity:r.n>=10?'blocker':'major',count:r.n,detail:`${r.n} member(s) named by an identifier instead of a name: load the label with the id (SPARQL label service, rdfs:label) — the platform resolves Wikidata labels hourly; members with no label anywhere need a name from their source`,examples:r.ex||[]});}
 // 6. Membership: what the class's definition admits (Wikidata anchors), what still exists, identity.
 {const {membershipAudit}=await import('./membership');for(const f of await membershipAudit(db,type).catch(()=>[]))add(f);}
 // 7. The top of the main ranking (for the auditor's independent check).
 const main=(await db.query<{slug:string;criteria:string[]}>(`select slug, criteria from rankings where status='published' and scope->>'type'=$1 and coalesce(scope->'filters','{}'::jsonb)='{}'::jsonb and coalesce(config->>'auto','')='' order by (config ? 'main') desc limit 1`,[type])).rows[0];
 let top:Row[]=[];
 if(main?.criteria?.[0]){const m=main.criteria[0].split('@')[0];
  top=(await db.query<Row>(`select e.name, x.value, x.period, x.source from entities e, lateral (select value, period, source from observations o where o.entity_id=e.id and o.metric=$2 order by period desc, retrieved_at desc limit 1) x
    where e.type = any($1::text[]) order by x.value desc limit 15`,[types,m])).rows.map(r=>({...r,metric:m,ranking:main.slug}));}
 return {type,members,findings,top,passed:!findings.some(f=>f.severity==='blocker')};
}
