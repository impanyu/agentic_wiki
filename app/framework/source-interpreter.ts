import type {Queryable} from '@/app/entity-db/client';
import type {AgentContext} from '@/app/components-registry/registry';
import type {DataQuery} from './query';
// The Sources layer's interpreter: answers the framework's query from the outside world. Two steps — find (the data
// map says which sources offer it) and get (the chosen source's operation, its parameters filled from the query) —
// and the same envelope as the Data layer, with the data already on our servers. The asker never names a source.
type Row=Record<string,unknown>;

// The data map, rebuilt from what the platform knows: connector operations, verified profiles, and every dataflow of
// the statistics agencies (a profile's listing is truncated; the map keeps them all).
export async function buildSourceIndex(db:Queryable):Promise<Row>{
 const put=async(source:string,rows:{item:string;name:string;operation?:string;params?:Row;kind?:string;countries?:string[]}[])=>{
  await db.query('delete from source_index where source=$1',[source]);
  for(let i=0;i<rows.length;i+=500){const b=rows.slice(i,i+500);
   await db.query(`insert into source_index(source,item,name,operation,params,kind,countries) select $1, x->>'item', x->>'name', x->>'operation', x->'params', x->>'kind',
     array(select jsonb_array_elements_text(x->'countries')) from jsonb_array_elements($2::jsonb) x on conflict do nothing`,
    [source,JSON.stringify(b.map(r=>({item:r.item,name:r.name.slice(0,2000),operation:r.operation||'get',params:r.params||{},kind:r.kind||'',countries:r.countries||[]})))]);}
 };
 let n=0;
 const {PUBLIC_SOURCES}=await import('@/app/public-data/service');
 for(const s of PUBLIC_SOURCES){const tools=('tools' in s?s.tools:[]) as {name:string;description:string}[];
  const rows=tools.length?tools.map(t=>({item:t.name,name:s.name+' '+s.description+' — '+t.description,operation:t.name,kind:'connector'})):[{item:'',name:s.name+' '+s.description,operation:'',kind:'mcp'}];
  await put(s.id,rows);n+=rows.length;}
 const profiles=(await db.query<Row>(`select url, name, coverage, notes, classes, topics, countries, native_fields, method from source_profiles where status='verified'`)).rows;
 const {sdmxFlows}=await import('@/app/sources/protocols');
 for(const p of profiles){const m=(p.method||{}) as Row;const countries=(p.countries||[]) as string[];
  const fields=((p.native_fields||[]) as Row[]).slice(0,80).map(f=>[f.name,f.meaning,f.unit].filter(Boolean).join(' ')).join('; ');
  const about=[p.name,p.coverage,p.notes,((p.classes||[]) as string[]).join(' '),((p.topics||[]) as string[]).join(' '),fields].filter(Boolean).join(' — ');
  const rows:{item:string;name:string;params?:Row;kind:string;countries:string[]}[]=[{item:'',name:String(about),kind:String(m.protocol||'profile'),countries}];
  if(m.protocol==='sdmx'){const f=await sdmxFlows(String((m.args as Row)?.endpoint||''),AbortSignal.timeout(120_000)).catch(()=>[]);
   for(const x of f)rows.push({item:x.id,name:x.name+' ('+x.id+', '+p.name+')',params:{flow:x.id},kind:'sdmx_flow',countries});}
  await put(String(p.url),rows);n+=rows.length;}
 await db.query(`delete from source_index i where i.source like 'http%' and not exists (select 1 from source_profiles p where p.url=i.source and p.status='verified')`);
 return {entries:n,sources:profiles.length+PUBLIC_SOURCES.length};
}

