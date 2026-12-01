import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Sports sources, studied 2026-12-01 (live calls). Transfermarkt (market values: web pages; player, squad and value
// history: tmapi-alpha.transfermarkt.technology JSON), Premier League (Pulselive SDP API used by premierleague.com),
// MLS (stats API used by mlssoccer.com), UEFA (coefficients API used by uefa.com), tennis (Jeff Sackmann's ATP/WTA files,
// archived copy on GitHub since the original repository was taken down), Basketball Reference and Olympedia (web tables).
// None of these publish terms for reuse: used best effort; agents keep the source of every value.

const spHtmlTables=async(http:any,url:string)=>{const h=await import('@/app/data-tools/html');const html=await http.text(url,{cacheMs:24*3600_000,timeoutMs:60_000});return h.extractTables(html,{baseUrl:url}) as {rows:Record<string,unknown>[]}[];};
const spBiggest=(t:{rows:Record<string,unknown>[]}[])=>t.slice().sort((a,b)=>(b.rows?.length||0)-(a.rows?.length||0))[0]?.rows||[];

export const transfermarkt:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const TM='https://www.transfermarkt.com';
const SLUG:Record<string,string>={GB1:'premier-league',ES1:'laliga',L1:'bundesliga',IT1:'serie-a',FR1:'ligue-1',NL1:'eredivisie',PO1:'liga-portugal',BRA1:'campeonato-brasileiro-serie-a',MLS1:'major-league-soccer',SA1:'saudi-pro-league',TR1:'super-lig',GB2:'championship'};const API='https://tmapi-alpha.transfermarkt.technology';
const money=(s:string)=>{const m=s.replace(/,/g,'.').match(/€\s*([\d.]+)\s*(bn|b|m|k|th\.)?/i);if(!m)return null;const n=parseFloat(m[1]);const u=(m[2]||'').toLowerCase();return Math.round(n*(u.startsWith('b')?1e9:u==='m'?1e6:u==='k'||u==='th.'?1e3:1));};
const strip=(s:string)=>s.replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
// The market-value list: one top-level row per player (each holds a nested table for photo, name and position).
const valueRows=(html:string)=>{const body=html.slice(html.indexOf('<table class="items"'));const end=body.indexOf('</table>\n</div>');
 return (end>0?body.slice(0,end):body).split(/<tr class="(?:odd|even)">/).slice(1).map(r=>{
  const p=r.match(/<a title="([^"]+)" href="\/([^"]+)\/profil\/spieler\/(\d+)"/);const club=r.match(/<a title="([^"]+)" href="\/[^"]+\/startseite\/verein\/(\d+)/);
  const tds=[...r.matchAll(/<td class="zentriert">([^<]*)<\/td>/g)].map(m=>m[1].trim());
  const val=r.match(/class="rechts hauptlink">\s*(?:<a[^>]*>)?([^<]+)/);const pos=r.match(/<\/tr>\s*<tr>\s*<td>([^<]+)<\/td>/);
  return {rank:Number(tds[0])||null,player:p?.[1]||null,playerId:p?Number(p[3]):null,position:pos?.[1].trim()||null,age:Number(tds.find((x,i)=>i>0&&/^\d{1,2}$/.test(x)))||null,
   nationalities:[...r.matchAll(/class="flaggenrahmen"[^>]*title="([^"]+)"|title="([^"]+)"[^>]*class="flaggenrahmen"/g)].map(m=>m[1]||m[2]).filter((x,i,a)=>a.indexOf(x)===i),
   club:club?.[1]||null,clubId:club?Number(club[2]):null,marketValueEur:val?money(strip(val[1])):null};}).filter(x=>x.playerId);};
return {id:'transfermarkt',name:'Transfermarkt',description:'Football (soccer) market values: the most valuable players of a league or worldwide, club squads, a player\'s profile and market value history (euros).',tools:[
 tool('market_values','Players of a competition by market value, highest first (25 a page): e.g. GB1 Premier League, ES1 LaLiga, L1 Bundesliga, IT1 Serie A, FR1 Ligue 1.',
  {competition:str('Transfermarkt competition id (GB1, ES1, L1, IT1, FR1, NL1, PO1, BRA1, MLS1…).',10,/^[A-Z0-9]+$/),pages:opt(int('Pages of 25 (default 4 = top 100).',1,40))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];let archived:string|null=null;
   for(let p=1;p<=(a.pages||4);p++){const html=await http.text!(TM+'/x/marktwerte/wettbewerb/'+a.competition+'/page/'+p,{cacheMs:24*3600_000,timeoutMs:60_000}).catch(()=>'');const r=valueRows(html);if(!r.length)break;rows.push(...r);}
   // The site challenges some server addresses with a bot check (HTTP 202, empty page): never bypassed — the latest
   // Wayback Machine copy of the competition's first page is read instead, with its capture date.
   if(!rows.length){const slug=SLUG[a.competition]||'x';const av=await http.json('https://archive.org/wayback/available?url='+encodeURIComponent('www.transfermarkt.com/'+slug+'/marktwerte/wettbewerb/'+a.competition),{cacheMs:24*3600_000}) as any;
    const snap=av?.archived_snapshots?.closest;if(snap?.available){archived=snap.timestamp;const html=await http.text!('https://web.archive.org/web/'+snap.timestamp+'id_/https://www.transfermarkt.com/'+slug+'/marktwerte/wettbewerb/'+a.competition,{cacheMs:24*3600_000,timeoutMs:60_000});rows.push(...valueRows(html));}}
   return {title:'Transfermarkt market values '+a.competition,source:'Transfermarkt market values ('+a.competition+')'+(archived?' — Wayback copy '+archived:''),archivedAt:archived,rows};}),
 tool('player','Player profiles by Transfermarkt id: name, birth date and place, nationality, height, foot, position, club, current market value.',{ids:A.list('Player ids.',50,12)},
  async(a,{http})=>{const rows=[];for(const id of a.ids as string[]){const r=await http.json(API+'/player/'+encodeURIComponent(id),{cacheMs:24*3600_000}).catch(()=>null) as any;const d=r?.data;if(!d){rows.push({playerId:Number(id),error:'not found'});continue;}
    rows.push({playerId:Number(d.id),name:d.name,dateOfBirth:d.lifeDates?.dateOfBirth,placeOfBirth:d.birthPlaceDetails?.placeOfBirth,nationalityIds:d.nationalityDetails?.nationalities?Object.values(d.nationalityDetails.nationalities):null,
     heightCm:d.attributes?.height?Math.round(d.attributes.height*100):null,foot:d.attributes?.preferredFootId??null,position:d.attributes?.position?.name||d.attributes?.positionId||null,clubId:d.clubAssignments?.[0]?.clubId??null,
     marketValueEur:d.marketValueDetails?.current?.value??null,raw:undefined});}
   return {rows};}),
 tool('market_value_history','A player\'s market value at each valuation date.',{id:int('Player id.',1,9999999)},
  async(a,{http})=>{const r=await http.json(API+'/player/'+a.id+'/market-value-history',{cacheMs:24*3600_000}) as any;
   return {rows:(r?.data?.history||[]).map((h:any)=>({date:h.marketValue?.determined,valueEur:h.marketValue?.value,clubId:Number(h.clubId)||null,age:h.age,season:h.seasonId}))};}),
 tool('squad','A club\'s squad (player ids and shirt numbers) for a season; profiles via player.',{club:int('Club id (e.g. 11 Arsenal, 281 Manchester City).',1,999999),season:opt(int('Season start year (default current).',1900,2100))},
  async(a,{http})=>{const r=await http.json(API+'/club/'+a.club+'/squad'+(a.season?'?seasonId='+a.season:''),{cacheMs:24*3600_000}) as any;
   return {rows:(r?.data?.squad||[]).map((s:any)=>({playerId:Number(s.playerId),shirt:s.shirtNumber,captain:s.isCaptain,type:s.type}))};}),
]};
})();

