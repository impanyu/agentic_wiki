import {background} from '@/app/entity-db/client';
import {timingSafeEqual} from 'node:crypto';
import {reply} from '@/db/store';
// The scheduler's heartbeat: called once a minute by scripts/start.mjs with a per-boot secret; starts the due
// background work and returns immediately.
// The heartbeat's work runs in the background lane (its own database connections, never the readers').
export function POST(request:Request){return background(()=>handlePost(request));}
async function handlePost(request:Request){
 const token=process.env.LIVE_AGENT_TICK_TOKEN||'',given=request.headers.get('x-live-agent-token')||'';
 if(!token||given.length!==token.length||!timingSafeEqual(Buffer.from(given),Buffer.from(token)))return reply({error:'Forbidden.'},403);
 try{
  // The crawler runs due recipes on the same heartbeat (one at a time, in the background).
  if(process.env.RANKWIKI_ROLE==='teams'){void import('@/app/teams/schedule').then(m=>m.runTeams()).catch(e=>console.error('team tick failed',e instanceof Error?e.message:e));return reply({started:0});}
  // Every background program is a job (app/jobs): the dispatcher starts the ones whose timer or event is due.
  const jobs=process.env.JOBS!=='0'&&process.env.WORK_TASKS==='1';
  if(jobs)void (async()=>{const {entityDb}=await import('@/app/entity-db/client');const {dispatch}=await import('@/app/jobs/store');await dispatch(await entityDb());
   if(process.env.WORK_IN_WORKER==='1'){const {runWork}=await import('@/app/work/runner');await runWork();}})().catch(e=>console.error('job tick failed',e instanceof Error?e.message:e));
  return reply({started:0});
 }catch(e){console.error('Tick failed',e instanceof Error?e.message:e);return reply({error:'tick failed'},503);}
}
