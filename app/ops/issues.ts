import {createHash} from 'node:crypto';
import type {Queryable} from '@/app/entity-db/client';
// Problems the agents and the automation cannot solve themselves. Agents raise them with the report_issue
// tool; the platform raises them on persistent failures (a recipe failing again and again, a team still
// rejected after arbitration, a team run that crashed, the monthly budget reached). One row per distinct
// problem: a repeat raised its count. (History: problems are messages now, see raiseIssue.)
export type Severity='blocker'|'major'|'minor';
export type Issue={id:number;source:string;topic:string;severity:Severity;title:string;detail:string;status:'open'|'resolved'|'ignored';
 occurrences:number;resolution:string;resolvedBy:string;createdAt:string;lastSeenAt:string;resolvedAt:string|null};
const iso=(d:unknown)=>d instanceof Date?d.toISOString():d==null?null:String(d);
const row=(r:Record<string,unknown>):Issue=>({id:Number(r.id),source:String(r.source),topic:String(r.topic||''),severity:r.severity as Severity,title:String(r.title),detail:String(r.detail||''),
 status:r.status as Issue['status'],occurrences:Number(r.occurrences),resolution:String(r.resolution||''),resolvedBy:String(r.resolved_by||''),
 createdAt:iso(r.created_at)!,lastSeenAt:iso(r.last_seen_at)!,resolvedAt:iso(r.resolved_at)});

// A problem a program of the platform found is a message like any other: a request from the platform, put by the
// router in the queue of the layer it belongs to (to; the manager when nobody else owns it). One open message per
// problem (its fingerprint): a repeat while it waits changes nothing. handled: an agent already has it, nothing is
// sent. The table "issues" holds what was recorded before this (read only, on the admin page).
export type Owner='source'|'data'|'refine'|'present'|'audit'|'work';
export async function raiseIssue(db:Queryable,{source,topic='',severity='major',title,detail='',fingerprint,handled=false,to='work'}:{source:string;topic?:string;severity?:Severity;title:string;detail?:string;fingerprint?:string;handled?:boolean;to?:Owner}):Promise<{issue:Issue;isNew:boolean}>{
 const fp=fingerprint||createHash('sha256').update([source,topic,title.toLowerCase().replace(/\d+/g,'#')].join('|')).digest('hex').slice(0,32);
 const now=new Date().toISOString();
 const issue:Issue={id:0,source,topic,severity,title:title.slice(0,300),detail:detail.slice(0,8000),status:'open',occurrences:1,resolution:'',resolvedBy:'',createdAt:now,lastSeenAt:now,resolvedAt:null};
 if(handled)return {issue,isNew:false};
 const {send}=await import('@/app/jobs/store');
 const r=await send(db as never,{topic:'request',to,target:'problem:'+fp.slice(0,80),from:'platform',priority:severity==='blocker'?75:severity==='major'?55:35,
  body:{what:'A program of the platform found a problem that belongs to your layer. Settle it: fix it, or ask the layer that can (a request). What you cannot settle goes to the manager'+(to==='work'?'; you are the manager: only what a person must do goes to the administrators':'')+'.',found_by:source,about:topic,title:issue.title,detail:issue.detail.slice(0,3000),severity}})
  .catch(e=>{console.warn('problem not sent',(e as Error).message);return null;});
 return {issue,isNew:Boolean(r?.queued?.created)};
}
export async function listIssues(db:Queryable,{status='open',limit=200}:{status?:'open'|'resolved'|'ignored'|'all';limit?:number}={}):Promise<Issue[]>{
 const r=await db.query(`select * from issues where ($1::text = 'all' or status = $1::text) order by case severity when 'blocker' then 0 when 'major' then 1 else 2 end, last_seen_at desc limit $2::int`,[status,limit]);
 return r.rows.map(row);
}
export async function resolveIssue(db:Queryable,id:number,{status,resolution,by}:{status:'resolved'|'ignored'|'open';resolution:string;by:string}):Promise<void>{
 await db.query(`update issues set status=$2::text, resolution=$3::text, resolved_by=$4::text, resolved_at=case when $2::text='open' then null else now() end where id=$1::bigint`,[id,status,resolution.slice(0,4000),by.slice(0,200)]);
}
export async function issueCounts(db:Queryable):Promise<Record<string,number>>{
 const r=await db.query<{severity:string;n:number}>("select severity, count(*)::int n from issues where status='open' group by severity");
 return Object.fromEntries(r.rows.map(x=>[x.severity,x.n]));
}
// A message the manager put before the administrators (their inbox on the admin page): told through the same channels.
export async function notifyAdmins(m:{from:string;about:string;title:string;detail:string;severity:string}):Promise<void>{
 const {notifyIssue}=await import('./notify');const sev=(['blocker','major','minor'].includes(m.severity)?m.severity:'major') as Severity;
 await notifyIssue({id:0,source:m.from,topic:m.about,severity:sev,title:m.title,detail:m.detail,status:'open',occurrences:1,resolution:'',resolvedBy:'',createdAt:'',lastSeenAt:'',resolvedAt:null},'/admin?tab=inbox').catch(e=>console.warn('admin notify failed',(e as Error).message));
}
