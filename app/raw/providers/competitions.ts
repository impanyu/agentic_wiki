import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Esports and competitive programming. Specs: app/raw/sources/competitions.ts.

const cpTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const cpDate=(sec:number|null|undefined)=>sec?new Date(sec*1000).toISOString().slice(0,10):null;
const cpPct=(w:number,n:number)=>n?Math.round(w/n*1000)/10:null;

// OpenDota (studied 2026-12-03): api.opendota.com/api/heroStats (127 heroes: picks and wins per rank bracket 1-8, pro
// picks/bans/wins, turbo), /api/teams (top 1,000 teams by OpenDota's Elo-style rating), /api/proMatches (latest 100 pro
// matches), /api/leagues (about 10,400 leagues with tier). Keyless free tier (60 calls a minute, a daily cap); data is
// parsed from Valve's public match data.
export const opendota:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://api.opendota.com/api/';
const BR=['herald','guardian','crusader','archon','legend','ancient','divine','immortal'];
const H={cacheMs:6*3600_000,timeoutMs:60_000};
const ATTR:Record<string,string>={str:'strength',agi:'agility',int:'intelligence',all:'universal'};
return {id:'opendota',name:'OpenDota (Dota 2 statistics)',description:'OpenDota\'s open Dota 2 statistics: every hero\'s pick and win rates in public matches (overall and per rank bracket, Herald to Immortal) and in professional matches (picks, bans, wins), the top 1,000 professional teams by rating, the latest professional matches and the league list with tiers.',tools:[
 cpTool('heroes','Dota 2 heroes ranked by picks, win rate or pro bans, in public matches (optionally one rank bracket) or professional matches.',{by:opt(oneOf(['picks','win_rate','pro_picks','pro_bans','pro_win_rate','turbo_picks'],'Order (default picks).')),bracket:opt(oneOf(BR,'Public-match rank bracket (default all brackets).')),minPicks:opt(int('Leave out heroes with fewer picks in the chosen scope (default 0).',0,10000000)),count:opt(int('How many (default all 127).',1,200))},
  async(a,{http})=>{const d=await http.json(B+'heroStats',H) as any[];const bi=a.bracket?BR.indexOf(a.bracket)+1:0;
   let rows=d.map(h=>{const picks=bi?h[bi+'_pick']:h.pub_pick,wins=bi?h[bi+'_win']:h.pub_win;return {hero:h.localized_name,primaryAttribute:ATTR[h.primary_attr]||h.primary_attr,attackType:h.attack_type,roles:(h.roles||[]).join(', '),picks,winRate:cpPct(wins,picks),proPicks:h.pro_pick??0,proBans:h.pro_ban??0,proWinRate:cpPct(h.pro_win||0,h.pro_pick||0),turboPicks:h.turbo_picks??0,turboWinRate:cpPct(h.turbo_wins||0,h.turbo_picks||0),heroId:h.id};});
   const by=a.by||'picks';if(a.minPicks)rows=rows.filter(r=>(by.startsWith('pro')?r.proPicks:by==='turbo_picks'?r.turboPicks:r.picks)>=a.minPicks);
   const key:Record<string,(r:any)=>number>={picks:r=>r.picks,win_rate:r=>r.winRate??-1,pro_picks:r=>r.proPicks,pro_bans:r=>r.proBans,pro_win_rate:r=>r.proWinRate??-1,turbo_picks:r=>r.turboPicks};
   rows.sort((p,q)=>key[by](q)-key[by](p));
   return {source:'OpenDota hero statistics (public matches'+(a.bracket?', '+a.bracket+' bracket':'')+', recent patch window)',rows:rows.slice(0,a.count||200).map((r,i)=>({rank:i+1,...r}))};}),
 cpTool('teams','Professional Dota 2 teams ranked by OpenDota\'s rating (Elo-style, from pro match results).',{minMatches:opt(int('Only teams with at least this many recorded pro matches (default 20).',0,5000)),activeDays:opt(int('Only teams with a match in the last N days (default 180).',1,10000)),count:opt(int('How many (default 50).',1,1000))},
  async(a,{http})=>{const d=await http.json(B+'teams',H) as any[];const since=Date.now()/1000-(a.activeDays||180)*86400;
   const rows=d.filter(t=>t.name&&(t.wins+t.losses)>=(a.minMatches??20)&&t.last_match_time>=since).sort((p,q)=>q.rating-p.rating);
   return {source:'OpenDota team ratings',rows:rows.slice(0,a.count||50).map((t,i)=>({rank:i+1,team:t.name,tag:t.tag||null,rating:Math.round(t.rating*10)/10,wins:t.wins,losses:t.losses,winRate:cpPct(t.wins,t.wins+t.losses),lastMatch:cpDate(t.last_match_time),teamId:t.team_id,url:'https://www.opendota.com/teams/'+t.team_id}))};}),
 cpTool('pro_matches','The latest professional Dota 2 matches (about 100), optionally of one league or team.',{league:opt(str('League name text (e.g. DreamLeague, PGL).',80)),team:opt(str('Team name text.',80)),count:opt(int('How many (default 50).',1,100))},
  async(a,{http})=>{let d=await http.json(B+'proMatches',{cacheMs:20*60_000,timeoutMs:60_000}) as any[];if(a.league){const t=a.league.toLowerCase();d=d.filter(m=>String(m.league_name||'').toLowerCase().includes(t));}
   if(a.team){const t=a.team.toLowerCase();d=d.filter(m=>[m.radiant_name,m.dire_name].some(n=>String(n||'').toLowerCase().includes(t)));}
   return {source:'OpenDota professional matches',rows:d.slice(0,a.count||50).map(m=>({date:new Date(m.start_time*1000).toISOString().slice(0,16).replace('T',' '),league:m.league_name,radiant:m.radiant_name||null,dire:m.dire_name||null,winner:(m.radiant_win?m.radiant_name:m.dire_name)||(m.radiant_win?'Radiant':'Dire'),score:m.radiant_score+'-'+m.dire_score,durationMin:Math.round(m.duration/60),matchId:m.match_id,url:'https://www.opendota.com/matches/'+m.match_id}))};}),
 cpTool('leagues','Dota 2 leagues and tournaments, newest first, by tier.',{tier:opt(oneOf(['premium','professional','amateur'],'Tier (default premium).')),query:opt(str('Name text (e.g. International, Riyadh).',80)),count:opt(int('How many (default 50).',1,3000))},
  async(a,{http})=>{let d=await http.json(B+'leagues',{cacheMs:24*3600_000,timeoutMs:90_000}) as any[];const tier=a.tier||'premium';d=d.filter(l=>l.tier===tier&&l.name);if(a.query){const t=a.query.toLowerCase();d=d.filter(l=>l.name.toLowerCase().includes(t));}
   d.sort((p,q)=>q.leagueid-p.leagueid);return {source:'OpenDota leagues ('+d.length+' '+tier+')',rows:d.slice(0,a.count||50).map(l=>({league:l.name,tier:l.tier,leagueId:l.leagueid,url:'https://www.opendota.com/leagues/'+l.leagueid}))};}),
]};
})();

