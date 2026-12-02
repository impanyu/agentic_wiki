import type {SourceSpec} from '../spec';
// IMDb non-commercial datasets, studied 2026-12-01 (datasets.imdbws.com; live files). Implementation: app/raw/providers/imdb.ts.
export const imdbSpec:SourceSpec={
 id:'imdb',name:'IMDb datasets',publisher:'IMDb.com, Inc. (Amazon)',firstHand:true,
 homepage:'https://developer.imdb.com/non-commercial-datasets/',docs:'https://developer.imdb.com/non-commercial-datasets/',
 terms:{licence:'IMDb Non-Commercial Datasets licence',use:'Personal and non-commercial use only. Commercial use (a site earning income) needs a licence from IMDb (IMDb API via AWS Data Exchange) or another source.',attribution:'Information courtesy of IMDb (https://www.imdb.com). Used with permission.'},
 access:{auth:'none',rateLimit:'Static gzipped TSV files; read once a day (ratings) or every three days (basics, 230 MB).',notes:'Values "\\N" mean missing. Ratings are weighted averages of user votes; only titles with at least 5 votes are listed.'},
 updates:'Daily.',
 coverage:'~11 M titles (films, series, episodes, shorts, games) and ~1.6 M rated titles; name, crew, principals and episode files also exist.',
 operations:{
  ratings:{means:'Titles with rating and number of votes, by type, years, genre and vote threshold: the most-voted films of the 1990s, the best-rated mini-series.',
   params:{types:{type:'list',means:'Title types.',values:['movie','tvSeries','tvMiniSeries','tvMovie','tvSpecial','short','tvShort','video','videoGame','tvEpisode']},minVotes:{type:'integer',means:'Vote threshold (default 1,000).'},
    yearFrom:{type:'integer',means:'Start year at least.'},yearTo:{type:'integer',means:'Start year at most.'},genre:{type:'string',means:'Genre.',example:'Comedy'},sort:{type:'string',means:'Order.',values:['votes','rating']},
    includeAdult:{type:'string',means:'Keep adult titles.',values:['yes','no']},count:{type:'integer',means:'How many (up to 200,000).'}},
   returns:{shape:'records',fields:[{name:'imdb',means:'IMDb title id (tt…)',type:'id'},{name:'title',means:'Primary (display) title',type:'string'},{name:'originalTitle',means:'Original-language title',type:'string'},
    {name:'type',means:'Title type',type:'string'},{name:'startYear',means:'Release year (series: first year)',type:'number'},{name:'endYear',means:'Series end year',type:'number'},
    {name:'runtimeMinutes',means:'Runtime',unit:'min',type:'number'},{name:'genres',means:'Up to three genres',type:'list'},{name:'rating',means:'IMDb user rating',unit:'points (1–10)',type:'number'},{name:'votes',means:'Number of user votes',unit:'votes',type:'number'}]},
   examples:[{args:{minVotes:25000,sort:'rating',count:250},finds:'The best-rated films with at least 25,000 votes.'},{args:{types:['tvSeries','tvMiniSeries'],yearFrom:2010,count:500},finds:'The most-voted series since 2010.'}],
   pitfalls:['Not for commercial use: see terms.','Rating order needs a vote threshold or obscure titles with few votes rank first.','Votes grow daily: store the date with each value.']},
  titles:{means:'Given titles by IMDb id.',params:{ids:{type:'list',means:'IMDb title ids.',example:'tt0111161',required:true}},
   returns:{shape:'records',fields:[{name:'imdb',means:'IMDb title id',type:'id'},{name:'title',means:'Title',type:'string'},{name:'rating',means:'IMDb user rating',unit:'points (1–10)',type:'number'},{name:'votes',means:'Votes',type:'number'}]},
   examples:[{args:{ids:['tt0111161','tt0944947']},finds:'The Shawshank Redemption and Game of Thrones with rating and votes.'}]},
 },
 check:{operation:'titles',args:{ids:['tt0111161','tt0944947','tt0068646']},expect:{minRows:3,fields:['imdb','title','rating','votes']}},
};
