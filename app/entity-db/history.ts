import type {EntityDb} from './client';
import {DATA_TABLES} from './schema';
// Going back: the stored data as it was at a moment. The database records every change to the data tables
// (data_history, written by triggers: schema version 68) and the object model every change to the classes agents made
// (object_changes). Going back undoes, newest first, everything recorded after the moment. It is itself recorded, so
// it can be undone the same way. What is worked out from the data (counts, ranks, pages, search vectors) is not put
// back: the jobs that build it run again.
type Row=Record<string,unknown>;
const q=(s:string)=>'"'+s.replace(/"/g,'""')+'"';
export type BackPlan={at:string;tables:{table:string;records:number;rows:number}[];total:number};
export async function dataSince(db:EntityDb,at:string):Promise<BackPlan>{
 const r=(await db.query<{tbl:string;records:number;rows:number}>(`select tbl, count(*)::int records, coalesce(sum(rows),0)::int rows from data_history where at > $1::timestamptz group by 1 order by 1`,[at])).rows;
 return {at,tables:r.map(x=>({table:x.tbl,records:x.records,rows:x.rows})),total:r.reduce((n,x)=>n+x.rows,0)};
}
const count=async(db:EntityDb,sql:string,params:unknown[])=>Number((await db.query<{n:number}>(`with d as (${sql}) select count(*)::int n from d`,params)).rows[0]?.n||0);
// Undo one record.
async function undo(db:EntityDb,r:{tbl:string;action:string;data:unknown}):Promise<number>{
 const t=DATA_TABLES.find(x=>x.table===r.tbl);if(!t)return 0;
 const T=q(t.table),data=JSON.stringify(r.data),fields=t.fields||[];
 const keyRec=(k:string)=>'jsonb_build_object('+t.key.map((c,i)=>`'${c}', ${k}->${i}`).join(', ')+')';
 const onKey=t.key.map(c=>`t.${q(c)} = x.${q(c)}`).join(' and ');
 if(r.action==='insert'){ // what was added goes
  return count(db,`delete from ${T} t using (select (jsonb_populate_record(null::${T}, ${keyRec('k')})).* from jsonb_array_elements($1::jsonb) k) x where ${onKey} returning 1`,[data]);}
 if(r.action==='delete'){ // what was removed comes back (unless something with that key is there again)
  const cols=[...t.key,...t.cols,...fields].map(q).join(', ');
  return count(db,`insert into ${T} (${cols}) select ${cols} from jsonb_populate_recordset(null::${T}, $1::jsonb) on conflict do nothing returning 1`,[data]);}
 if(r.action!=='update')return 0;
 // What was changed gets its earlier values: rows grouped by which columns changed, one statement per group.
 const groups=new Map<string,Row[]>();
 for(const it of r.data as {key:unknown[];was:Row}[]){
  const was=it.was||{};const cols=t.cols.filter(c=>c in was),fs=fields.filter(f=>was[f]&&typeof was[f]==='object'&&Object.keys(was[f] as Row).length);
  if(!cols.length&&!fs.length)continue;
  const rec:Row=Object.fromEntries(t.key.map((c,i)=>[c,it.key[i]]));for(const c of cols)rec[c]=was[c];for(const f of fs)rec[f]=was[f];
  const g=[...cols,'|',...fs].join(',');if(!groups.has(g))groups.set(g,[]);groups.get(g)!.push(rec);}
 let n=0;
 for(const [g,recs] of groups){const [cs,fs]=g.split('|').map(s=>s.split(',').filter(Boolean));
  const set=[...cs.map(c=>`${q(c)} = x.${q(c)}`),...fs.map(f=>`${q(f)} = (coalesce(t.${q(f)},'{}'::jsonb) - (select coalesce(array_agg(e.key),'{}'::text[]) from jsonb_each(x.${q(f)}) e where e.value = 'null'::jsonb))
    || (select coalesce(jsonb_object_agg(e.key, e.value),'{}'::jsonb) from jsonb_each(x.${q(f)}) e where e.value <> 'null'::jsonb)`)].join(', ');
  n+=await count(db,`update ${T} t set ${set} from jsonb_populate_recordset(null::${T}, $1::jsonb) x where ${onKey} returning 1`,[JSON.stringify(recs)]);}
 return n;
}
// Put the stored data back to how it was at a moment. {dry: true} only counts what would be undone.
export async function dataBackTo(db:EntityDb,a:{at:string;dry?:boolean;limit?:number}):Promise<Row>{
 const plan=await dataSince(db,a.at);if(a.dry)return {...plan,dry:true};
 const top=Number((await db.query<{n:string}>('select coalesce(max(n),0) n from data_history')).rows[0].n);
 const done:Record<string,number>={};let last=top+1,records=0;const failed:Row[]=[];const cap=a.limit??200_000;
 for(;;){
   const batch=(await db.query<{n:string;tbl:string;action:string;data:unknown}>(`select n, tbl, action, data from data_history where at > $1::timestamptz and n < $2 and n <= $3 order by n desc limit 50`,[a.at,last,top])).rows;
   if(!batch.length)break;
   for(const r of batch){last=Number(r.n);
    try{done[r.tbl]=(done[r.tbl]||0)+await undo(db,r);}catch(e){failed.push({record:last,table:r.tbl,action:r.action,error:String((e as Error).message).slice(0,300)});}
    if(++records>=cap)break;}
  if(records>=cap)break;}
 return {at:a.at,records,rows:done,failed:failed.slice(0,50),...(records>=cap?{more:'not finished: '+cap+' records undone, run it again'}:{}),
  note:'What is worked out from the data (counts, ranks, pages, search vectors) is rebuilt by its jobs.'};
}
// Records older than the days kept are dropped: the data cannot go back further than that.
export async function pruneDataHistory(db:EntityDb,days:number):Promise<number>{
 return Number((await db.query<{n:number}>(`with d as (delete from data_history where at < now() - $1::float8 * interval '1 day' returning 1) select count(*)::int n from d`,[days])).rows[0]?.n||0);
}
