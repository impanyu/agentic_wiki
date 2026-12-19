import type {SourceSpec} from '../spec';
// Sports sources, studied 2026-12-01 (live calls). Implementation: app/raw/providers/sports.ts.
const noTerms={licence:'No published reuse licence (site terms reserve rights)',use:'Used best effort while the site is non-commercial; facts only, with attribution and links; revisit before income.'};
export const transfermarktSpec:SourceSpec={
 id:'transfermarkt',name:'Transfermarkt',publisher:'Transfermarkt GmbH & Co. KG',firstHand:true,homepage:'https://www.transfermarkt.com',
 terms:{...noTerms,attribution:'Transfermarkt'},access:{auth:'none',rateLimit:'Be gentle: one page a second; pages cached a day.',notes:'Market value lists are web pages (25 rows a page); player, squad and value history come from the JSON service behind the site (tmapi-alpha.transfermarkt.technology).'},
 updates:'Market values revised by Transfermarkt\'s community and editors several times a season.',coverage:'Players and clubs of ~1,000 competitions worldwide.',
 operations:{
  market_values:{means:'The most valuable players of a league: top 100 of the Premier League by market value.',params:{competition:{type:'string',means:'Competition id.',example:'GB1',required:true},pages:{type:'integer',means:'Pages of 25.'}},
   returns:{shape:'records',fields:[{name:'player',means:'Player name',type:'string'},{name:'playerId',means:'Transfermarkt player id',type:'id'},{name:'position',means:'Position',type:'string'},{name:'age',means:'Age',unit:'years',type:'number'},{name:'nationalities',means:'Nationalities',type:'list'},{name:'club',means:'Club',type:'string'},{name:'marketValueEur',means:'Current market value',unit:'EUR',type:'number'}]},
   examples:[{args:{competition:'ES1',pages:4},finds:'LaLiga\'s 100 most valuable players.'}],pitfalls:['Market values are Transfermarkt estimates, not transfer fees.','Competition ids: GB1, ES1, L1, IT1, FR1, NL1, PO1, BRA1, MLS1, SA1 (Saudi), JAP1, CSL (China).']},
  player:{means:'Player profiles.',params:{ids:{type:'list',means:'Player ids.',required:true}},returns:{shape:'records',fields:[{name:'name',means:'Name',type:'string'},{name:'dateOfBirth',means:'Birth date',type:'date'},{name:'heightCm',means:'Height',unit:'cm',type:'number'},{name:'marketValueEur',means:'Market value',unit:'EUR',type:'number'}]},examples:[{args:{ids:['342229']},finds:'Kylian Mbappé.'}]},
  market_value_history:{means:'A player\'s market value over time.',params:{id:{type:'integer',means:'Player id.',required:true}},returns:{shape:'series',fields:[{name:'date',means:'Valuation date',type:'date'},{name:'valueEur',means:'Value',unit:'EUR',type:'number'}]},examples:[{args:{id:342229},finds:'Mbappé\'s valuations since 2015.'}]},
  squad:{means:'A club\'s squad.',params:{club:{type:'integer',means:'Club id.',required:true},season:{type:'integer',means:'Season.'}},returns:{shape:'records',fields:[{name:'playerId',means:'Player id',type:'id'},{name:'shirt',means:'Shirt number',type:'number'}]},examples:[{args:{club:11},finds:'Arsenal\'s squad.'}]},
 },
 check:{operation:'market_values',args:{competition:'GB1',pages:1},expect:{minRows:20,fields:['player','playerId','club','marketValueEur']}},
};
export const premierleagueSpec:SourceSpec={
 id:'premierleague',name:'Premier League',publisher:'The Football Association Premier League Ltd (stats by Opta/Pulselive)',firstHand:true,homepage:'https://www.premierleague.com/stats',
 terms:{...noTerms,attribution:'Premier League'},access:{auth:'none',rateLimit:'Pages of 100 with a cursor (_next).',notes:'The JSON service the official site uses (sdp-prem-prod.premier-league-prod.pulselive.com).'},
 updates:'After every match.',coverage:'Premier League since 1992/93: players (all-time and per season) and tables.',
 operations:{
  player_leaderboard:{means:'Players ranked by a stat, per season or all time.',params:{stat:{type:'string',means:'Stat key.',example:'goals',required:true},season:{type:'integer',means:'Season start year.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'player',means:'Name',type:'string'},{name:'club',means:'Current club',type:'string'},{name:'value',means:'The stat asked',type:'number'},{name:'appearances',means:'Appearances',type:'number'},{name:'minutes',means:'Minutes played',unit:'min',type:'number'}]},
   examples:[{args:{stat:'goals'},finds:'All-time Premier League top scorers (Shearer first).'}],pitfalls:['Without season the table is all time.','club is the player\'s current club, not the one the stat was earned with.']},
  table:{means:'A season\'s league table.',params:{season:{type:'integer',means:'Season start year.',required:true}},returns:{shape:'records',fields:[{name:'position',means:'Position',type:'number'},{name:'team',means:'Team',type:'string'},{name:'points',means:'Points',type:'number'}]},examples:[{args:{season:2025},finds:'The 2025/26 table.'}]},
 },
 check:{operation:'table',args:{season:2025},expect:{minRows:20,fields:['position','team','points']}},
};
export const mlsSpec:SourceSpec={
 id:'mls',name:'Major League Soccer',publisher:'Major League Soccer',firstHand:true,homepage:'https://www.mlssoccer.com/stats',terms:{...noTerms,attribution:'MLS'},
 access:{auth:'none',rateLimit:'Pages of 100.',notes:'The JSON services the official site uses (stats-api.mlssoccer.com for season ids, sportapi.mlssoccer.com for stats).'},
 updates:'After every match.',coverage:'MLS players per season since 1996.',
 operations:{player_stats:{means:'Players of a season ranked by a stat.',params:{season:{type:'integer',means:'Season year.',required:true},order:{type:'string',means:'Stat to order by.',example:'goals'},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'player',means:'Name',type:'string'},{name:'team_short_name',means:'Team',type:'string'},{name:'goals',means:'Goals',type:'number'},{name:'assists',means:'Assists',type:'number'},{name:'playing_time',means:'Minutes as h:mm:ss',type:'string'}]},
  examples:[{args:{season:2025},finds:'2025 MLS scorers.'}],pitfalls:['playing_time is a duration string.']}},
 check:{operation:'player_stats',args:{season:2025,count:20},expect:{minRows:20,fields:['player','goals']}},
};
export const uefaSpec:SourceSpec={
 id:'uefa',name:'UEFA coefficients',publisher:'Union of European Football Associations',firstHand:true,homepage:'https://www.uefa.com/nationalassociations/uefarankings/',terms:{...noTerms,attribution:'UEFA'},
 access:{auth:'none',rateLimit:'Pages of 100.'},updates:'After every European match day.',coverage:'Clubs and member associations, men and women.',
 operations:{coefficients:{means:'Clubs or countries by UEFA coefficient.',params:{type:{type:'string',means:'Ranking.',values:['MEN_CLUB','MEN_ASSOCIATION','WOMEN_CLUB','WOMEN_ASSOCIATION'],required:true},season:{type:'integer',means:'Season end year.',required:true},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'position',means:'Rank',type:'number'},{name:'name',means:'Club or association',type:'string'},{name:'points',means:'Five-season coefficient',unit:'points',type:'number'},{name:'seasons',means:'Points per season',type:'string'}]},
  examples:[{args:{type:'MEN_CLUB',season:2026},finds:'European club ranking.'}]}},
 check:{operation:'coefficients',args:{type:'MEN_ASSOCIATION',season:2026,count:10},expect:{minRows:10,fields:['position','name','points']}},
};
export const tennisSpec:SourceSpec={
 id:'tennis',name:'Tennis (Sackmann ATP/WTA data)',publisher:'Jeff Sackmann / Tennis Abstract (original); archived copy by Aneeshers on GitHub',firstHand:false,
 copyOf:'Jeff Sackmann\'s tennis_atp and tennis_wta repositories (rankings, players, matches compiled from the tours), taken down in 2026; this archive preserves them. Rankings stop at the archive\'s last update (see the date field).',
 homepage:'https://github.com/Aneeshers/tennis-sackmann-archive',terms:{licence:'CC BY-NC-SA 4.0 (Sackmann)',use:'Non-commercial with attribution; used best effort.',attribution:'Jeff Sackmann / Tennis Abstract'},
 access:{auth:'none',rateLimit:'Static files.'},updates:'Frozen archive (last ranking date in the data).',coverage:'ATP and WTA players, rankings since 1973/1984, tour-level matches since 1968.',
 operations:{
  rankings:{means:'Latest ranking list.',params:{tour:{type:'string',means:'Tour.',values:['atp','wta'],required:true},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'date',means:'Ranking date (YYYYMMDD)',type:'string'},{name:'rank',means:'Rank',type:'number'},{name:'points',means:'Ranking points',type:'number'},{name:'name',means:'Player',type:'string'},{name:'wikidata',means:'Wikidata QID',type:'id'}]},
   examples:[{args:{tour:'atp'},finds:'ATP ranking at the archive date.'}],pitfalls:['The archive is frozen: current rankings need another source (ATP/WTA sites).']},
  players:{means:'Every player.',params:{tour:{type:'string',means:'Tour.',required:true},bornFrom:{type:'integer',means:'Born in or after.'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'name',means:'Name',type:'string'},{name:'birthDate',means:'YYYYMMDD',type:'string'},{name:'heightCm',means:'Height',unit:'cm',type:'number'}]},examples:[{args:{tour:'wta',bornFrom:2000},finds:'Young WTA players.'}]},
  matches:{means:'Every tour-level match of a year.',params:{tour:{type:'string',means:'Tour.',required:true},year:{type:'integer',means:'Year.',required:true}},returns:{shape:'records',fields:[{name:'tournament',means:'Tournament',type:'string'},{name:'winner',means:'Winner',type:'string'},{name:'loser',means:'Loser',type:'string'},{name:'score',means:'Score',type:'string'}]},examples:[{args:{tour:'atp',year:2023},finds:'2023 ATP matches.'}]},
 },
 check:{operation:'rankings',args:{tour:'atp',count:10},expect:{minRows:10,fields:['rank','points','name']}},
};
export const sportsReferenceSpec:SourceSpec={
 id:'sports_reference',name:'Basketball Reference and Olympedia',publisher:'Sports Reference LLC (Basketball Reference); OlyMADMen (Olympedia)',firstHand:true,homepage:'https://www.basketball-reference.com',
 terms:{...noTerms,attribution:'Basketball-Reference.com; Olympedia.org'},access:{auth:'none',rateLimit:'Sports Reference blocks clients above 20 requests a minute: pages are cached a day.'},
 updates:'Daily during seasons; Olympedia after each Games.',coverage:'NBA since 1947, WNBA since 1997; every Olympic Games.',
 operations:{
  basketball:{means:'A season table.',params:{league:{type:'string',means:'League.',values:['NBA','WNBA'],required:true},season:{type:'integer',means:'Season end year.',required:true},table:{type:'string',means:'Table.',values:['per_game','totals','advanced','standings'],required:true}},
   returns:{shape:'records',fields:[{name:'Player',means:'Player',type:'string'},{name:'Team',means:'Team',type:'string'},{name:'PTS',means:'Points (per game in per_game)',type:'number'}]},examples:[{args:{league:'NBA',season:2025,table:'per_game'},finds:'2024/25 per-game stats.'}],
   pitfalls:['Traded players have a total row (2TM/3TM) plus one row per team.']},
  olympic_medals:{means:'Medal table by country.',params:{edition:{type:'integer',means:'Olympedia edition id.'},season:{type:'string',means:'Season.',values:['summer','winter','both']}},
   returns:{shape:'records',fields:[{name:'NOC',means:'Country (NOC)',type:'string'},{name:'Gold',means:'Gold medals',type:'number'},{name:'Total',means:'All medals',type:'number'}]},examples:[{args:{},finds:'All-time medals by country.'}]},
 },
 check:{operation:'olympic_medals',args:{},expect:{minRows:100,fields:['NOC','Gold','Total']}},
};
