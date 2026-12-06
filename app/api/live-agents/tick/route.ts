import {background} from '@/app/entity-db/client';
import {timingSafeEqual} from 'node:crypto';
import {reply} from '@/db/store';
import {dueLiveAgents,runLiveAgent,runningLiveAgents} from '@/app/live-agent/service';
import {PUBLIC_EDITION} from '@/app/edition';
// Called once a minute by scripts/start.mjs with a per-boot secret; starts due live agent runs
// in the background (at most two at a time) and returns immediately.
const MAX_CONCURRENT=2;
// The heartbeat's work runs in the background lane (its own database connections, never the readers').
export function POST(request:Request){return background(()=>handlePost(request));}
async function handlePost(request:Request){
 const token=process.env.LIVE_AGENT_TICK_TOKEN||'',given=request.headers.get('x-live-agent-token')||'';
 if(!token||given.length!==token.length||!timingSafeEqual(Buffer.from(given),Buffer.from(token)))return reply({error:'Forbidden.'},403);
 try{
  // Public edition: the crawler runs due recipes on the same heartbeat (one at a time, in the background).
  if(PUBLIC_EDITION&&process.env.RANKWIKI_ROLE==='teams'){void import('@/app/teams/schedule').then(m=>m.runTeams()).catch(e=>console.error('team tick failed',e instanceof Error?e.message:e));return reply({started:0});}
  // Every background program is a job (app/jobs): the dispatcher starts the ones whose timer or event is due.
  const jobs=PUBLIC_EDITION&&process.env.JOBS!=='0'&&process.env.WORK_TASKS==='1';
  if(jobs)void (async()=>{const {entityDb}=await import('@/app/entity-db/client');const {dispatch}=await import('@/app/jobs/store');await dispatch(await entityDb());
   if(process.env.WORK_IN_WORKER==='1'){const {runWork}=await import('@/app/work/runner');await runWork();}})().catch(e=>console.error('job tick failed',e instanceof Error?e.message:e));
  else if(PUBLIC_EDITION)void import('@/app/teams/schedule').then(m=>Promise.all([m.fillVectors(),m.runDueRecipes(),m.manageTeams(),m.translateContent(),m.enrichEntities(),m.refreshStats(),m.pretranslateLanding(),m.startFastLaneOnce(),m.refreshPageData()])).catch(e=>console.error('crawler tick failed',e instanceof Error?e.message:e));
  const free=MAX_CONCURRENT-await runningLiveAgents();if(free<=0)return reply({started:0});
  const due=await dueLiveAgents(free);for(const id of due)void runLiveAgent(id).catch(e=>console.error('Live agent run failed',id,e instanceof Error?e.message:e));
  return reply({started:due.length});
 }catch(e){console.error('Live agent tick failed',e instanceof Error?e.message:e);return reply({error:'tick failed'},503);}
}
