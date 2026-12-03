import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Online chess, speedrunning and cricket, studied 2026-12-02 (live calls): Chess.com published-data API, Speedrun.com
// API v1, Cricsheet ball-by-ball match files. Helpers are scoped inside each source.

export const chessCom:ProviderDef=(()=>{
const {str,int,opt,oneOf,list}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://api.chess.com/pub/';
const CATS=['live_blitz','live_rapid','live_bullet','daily','daily960','live_blitz960','live_bughouse','live_threecheck','tactics','rush','battle'];
const TITLES=['GM','WGM','IM','WIM','FM','WFM','NM','WNM','CM','WCM'];
const cc=(u?:string)=>u?u.split('/').pop()||null:null;
const day=(t?:number)=>t?new Date(t*1000).toISOString().slice(0,10):null;
return {id:'chess_com',name:'Chess.com',description:'Chess.com\'s published data: the top-50 leaderboards for every time control and puzzle mode, each player\'s current and best ratings, game records and profile, and the lists of titled players.',tools:[
 tool('leaderboard','The top 50 of a Chess.com leaderboard.',{category:oneOf(CATS,'Leaderboard: live_blitz, live_rapid, live_bullet, daily, chess960, variants, tactics (puzzles), rush (puzzle rush), battle.'),count:opt(int('How many (up to 50).',1,50))},
  async(a,{http})=>{const r=await http.json(API+'leaderboards',{cacheMs:3600_000}) as any;const l=(r[a.category]||[]).slice(0,a.count||50);
   return {source:'Chess.com leaderboards',rows:l.map((p:any)=>({rank:p.rank,username:p.username,name:p.name||null,title:p.title||null,country:cc(p.country),rating:p.score,wins:p.win_count??null,losses:p.loss_count??null,draws:p.draw_count??null,url:p.url}))};}),
 tool('players','Ratings, records and profiles of named Chess.com players.',{usernames:list('Chess.com usernames.',50,50)},
  async(a,{http})=>{const rows:any[]=[];for(const u0 of a.usernames){const u=u0.toLowerCase();try{
    const [p,s]=await Promise.all([http.json(API+'player/'+encodeURIComponent(u),{cacheMs:24*3600_000}),http.json(API+'player/'+encodeURIComponent(u)+'/stats',{cacheMs:6*3600_000})]) as any[];
    const g=(k:string)=>s[k]||{};const rec=(k:string)=>g(k).record?g(k).record.win+'-'+g(k).record.loss+'-'+g(k).record.draw:null;
    rows.push({username:p.username,name:p.name||null,title:p.title||null,country:cc(p.country),followers:p.followers??null,joined:day(p.joined),status:p.status||null,
     blitz:g('chess_blitz').last?.rating??null,blitzBest:g('chess_blitz').best?.rating??null,blitzRecord:rec('chess_blitz'),rapid:g('chess_rapid').last?.rating??null,rapidBest:g('chess_rapid').best?.rating??null,
     bullet:g('chess_bullet').last?.rating??null,bulletBest:g('chess_bullet').best?.rating??null,daily:g('chess_daily').last?.rating??null,fide:s.fide||null,puzzlesBest:s.tactics?.highest?.rating??null,puzzleRushBest:s.puzzle_rush?.best?.score??null,url:p.url});
   }catch{rows.push({username:u0,name:null});}}return {source:'Chess.com player API',rows};}),
 tool('titled','Usernames of Chess.com players with a verified FIDE (or national) title.',{title:oneOf(TITLES,'Title: GM, WGM, IM, WIM, FM, WFM, NM, WNM, CM, WCM.'),count:opt(int('How many (default all).',1,20000))},
  async(a,{http})=>{const r=await http.json(API+'titled/'+a.title,{cacheMs:24*3600_000}) as any;const l=(r.players||[]) as string[];
   return {source:'Chess.com titled players',total:l.length,rows:l.slice(0,a.count||l.length).map(u=>({username:u,title:a.title,url:'https://www.chess.com/member/'+u}))};}),
]};
})();

export const speedrun:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://www.speedrun.com/api/v1/';
const fmt=(s:number)=>{const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;const sec=(Math.round(x*1000)/1000).toFixed(x%1?3:0).padStart(x%1?6:2,'0');return (h?h+':'+String(m).padStart(2,'0'):String(m))+':'+sec;};
const game=async(http:any,q:string)=>{try{const r=await http.json(API+'games/'+encodeURIComponent(q),{cacheMs:7*24*3600_000}) as any;if(r.data?.id)return r.data;}catch{}
 const r=await http.json(API+'games?'+new URLSearchParams({name:q,max:'20'}),{cacheMs:7*24*3600_000}) as any;const l=r.data||[];
 const g=l.find((x:any)=>x.names.international.toLowerCase()===q.toLowerCase())||l[0];if(!g)throw Error('No Speedrun.com game matches "'+q+'".');return g;};
