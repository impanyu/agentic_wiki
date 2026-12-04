import type {Queryable} from '@/app/entity-db/client';
// The Raw data layer's catalog (studied sources rank first while their live check passes). The layer does not combine sources or choose for the asker: it exposes every source on
// its own, and keeps a searchable catalog of what each offers — connector operations, verified profiles (what they
// hold, their native fields with meanings and units, how to call them) and every dataflow of the statistics agencies —
// with each source's health. The Data layer's collector searches it, reads a source's operations and formats
// (source_describe, source_profile), chooses, and fetches (source_get).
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
 // Every studied source's operations (the Raw data layer's specs): what each answers, its parameters and returned
 // fields. A studied provider replaces its connector entries (same id). Private platforms are read only through a
 // user's own connection, so they are not offered here.
 const {SPECS}=await import('@/app/raw/registry');
 for(const s of SPECS){if(s.via?.provider==='connector')continue;
  const about=[s.name,s.publisher,s.coverage].join(' — ');const countries=s.country&&/^[A-Z]{2}$/.test(s.country)?[s.country]:[];
  const rows=Object.entries(s.operations).map(([op,o])=>({item:op,operation:op,kind:'studied',countries,
   params:Object.fromEntries(Object.entries(o.params).map(([k,p])=>[k,p.means+(p.required?' (required)':'')])),
   name:about+' — '+op+': '+o.means+' Returns: '+o.returns.fields.map(f=>f.name+' ('+f.means+(f.unit?', '+f.unit:'')+')').join('; ')}));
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
 return {entries:n,sources:profiles.length+PUBLIC_SOURCES.length+SPECS.length};
}

// Search the catalog: entries ranked by how well their description matches the words (what is wanted: "unemployment
// rate", "lake area"), refined by the kind of thing; a country favours sources covering it; a source whose host failed
// every call in the last two weeks goes down, one that answers goes up.
// How many sources were recorded for a node of the site map.
export async function sourcesOfNode(db:{query:<T>(s:string,p?:unknown[])=>Promise<{rows:T[]}>},node:string):Promise<number>{
 return Number((await db.query<{n:number}>('select count(*)::int n from sources where topic_id=$1::uuid',[node])).rows[0]?.n||0);
}
export async function searchCatalog(db:Queryable,{what,kind='',country='',curated=false}:{what:string;kind?:string;country?:string;curated?:boolean},limit=20):Promise<Row[]>{
 const words=(t:string)=>t.toLowerCase().replace(/[_\-]/g,' ').split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>2).slice(0,8);
 const fieldQ=what.split(/[,;]/).map(f=>words(f)).filter(w=>w.length).map(w=>'('+w.join(' & ')+')').join(' | ');
 const findQ=words(kind).join(' | ');
 if(!fieldQ&&!findQ)return [];
 const place=country?[country]:[];
 const main=fieldQ||findQ,extra=findQ||fieldQ;
 return (await db.query<Row>(`with h as (select host, sum(calls) calls, sum(ok) ok from source_health where day > current_date - 14 group by host),
   c as (select source, item, name, operation, params, kind, countries,
    2*ts_rank(to_tsvector('simple', name), to_tsquery('simple', $1)) + ts_rank(to_tsvector('simple', name), to_tsquery('simple', $4))
    + case when $2::text[] <> '{}' and countries && $2::text[] then 0.3 else 0 end score,
    regexp_replace(lower(source),'^https?://(www[.])?([^/:]+).*$','\\2') host
    from source_index where to_tsvector('simple', name) @@ to_tsquery('simple', $1)
     and ($5::boolean is false or (kind='studied' and source not like 'portal:%' and source not like 'private:%')) order by score desc limit $3*4)
   select c.source, c.item, c.name, c.operation, c.params, c.kind, c.countries,
    c.score + case when h.calls >= 3 and h.ok = 0 then -1 when h.calls >= 3 then 0.3*h.ok::float/h.calls else 0 end
     + case when r.status = 'ok' then 0.4 when r.status = 'failing' then -0.6 else 0 end score
   from c left join h on h.host = c.host left join raw_sources r on r.id = c.source order by 8 desc limit $3`,[main,place,limit,extra,curated])).rows.map(brief);
}

// An entry as the asker sees it: the source, the item (a dataflow or operation), what it offers, how to call it.
const brief=(c:Row)=>({source:c.source,item:c.item,operation:c.operation||'',params:c.params||{},about:String(c.name).slice(0,400),kind:c.kind,countries:c.countries,score:c.score});
