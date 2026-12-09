import type {Queryable} from '@/app/entity-db/client';
// Refinery: an entity is named by what readers call it, never by an identifier. Loads that took a Wikidata id where the
// label was missing (a SPARQL query without the label service, an item with no English label) left names like
// "Q1244908". This job resolves them: the English label, else the label in the entity's own or any other language;
// the id stays in ids.wikidata. Entities whose item has no label at all are left for the audit (named by their source).
// Every hour, a few thousand.
export function pickLabel(labels:Record<string,{value:string}>|undefined,prefer:string[]=['en','en-gb','en-us']):string|null{
 if(!labels)return null;for(const l of prefer)if(labels[l]?.value)return labels[l].value;
 const any=Object.values(labels).find(x=>x?.value);return any?.value||null;
}
export async function resolveIdNames(db:Queryable,{batch=Number(process.env.WD_LABEL_BATCH||5000)}:{batch?:number}={}):Promise<{named:number;left:number;failed:number}>{
 if(!(batch>0))return {named:0,left:0,failed:0};
 const {getState,setState}=await import('@/app/teams/manager');const st=(await getState(db,'wd-labels.cursor'))||{};
 // Rest a week only when nothing was left to name at the last pass.
 if(st.doneAt&&Date.now()-Date.parse(String(st.doneAt))<7*86400_000)return {named:0,left:0,failed:0};
 const rows=(await db.query<{id:string;q:string}>(`select id, coalesce(ids->>'wikidata', name) q from entities where name ~ '^Q[0-9]+$' and id > $2::uuid order by id limit $1`,[batch,String(st.after||'00000000-0000-0000-0000-000000000000')])).rows;
 if(!rows.length){
  // The end of a pass: start again from the beginning while any remain (items whose labels could not be fetched).
  const left=Number((await db.query<{n:number}>(`select count(*)::int n from entities where name ~ '^Q[0-9]+$'`)).rows[0]?.n||0);
  await setState(db,'wd-labels.cursor',left?{after:null}:{after:null,doneAt:new Date().toISOString()});return {named:0,left,failed:0};}
 const {createFetcher}=await import('@/app/public-data/fetcher');const {httpsTransport}=await import('@/app/public-data/transport');
 const h=createFetcher({transport:httpsTransport,cacheMs:0});
 let named=0,failed=0,after=String(st.after||'00000000-0000-0000-0000-000000000000');const renamed:string[]=[];
 for(let i=0;i<rows.length;i+=50){
  // A real item id has no leading zero ("Q07666" is another scheme's code, and the API refuses the whole call).
  const part=rows.slice(i,i+50).filter(r=>/^Q[1-9]\d*$/.test(r.q));if(!part.length){after=rows[Math.min(i+49,rows.length-1)].id;continue;}let list=[...new Set(part.map(r=>r.q))];let ents:Record<string,any>|null=null;
  for(let t=0;t<60&&list.length;t++){
   const j=await h.json('https://www.wikidata.org/w/api.php?'+new URLSearchParams({action:'wbgetentities',ids:list.join('|'),props:'labels',format:'json'}),{noCache:true,retries:2,timeoutMs:60_000}).catch(()=>null);
   if(j?.error?.code==='no-such-entity'&&j.error.id){list=list.filter(q=>q!==j.error.id);if(!list.length)ents={};continue;}
   ents=j?.entities||null;break;
  }
  // A failed call leaves the cursor before this batch: the next run tries it again (a silent skip once marked a
  // whole pass done while 90,000 names were still ids).
  if(!ents){failed+=part.length;break;}
  for(const r of part){const label=pickLabel(ents[r.q]?.labels);if(!label||/^Q\d+$/.test(label))continue;
   renamed.push(r.id);
   const u=await db.query(`update entities set name=$2, ids = ids || jsonb_build_object('wikidata',$3::text), aliases=ent_merge_aliases($2, aliases || array[$3::text]), updated_at=now() where id=$1::uuid and name ~ '^Q[0-9]+$'`,[r.id,label.slice(0,300),r.q]).catch(()=>({rowCount:0}));
   named+=(u as {rowCount?:number}).rowCount||0;}
  after=rows[Math.min(i+49,rows.length-1)].id;
  await setState(db,'wd-labels.cursor',{after});
 }
 // A member named at last gets its page.
 if(renamed.length){const {refreshPages}=await import('@/app/entity-db/repo');await refreshPages(db as never,{ids:renamed}).catch(()=>{});}
 console.log('[wd-labels]',JSON.stringify({named,failed,batch:rows.length}));
 return {named,left:rows.length-named,failed};
}