return {id:'speedrun',name:'Speedrun.com',description:'Speedrun.com, the main site for video game speedrunning: verified world-record leaderboards for 40,000+ games, each split into categories (Any%, 100%, …) with times, runners, dates and videos.',tools:[
 tool('games','Games matching a name.',{query:str('Game name.',100),count:opt(int('How many (up to 200).',1,200))},
  async(a,{http})=>{const r=await http.json(API+'games?'+new URLSearchParams({name:a.query,max:String(a.count||20)}),{cacheMs:7*24*3600_000}) as any;
   return {source:'Speedrun.com API',rows:(r.data||[]).map((g:any)=>({id:g.id,game:g.names.international,abbreviation:g.abbreviation,released:g.released??null,url:g.weblink}))};}),
 tool('categories','Leaderboard categories of a game.',{game:str('Game name, abbreviation or id.',100)},
  async(a,{http})=>{const g=await game(http,a.game);const r=await http.json(API+'games/'+g.id+'/categories',{cacheMs:7*24*3600_000}) as any;
   return {source:'Speedrun.com API',game:g.names.international,rows:(r.data||[]).map((c:any)=>({id:c.id,category:c.name,type:c.type==='per-game'?'full game':'per level',miscellaneous:!!c.miscellaneous,url:c.weblink}))};}),
 tool('leaderboard','The fastest verified runs of a game category.',{game:str('Game name, abbreviation or id.',100),category:opt(str('Category name (default the game\'s first full-game category).',100)),count:opt(int('How many (default 50, up to 200).',1,200))},
  async(a,{http})=>{const g=await game(http,a.game);const cs=((await http.json(API+'games/'+g.id+'/categories',{cacheMs:7*24*3600_000}) as any).data||[]).filter((c:any)=>c.type==='per-game');
   const c=a.category?cs.find((x:any)=>x.name.toLowerCase()===a.category!.toLowerCase())||cs.find((x:any)=>x.name.toLowerCase().includes(a.category!.toLowerCase())):cs.find((x:any)=>!x.miscellaneous)||cs[0];
   if(!c)throw Error('No category "'+(a.category||'')+'" for '+g.names.international+'; categories: '+cs.map((x:any)=>x.name).join(', '));
   const r=await http.json(API+'leaderboards/'+g.id+'/category/'+c.id+'?'+new URLSearchParams({top:String(a.count||50),embed:'players'}),{cacheMs:6*3600_000}) as any;const d=r.data;
   const names=new Map<string,string>((d.players?.data||[]).filter((p:any)=>p.id).map((p:any)=>[p.id,p.names?.international||p.name]));
   const rows=(d.runs||[]).slice(0,a.count||50).map((x:any)=>{const run=x.run;const t=run.times.primary_t;
    return {place:x.place,runners:run.players.map((p:any)=>p.id?names.get(p.id)||p.id:p.name).join(', '),seconds:t,time:fmt(t),date:run.date||null,video:run.videos?.links?.[0]?.uri||null,url:run.weblink};});
   return {source:'Speedrun.com leaderboard',game:g.names.international,category:c.name,rows};}),
]};
})();