// Codeforces (studied 2026-12-03): codeforces.com/api/user.ratedList?activeOnly=true (about 38,000 users rated in the
// last month, 14 MB), contest.list, problemset.problems (about 11,500 problems with tags, difficulty and solved count).
// Keyless; the API asks for at most one call every two seconds. Real names in profiles are not returned.
export const codeforces:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://codeforces.com/api/';
type U={handle:string;country:string|null;organization:string|null;rating:number;maxRating:number;title:string;maxTitle:string;registered:string|null};
let memo:{at:number;rows:U[]}|null=null;
const users=async():Promise<U[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');
 const p=await d.dumpFile(B+'user.ratedList?activeOnly=true&includeRetired=false',{maxAgeHours:24,maxMB:80,key:'codeforces-rated-active.json'});const j=JSON.parse(await readFile(p,'utf8'));
 if(j.status!=='OK')throw Error('Codeforces answered '+j.status+': '+(j.comment||''));
 const rows=(j.result as any[]).map(u=>({handle:u.handle,country:u.country||null,organization:u.organization||null,rating:u.rating,maxRating:u.maxRating,title:u.rank,maxTitle:u.maxRank,registered:cpDate(u.registrationTimeSeconds)})).sort((p,q)=>q.rating-p.rating);
 if(rows.length<5000)throw Error('Codeforces rated list has only '+rows.length+' users.');memo={at:Date.now(),rows};return rows;};