// Step 1: which sources offer it. Ranked by how well the entry's description matches what is asked; a place named
// in the conditions favours sources covering it.
export async function sourceFind(db:Queryable,q:DataQuery,limit=12):Promise<Row[]>{
 const words=(t:string)=>t.toLowerCase().replace(/[_\-]/g,' ').split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>2).slice(0,8);
 // The fields carry the meaning (every word of a field), the kind of thing only refines it.
 const fieldQ=(q.fields||[]).map(f=>words(f)).filter(w=>w.length).map(w=>'('+w.join(' & ')+')').join(' | ');
 const findQ=words(q.find).join(' | ');
 if(!fieldQ&&!findQ)return [];
 const place=Object.entries(q.where||{}).filter(([k])=>/country|region|place|location|nation/i.test(k)).flatMap(([,v])=>Array.isArray(v)?v:[v]).map(String);
 const main=fieldQ||findQ,extra=findQ||fieldQ;
 // Reliability counts: a source whose host failed every call in the last two weeks goes down, one that answers goes up.
 return (await db.query<Row>(`with h as (select host, sum(calls) calls, sum(ok) ok from source_health where day > current_date - 14 group by host),
   c as (select source, item, name, operation, params, kind, countries,
    2*ts_rank(to_tsvector('simple', name), to_tsquery('simple', $1)) + ts_rank(to_tsvector('simple', name), to_tsquery('simple', $4))
    + case when $2::text[] <> '{}' and countries && $2::text[] then 0.3 else 0 end score,
    regexp_replace(lower(source),'^https?://(www[.])?([^/:]+).*$','\\2') host
    from source_index where to_tsvector('simple', name) @@ to_tsquery('simple', $1) order by score desc limit $3*4)
   select c.source, c.item, c.name, c.operation, c.params, c.kind, c.countries,
    c.score + case when h.calls >= 3 and h.ok = 0 then -1 when h.calls >= 3 then 0.3*h.ok::float/h.calls else 0 end score
   from c left join h on h.host = c.host order by 8 desc limit $3`,[main,place,limit,extra])).rows;
}

// The query's conditions and period applied to the rows a source returned (sources rarely filter the way asked): a
// condition matches a cell equal to the value or to one of its codes (a country's ISO codes).
async function narrow(db:Queryable,rows:Row[],q:DataQuery):Promise<Row[]|null>{
 const conds=Object.values(q.where||{}).map(v=>(Array.isArray(v)?v:[v]).filter(x=>typeof x==='string'||typeof x==='number').map(String)).filter(v=>v.length);
 const year=/^\d{4}$/.test(String(q.period||''))?String(q.period):'';
 if(!conds.length&&!year)return null;
 const sets=await Promise.all(conds.map(async vals=>{const codes=(await db.query<{c:string}>(`select distinct lower(v) c from entities e, jsonb_each_text(e.ids) x(k,v)
   where lower(e.name) = any($1::text[]) and k in ('iso2','iso3','ioc_code','wikidata')`,[vals.map(v=>v.toLowerCase())])).rows.map(r=>r.c);
  return new Set([...vals.map(v=>v.toLowerCase()),...codes]);}));
 const timeCol=(r:Row)=>Object.keys(r).find(k=>/^(time_period|period|year|date|time)$/i.test(k));
 return rows.filter(r=>sets.every(s=>Object.values(r).some(v=>v!=null&&s.has(String(v).toLowerCase())))&&(!year||(()=>{const k=timeCol(r);return !k||String(r[k]).startsWith(year);})()));
}

