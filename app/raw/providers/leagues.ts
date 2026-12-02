import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// League data, studied 2026-12-02 (open APIs; live calls): Formula 1 (Jolpica, the Ergast successor), NHL, MLB,
// OpenLigaDB (German football), football-data.co.uk (European league results since 1993). Helpers are scoped inside each source.

export const f1:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://api.jolpi.ca/ergast/f1/';
return {id:'f1',name:'Formula 1 (Jolpica / Ergast)',description:'Formula 1 since 1950: drivers\' and constructors\' championship standings and every race result.',tools:[
 tool('standings','Championship standings of a season (final, or after a round).',{season:int('Season.',1950,2100),of:oneOf(['drivers','constructors'],'Which championship.'),round:opt(int('After this round (default the latest).',1,40))},
  async(a,{http})=>{const r=await http.json(API+a.season+(a.round?'/'+a.round:'')+'/'+(a.of==='drivers'?'driverstandings':'constructorstandings')+'.json?limit=100',{cacheMs:12*3600_000}) as any;
   const l=r.MRData?.StandingsTable?.StandingsLists?.[0]||{};
   return {source:'Jolpica F1 API, '+a.season+' round '+(l.round||''),rows:(l.DriverStandings||l.ConstructorStandings||[]).map((s:any)=>({position:Number(s.position)||null,points:Number(s.points),wins:Number(s.wins),
    ...(s.Driver?{driver:s.Driver.givenName+' '+s.Driver.familyName,driverId:s.Driver.driverId,code:s.Driver.code,nationality:s.Driver.nationality,born:s.Driver.dateOfBirth,team:(s.Constructors||[]).map((c:any)=>c.name).join(' / ')}:{constructor:s.Constructor?.name,constructorId:s.Constructor?.constructorId,nationality:s.Constructor?.nationality}),wikipedia:s.Driver?.url||s.Constructor?.url}))};}),
 tool('results','Race results of a season: every finisher of every race (or one round).',{season:int('Season.',1950,2100),round:opt(int('Only this round.',1,40))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];
   for(let off=0;off<2000;off+=100){const r=await http.json(API+a.season+(a.round?'/'+a.round:'')+'/results.json?limit=100&offset='+off,{cacheMs:12*3600_000}) as any;const races=r.MRData?.RaceTable?.Races||[];
    for(const race of races)for(const x of race.Results||[])rows.push({round:Number(race.round),race:race.raceName,date:race.date,circuit:race.Circuit?.circuitName,country:race.Circuit?.Location?.country,position:Number(x.position),points:Number(x.points),driver:x.Driver?.givenName+' '+x.Driver?.familyName,driverId:x.Driver?.driverId,team:x.Constructor?.name,grid:Number(x.grid),laps:Number(x.laps),status:x.status,time:x.Time?.time||null,fastestLap:x.FastestLap?.rank==='1'});
    if(off+100>=Number(r.MRData?.total||0))break;}
   return {source:'Jolpica F1 API '+a.season,rows};}),
]};
})();

export const nhl:ProviderDef=(()=>{
const {str,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'nhl',name:'NHL',description:'The National Hockey League\'s own API: standings (today or on any date since 1917).',tools:[
 tool('standings','League standings today, or on a date (YYYY-MM-DD; the last day of a season gives its final table).',{date:opt(str('Date YYYY-MM-DD (default today).',10,/^\d{4}-\d{2}-\d{2}$/))},
  async(a,{http})=>{const r=await http.json('https://api-web.nhle.com/v1/standings/'+(a.date||'now'),{cacheMs:6*3600_000}) as any;
   return {source:'NHL API standings '+(r.standings?.[0]?.date||a.date||''),rows:(r.standings||[]).map((s:any)=>({rank:s.leagueSequence,team:s.teamName?.default,abbrev:s.teamAbbrev?.default,conference:s.conferenceName,division:s.divisionName,gamesPlayed:s.gamesPlayed,wins:s.wins,losses:s.losses,otLosses:s.otLosses,points:s.points,pointPct:s.pointPctg,goalsFor:s.goalFor,goalsAgainst:s.goalAgainst,season:s.seasonId}))};}),
]};
})();

export const mlb:ProviderDef=(()=>{
const {int}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'mlb',name:'MLB Stats API',description:'Major League Baseball\'s own stats API: regular-season standings of any season since 1876.',tools:[
 tool('standings','Regular-season standings of both leagues for a season.',{season:int('Season.',1876,2100)},
  async(a,{http})=>{const r=await http.json('https://statsapi.mlb.com/api/v1/standings?leagueId=103,104&season='+a.season+'&hydrate=team,division',{cacheMs:12*3600_000}) as any;
   const rows:Record<string,unknown>[]=[];for(const d of r.records||[])for(const t of d.teamRecords||[])rows.push({team:t.team?.name,division:d.division?.name,wins:t.wins,losses:t.losses,winPct:Number(t.winningPercentage),gamesBack:t.gamesBack,runsScored:t.runsScored,runsAllowed:t.runsAllowed,runDifferential:t.runDifferential,divisionRank:Number(t.divisionRank),leagueRank:Number(t.leagueRank)});
   rows.sort((x,y)=>Number(y.winPct)-Number(x.winPct));return {source:'MLB Stats API '+a.season,rows};}),
]};
})();