// Titles and Wikidata items of IMDb ids (P345), 200 per query: imdb → {item, label}.
export async function titlesForImdb(imdbIds:string[]):Promise<Map<string,{item:string;label:string}>>{
 const out=new Map<string,{item:string;label:string}>();const all=[...new Set(imdbIds.filter(x=>/^tt\d{5,}$/.test(x)))].slice(0,20000);if(!all.length)return out;
 const {createFetcher}=await import('@/app/public-data/fetcher');const {httpsTransport}=await import('@/app/public-data/transport');
 const h=createFetcher({transport:httpsTransport,cacheMs:3600_000});
 for(let i=0;i<all.length;i+=200){const part=all.slice(i,i+200);
  const q=`SELECT ?imdb ?item ?label WHERE { VALUES ?imdb { ${part.map(x=>'"'+x+'"').join(' ')} } ?item wdt:P345 ?imdb . OPTIONAL { ?item rdfs:label ?label FILTER(LANG(?label)="en") } }`;
  const j=await h.json('https://query.wikidata.org/sparql?'+new URLSearchParams({query:q,format:'json'}),{retries:2,timeoutMs:90_000,headers:{Accept:'application/sparql-results+json'}}).catch(()=>null);
  for(const b of (j?.results?.bindings||[]) as Record<string,{value:string}>[]){const imdb=b.imdb?.value,item=String(b.item?.value||'').split('/').pop()||'';if(imdb&&item&&!out.has(imdb))out.set(imdb,{item,label:b.label?.value||''});}
 }
 return out;
}

// Names that are IMDb ids (tt…): the Wikidata item with that IMDb id (P345) gives the title and the item id. When that
// item is already another member, the two are one thing: the pair goes to the resolver instead of a rename.
export async function resolveImdbNames(db:Queryable,{batch=4000}:{batch?:number}={}):Promise<{named:number;pairs:number;failed:number}>{
 const rows=(await db.query<{id:string;type:string;name:string}>(`select id, type, name from entities where name ~ '^tt[0-9]{5,}$' order by id limit $1`,[batch])).rows;
 const {createFetcher}=await import('@/app/public-data/fetcher');const {httpsTransport}=await import('@/app/public-data/transport');
 const h=createFetcher({transport:httpsTransport,cacheMs:0});let named=0,pairs=0,failed=0;const renamedI:string[]=[];
 for(let i=0;i<rows.length;i+=200){const part=rows.slice(i,i+200);
  const q=`SELECT ?imdb ?item ?label WHERE { VALUES ?imdb { ${part.map(r=>'"'+r.name+'"').join(' ')} } ?item wdt:P345 ?imdb . OPTIONAL { ?item rdfs:label ?label FILTER(LANG(?label)="en") } }`;
  const j=await h.json('https://query.wikidata.org/sparql?'+new URLSearchParams({query:q,format:'json'}),{noCache:true,retries:2,timeoutMs:90_000,headers:{Accept:'application/sparql-results+json'}}).catch(()=>null);
  if(!j?.results?.bindings){failed+=part.length;continue;}
  const by=new Map<string,{item:string;label:string}>();
  for(const b of j.results.bindings as Record<string,{value:string}>[]){const imdb=b.imdb?.value,item=String(b.item?.value||'').split('/').pop()||'';if(imdb&&item&&!by.has(imdb))by.set(imdb,{item,label:b.label?.value||''});}
  for(const r of part){const m=by.get(r.name);if(!m)continue;
   const other=(await db.query<{id:string}>(`select id from entities where ids ? 'wikidata' and ids->>'wikidata'=$1 and id<>$2::uuid limit 1`,[m.item,r.id])).rows[0];
   if(other){await db.query(`insert into entity_candidates(a,b,reason) values ($1::uuid,$2::uuid,'id') on conflict do nothing`,[r.id,other.id]).catch(()=>{});pairs++;continue;}
   if(!m.label||/^Q\d+$/.test(m.label))continue;
   const u=await db.query(`update entities set name=$2, ids = ids || jsonb_build_object('wikidata',$3::text,'imdb',$4::text), aliases=ent_merge_aliases($2, aliases || array[$4::text]), updated_at=now() where id=$1::uuid and name ~ '^tt[0-9]+$'`,[r.id,m.label.slice(0,300),m.item,r.name]).catch(()=>({rowCount:0}));
   named+=(u as {rowCount?:number}).rowCount||0;renamedI.push(r.id);}
 }
 if(renamedI.length){const {refreshPages}=await import('@/app/entity-db/repo');await refreshPages(db as never,{ids:renamedI}).catch(()=>{});}
 console.log('[imdb-names]',JSON.stringify({named,pairs,failed,batch:rows.length}));
 return {named,pairs,failed};
}