export const cricsheet:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const FORMATS:Record<string,string>={tests:'Test matches',odis:'One Day Internationals',t20s:'T20 Internationals',ipl:'Indian Premier League',bbl:'Big Bash League',psl:'Pakistan Super League',cpl:'Caribbean Premier League',sat:'SA20',ntb:'T20 Blast',hnd:'The Hundred',wbb:'Women\'s Big Bash League',wpl:'Women\'s Premier League'};
type Bat={runs:number;balls:number;fours:number;sixes:number;out:boolean};type Bowl={balls:number;runs:number;wickets:number};
type M={date:string;gender:string;teams:string[];winner:string|null;result:string|null;players:Map<string,{name:string;team:string;bat?:Bat;bowl?:Bowl}>};
const NOT_BOWLER=new Set(['run out','retired hurt','retired out','obstructing the field','retired not out']);
const cache=new Map<string,{at:number;ms:M[]}>();
const load=async(f:string)=>{const c=cache.get(f);if(c&&Date.now()-c.at<12*3600_000)return c.ms;const d=await import('@/app/raw/dump');
 const path=await d.dumpFile('https://cricsheet.org/downloads/'+f+'_json.zip',{maxAgeHours:3*24,maxMB:200,key:'cricsheet-'+f+'.zip'});
 const JSZip=(await import('jszip')).default;const z=await JSZip.loadAsync(await (await import('fs/promises')).readFile(path));const ms:M[]=[];
 for(const name of Object.keys(z.files)){if(!name.endsWith('.json'))continue;const j=JSON.parse(await z.files[name].async('string'));const i=j.info;const reg=i.registry?.people||{};
  const players=new Map<string,{name:string;team:string;bat?:Bat;bowl?:Bowl}>();const team=new Map<string,string>();for(const t in i.players||{})for(const p of i.players[t])team.set(p,t);
  const P=(n:string)=>{const id=reg[n]||n;let x=players.get(id);if(!x){x={name:n,team:team.get(n)||''};players.set(id,x);}return x;};
  for(const inn of j.innings||[]){if(inn.super_over)continue;for(const o of inn.overs||[])for(const v of o.deliveries||[]){const e=v.extras||{};
   const b=P(v.batter);b.bat??={runs:0,balls:0,fours:0,sixes:0,out:false};b.bat.runs+=v.runs.batter;if(!e.wides)b.bat.balls++;if(v.runs.batter===4&&!v.runs.non_boundary)b.bat.fours++;if(v.runs.batter===6)b.bat.sixes++;
   const w=P(v.bowler);w.bowl??={balls:0,runs:0,wickets:0};if(!e.wides&&!e.noballs)w.bowl.balls++;w.bowl.runs+=v.runs.batter+(e.wides||0)+(e.noballs||0);
   for(const k of v.wickets||[]){const o2=P(k.player_out);o2.bat??={runs:0,balls:0,fours:0,sixes:0,out:false};if(!/retired hurt|retired not out/.test(k.kind))o2.bat.out=true;if(!NOT_BOWLER.has(k.kind))w.bowl.wickets++;}}}
  ms.push({date:i.dates[0],gender:i.gender,teams:i.teams,winner:i.outcome?.winner||null,result:i.outcome?.result||null,players});}
 cache.set(f,{at:Date.now(),ms});return ms;};