export const premierleague:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://sdp-prem-prod.premier-league-prod.pulselive.com/api';
return {id:'premierleague',name:'Premier League',description:'English Premier League official statistics: player leaderboards for a season or all time (goals, assists, appearances, clean sheets, expected goals… ~100 stats) and league tables.',tools:[
 tool('player_leaderboard','Players ranked by one stat, for a season or all time (season omitted).',{stat:str('Stat key: goals, goalAssists, appearances, cleanSheets, expectedGoals, totalPasses, saves…',40,/^[A-Za-z]+$/),season:opt(int('Season start year (2025 = 2025/26).',1992,2100)),count:opt(int('How many (default 100, up to 5,000).',1,5000))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];let next='';const want=a.count||100;
   while(rows.length<want){const r=await http.json(API+'/v2/competitions/8/'+(a.season?'seasons/'+a.season+'/':'')+'players/stats/leaderboard?_sort='+a.stat+':desc&_limit='+Math.min(100,want-rows.length)+(next?'&_next='+next:''),{cacheMs:12*3600_000}) as any;
    for(const d of r.data||[])rows.push({rank:rows.length+1,player:d.playerMetadata?.name,playerId:Number(d.playerMetadata?.id),position:d.playerMetadata?.position,country:d.playerMetadata?.country?.country,club:d.playerMetadata?.currentTeam?.name,value:d.stats?.[a.stat]??null,appearances:d.stats?.appearances??null,goals:d.stats?.goals??null,assists:d.stats?.goalAssists??null,minutes:d.stats?.timePlayed??null});
    next=r.pagination?._next;if(!next||!r.data?.length)break;}
   return {title:'Premier League '+a.stat+(a.season?' '+a.season:' all time'),source:'Premier League stats API',rows};}),
 tool('table','League table of a season (final or current).',{season:int('Season start year.',1992,2100)},
  async(a,{http})=>{const r=await http.json(API+'/v5/competitions/8/seasons/'+a.season+'/standings',{cacheMs:6*3600_000}) as any;
   return {rows:(r.tables?.[0]?.entries||[]).map((e:any)=>({position:e.overall.position,team:e.team.name,played:e.overall.played,won:e.overall.won,drawn:e.overall.drawn,lost:e.overall.lost,goalsFor:e.overall.goalsFor,goalsAgainst:e.overall.goalsAgainst,points:e.overall.points}))};}),
]};
})();