// Names that are OpenAlex addresses (https://openalex.org/W123…): the record's display name from the OpenAlex API,
// 50 per call; the OpenAlex id is kept. W works, A authors, I institutions, S sources, F funders, P publishers, T topics.
const OPENALEX:Record<string,string>={W:'works',A:'authors',I:'institutions',S:'sources',F:'funders',P:'publishers',T:'topics',C:'concepts'};
export async function resolveOpenAlexNames(db:Queryable,{batch=5000}:{batch?:number}={}):Promise<{named:number;failed:number}>{
 const rows=(await db.query<{id:string;name:string}>(`select id, name from entities where name ~* '^https?://openalex\\.org/[WAISFPTC][0-9]+$' order by id limit $1`,[batch])).rows;
 const {createFetcher}=await import('@/app/public-data/fetcher');const {httpsTransport}=await import('@/app/public-data/transport');
 const h=createFetcher({transport:httpsTransport,cacheMs:0});let named=0,failed=0;const renamed:string[]=[];
 const groups=new Map<string,{id:string;oa:string}[]>();
 for(const r of rows){const oa=r.name.split('/').pop()!.toUpperCase();const g=groups.get(oa[0])||[];g.push({id:r.id,oa});groups.set(oa[0],g);}
 for(const [letter,list] of groups){const kind=OPENALEX[letter];if(!kind)continue;
  for(let i=0;i<list.length;i+=50){const part=list.slice(i,i+50);
   const j=await h.json(`https://api.openalex.org/${kind}?`+new URLSearchParams({filter:'openalex:'+part.map(p=>p.oa).join('|'),select:'id,display_name','per-page':'50'}),{noCache:true,retries:2,timeoutMs:60_000}).catch(()=>null);
   if(!j?.results){failed+=part.length;continue;}
   const by=new Map<string,string>((j.results as {id:string;display_name?:string}[]).map(x=>[String(x.id).split('/').pop()!.toUpperCase(),String(x.display_name||'')]));
   for(const p of part){const title=by.get(p.oa);if(!title||/^https?:/.test(title))continue;
    const u=await db.query(`update entities set name=$2, ids = ids || jsonb_build_object('openalex',$3::text), aliases=ent_merge_aliases($2, aliases), updated_at=now() where id=$1::uuid and name ~* '^https?://openalex'`,[p.id,title.slice(0,300),p.oa]).catch(()=>({rowCount:0}));
    if((u as {rowCount?:number}).rowCount){named++;renamed.push(p.id);}}
  }
 }
 if(renamed.length){const {refreshPages}=await import('@/app/entity-db/repo');await refreshPages(db as never,{ids:renamed}).catch(()=>{});}
 console.log('[openalex-names]',JSON.stringify({named,failed,batch:rows.length}));
 return {named,failed};
}

// Members named in another script on an English site ("Авиакатастрофа в Либерии…"): when their Wikidata item has an
// English label, it becomes the name and the original stays an alias (readers of other languages see translations).
export async function resolveEnglishNames(db:Queryable,{batch=2000}:{batch?:number}={}):Promise<{named:number}>{
 const {getState,setState}=await import('@/app/teams/manager');const st=(await getState(db,'en-names.cursor'))||{};
 if(st.doneAt&&Date.now()-Date.parse(String(st.doneAt))<7*86400_000)return {named:0};
 const rows=(await db.query<{id:string;q:string;name:string}>(`select id, ids->>'wikidata' q, name from entities where has_page and ids ? 'wikidata'
   and name ~ '[\u0370-\u03FF\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]'
   and id > $2::uuid order by id limit $1`,[batch,String(st.after||'00000000-0000-0000-0000-000000000000')]).catch(()=>({rows:[] as {id:string;q:string;name:string}[]}))).rows;
 // A pass over every such member, then a week's rest (new members are named at load).
 if(!rows.length){await setState(db,'en-names.cursor',{after:null,doneAt:new Date().toISOString()});return {named:0};}
 await setState(db,'en-names.cursor',{after:rows[rows.length-1].id});
 const {createFetcher}=await import('@/app/public-data/fetcher');const {httpsTransport}=await import('@/app/public-data/transport');
 const h=createFetcher({transport:httpsTransport,cacheMs:0});let named=0;const renamed:string[]=[];
 for(let i=0;i<rows.length;i+=50){const part=rows.slice(i,i+50).filter(r=>/^Q[1-9]\d*$/.test(r.q));if(!part.length)continue;
  const j=await h.json('https://www.wikidata.org/w/api.php?'+new URLSearchParams({action:'wbgetentities',ids:part.map(r=>r.q).join('|'),props:'labels',languages:'en|en-gb|en-us',format:'json'}),{noCache:true,retries:2,timeoutMs:60_000}).catch(()=>null);
  if(!j?.entities)continue;
  for(const r of part){const en=pickLabel(j.entities[r.q]?.labels,['en','en-gb','en-us']);
   if(!en||en===r.name||/^Q\d+$/.test(en))continue;
   const u=await db.query(`update entities set name=$2, aliases=ent_merge_aliases($2, aliases || array[$3::text]), updated_at=now() where id=$1::uuid and name=$3`,[r.id,en.slice(0,300),r.name]).catch(()=>({rowCount:0}));
   if((u as {rowCount?:number}).rowCount){named++;renamed.push(r.id);}}
 }
 if(renamed.length){const {refreshPages}=await import('@/app/entity-db/repo');await refreshPages(db as never,{ids:renamed}).catch(()=>{});}
 console.log('[en-names]',JSON.stringify({named,batch:rows.length}));
 return {named};
}

