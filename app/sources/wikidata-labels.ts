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
 let named=0,failed=0,after=String(st.after||'00000000-0000-0000-0000-000000000000');
 for(let i=0;i<rows.length;i+=50){
  const part=rows.slice(i,i+50).filter(r=>/^Q\d+$/.test(r.q));let list=[...new Set(part.map(r=>r.q))];let ents:Record<string,any>|null=null;
  for(let t=0;t<10&&list.length;t++){
   const j=await h.json('https://www.wikidata.org/w/api.php?'+new URLSearchParams({action:'wbgetentities',ids:list.join('|'),props:'labels',format:'json'}),{noCache:true,retries:2,timeoutMs:60_000}).catch(()=>null);
   if(j?.error?.code==='no-such-entity'&&j.error.id){list=list.filter(q=>q!==j.error.id);continue;}
   ents=j?.entities||null;break;
  }
  // A failed call leaves the cursor before this batch: the next run tries it again (a silent skip once marked a
  // whole pass done while 90,000 names were still ids).
  if(!ents){failed+=part.length;break;}
  for(const r of part){const label=pickLabel(ents[r.q]?.labels);if(!label||/^Q\d+$/.test(label))continue;
   const u=await db.query(`update entities set name=$2, ids = ids || jsonb_build_object('wikidata',$3::text), aliases=ent_merge_aliases($2, aliases || array[$3::text]), updated_at=now() where id=$1::uuid and name ~ '^Q[0-9]+$'`,[r.id,label.slice(0,300),r.q]).catch(()=>({rowCount:0}));
   named+=(u as {rowCount?:number}).rowCount||0;}
  after=rows[Math.min(i+49,rows.length-1)].id;
  await setState(db,'wd-labels.cursor',{after});
 }
 console.log('[wd-labels]',JSON.stringify({named,failed,batch:rows.length}));
 return {named,left:rows.length-named,failed};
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