// Step 2: the model reads the candidates with their operations and fills one request per plan; the first plan that
// returns data answers. Parameters come only from the operation's own description.
export async function answerFromSources(db:Queryable,q:DataQuery,ctx:AgentContext):Promise<Row>{
 const at=new Date().toISOString();const cands=await sourceFind(db,q,10);
 const empty=(note:string)=>({shape:'records',data:[],count:0,provenance:{source:'',adapter:'',operation:'find',params:q,retrievedAt:at},paging:{complete:true},note,candidates:cands.map(brief)});
 if(!cands.length)return empty('No source in the data map offers "'+q.find+'". The source maintainer adds sources for it.');
 const {describeSource,sourceGet}=await import('@/app/sources/get');
 const described=await Promise.all(cands.map(async(c,i)=>{const d=await describeSource(String(c.source)).catch(()=>null);
  const ops=(d?.operations||[]).filter(o=>!c.operation||o.name===c.operation||c.kind==='mcp').slice(0,6).map(o=>({name:o.name,description:o.description.slice(0,300),params:o.params}));
  return {i,source:c.source,about:String(c.name).slice(0,500),fixed_params:c.params,operations:ops};}));
 const {respond}=await import('@/app/llm');
 const textOf=(out:unknown)=>((out as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(o=>o.content||[]).map(x=>x.type==='output_text'?x.text||'':'').join('');
 let plans:{i:number;operation:string;params:Row}[]=[];
 try{const j=JSON.parse(textOf(await respond({class:'fast',store:false,
   instructions:'You choose where to get data. The query says what is wanted (find: the kind of thing; fields; where: conditions; period). The candidates are sources from the platform\'s data map, each with its operations and their parameters. Return up to 3 plans, best first: the candidate number, the operation, and its parameters filled from the query (fixed_params are included as given; use only parameters the operation lists; codes in the source\'s own vocabulary). Skip candidates that do not offer what is asked. JSON only: {"plans":[{"i":0,"operation":"…","params":{}}]}.',
   input:JSON.stringify({query:q,candidates:described}),text:{format:{type:'json_object'}},max_output_tokens:1500} as never)));
  plans=((j.plans||[]) as {i:number;operation:string;params:Row}[]).filter(p=>cands[p.i]).slice(0,3);}catch(e){return empty('Planning failed: '+(e as Error).message);}
 const tried:Row[]=[];
 // Each try counts in the source's health record, which ranks the next query's candidates.
 const note=(src:string,o:'ok'|'failed',error='')=>{void import('@/app/sources/health').then(h=>h.noteFetch(/^https?:/.test(src)?src:'https://'+src,o,{error:error.slice(0,200)})).catch(()=>{});};
 // A statistics dataflow is fetched whole for the period (dimension keys differ by agency and are easy to get wrong);
 // the conditions narrow it here.
 for(const p of plans){const c=cands[p.i];
  try{const r=await sourceGet({source:String(c.source),operation:p.operation||String(c.operation||''),params:{...(c.params as Row),...(p.params||{}),...(c.kind==='sdmx_flow'?{key:'all'}:{})}},ctx,AbortSignal.timeout(180_000));
   if((r.count||0)>0||r.data){
    if(r.ref?.dataset){const {loadDataset,datasetScope}=await import('@/app/data-tools/datasets');
     const all=(await loadDataset(datasetScope(ctx),r.ref.dataset).catch(()=>null))?.rows as Row[]|undefined;const kept=all?await narrow(db,all,q):null;
     note(String(c.source),'ok');
     if(kept){if(!kept.length){tried.push({source:c.source,operation:p.operation,params:p.params,error:'no rows match the conditions ('+(all?.length||0)+' rows returned)'});continue;}
      return {...r,data:kept.slice(0,Math.min(1000,Number(q.limit)||1000)),count:kept.length,note:'Narrowed here to the query\'s conditions and period from the '+all!.length+' rows the source returned (all of them: ref.dataset).',query:q,tried,candidates:cands.map(brief)};}}
    return {...r,query:q,tried,candidates:cands.map(brief)};}
   tried.push({source:c.source,operation:p.operation,params:p.params,error:'no data'});}
  catch(e){note(String(c.source),'failed',String((e as Error).message));tried.push({source:c.source,operation:p.operation,params:p.params,error:String((e as Error).message).slice(0,300)});}}
 return {...empty('No plan returned data.'),tried};
}
const brief=(c:Row)=>({source:c.source,item:c.item,about:String(c.name).slice(0,160),kind:c.kind});