const F={format:oneOf(Object.keys(FORMATS),'Competition: tests, odis, t20s (internationals, men and women), ipl, bbl, psl, cpl, sat, ntb, hnd, wbb, wpl.'),gender:opt(oneOf(['male','female'],'Men (default) or women.')),since:opt(str('Only matches on or after this date (YYYY or YYYY-MM-DD).',10,/^\d{4}(-\d\d-\d\d)?$/)),team:opt(str('Only this team (country or club name).',60)),count:opt(int('How many (default 100, up to 5000).',1,5000))};
const pick=async(a:any)=>(await load(a.format)).filter(m=>m.gender===(a.gender||(a.format==='wbb'||a.format==='wpl'?'female':'male'))&&(!a.since||m.date>=a.since));
const src=(a:any,n:number)=>'Cricsheet ball-by-ball data, '+FORMATS[a.format]+' ('+n+' matches'+(a.since?' since '+a.since:'')+')';
const r1=(x:number)=>Math.round(x*100)/100;
return {id:'cricsheet',name:'Cricsheet (ball-by-ball cricket data)',description:'Cricsheet\'s ball-by-ball records of international cricket (Tests, ODIs, T20Is, men and women) and the big T20 leagues (IPL, Big Bash, PSL, CPL, SA20, The Hundred…), aggregated here into career batting, bowling and team records over any period.',tools:[
 tool('batting','Batters ranked by runs, average or strike rate.',{...F,by:opt(oneOf(['runs','average','strikeRate','hundreds','sixes'],'Rank by (default runs).')),minInnings:opt(int('Minimum innings for averages (default 20).',1,500))},
  async a=>{const ms=await pick(a);const t=new Map<string,any>();
   for(const m of ms)for(const [id,p] of m.players){if(!p.bat||(a.team&&p.team.toLowerCase()!==a.team.toLowerCase()))continue;let x=t.get(id);if(!x){x={player:p.name,id,teams:new Set(),matches:0,innings:0,runs:0,balls:0,outs:0,hundreds:0,fifties:0,fours:0,sixes:0,best:0};t.set(id,x);}
    x.teams.add(p.team);x.innings++;x.runs+=p.bat.runs;x.balls+=p.bat.balls;x.outs+=p.bat.out?1:0;x.fours+=p.bat.fours;x.sixes+=p.bat.sixes;if(p.bat.runs>=100)x.hundreds++;else if(p.bat.runs>=50)x.fifties++;if(p.bat.runs>x.best)x.best=p.bat.runs;}
   let rows=[...t.values()].map(x=>({player:x.player,teams:[...x.teams].join(', '),innings:x.innings,runs:x.runs,average:x.outs?r1(x.runs/x.outs):null,strikeRate:x.balls?r1(x.runs/x.balls*100):null,hundreds:x.hundreds,fifties:x.fifties,highestInnings:x.best,fours:x.fours,sixes:x.sixes,ballsFaced:x.balls,cricsheetId:x.id}));
   const by=a.by||'runs';if(by==='average'||by==='strikeRate')rows=rows.filter(r=>r.innings>=(a.minInnings??20));
   rows=rows.filter(r=>(r as any)[by]!=null).sort((p:any,q:any)=>q[by]-p[by]||q.runs-p.runs).slice(0,a.count||100);return {source:src(a,ms.length),rows:rows.map((r,i)=>({rank:i+1,...r}))};}),
 tool('bowling','Bowlers ranked by wickets, average, economy or strike rate.',{...F,by:opt(oneOf(['wickets','average','economy','strikeRate'],'Rank by (default wickets; average, economy and strike rate rank lowest first).')),minBalls:opt(int('Minimum balls bowled for rates (default 1000).',1,100000))},
  async a=>{const ms=await pick(a);const t=new Map<string,any>();
   for(const m of ms)for(const [id,p] of m.players){if(!p.bowl||(a.team&&p.team.toLowerCase()!==a.team.toLowerCase()))continue;let x=t.get(id);if(!x){x={player:p.name,id,teams:new Set(),innings:0,balls:0,runs:0,wickets:0,fiveFors:0};t.set(id,x);}
    x.teams.add(p.team);x.innings++;x.balls+=p.bowl.balls;x.runs+=p.bowl.runs;x.wickets+=p.bowl.wickets;if(p.bowl.wickets>=5)x.fiveFors++;}
   let rows=[...t.values()].map(x=>({player:x.player,teams:[...x.teams].join(', '),innings:x.innings,wickets:x.wickets,average:x.wickets?r1(x.runs/x.wickets):null,economy:x.balls?r1(x.runs/x.balls*6):null,strikeRate:x.wickets?r1(x.balls/x.wickets):null,fiveWicketInnings:x.fiveFors,ballsBowled:x.balls,runsConceded:x.runs,cricsheetId:x.id}));
   const by=a.by||'wickets';if(by!=='wickets')rows=rows.filter(r=>r.ballsBowled>=(a.minBalls??1000));
   rows=rows.filter(r=>(r as any)[by]!=null).sort((p:any,q:any)=>by==='wickets'?q.wickets-p.wickets||(p.average??99)-(q.average??99):p[by]-q[by]).slice(0,a.count||100);return {source:src(a,ms.length),rows:rows.map((r,i)=>({rank:i+1,...r}))};}),
 tool('teams','Team results: matches, wins, losses, draws and win share.',{format:F.format,gender:F.gender,since:F.since,minMatches:opt(int('Minimum matches (default 10).',1,5000))},
  async a=>{const ms=await pick(a);const t=new Map<string,any>();
   for(const m of ms)for(const tm of m.teams){let x=t.get(tm);if(!x){x={team:tm,matches:0,wins:0,losses:0,draws:0,ties:0,noResult:0,first:m.date,last:m.date};t.set(tm,x);}
    x.matches++;if(m.winner)m.winner===tm?x.wins++:x.losses++;else if(m.result==='draw')x.draws++;else if(m.result==='tie')x.ties++;else x.noResult++;if(m.date<x.first)x.first=m.date;if(m.date>x.last)x.last=m.date;}
   const rows=[...t.values()].filter(x=>x.matches>=(a.minMatches??10)).map(x=>({...x,winShare:Math.round(x.wins/Math.max(1,x.wins+x.losses)*1000)/10})).sort((p,q)=>q.winShare-p.winShare||q.wins-p.wins);
   return {source:src(a,ms.length),rows:rows.map((r,i)=>({rank:i+1,...r}))};}),
]};
})();

