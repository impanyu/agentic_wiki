import type {Queryable} from '@/app/entity-db/client';
import {getTopic} from '@/app/entity-db/repo';
// What is left of the topic-team manager: the platform's small key-value state, the team queue's entry (the designed
// topic tree still queues its leaves) and the editors' subtopic proposals. Planning itself is the work queue's (app/work).
export async function getState(db:Queryable,key:string):Promise<Record<string,unknown>|null>{
 const r=await db.query<{value:Record<string,unknown>}>('select value from platform_state where key=$1::text',[key]);return r.rows[0]?.value??null;
}
export async function setState(db:Queryable,key:string,value:Record<string,unknown>):Promise<void>{
 await db.query('insert into platform_state(key,value,updated_at) values ($1::text,$2::jsonb,now()) on conflict (key) do update set value=excluded.value, updated_at=now()',[key,JSON.stringify(value)]);
}
// A topic team waits in the queue (a slug already queued or done is left alone).
// A topic already queued or running is left alone; one that ran before is queued again (a later pass).
export async function enqueueTeam(db:Queryable,{slug,name,brief,parentSlug=null,priority=0,note=''}:{slug:string;name:string;brief:string;parentSlug?:string|null;priority?:number;note?:string}):Promise<boolean>{
 const r=await db.query(`insert into team_queue(slug,name,brief,parent_slug,priority,note) values ($1::text,$2::text,$3::text,$4::text,$5::int,$6::text)
  on conflict (slug) do update set status='queued', priority=excluded.priority, note=excluded.note, brief=excluded.brief, created_at=now(), started_at=null, finished_at=null
  where team_queue.status in ('done','failed') returning slug`,[slug,name.slice(0,200),brief.slice(0,4000),parentSlug,priority,note.slice(0,300)]);
 return r.rows.length>0;
}

// ───────────── subtopic proposals ─────────────
// A topic's editor proposes how its field divides further (each subtopic gets its own team); the manager approves,
// rejects or asks for a revision in the daily review, keeping the tree consistent. Ordinary sub-rankings (filters
// within a topic) stay the editor's own decision.
export type Proposal={id:string;parent:string;slug:string;name:string;division?:string;basis:string;brief:string;why:string;at:string};
export async function listProposals(db:Queryable):Promise<Proposal[]>{const v=await getState(db,'topic_proposals');return Array.isArray(v?.items)?v!.items as Proposal[]:[];}
// A node of the tree lists at most this many subtopics directly; past it, they are grouped under intermediate
// topics (universities → universities in Africa → universities in Nigeria), so every level stays browsable.
export const MAX_CHILDREN=Number(process.env.TREE_MAX_CHILDREN||30);
const childCount=async(db:Queryable,slug:string)=>Number((await db.query<{n:number}>(`select count(*)::int n from topics c join topics p on p.id=c.parent_id where p.slug=$1::text and c.status<>'archived'`,[slug])).rows[0]?.n||0);
const normDiv=(s:string)=>String(s||'').toLowerCase().replace(/^\s*by\s+/,'').replace(/[^a-z0-9]+/g,' ').trim();
export async function proposeSubtopics(db:Queryable,parent:string,items:Omit<Proposal,'id'|'parent'|'at'>[]){
 const list=await listProposals(db);let added=0;
 for(const x of items){
  const slug=String(x.slug||'').toLowerCase().trim();
  if(!/^[a-z0-9][a-z0-9-]{1,60}$/.test(slug))throw Error('slug: lower-case words joined by hyphens ("vineyard-tractors").');
  if(!String(x.basis||'').trim())throw Error(slug+': basis — name the established classification this split follows and its source.');
  if(String(x.brief||'').length<40)throw Error(slug+': brief — what the subtopic ranks, its universe and likely sources (40+ characters).');
  if(list.some(p=>p.slug===slug)||await getTopic(db,slug))continue;
  {const {checkTrunkSplit}=await import('./trunk');await checkTrunkSplit(db,parent,String((x as {division?:string}).division||''));
   const other=list.find(p=>p.parent===parent&&p.division&&normDiv(p.division)!==normDiv(String((x as {division?:string}).division||'')));if(other)throw Error(`${slug}: division differs from the waiting proposal ${other.slug} ("${other.division}"); one criterion per node.`);}
  if(await childCount(db,parent)+added>=MAX_CHILDREN)throw Error(`${parent} already has ${MAX_CHILDREN} or more subtopics: propose an intermediate grouping first (e.g. by region or class), then the subtopics under it.`);
  list.push({id:Math.random().toString(36).slice(2,10),parent,slug,name:String(x.name||slug).slice(0,120),division:String((x as {division?:string}).division||'').slice(0,120),basis:String(x.basis).slice(0,600),brief:String(x.brief).slice(0,2000),why:String(x.why||'').slice(0,600),at:new Date().toISOString()});added++;
 }
 await setState(db,'topic_proposals',{items:list.slice(-300)});
 return {proposed:added,waiting:list.length,note:'The manager decides in its daily review; the decision appears in team_state → topic.decisions.'};
}
