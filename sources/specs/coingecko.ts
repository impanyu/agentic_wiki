import type {SourceSpec} from '../spec';
// CoinGecko, studied 2026-12-01 (api.coingecko.com/api/v3; key header x-cg-demo-api-key when set). Implementation: app/public-data/sources.ts (coingecko).
export const coingeckoSpec:SourceSpec={
 id:'coingecko',name:'CoinGecko',publisher:'CoinGecko (aggregator of exchange prices)',firstHand:false,
 copyOf:'Aggregates prices and volumes from ~1,000 exchanges; market cap = price × circulating supply as CoinGecko computes it.',
 homepage:'https://www.coingecko.com',docs:'https://docs.coingecko.com/v3.0.1/reference/introduction',
 terms:{licence:'CoinGecko API terms (Demo plan: free with attribution)',use:'Free plan requires "Powered by CoinGecko" attribution; commercial products above Demo limits need a paid plan.',attribution:'Data provided by CoinGecko'},
 access:{auth:'key',keyEnv:'COINGECKO_API_KEY',rateLimit:'Demo key 30 calls a minute, 10,000 a month; keyless public calls are throttled harder.'},
 updates:'Every minute or so.',
 coverage:'~17,000 crypto assets.',
 operations:{
  markets:{means:'Crypto assets ranked by market cap or volume.',params:{vsCurrency:{type:'string',means:'Quote currency.',example:'usd'},order:{type:'string',means:'Order.',values:['market_cap_desc','volume_desc']},count:{type:'integer',means:'Coins (up to 250 a page).'},page:{type:'integer',means:'Page.'},category:{type:'string',means:'Category id.',example:'layer-1'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Market cap rank',type:'number'},{name:'id',means:'CoinGecko id',type:'id'},{name:'symbol',means:'Ticker',type:'string'},{name:'price',means:'Price',unit:'quote currency',type:'number'},
    {name:'marketCap',means:'Market capitalisation',unit:'quote currency',type:'number'},{name:'volume24h',means:'24 h trading volume',unit:'quote currency',type:'number'}]},
   examples:[{args:{count:100},finds:'Top 100 coins by market cap in USD.'}],pitfalls:['Prices move by the minute: store the time.','Stablecoins and wrapped tokens appear in the ranking.']},
  coin:{means:'One coin\'s details.',params:{id:{type:'string',means:'CoinGecko id.',required:true,example:'bitcoin'}},
   returns:{shape:'record',fields:[{name:'name',means:'Name',type:'string'},{name:'genesisDate',means:'Launch date',type:'date'},{name:'allTimeHigh',means:'All-time high price',unit:'USD',type:'number'}]},examples:[{args:{id:'bitcoin'},finds:'Bitcoin.'}]},
 },
 check:{operation:'markets',args:{count:10},expect:{minRows:10,fields:['rank','id','symbol','price','marketCap']}},
};