export const mls:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'mls',name:'Major League Soccer',description:'MLS official player statistics by season (goals, assists, minutes, shots, cards…).',tools:[
 tool('player_stats','Players of an MLS season ranked by a stat.',{season:int('Season year.',1996,2100),order:opt(str('Stat to order by (default goals): goals, assists, shots, minutes…',40,/^[a-z_]+$/)),count:opt(int('How many (default 200, up to 2,000).',1,2000))},
  async(a,{http})=>{const s=await http.json('https://stats-api.mlssoccer.com/competitions/MLS-COM-000001/seasons',{cacheMs:7*24*3600_000}) as {seasons:{season_id:string;season:number}[]};
   const sid=s.seasons.find(x=>x.season===a.season)?.season_id;if(!sid)throw Error('No MLS season '+a.season+'.');const rows:Record<string,unknown>[]=[];const want=a.count||200;
   for(let page=1;rows.length<want&&page<=200;page++){const r=await http.json('https://sportapi.mlssoccer.com/api/stats/players/competition/MLS-COM-000001/season/'+sid+'/order/'+(a.order||'goals')+'/desc?page_size=100&page='+page,{cacheMs:12*3600_000}) as any[];
    if(!Array.isArray(r)||!r.length)break;rows.push(...r.map(x=>({...x,player:[x.player_first_name,x.player_last_name].filter(Boolean).join(' ')})));}
   return {title:'MLS '+a.season,source:'MLS stats API season '+a.season,rows:rows.slice(0,want)};}),
]};
})();

export const uefa:ProviderDef=(()=>{
const {int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'uefa',name:'UEFA coefficients',description:'UEFA club and association (country) coefficients: five-season ranking points behind European competition seeding.',tools:[
 tool('coefficients','Clubs or associations ranked by UEFA coefficient for a season.',{type:oneOf(['MEN_CLUB','MEN_ASSOCIATION','WOMEN_CLUB','WOMEN_ASSOCIATION'],'Ranking.'),season:int('Season end year (2026 = 2025/26).',2000,2100),count:opt(int('How many (default 500).',1,1000))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];
   for(let page=1;rows.length<(a.count||500)&&page<=20;page++){const r=await http.json('https://comp.uefa.com/v2/coefficients?coefficientType='+a.type+'&coefficientRange=OVERALL&seasonYear='+a.season+'&page='+page+'&pagesize=100&language=EN',{cacheMs:24*3600_000}) as any;
    const m=r?.data?.members||[];for(const x of m)rows.push({position:x.overallRanking?.position,name:x.member?.displayName,country:x.member?.countryName||x.member?.countryCode,points:x.overallRanking?.totalValue,matches:x.overallRanking?.numberOfMatches,trend:x.overallRanking?.trend,seasons:(x.seasonRankings||[]).map((s:any)=>s.seasonYear+':'+s.totalValue).join(' ')});
    if(m.length<100)break;}
   return {title:'UEFA '+a.type+' '+a.season,source:'UEFA coefficients API',rows:rows.slice(0,a.count||500)};}),
]};
})();