// Attribute values that are Wikidata item ids ("country": "Q1014") are names to readers and to filters (a ranking
// narrowed to Liberia matches "Liberia"): each becomes the name of the member holding that item (our own spelling),
// else the item's label. Keys that are identifiers themselves (wikidata_id, *_qid) are left to alignment (ids).
export async function resolveIdAttributeValues(db:Queryable,{limit=400}:{limit?:number}={}):Promise<{values:number;rows:number}>{
 // A slice of the stored entities per run (see nextSlice): the rows holding such a value are found and rewritten by id.
 const sl=await (await import('@/app/entity-db/dedup')).nextSlice(db,'id_attributes',Number(process.env.SWEEP_SLICE)||40000);if(!sl)return {values:0,rows:0};
 const pairs=(await db.query<{id:string;k:string;q:string}>(`select e.id::text id, x.key k, x.value q from entities e, jsonb_each_text(e.attributes) x
   where e.id > $2::uuid and e.id <= $3::uuid and x.value ~ '^Q[1-9][0-9]*$' and x.key !~* '(wikidata|qid|_id$|^id$|^ids?$|identifier)' limit $1`,[limit*20,sl.from,sl.to]).catch(()=>({rows:[] as {id:string;k:string;q:string}[]}))).rows;
 if(!pairs.length)return {values:0,rows:0};
 const qs=[...new Set(pairs.map(p=>p.q))];
 const local=new Map((await db.query<{q:string;name:string}>(`select distinct on (ids->>'wikidata') ids->>'wikidata' q, name from entities where ids ? 'wikidata' and ids->>'wikidata' = any($1::text[]) and name !~ '^Q[0-9]+$' order by ids->>'wikidata', has_page desc`,[qs])).rows.map(r=>[r.q,r.name]));
 const missing=qs.filter(q=>!local.has(q));const labels=missing.length?await labelsFor(missing).catch(()=>new Map<string,string>()):new Map<string,string>();
 let values=0,rows=0;
 for(const p of pairs){const name=local.get(p.q)||labels.get(p.q);if(!name||/^Q\d+$/.test(name))continue;
  const u=await db.query(`update entities set attributes = jsonb_set(attributes, array[$1::text], to_jsonb($3::text)), updated_at = now() where id=$4::uuid and attributes->>$1::text = $2::text`,[p.k,p.q,name,p.id]).catch(()=>({rowCount:0}));
  const n=(u as {rowCount?:number}).rowCount||0;if(n){values++;rows+=n;}}
 console.log('[id-attributes]',JSON.stringify({values,rows,pairs:pairs.length}));
 return {values,rows};
}

// Labels of Wikidata items (50 per call), for loads whose names are ids: the name is resolved before the entity exists.
export async function labelsFor(qids:string[]):Promise<Map<string,string>>{
 const out=new Map<string,string>();const all=[...new Set(qids.filter(q=>/^Q\d+$/.test(q)))].slice(0,20000);if(!all.length)return out;
 const {createFetcher}=await import('@/app/public-data/fetcher');const {httpsTransport}=await import('@/app/public-data/transport');
 const h=createFetcher({transport:httpsTransport,cacheMs:3600_000});
 for(let i=0;i<all.length;i+=50){let list=all.slice(i,i+50);
  for(let t=0;t<10&&list.length;t++){
   const j=await h.json('https://www.wikidata.org/w/api.php?'+new URLSearchParams({action:'wbgetentities',ids:list.join('|'),props:'labels',format:'json'}),{retries:2,timeoutMs:60_000}).catch(()=>null);
   if(j?.error?.code==='no-such-entity'&&j.error.id){list=list.filter(q=>q!==j.error.id);continue;}
   for(const [q,e] of Object.entries<any>(j?.entities||{})){const l=pickLabel(e?.labels);if(l&&!/^Q\d+$/.test(l))out.set(q,l);}break;}}
 return out;
}
