import type {EntityDb} from '@/app/entity-db/client';
// Wikidata quantities carry a unit (an area in hectares, square miles or km², a height in feet or metres). Values
// taken with wdt: in a SPARQL query are the raw amounts, so a lake recorded in hectares arrived as km². This job
// re-reads each measured value from Wikidata with its unit, converts it to the unit the metric is named in, and
// corrects the stored observations from Wikidata sources. Entities of ranked classes first, a few thousand an hour.
type Row=Record<string,unknown>;
// metric → Wikidata property and the metric's unit.
export const UNIT_METRICS:Record<string,{prop:string;unit:'km2'|'m'|'km'|'km3'}>={
 area_km2:{prop:'P2046',unit:'km2'},surface_area_km2:{prop:'P2046',unit:'km2'},basin_area_km2:{prop:'P2053',unit:'km2'},
 elevation_m:{prop:'P2044',unit:'m'},max_elevation_m:{prop:'P2044',unit:'m'},prominence_m:{prop:'P2660',unit:'m'},
 length_km:{prop:'P2043',unit:'km'},range_length_km:{prop:'P2043',unit:'km'},width_km:{prop:'P2049',unit:'km'},
 shore_length_km:{prop:'P2547',unit:'km'},volume_km3:{prop:'P2234',unit:'km3'},
 max_depth_m:{prop:'P4511',unit:'m'},depth_max_m:{prop:'P4511',unit:'m'},dam_height_m:{prop:'P2048',unit:'m'},
};
// Wikidata unit item → factor to square metres (areas) or metres (lengths).
const AREA:Record<string,number>={Q712226:1e6,Q25343:1,Q35852:1e4,Q81292:4046.8564224,Q232291:2589988.110336,Q23931040:1e4,Q2737347:1e-6,Q857027:0.09290304};
const VOLUME:Record<string,number>={Q25517:1,Q4243638:1e9,Q11582:0.001,Q1060445:1233.48183754752};
const LENGTH:Record<string,number>={Q11573:1,Q828224:1000,Q3710:0.3048,Q253276:1609.344,Q174789:0.001,Q174728:0.01,Q482798:0.9144,Q93318:1852};
// One statement's amount in the metric's unit, or null when its unit is unknown (or missing).
export function convert(amount:string|number,unitUri:string,to:'km2'|'m'|'km'|'km3'):number|null{
 const v=Number(amount);if(!Number.isFinite(v))return null;const u=/Q\d+$/.exec(unitUri||'')?.[0]||'';
 if(to==='km2'){const f=AREA[u];return f==null?null:v*f/1e6;}
 if(to==='km3'){const f=VOLUME[u];return f==null?null:v*f/1e9;}
 const f=LENGTH[u];if(f==null)return null;return to==='km'?v*f/1000:v*f;
}
// The statement readers would take: preferred rank first, else the first normal one.
export function pickStatement(claims:any[]|undefined):any|null{
 const ok=(claims||[]).filter(c=>c.rank!=='deprecated'&&c.mainsnak?.datavalue?.value?.amount!=null);
 return ok.find(c=>c.rank==='preferred')||ok[0]||null;
}