export const openligadb:ProviderDef=(()=>{
const {str,int}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'openligadb',name:'OpenLigaDB',description:'Community-run football database for German leagues (Bundesliga, 2. and 3. Liga, DFB-Pokal) and others: league tables by season.',tools:[
 tool('table','A league\'s table for a season (the season\'s starting year).',{league:str('League shortcut: bl1 (Bundesliga), bl2, bl3, dfb, ucl…',20,/^[a-z0-9]+$/),season:int('Season starting year (2025 = 2025/26).',2000,2100)},
  async(a,{http})=>{const r=await http.json('https://api.openligadb.de/getbltable/'+a.league+'/'+a.season,{cacheMs:6*3600_000}) as any[];
   return {source:'OpenLigaDB '+a.league+' '+a.season,rows:(r||[]).map((t:any,i:number)=>({position:i+1,team:t.teamName,short:t.shortName,matches:t.matches,won:t.won,draw:t.draw,lost:t.lost,goals:t.goals,goalsAgainst:t.opponentGoals,goalDiff:t.goalDiff,points:t.points,wikidata:t.wikidataId||null}))};}),
]};
})();


export const footballData:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const LEAGUES=['E0','E1','E2','E3','EC','SC0','SC1','SC2','SC3','D1','D2','I1','I2','SP1','SP2','F1','F2','N1','B1','P1','T1','G1'];
// Seasons are written by their two years' last digits: 2025/26 is "2526".
const iso=(dmy:string)=>{const [d,m,y]=dmy.split('/');const yy=y.length===2?(Number(y)>50?'19':'20')+y:y;return yy+'-'+m+'-'+d;};
const code=(start:number)=>String(start%100).padStart(2,'0')+String((start+1)%100).padStart(2,'0');
const load=async(http:any,league:string,season:number)=>{const text=await http.text('https://www.football-data.co.uk/mmz4281/'+code(season)+'/'+league+'.csv',{cacheMs:12*3600_000}) as string;
 const f=await import('@/app/raw/formats');return (f.dataFileRows(text.replace(/^\uFEFF/,'')) as any[]).filter(r=>r.HomeTeam&&r.FTHG!==''&&r.FTHG!=null);};
return {id:'football_data',name:'football-data.co.uk',description:'Results, match statistics and betting odds of 22 European football divisions (England, Scotland, Germany, Italy, Spain, France, Netherlands, Belgium, Portugal, Turkey, Greece) since 1993/94.',tools:[
 tool('results','Every played match of a league season with score, shots, cards and average odds.',{league:oneOf(LEAGUES,'Division: E0 Premier League, E1 Championship, SC0 Scottish Premiership, D1 Bundesliga, I1 Serie A, SP1 La Liga, F1 Ligue 1, N1 Eredivisie, B1 Pro League, P1 Primeira Liga, T1 Süper Lig, G1 Super League Greece…'),season:int('Season starting year (2025 = 2025/26).',1993,2100)},
  async(a,{http})=>({source:'football-data.co.uk '+a.league+' '+code(a.season),rows:(await load(http,a.league,a.season)).map(r=>({date:iso(String(r.Date)),home:r.HomeTeam,away:r.AwayTeam,homeGoals:Number(r.FTHG),awayGoals:Number(r.FTAG),result:r.FTR,homeShots:r.HS??null,awayShots:r.AS??null,referee:r.Referee||null,avgOddsHome:r.AvgH??r.BbAvH??null,avgOddsDraw:r.AvgD??r.BbAvD??null,avgOddsAway:r.AvgA??r.BbAvA??null}))})),
 tool('table','The league table computed from the season\'s results (3 points a win), optionally home or away only.',{league:oneOf(LEAGUES,'Division.'),season:int('Season starting year.',1993,2100),venue:opt(oneOf(['all','home','away'],'Matches counted (default all).'))},
  async(a,{http})=>{const t=new Map<string,{p:number;w:number;d:number;l:number;gf:number;ga:number}>();const get=(k:string)=>{let e=t.get(k);if(!e){e={p:0,w:0,d:0,l:0,gf:0,ga:0};t.set(k,e);}return e;};
   for(const r of await load(http,a.league,a.season)){const hg=Number(r.FTHG),ag=Number(r.FTAG);
    const side=(team:string,f:number,g:number)=>{const e=get(team);e.p++;e.gf+=f;e.ga+=g;if(f>g)e.w++;else if(f===g)e.d++;else e.l++;};
    if(a.venue!=='away')side(r.HomeTeam,hg,ag);if(a.venue!=='home')side(r.AwayTeam,ag,hg);}
   const rows=[...t].map(([team,e])=>({team,played:e.p,won:e.w,drawn:e.d,lost:e.l,goalsFor:e.gf,goalsAgainst:e.ga,goalDiff:e.gf-e.ga,points:3*e.w+e.d})).sort((p,q)=>q.points-p.points||q.goalDiff-p.goalDiff||q.goalsFor-p.goalsFor);
   return {source:'football-data.co.uk '+a.league+' '+code(a.season)+' (computed)',rows:rows.map((r,i)=>({position:i+1,...r}))};}),
]};
})();
