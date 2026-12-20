import type {Db,Row} from './db';import type {Caller} from './layers';
// Feeds: how a class of the data layer gets its data from the sources. A source (the way in) only knows how to be
// asked; which class its rows become, which column is which field, which column names the object, how often — that
// is said here, by the data layer, one feed per (class, source operation). A class may have many feeds (several
// sources filling one class), and one source operation may feed many classes.
//
// Running a feed is the same step as taking in a file (import.ts takeRows): objects not there are made, those there
// are changed where they differ, the same rows again change nothing; every change says which source it came from.
// A feed that is off does not run by itself; it can still be run by hand. A source on trial feeds at most 200 rows at a time. When a feed last ran is kept beside it (feed_runs), not in
// the feed itself, so running it does not make a new version of what the data layer wrote.
const EVERY=/^(\d{1,4})(m|h|d)$/;
const msOf=(every:string):number=>{const m=EVERY.exec(every);return m?Number(m[1])*({m:60_000,h:3600_000,d:86400_000})[m[2] as 'm'|'h'|'d']:0;};
export async function checkFeed(db:Db,c:Caller,next:Row):Promise<void>{
 const o=await import('./objects');
 const k=await o.describe(db,c,{name:String(next.class||'')}).catch(()=>null) as {class:string;layer:string;by:string;fields:{key:string;type?:string}[]}|null;
 if(!k)throw new Error('class names the class this feed fills (no class "'+String(next.class||'')+'").');
 if(k.layer!=='data'&&k.layer!=='refine')throw new Error('A feed fills a class of the data layer; "'+k.class+'" is of the '+k.layer+' layer.');
 const s=await o.get(db,c,{class:'source',id:String(next.source||'')}).catch(()=>null) as Row|null;
 if(!s)throw new Error('source names the source it asks (no source "'+String(next.source||'')+'"; source.list({}) lists them).');
 const ops=(s.operations||{}) as Record<string,{params?:{name:string}[]}>;const op=ops[String(next.operation||'')];
 if(!op)throw new Error('operation is one of the source\'s operations: '+(Object.keys(ops).sort().join(', ')||'(it has none yet)')+'.');
 if(next.params!==undefined&&next.params!==null){if(typeof next.params!=='object'||Array.isArray(next.params))throw new Error('params is an object: {"year": 2026}.');
  for(const p of Object.keys(next.params as Row))if(!(op.params||[]).some(x=>x.name===p))throw new Error('The operation has no parameter "'+p+'". Its parameters: '+((op.params||[]).map(x=>x.name).join(', ')||'(none)')+'.');}
 if(next.map!==undefined&&next.map!==null){if(typeof next.map!=='object'||Array.isArray(next.map))throw new Error('map is an object, field ← column: {"name": "title"}.');
  for(const f of Object.keys(next.map as Row))if(!k.fields.some(x=>x.key===f))throw new Error('map names "'+f+'", which is not a field of '+k.class+'.');}
 if((s as Row).per_user===true&&!next.connection)throw new Error('The source "'+String(next.source)+'" is asked per user: name whose account with connection (connection.mine({}) lists them).');
 if((s as Row).per_user!==true&&next.connection)throw new Error('The source "'+String(next.source)+'" is not asked per user: leave connection out.');
 if(next.match!==undefined&&next.match!==null&&String(next.match)!==''&&!k.fields.some(x=>x.key===String(next.match)))throw new Error('match names the field the key column is matched against; "'+String(next.match)+'" is not a field of '+k.class+'.');
 if(next.refs!==undefined&&next.refs!==null){if(typeof next.refs!=='object'||Array.isArray(next.refs))throw new Error('refs is an object: {"country": {"by": "iso2"}} — the ref field, and the field of the class it points to that the source gives.');
  for(const f of Object.keys(next.refs as Row))if(!(k.fields as {key:string;type?:string}[]).some(x=>x.key===f&&x.type==='ref'))throw new Error('refs names "'+f+'", which is not a ref field of '+k.class+'.');}
 if(next.every!==undefined&&next.every!==null&&String(next.every)!==''&&!msOf(String(next.every)))throw new Error('every is how often it runs: "30m", "6h", "1d" — or leave it out to run it by hand.');
 if(next.status!==undefined&&next.status!==null&&!['on','off'].includes(String(next.status)))throw new Error('status is on or off.');
}
export async function run(db:Db,c:Caller,a:{id?:unknown;dry?:unknown;reason?:unknown}):Promise<Row>{
 const o=await import('./objects');const {ask}=await import('./sources');const {takeRows}=await import('./import');
 const f=await o.get(db,c,{class:'feed',id:String(a.id||'')}) as Row;
 const started=new Date().toISOString();let result:Row;
 try{
  const got=await ask(db,c,{id:f.source,operation:f.operation,params:f.params,limit:1,...(f.connection?{connection:f.connection}:{})});const owner=(got as Row).readers as string[]|undefined;
  const src=await o.get(db,c,{class:'source',id:String(f.source)}) as Row;const trial=String(src.status||'trial')==='trial';
  const table=trial&&got.table.rows.length>200?{...got.table,rows:got.table.rows.slice(0,200)}:got.table;
  const taken=await takeRows(db,c,{class:String(f.class),table,key:f.key||undefined,map:f.map||undefined,match:f.match||undefined,refs:f.refs||undefined,...(f.create===false?{create:false}:{}),...(owner?{readers:owner,prefix:owner[0]+':'+String(f.source)+':'}:{}),reason:String(a.reason||'fed from the source'),dry:a.dry===true,
   origin:'from the source '+f.source+', '+f.operation+'; feed '+f.id+(got.licence?'; licence: '+got.licence:''),numbered:String(f.source)+'.'+String(f.operation)});
  result={ok:true,feed:f.id,source:f.source,operation:f.operation,url:got.url,fetched_at:got.fetched_at,licence:got.licence,...taken,...(trial&&got.table.rows.length>200?{trial:'The source is on trial: 200 of '+got.table.rows.length+' rows were taken. Turn the source on to take them all.'}:{})};
 }catch(e){result={ok:false,feed:f.id,source:f.source,operation:f.operation,problem:String((e as Error).message)};}
 if(!a.dry)await db.query(`insert into feed_runs(feed,at,ok,result,failures) values ($1,$2,$3,$4::jsonb,case when $3 then 0 else 1 end) on conflict (feed) do update set at=excluded.at, ok=excluded.ok, result=excluded.result, failures=case when excluded.ok then 0 else feed_runs.failures+1 end`,[String(f.id),started,result.ok===true,JSON.stringify(result)]);
 return result;
}
// The feeds whose time has come are run, oldest first; one that fails is told and does not stop the others.
export async function runDue(db:Db,c:Caller,a:{limit?:unknown}={}):Promise<Row>{
 const o=await import('./objects');const feeds=((await o.list(db,c,{class:'feed',limit:500} as never)) as {rows:Row[]}).rows.filter(f=>String(f.status||'on')==='on'&&msOf(String(f.every||'')));
 const last=new Map((await db.query<{feed:string;at:Date}>('select feed, at from feed_runs')).rows.map(r=>[r.feed,new Date(r.at).getTime()]));
 const due=feeds.filter(f=>Date.now()-(last.get(String(f.id))||0)>=msOf(String(f.every))).sort((x,y)=>(last.get(String(x.id))||0)-(last.get(String(y.id))||0)).slice(0,Math.min(50,Math.max(1,Number(a.limit)||10)));
 const ran:Row[]=[];for(const f of due){const r=await run(db,c,{id:f.id});ran.push(r.ok?{feed:f.id,created:r.created,updated:r.updated,same:r.same,failed:(r.failed as unknown[]).length}:{feed:f.id,problem:r.problem});}
 return {feeds:feeds.length,due:due.length,ran,failed:ran.filter(r=>r.problem).map(r=>r.feed)};
}
export async function state(db:Db,a:{id?:unknown}):Promise<Row>{
 const rows=(await db.query<Row>(`select feed, at, ok, failures, result from feed_runs${a.id?' where feed = $1':''} order by at desc limit 500`,a.id?[String(a.id)]:[])).rows;
 return {rows:rows.map(r=>({...r,at:r.at instanceof Date?r.at.toISOString():r.at}))};
}