const call=async(http:any,path:string,cacheMs:number)=>{const j=await http.json(B+path,{cacheMs,timeoutMs:90_000});if(j.status!=='OK')throw Error('Codeforces answered '+j.status+': '+(j.comment||''));return j.result;};
return {id:'codeforces',name:'Codeforces (competitive programming)',description:'Codeforces, the largest competitive-programming platform: users active in the last month ranked by rating (with country, organisation and title from newbie to legendary grandmaster), countries ranked by their rated programmers, contests (upcoming and finished) and the problem archive with tags, difficulty and how many solved each problem.',tools:[
 cpTool('top_users','Active Codeforces users ranked by current rating, optionally of one country or organisation.',{country:opt(str('Country as Codeforces writes it (e.g. China, India, Russia, United States).',60)),organization:opt(str('Organisation text (e.g. MIT, Peking University).',80)),count:opt(int('How many (default 50).',1,1000))},
  async(a)=>{let r=await users();if(a.country){const c=a.country.toLowerCase();r=r.filter(u=>(u.country||'').toLowerCase()===c);}if(a.organization){const o=a.organization.toLowerCase();r=r.filter(u=>(u.organization||'').toLowerCase().includes(o));}
   return {source:'Codeforces rated users (active in the last month)',rows:r.slice(0,a.count||50).map((u,i)=>({rank:i+1,handle:u.handle,country:u.country,organization:u.organization,rating:u.rating,maxRating:u.maxRating,title:u.title,maxTitle:u.maxTitle,registered:u.registered,url:'https://codeforces.com/profile/'+u.handle}))};}),
 cpTool('countries','Countries ranked by active rated Codeforces users, with counts of grandmasters and the best rating.',{by:opt(oneOf(['users','grandmasters','top10_average','best_rating'],'Order (default users).')),count:opt(int('How many (default 50).',1,250))},
  async(a)=>{const m=new Map<string,U[]>();for(const u of await users())if(u.country){const l=m.get(u.country)||[];l.push(u);m.set(u.country,l);}
   const rows=[...m.entries()].map(([c,l])=>({country:c,users:l.length,grandmasters:l.filter(u=>u.rating>=2400).length,masters:l.filter(u=>u.rating>=2100).length,bestRating:l[0].rating,bestHandle:l[0].handle,top10Average:l.length>=10?Math.round(l.slice(0,10).reduce((s,u)=>s+u.rating,0)/10):null,medianRating:l[Math.floor(l.length/2)].rating}));
   const k:Record<string,(r:any)=>number>={users:r=>r.users,grandmasters:r=>r.grandmasters*1e5+r.users,top10_average:r=>r.top10Average??-1,best_rating:r=>r.bestRating};const by=a.by||'users';rows.sort((p,q)=>k[by](q)-k[by](p));
   return {source:'Codeforces rated users (active in the last month) with a country set',rows:rows.slice(0,a.count||50).map((r,i)=>({rank:i+1,...r}))};}),
 cpTool('contests','Codeforces contests: upcoming, or the latest finished ones.',{phase:opt(oneOf(['upcoming','finished'],'Which (default finished).')),query:opt(str('Name text (e.g. Div. 1, Educational, Global Round).',80)),count:opt(int('How many (default 30).',1,1000))},
  async(a,{http})=>{let r=await call(http,'contest.list?gym=false',3600_000) as any[];const up=a.phase==='upcoming';r=r.filter(c=>up?c.phase==='BEFORE':c.phase==='FINISHED');if(a.query){const t=a.query.toLowerCase();r=r.filter(c=>c.name.toLowerCase().includes(t));}
   if(up)r.sort((p,q)=>p.startTimeSeconds-q.startTimeSeconds);
   return {source:'Codeforces contest list',rows:r.slice(0,a.count||30).map(c=>({contest:c.name,start:c.startTimeSeconds?new Date(c.startTimeSeconds*1000).toISOString().slice(0,16).replace('T',' ')+' UTC':null,durationHours:Math.round(c.durationSeconds/360)/10,format:c.type,contestId:c.id,url:'https://codeforces.com/contest/'+c.id}))};}),
 cpTool('problem_tags','Problem tags (dp, greedy, graphs…) ranked by number of problems, with average difficulty and total solves.',{},
  async(a,{http})=>{const r=await call(http,'problemset.problems',24*3600_000);const solved=new Map<string,number>();for(const s of r.problemStatistics)solved.set(s.contestId+s.index,s.solvedCount);
   const m=new Map<string,{problems:number;rated:number;ratingSum:number;solves:number}>();for(const p of r.problems)for(const t of p.tags||[]){const o=m.get(t)||{problems:0,rated:0,ratingSum:0,solves:0};o.problems++;if(p.rating){o.rated++;o.ratingSum+=p.rating;}o.solves+=solved.get(p.contestId+p.index)||0;m.set(t,o);}
   return {source:'Codeforces problemset ('+r.problems.length+' problems)',rows:[...m.entries()].sort((p,q)=>q[1].problems-p[1].problems).map(([t,o],i)=>({rank:i+1,tag:t,problems:o.problems,averageDifficulty:o.rated?Math.round(o.ratingSum/o.rated):null,totalSolves:o.solves}))};}),
 cpTool('problems','Problems ranked by how many users solved them, optionally of one tag or difficulty range.',{tag:opt(str('Tag (e.g. dp, greedy, graphs, math, binary search).',40)),minDifficulty:opt(int('Lowest difficulty rating (800-3500).',800,3500)),maxDifficulty:opt(int('Highest difficulty rating.',800,3500)),order:opt(oneOf(['most_solved','hardest','newest'],'Order (default most_solved).')),count:opt(int('How many (default 50).',1,2000))},
  async(a,{http})=>{const r=await call(http,'problemset.problems'+(a.tag?'?tags='+encodeURIComponent(a.tag):''),24*3600_000);const solved=new Map<string,number>();for(const s of r.problemStatistics)solved.set(s.contestId+s.index,s.solvedCount);
   let ps=(r.problems as any[]).map(p=>({problem:p.name,contestId:p.contestId,index:p.index,difficulty:p.rating??null,tags:(p.tags||[]).join(', '),solvedBy:solved.get(p.contestId+p.index)??0,url:'https://codeforces.com/problemset/problem/'+p.contestId+'/'+p.index}));
   if(a.minDifficulty)ps=ps.filter(p=>(p.difficulty??0)>=a.minDifficulty);if(a.maxDifficulty)ps=ps.filter(p=>p.difficulty!=null&&p.difficulty<=a.maxDifficulty);
   const o=a.order||'most_solved';ps.sort(o==='hardest'?(p,q)=>(q.difficulty??0)-(p.difficulty??0)||p.solvedBy-q.solvedBy:o==='newest'?(p,q)=>q.contestId-p.contestId:(p,q)=>q.solvedBy-p.solvedBy);
   return {source:'Codeforces problemset',rows:ps.slice(0,a.count||50).map((p,i)=>({rank:i+1,...p}))};}),
]};
})();