export const tennis:ProviderDef=(()=>{
const {int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const RAW='https://raw.githubusercontent.com/Aneeshers/tennis-sackmann-archive/main/';
return {id:'tennis',name:'Tennis (Sackmann ATP/WTA data)',description:'Men\'s and women\'s professional tennis: current and historical rankings with points, every player (birth date, country, height, hand, Wikidata id), match results since 1968.',tools:[
 tool('rankings','The latest ranking list (ATP or WTA) joined with player names and countries.',{tour:oneOf(['atp','wta'],'Tour.'),count:opt(int('How many (default 500).',1,5000))},
  async a=>{const d=await import('@/app/raw/dump');const [rk,pl]=await Promise.all([d.dumpFile(RAW+a.tour+'/'+a.tour+'_rankings_current.csv',{maxAgeHours:24}),d.dumpFile(RAW+a.tour+'/'+a.tour+'_players.csv',{maxAgeHours:72})]);
   const players=new Map<string,Record<string,string|null>>();for await(const p of d.records(pl))players.set(p.player_id!,p);
   let latest='';const rows:Record<string,unknown>[]=[];for await(const r of d.records(rk)){if(r.ranking_date!>latest){latest=r.ranking_date!;rows.length=0;}if(r.ranking_date===latest)rows.push(r);}
   rows.sort((x:any,y:any)=>Number(x.rank)-Number(y.rank));
   return {title:a.tour.toUpperCase()+' rankings '+latest,source:'Sackmann tennis_'+a.tour+' rankings (archive)',rows:rows.slice(0,a.count||500).map((r:any)=>{const p=players.get(r.player)||{};return {date:latest,rank:Number(r.rank),points:d.num(r.points),playerId:Number(r.player),name:[p.name_first,p.name_last].filter(Boolean).join(' '),country:p.ioc,birthDate:p.dob,hand:p.hand,heightCm:d.num(p.height??null),wikidata:p.wikidata_id||null};})};}),
 tool('players','Every player of a tour with birth date, country, hand, height and Wikidata id.',{tour:oneOf(['atp','wta'],'Tour.'),bornFrom:opt(int('Born in or after.',1850,2020)),count:opt(int('How many (default 5,000).',1,100000))},
  async a=>{const d=await import('@/app/raw/dump');const pl=await d.dumpFile(RAW+a.tour+'/'+a.tour+'_players.csv',{maxAgeHours:72});const rows:Record<string,unknown>[]=[];
   for await(const p of d.records(pl)){const y=Number(String(p.dob||'').slice(0,4));if(a.bornFrom&&!(y>=a.bornFrom))continue;rows.push({playerId:Number(p.player_id),name:[p.name_first,p.name_last].filter(Boolean).join(' '),country:p.ioc,birthDate:p.dob,hand:p.hand,heightCm:d.num(p.height),wikidata:p.wikidata_id||null});if(rows.length>=(a.count||5000))break;}
   return {source:'Sackmann tennis_'+a.tour+' players (archive)',rows};}),
 tool('matches','Every match of a year (tour-level, ATP or WTA): tournament, surface, round, winner, loser, score, ranks.',{tour:oneOf(['atp','wta'],'Tour.'),year:int('Year.',1968,2100)},
  async a=>{const d=await import('@/app/raw/dump');const f=await d.dumpFile(RAW+a.tour+'/'+a.tour+'_matches_'+a.year+'.csv',{maxAgeHours:72});const rows:Record<string,unknown>[]=[];
   for await(const m of d.records(f))rows.push({date:m.tourney_date,tournament:m.tourney_name,level:m.tourney_level,surface:m.surface,round:m.round,winner:m.winner_name,winnerId:Number(m.winner_id),winnerCountry:m.winner_ioc,winnerRank:d.num(m.winner_rank),loser:m.loser_name,loserId:Number(m.loser_id),loserCountry:m.loser_ioc,loserRank:d.num(m.loser_rank),score:m.score,minutes:d.num(m.minutes)});
   return {source:'Sackmann tennis_'+a.tour+' matches '+a.year+' (archive)',rows};}),
]};
})();

export const sportsTables:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'sports_reference',name:'Basketball Reference and Olympedia',description:'Season tables of the NBA and WNBA (per-game player stats, totals, advanced, standings) from Basketball Reference, and Olympic medal tables by country from Olympedia.',tools:[
 tool('basketball','One Basketball Reference season table: NBA or WNBA, per-game, totals, advanced stats or standings.',{league:oneOf(['NBA','WNBA'],'League.'),season:int('Season end year (2026 = 2025/26).',1947,2100),table:oneOf(['per_game','totals','advanced','standings'],'Table.')},
  async(a,{http})=>{const url='https://www.basketball-reference.com/'+(a.league==='NBA'?'leagues/NBA_'+a.season+'_'+a.table:'wnba/years/'+a.season+'_'+a.table)+'.html';
   const rows=spBiggest(await spHtmlTables(http,url)).filter((r:Record<string,unknown>)=>!Object.values(r).some(v=>v==='Rk'||v==='Player'));return {title:a.league+' '+a.season+' '+a.table,source:'Basketball Reference '+url,rows};}),
 tool('olympic_medals','Olympic medal counts by country (all time, or one edition by Olympedia edition id), from Olympedia.',{edition:opt(int('Olympedia edition id (e.g. 63 = Paris 2024); all time when omitted.',1,200)),season:opt(oneOf(['summer','winter','both'],'All-time table season (default both).'))},
  async(a,{http})=>{const url=a.edition?'https://www.olympedia.org/editions/'+a.edition+'/medal':'https://www.olympedia.org/statistics/medal/country';
   const rows=spBiggest(await spHtmlTables(http,url));return {title:'Olympic medals',source:'Olympedia '+url,rows};}),
]};
})();
