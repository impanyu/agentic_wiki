import type {SourceSpec} from '../spec';
// League data, studied 2026-12-02 (live calls). Implementation: app/raw/providers/leagues.ts.

export const f1Spec:SourceSpec={
 id:'f1',name:'Formula 1 (Jolpica / Ergast)',publisher:'Jolpica (community successor of the Ergast motor racing database)',firstHand:false,copyOf:'Formula 1 official classifications (FIA), compiled by Ergast/Jolpica',homepage:'https://github.com/jolpica/jolpica-f1',docs:'https://github.com/jolpica/jolpica-f1/blob/main/docs/README.md',
 terms:{licence:'Free use (Jolpica terms); facts of results are not copyrightable',use:'Reuse with attribution.'},access:{auth:'none',rateLimit:'4 requests a second, 500 an hour.'},
 updates:'After each race.',coverage:'Every Formula 1 season since 1950: standings and race results.',
 operations:{
  standings:{means:'Drivers\' or constructors\' standings of a season.',params:{season:{type:'integer',means:'Season.',required:true,example:'2025'},of:{type:'string',means:'Which championship.',values:['drivers','constructors'],required:true},round:{type:'integer',means:'After this round.'}},
   returns:{shape:'records',fields:[{name:'position',means:'Position',type:'number'},{name:'points',means:'Points',type:'number'},{name:'wins',means:'Wins',type:'number'},{name:'driver',means:'Driver',type:'string'},{name:'driverId',means:'Driver id',type:'id'},{name:'code',means:'Three-letter code',type:'string'},{name:'nationality',means:'Nationality',type:'string'},{name:'born',means:'Birth date',type:'date'},{name:'team',means:'Team(s) that season',type:'string'},{name:'constructor',means:'Constructor',type:'string'},{name:'wikipedia',means:'Wikipedia page',type:'url'}]},
   examples:[{args:{season:2025,of:'drivers'},finds:'The 2025 drivers\' championship (Norris first).'}]},
  results:{means:'Every finisher of every race of a season (or one round).',params:{season:{type:'integer',means:'Season.',required:true},round:{type:'integer',means:'Only this round.'}},
   returns:{shape:'records',fields:[{name:'round',means:'Round',type:'number'},{name:'race',means:'Grand Prix',type:'string'},{name:'date',means:'Date',type:'date'},{name:'circuit',means:'Circuit',type:'string'},{name:'country',means:'Country',type:'string'},{name:'position',means:'Finishing position',type:'number'},{name:'points',means:'Points',type:'number'},{name:'driver',means:'Driver',type:'string'},{name:'driverId',means:'Driver id',type:'id'},{name:'team',means:'Constructor',type:'string'},{name:'grid',means:'Grid position',type:'number'},{name:'laps',means:'Laps',type:'number'},{name:'status',means:'Finished, +1 Lap, retirement cause',type:'string'},{name:'time',means:'Race time / gap',type:'string'},{name:'fastestLap',means:'Set the fastest lap',type:'string'}]},
   examples:[{args:{season:2025,round:1},finds:'The 2025 Australian Grand Prix.'}]},
 },
 check:{operation:'standings',args:{season:2024,of:'constructors'},expect:{minRows:10,fields:['constructor','points']}},
};
export const nhlSpec:SourceSpec={
 id:'nhl',name:'NHL',publisher:'National Hockey League',firstHand:true,homepage:'https://www.nhl.com',docs:'https://api-web.nhle.com',
 terms:{licence:'NHL terms of use (public API, undocumented)',use:'Facts with attribution to the NHL.'},access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Live during the season.',coverage:'NHL standings on any date since 1917.',country:'US',
 operations:{
  standings:{means:'Standings today or on a date.',params:{date:{type:'string',means:'Date YYYY-MM-DD.',example:'2024-04-18'}},
   returns:{shape:'records',fields:[{name:'rank',means:'League rank',type:'number'},{name:'team',means:'Team',type:'string'},{name:'abbrev',means:'Abbreviation',type:'id'},{name:'conference',means:'Conference',type:'string'},{name:'division',means:'Division',type:'string'},{name:'gamesPlayed',means:'Games played',type:'number'},{name:'wins',means:'Wins',type:'number'},{name:'losses',means:'Regulation losses',type:'number'},{name:'otLosses',means:'Overtime/shootout losses',type:'number'},{name:'points',means:'Points',type:'number'},{name:'pointPct',means:'Points percentage',type:'number'},{name:'goalsFor',means:'Goals for',type:'number'},{name:'goalsAgainst',means:'Goals against',type:'number'},{name:'season',means:'Season id (20252026)',type:'id'}]},
   examples:[{args:{date:'2024-04-18'},finds:'Final 2023–24 regular-season standings.'}],pitfalls:['A date in the off-season returns the last standings before it.']},
 },
 check:{operation:'standings',args:{date:'2024-04-18'},expect:{minRows:30,fields:['team','points']}},
};
export const mlbSpec:SourceSpec={
 id:'mlb',name:'MLB Stats API',publisher:'MLB Advanced Media',firstHand:true,homepage:'https://www.mlb.com',docs:'https://statsapi.mlb.com/docs/',
 terms:{licence:'MLB copyright notice (gdx.mlb.com/components/copyright.txt): individual, non-commercial, non-bulk use',use:'Facts with attribution; no bulk redistribution.'},access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Live during the season.',coverage:'Regular-season standings since 1876.',country:'US',
 operations:{
  standings:{means:'Regular-season standings of both leagues, best record first.',params:{season:{type:'integer',means:'Season.',required:true,example:'2025'}},
   returns:{shape:'records',fields:[{name:'team',means:'Team',type:'string'},{name:'division',means:'Division',type:'string'},{name:'wins',means:'Wins',type:'number'},{name:'losses',means:'Losses',type:'number'},{name:'winPct',means:'Winning percentage',type:'number'},{name:'gamesBack',means:'Games back in the division',type:'string'},{name:'runsScored',means:'Runs scored',type:'number'},{name:'runsAllowed',means:'Runs allowed',type:'number'},{name:'runDifferential',means:'Run differential',type:'number'},{name:'divisionRank',means:'Division rank',type:'number'},{name:'leagueRank',means:'League rank',type:'number'}]},
   examples:[{args:{season:2025},finds:'2025 standings (Brewers best record).'}]},
 },
 check:{operation:'standings',args:{season:2024},expect:{minRows:30,fields:['team','wins']}},
};
export const openligadbSpec:SourceSpec={
 id:'openligadb',name:'OpenLigaDB',publisher:'OpenLigaDB (community project)',firstHand:false,copyOf:'Official match results of the DFL and other organisers, entered by the community',homepage:'https://www.openligadb.de',docs:'https://api.openligadb.de/index.html',
 terms:{licence:'Free use (ODbL-style community data)',use:'Reuse with attribution.'},access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Live on match days.',coverage:'German football (Bundesliga, 2. and 3. Liga, DFB-Pokal) since 2002 and some other competitions.',country:'DE',languages:['de'],
 operations:{
  table:{means:'A league table for a season.',params:{league:{type:'string',means:'League shortcut (bl1, bl2, bl3…).',required:true,example:'bl1'},season:{type:'integer',means:'Season starting year.',required:true,example:'2025'}},
   returns:{shape:'records',fields:[{name:'position',means:'Position',type:'number'},{name:'team',means:'Team',type:'string'},{name:'short',means:'Short name',type:'string'},{name:'matches',means:'Matches',type:'number'},{name:'won',means:'Won',type:'number'},{name:'draw',means:'Drawn',type:'number'},{name:'lost',means:'Lost',type:'number'},{name:'goals',means:'Goals for',type:'number'},{name:'goalsAgainst',means:'Goals against',type:'number'},{name:'goalDiff',means:'Goal difference',type:'number'},{name:'points',means:'Points',type:'number'},{name:'wikidata',means:'Wikidata id',type:'id'}]},
   examples:[{args:{league:'bl1',season:2024},finds:'Bundesliga 2024/25 final table.'}]},
 },
 check:{operation:'table',args:{league:'bl1',season:2024},expect:{minRows:18,fields:['team','points']}},
};
export const footballDataSpec:SourceSpec={
 id:'football_data',name:'football-data.co.uk',publisher:'football-data.co.uk (Joseph Buchdahl)',firstHand:true,homepage:'https://www.football-data.co.uk',docs:'https://www.football-data.co.uk/notes.txt',
 terms:{licence:'Free to use (site notes)',use:'Facts with attribution.',attribution:'football-data.co.uk'},access:{auth:'none'},
 updates:'Twice a week during the season.',coverage:'22 European divisions, results since 1993/94; shots, cards and referees since ~2000; odds from many bookmakers.',
 operations:{
  results:{means:'Every played match of a league season.',params:{league:{type:'string',means:'Division code.',values:['E0','E1','E2','E3','EC','SC0','SC1','SC2','SC3','D1','D2','I1','I2','SP1','SP2','F1','F2','N1','B1','P1','T1','G1'],required:true},season:{type:'integer',means:'Season starting year.',required:true,example:'2024'}},
   returns:{shape:'records',fields:[{name:'date',means:'Date',type:'date'},{name:'home',means:'Home team',type:'string'},{name:'away',means:'Away team',type:'string'},{name:'homeGoals',means:'Home goals',type:'number'},{name:'awayGoals',means:'Away goals',type:'number'},{name:'result',means:'H, D or A',type:'string'},{name:'homeShots',means:'Home shots',type:'number'},{name:'awayShots',means:'Away shots',type:'number'},{name:'referee',means:'Referee (English and Scottish leagues)',type:'string'},{name:'avgOddsHome',means:'Average decimal odds, home win',type:'number'},{name:'avgOddsDraw',means:'Draw',type:'number'},{name:'avgOddsAway',means:'Away win',type:'number'}]},
   examples:[{args:{league:'SP1',season:2025},finds:'All 380 La Liga 2025/26 matches.'}]},
  table:{means:'The league table computed from the results.',params:{league:{type:'string',means:'Division code.',values:['E0','E1','E2','E3','EC','SC0','SC1','SC2','SC3','D1','D2','I1','I2','SP1','SP2','F1','F2','N1','B1','P1','T1','G1'],required:true},season:{type:'integer',means:'Season starting year.',required:true},venue:{type:'string',means:'Matches counted.',values:['all','home','away']}},
   returns:{shape:'records',fields:[{name:'position',means:'Position',type:'number'},{name:'team',means:'Team',type:'string'},{name:'played',means:'Played',type:'number'},{name:'won',means:'Won',type:'number'},{name:'drawn',means:'Drawn',type:'number'},{name:'lost',means:'Lost',type:'number'},{name:'goalsFor',means:'Goals for',type:'number'},{name:'goalsAgainst',means:'Goals against',type:'number'},{name:'goalDiff',means:'Goal difference',type:'number'},{name:'points',means:'Points (3 a win)',type:'number'}]},
   examples:[{args:{league:'E0',season:2024},finds:'Liverpool 84 points.'}],pitfalls:['Computed: points deductions, play-offs and split rounds (Scotland, Belgium) are not applied; check against the league\'s official table.','Before 1995/96 most leagues gave 2 points for a win; the table uses 3 throughout.']},
 },
 check:{operation:'table',args:{league:'E0',season:2024},expect:{minRows:20,fields:['team','points']}},
};
export const nflverseSpec:SourceSpec={
 id:'nflverse',name:'nflverse (NFL data)',publisher:'nflverse open-source project',firstHand:false,copyOf:'NFL Game Statistics and Information System (official play-by-play)',homepage:'https://nflverse.nflverse.com',docs:'https://nflreadr.nflverse.com/articles/dictionary_player_stats.html',
 terms:{licence:'CC BY 4.0 (nflverse data; facts originate with the NFL)',use:'Facts with attribution.',attribution:'nflverse'},access:{auth:'none',notes:'CSV assets of GitHub releases (stats_player, schedules), refreshed nightly in season.'},
 updates:'Nightly during the season.',coverage:'Player season stats since 1999; every NFL game since 1999 with scores, odds lines, stadium and weather.',
 operations:{
  leaders:{means:'Players ranked by a season statistic.',params:{season:{type:'integer',means:'Season.',required:true},stat:{type:'string',means:'Statistic column.',required:true,example:'passing_yards'},position:{type:'string',means:'Position.'},seasonType:{type:'string',means:'Season part.',values:['reg','post','regpost']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'player',means:'Player',type:'string'},{name:'position',means:'Position (nflverse grouping: edge rushers can be LB)',type:'string'},{name:'team',means:'Latest team',type:'string'},{name:'games',means:'Games played',type:'number'},{name:'playerId',means:'GSIS player id',type:'id'}]},
   examples:[{args:{season:2024,stat:'passing_yards'},finds:'Joe Burrow (4,918) first.'}],pitfalls:['team is the latest team: traded players carry their whole season under it.','Defensive statistics are less complete before 2009.']},
  standings:{means:'Regular-season standings computed from results.',params:{season:{type:'integer',means:'Season.',required:true}},returns:{shape:'records',fields:[{name:'team',means:'Team code',type:'string'},{name:'wins',means:'Wins',type:'number'},{name:'losses',means:'Losses',type:'number'},{name:'winPct',means:'Win percentage (ties half)',type:'number'},{name:'pointDiff',means:'Point difference',type:'number'}]},
   examples:[{args:{season:2024},finds:'Detroit and Kansas City 15–2.'}],pitfalls:['League-wide order only: NFL division and tiebreak rules are not applied.']},
 },
 check:{operation:'leaders',args:{season:2024,stat:'rushing_yards',count:5},expect:{minRows:5,fields:['player','rushing_yards']}},
};