export async function fixWikidataUnits(db:EntityDb,{batch=Number(process.env.WD_UNIT_BATCH||3000)}:{batch?:number}={}):Promise<Row>{
 if(!(batch>0))return {skipped:true};
 const {getState,setState}=await import('@/app/teams/manager');
 const st=(await getState(db,'wd-units.cursor'))||{};
 const passWaiting=!!st.doneAt&&Date.now()-Date.parse(String(st.doneAt))<30*86400_000;
 const metrics=Object.keys(UNIT_METRICS);
 // Ranked classes first (phase 0), then the rest (phase 1); within a phase by entity id.
 const phase=Number(st.phase||0);const after=String(st.after||'00000000-0000-0000-0000-000000000000');
 // Values written again by a rule since the last hour (a recipe that reads Wikidata's raw amounts reintroduces them):
 // those entities first, every hour, before the 30-day pass goes on.
 const fresh=(await db.query<{id:string;wd:string}>(`select distinct e.id, e.ids->>'wikidata' wd from observations o join entities e on e.id=o.entity_id
   where o.retrieved_at > now()-interval '2 hours' and o.metric = any($1::text[]) and o.source ilike '%wikidata%' and e.ids ? 'wikidata' limit $2`,[metrics,batch])).rows;
 const passEnts=fresh.length>=batch||passWaiting?[]:(await db.query<{id:string;wd:string}>(`select e.id, e.ids->>'wikidata' wd from entities e
   where e.ids ? 'wikidata' and e.id > $2::uuid and (e.type in (select scope->>'type' from rankings where status='published')) = ($3::int=0)
   and exists (select 1 from observations o where o.entity_id=e.id and o.metric = any($1::text[]) and o.source ilike '%wikidata%')
   order by e.id limit $4`,[metrics,after,phase,batch-fresh.length])).rows;
 const ents=[...fresh,...passEnts.filter(e=>!fresh.some(f=>f.id===e.id))];
 if(!passEnts.length&&!fresh.length){
  if(passWaiting)return {waiting:true};
  if(phase===0){await setState(db,'wd-units.cursor',{phase:1,after:null});return {phaseDone:0};}
  await setState(db,'wd-units.cursor',{phase:0,after:null,doneAt:new Date().toISOString()});return {passDone:true};
 }
 const {createFetcher}=await import('@/app/public-data/fetcher');const {httpsTransport}=await import('@/app/public-data/transport');
 const h=createFetcher({transport:httpsTransport,cacheMs:0});
 const byQ=new Map<string,string[]>();for(const e of ents)if(/^Q\d+$/.test(e.wd)){const l=byQ.get(e.wd)||[];l.push(e.id);byQ.set(e.wd,l);}
 const stored=(await db.query<{entity_id:string;metric:string;value:number}>(`select entity_id, metric, value from observations where entity_id = any($1::uuid[]) and metric = any($2::text[]) and source ilike '%wikidata%'`,
  [ents.map(e=>e.id),metrics])).rows;
 const have=new Map<string,number[]>();for(const s of stored){const k=s.entity_id+'|'+s.metric;const l=have.get(k)||[];l.push(Number(s.value));have.set(k,l);}
 let fixed=0,removed=0,errors=0;const qs=[...byQ.keys()];
 for(let i=0;i<qs.length;i+=50){
  let j:any;try{j={entities:await (await import('./wikidata-entities')).wdClaims(h,qs.slice(i,i+50))};}
  catch(e){errors++;if(errors>=3)throw e;continue;}
  for(const [q,e] of Object.entries<any>(j?.entities||{}))for(const id of byQ.get(q)||[])for(const [metric,def] of Object.entries(UNIT_METRICS)){
   const vals=have.get(id+'|'+metric);if(!vals)continue;
   const s=pickStatement(e?.claims?.[def.prop]);
   if(!s){continue;}// the property is gone or was never this one: left to the class's own checks
   const v=convert(s.mainsnak.datavalue.value.amount,s.mainsnak.datavalue.value.unit,def.unit);
   if(v==null){// a unit we cannot read (or none): the stored value cannot be trusted as this metric
    if(s.mainsnak.datavalue.value.unit==='1'){await db.query(`delete from observations where entity_id=$1::uuid and metric=$2 and source ilike '%wikidata%'`,[id,metric]);removed++;}
    continue;}
   const r=Math.round(v*1000)/1000;
   if(vals.every(x=>Math.abs(x-r)<=Math.max(0.02*Math.abs(r),0.001)))continue;
   await db.query(`update observations set value=$3, retrieved_at=now() where entity_id=$1::uuid and metric=$2 and source ilike '%wikidata%'`,[id,metric,r]);fixed++;
  }
 }
 if(fixed||removed){const {syncLatest}=await import('@/app/entity-db/repo');await syncLatest(db,ents.map(e=>e.id),metrics.map(key=>({key,version:0}))).catch(()=>{});}
 if(passEnts.length)await setState(db,'wd-units.cursor',{phase,after:passEnts[passEnts.length-1].id});
 return {entities:ents.length,fixed,removed,errors,phase};
}
