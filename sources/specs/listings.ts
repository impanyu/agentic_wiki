import type {SourceSpec} from '../spec';
// Listings and records, studied 2026-12-02 (live calls). Implementation: app/raw/providers/listings.ts.

export const nasdaqSymbolsSpec:SourceSpec={
 id:'nasdaq_symbols',name:'Nasdaq Trader symbol directory',publisher:'Nasdaq, Inc. (NASDAQ Trader)',firstHand:true,homepage:'https://www.nasdaqtrader.com/trader.aspx?id=symboldirdefs',docs:'https://www.nasdaqtrader.com/trader.aspx?id=symboldirdefs',
 terms:{licence:'Nasdaq Trader terms: free reference data',use:'Reference use with attribution.'},access:{auth:'none',rateLimit:'Two files, read once a day.'},
 updates:'Daily.',coverage:'~12,000 securities listed on Nasdaq, NYSE, NYSE American, NYSE Arca, Cboe BZX and IEX (stocks, ETFs, ADRs, preferreds, warrants, units).',country:'US',
 operations:{
  securities:{means:'Listed securities by exchange, ETF flag and name words (test issues left out).',params:{exchange:{type:'string',means:'Exchange.',values:['NASDAQ','NYSE','NYSE American','NYSE Arca','Cboe BZX','IEX']},etf:{type:'boolean',means:'ETFs only (true) or none (false).'},query:{type:'string',means:'Words in the name.',example:'bank'},count:{type:'integer',means:'How many (default 1000, up to 15000).'}},
   returns:{shape:'records',fields:[{name:'symbol',means:'Ticker',type:'id'},{name:'name',means:'Security name (with the class: Common Stock, ADS…)',type:'string'},{name:'exchange',means:'Listing exchange',type:'string'},{name:'tier',means:'Nasdaq tier: Q Global Select, G Global, S Capital',type:'string'},{name:'etf',means:'ETF',type:'string'},{name:'financialStatus',means:'Nasdaq financial status (N normal, D deficient, E delinquent…)',type:'string'}]},
   examples:[{args:{exchange:'NYSE',etf:false},finds:'NYSE-listed securities other than ETFs.'}],pitfalls:['One company may have several lines (share classes, warrants, units, preferreds): keep "Common Stock"/"Ordinary Shares"/"ADS" lines for company lists.']},
 },
 check:{operation:'securities',args:{exchange:'NASDAQ',count:5},expect:{minRows:5,fields:['symbol','name']}},
};
export const meteostatSpec:SourceSpec={
 id:'meteostat',name:'Meteostat',publisher:'Meteostat (Christian Lamprecht)',firstHand:false,copyOf:'National weather services\' station observations (NOAA ISD/GHCN, DWD, Environment Canada and others)',homepage:'https://meteostat.net',docs:'https://dev.meteostat.net/bulk/',
 terms:{licence:'CC BY-NC 4.0',use:'Non-commercial reuse with attribution (commercial use needs Meteostat\'s permission).',attribution:'Meteostat and its sources'},
 access:{auth:'none',rateLimit:'Bulk files, read once a day per station.'},
 updates:'Daily.',coverage:'~16,000 weather stations worldwide: daily and monthly observations, climate normals 1961–1990 and 1991–2020.',
 operations:{
  stations:{means:'Stations by country, region or name.',params:{country:{type:'string',means:'ISO2.',example:'JP'},region:{type:'string',means:'Region/state code.'},name:{type:'string',means:'Words in the name.',example:'tokyo'},count:{type:'integer',means:'How many (default 200, up to 5000).'}},
   returns:{shape:'records',fields:[{name:'id',means:'Station id (pass to normals, monthly, daily)',type:'id'},{name:'name',means:'Name',type:'string'},{name:'country',means:'ISO2',type:'string'},{name:'region',means:'Region code',type:'string'},{name:'wmo',means:'WMO id',type:'id'},{name:'icao',means:'ICAO airport code',type:'id'},{name:'lat',means:'Latitude',type:'number'},{name:'lon',means:'Longitude',type:'number'},{name:'elevationM',means:'Elevation',type:'number',unit:'m'},{name:'dailyFrom',means:'First daily record',type:'date'},{name:'dailyTo',means:'Last daily record',type:'date'},{name:'normals',means:'Last normals period end year',type:'number'}]},
   examples:[{args:{country:'JP',name:'tokyo'},finds:'Tokyo (47662) and airport stations.'}]},
  normals:{means:'Climate normals by month for each reference period.',params:{station:{type:'string',means:'Station id.',required:true,example:'47662'}},
   returns:{shape:'records',fields:[{name:'start',means:'Period start year',type:'number'},{name:'end',means:'Period end year',type:'number'},{name:'month',means:'Month',type:'number'},{name:'tmin',means:'Mean daily minimum',type:'number',unit:'°C'},{name:'tmax',means:'Mean daily maximum',type:'number',unit:'°C'},{name:'prcp',means:'Precipitation total',type:'number',unit:'mm'},{name:'wspd',means:'Mean wind speed',type:'number',unit:'km/h'},{name:'pres',means:'Sea-level pressure',type:'number',unit:'hPa'},{name:'tsun',means:'Sunshine',type:'number',unit:'min'}]},
   examples:[{args:{station:'47662'},finds:'Tokyo\'s monthly normals.'}]},
  monthly:{means:'Monthly observations.',params:{station:{type:'string',means:'Station id.',required:true},fromYear:{type:'integer',means:'From year.'}},
   returns:{shape:'records',fields:[{name:'year',means:'Year',type:'number'},{name:'month',means:'Month',type:'number'},{name:'tavg',means:'Mean temperature',type:'number',unit:'°C'},{name:'tmin',means:'Mean minimum',type:'number',unit:'°C'},{name:'tmax',means:'Mean maximum',type:'number',unit:'°C'},{name:'prcp',means:'Precipitation',type:'number',unit:'mm'},{name:'wspd',means:'Wind speed',type:'number',unit:'km/h'},{name:'pres',means:'Pressure',type:'number',unit:'hPa'},{name:'tsun',means:'Sunshine',type:'number',unit:'min'}]},
   examples:[{args:{station:'72503',fromYear:2020},finds:'New York LaGuardia monthly since 2020.'}]},
  daily:{means:'Daily observations between two dates.',params:{station:{type:'string',means:'Station id.',required:true},from:{type:'string',means:'From YYYY-MM-DD.',required:true,example:'2024-01-01'},to:{type:'string',means:'To YYYY-MM-DD.'}},
   returns:{shape:'records',fields:[{name:'date',means:'Date',type:'date'},{name:'tavg',means:'Mean',type:'number',unit:'°C'},{name:'tmin',means:'Minimum',type:'number',unit:'°C'},{name:'tmax',means:'Maximum',type:'number',unit:'°C'},{name:'prcp',means:'Precipitation',type:'number',unit:'mm'},{name:'snow',means:'Snow depth',type:'number',unit:'mm'},{name:'wdir',means:'Wind direction',type:'number',unit:'degree'},{name:'wspd',means:'Wind speed',type:'number',unit:'km/h'},{name:'wpgt',means:'Peak gust',type:'number',unit:'km/h'},{name:'pres',means:'Pressure',type:'number',unit:'hPa'},{name:'tsun',means:'Sunshine',type:'number',unit:'min'}]},
   examples:[{args:{station:'72503',from:'2024-07-01',to:'2024-07-31'},finds:'July 2024 daily weather at LaGuardia.'}],pitfalls:['Gaps are empty, not zero; recent days may be model-filled.']},
 },
 check:{operation:'normals',args:{station:'47662'},expect:{minRows:12,fields:['month','tmax']}},
};
export const fideSpec:SourceSpec={
 id:'fide',name:'FIDE rating lists',publisher:'FIDE (International Chess Federation)',firstHand:true,homepage:'https://ratings.fide.com',docs:'https://ratings.fide.com/download_lists.phtml',
 terms:{licence:'Free download from FIDE',use:'Reuse with attribution to FIDE.'},access:{auth:'none',rateLimit:'Monthly files, read weekly.',notes:'ratings.fide.com refuses connections from some cloud networks; the provider then reads the Internet Archive\'s latest copy of the same file and says so in source.'},
 updates:'Monthly (1st of each month).',coverage:'Every FIDE-rated player: ~580,000 standard, and the rapid and blitz lists.',
 operations:{
  players:{means:'Rated players filtered by federation, sex, title, activity and name, highest rated first.',params:{list:{type:'string',means:'Rating list.',values:['standard','rapid','blitz'],required:true},federation:{type:'string',means:'Federation code.',example:'IND'},sex:{type:'string',means:'Sex.',values:['M','F']},title:{type:'string',means:'Title (GM, IM, WGM…).',example:'GM'},active:{type:'boolean',means:'Only active players.'},name:{type:'string',means:'Words in the name.'},count:{type:'integer',means:'How many (default 100, up to 5000).'}},
   returns:{shape:'records',fields:[{name:'fideId',means:'FIDE id',type:'id'},{name:'name',means:'Name ("Surname, Given")',type:'string'},{name:'federation',means:'Federation',type:'string'},{name:'sex',means:'Sex',type:'string'},{name:'title',means:'Title',type:'string'},{name:'womenTitle',means:'Women\'s title',type:'string'},{name:'rating',means:'Rating this month',type:'number',unit:'Elo'},{name:'games',means:'Rated games this period',type:'number'},{name:'kFactor',means:'K factor',type:'number'},{name:'birthYear',means:'Birth year',type:'number'},{name:'inactive',means:'Inactive flag',type:'string'}]},
   examples:[{args:{list:'standard',active:true,count:100},finds:'The top 100 active players (Carlsen first).'}],pitfalls:['FIDE\'s official top list counts only active players: pass active true.']},
 },
 check:{operation:'players',args:{list:'standard',active:true,count:5},expect:{minRows:5,fields:['name','rating']}},
};
export const lichessSpec:SourceSpec={
 id:'lichess',name:'Lichess',publisher:'Lichess.org (non-profit)',firstHand:true,homepage:'https://lichess.org',docs:'https://lichess.org/api',
 terms:{licence:'Public API; game data CC0',use:'Free reuse.'},access:{auth:'none',rateLimit:'One request at a time; wait a minute after HTTP 429.'},
 updates:'Live.',coverage:'Lichess players: leaderboards for 13 time controls and variants, public profiles.',
 operations:{
  leaderboard:{means:'Top players of a time control.',params:{perf:{type:'string',means:'Time control or variant.',values:['bullet','blitz','rapid','classical','ultraBullet','chess960','crazyhouse','antichess','atomic','horde','kingOfTheHill','racingKings','threeCheck'],required:true},count:{type:'integer',means:'How many (default 100, up to 200).'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'id',means:'User id',type:'id'},{name:'username',means:'Username',type:'string'},{name:'title',means:'Title',type:'string'},{name:'rating',means:'Rating',type:'number'},{name:'progress',means:'Rating change over the last 12 games',type:'number'}]},
   examples:[{args:{perf:'blitz'},finds:'The blitz top 100.'}]},
  players:{means:'Public profiles of up to 50 players.',params:{ids:{type:'string',means:'Usernames, comma-separated.',required:true,example:'DrNykterstein'}},
   returns:{shape:'records',fields:[{name:'id',means:'User id',type:'id'},{name:'username',means:'Username',type:'string'},{name:'title',means:'Title',type:'string'},{name:'country',means:'Flag set in the profile',type:'string'},{name:'created',means:'Account creation date',type:'date'},{name:'games',means:'Games played',type:'number'},{name:'blitz',means:'Blitz rating',type:'number'},{name:'rapid',means:'Rapid rating',type:'number'},{name:'classical',means:'Classical rating',type:'number'},{name:'bullet',means:'Bullet rating',type:'number'}]},
   examples:[{args:{ids:'DrNykterstein,penguingim1'},finds:'Two well-known accounts with their ratings.'}],pitfalls:['Online ratings are not FIDE ratings: never mix them in one ranking.']},
 },
 check:{operation:'leaderboard',args:{perf:'blitz',count:5},expect:{minRows:5,fields:['username','rating']}},
};