export const pokeapi:ProviderDef=(()=>{
const {str,int,opt,oneOf,bool}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const B='https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/';
const csv=async(f:string)=>{const d=await import('@/app/raw/dump');const path=await d.dumpFile(B+f+'.csv',{maxAgeHours:7*24,maxMB:30,key:'pokeapi-'+f+'.csv'});const out:Record<string,string>[]=[];for await(const r of d.records(path))out.push(r as any);return out;};
const STATS=['hp','attack','defense','special-attack','special-defense','speed'];
let cache:{at:number;rows:any[]}|null=null;
const load=async()=>{if(cache&&Date.now()-cache.at<24*3600_000)return cache.rows;
 const [pk,ps,st,pt,ty,sp,sn]=await Promise.all(['pokemon','pokemon_stats','stats','pokemon_types','types','pokemon_species','pokemon_species_names'].map(csv));
 const statName=new Map(st.map(r=>[r.id,r.identifier]));const typeName=new Map(ty.map(r=>[r.id,r.identifier]));const species=new Map(sp.map(r=>[r.id,r]));
 const en=new Map(sn.filter(r=>r.local_language_id==='9').map(r=>[r.pokemon_species_id,r]));
 const stats=new Map<string,Record<string,number>>();for(const r of ps){const m=stats.get(r.pokemon_id!)||{};m[statName.get(r.stat_id!)!]=Number(r.base_stat);stats.set(r.pokemon_id!,m);}
 const types=new Map<string,string[]>();for(const r of pt.sort((p,q)=>Number(p.slot)-Number(q.slot))){const l=types.get(r.pokemon_id!)||[];l.push(typeName.get(r.type_id!)!);types.set(r.pokemon_id!,l);}
 const rows=pk.map(p=>{const s=species.get(p.species_id!)||{} as any;const n=en.get(p.species_id!);const m=stats.get(p.id!)||{};const total=STATS.reduce((x,k)=>x+(m[k]||0),0);
  return {pokemon:p.is_default==='1'?(n?.name||p.identifier):p.identifier,id:Number(p.id),speciesId:Number(p.species_id),defaultForm:p.is_default==='1',category:n?.genus||null,types:(types.get(p.id!)||[]).join('/'),generation:Number(s.generation_id)||null,
   legendary:s.is_legendary==='1',mythical:s.is_mythical==='1',baseStatTotal:total,hp:m.hp??null,attack:m.attack??null,defense:m.defense??null,specialAttack:m['special-attack']??null,specialDefense:m['special-defense']??null,speed:m.speed??null,
   heightM:Number(p.height)/10,weightKg:Number(p.weight)/10,captureRate:Number(s.capture_rate)||null,baseExperience:Number(p.base_experience)||null};});
 cache={at:Date.now(),rows};return rows;};
const BY=['baseStatTotal','hp','attack','defense','specialAttack','specialDefense','speed','weightKg','heightM'];
return {id:'pokeapi',name:'PokéAPI (Pokémon data)',description:'PokéAPI\'s open database of every Pokémon (1,000+ species and their alternate forms): types, generation, base stats, size, capture rate and legendary or mythical status.',tools:[
 tool('pokemon','Pokémon ranked by a base stat, size or total.',{by:oneOf(BY,'Rank by.'),type:opt(str('Only this type (fire, water, dragon…).',20)),generation:opt(int('Only this generation (1-9).',1,20)),legendary:opt(oneOf(['only','exclude'],'Only or exclude legendary and mythical Pokémon.')),forms:opt(bool('Include alternate forms (Mega, regional, Gigantamax…); default false.')),order:opt(oneOf(['high','low'],'Highest (default) or lowest first.')),count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async a=>{let r=(await load()).filter(p=>(a.forms||p.defaultForm)&&(!a.type||p.types.split('/').includes(a.type.toLowerCase()))&&(!a.generation||p.generation===a.generation)&&(a.legendary!=='only'||p.legendary||p.mythical)&&(a.legendary!=='exclude'||!(p.legendary||p.mythical)));
   r=r.filter(p=>(p as any)[a.by]!=null).sort((p:any,q:any)=>a.order==='low'?p[a.by]-q[a.by]:q[a.by]-p[a.by]).slice(0,a.count||100);return {source:'PokéAPI data files',rows:r.map((p,i)=>({rank:i+1,...p}))};}),
 tool('types','How many Pokémon of each type, and their average base stat total.',{generation:opt(int('Only this generation.',1,20))},
  async a=>{const g=new Map<string,{type:string;pokemon:number;totals:number}>();for(const p of await load()){if(!p.defaultForm||(a.generation&&p.generation!==a.generation))continue;for(const t of p.types.split('/')){const x=g.get(t)||{type:t,pokemon:0,totals:0};x.pokemon++;x.totals+=p.baseStatTotal;g.set(t,x);}}
   return {source:'PokéAPI data files',rows:[...g.values()].sort((p,q)=>q.pokemon-p.pokemon).map(x=>({type:x.type,pokemon:x.pokemon,avgBaseStatTotal:Math.round(x.totals/x.pokemon)}))};}),
]};
})();
