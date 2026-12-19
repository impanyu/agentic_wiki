import type {SourceSpec} from '../spec';
// Apple App Store and iTunes, studied 2026-12-01 (rss.marketingtools.apple.com, itunes.apple.com/search and /lookup). Implementation: app/public-data/sources.ts (appstore).
export const appstoreSpec:SourceSpec={
 id:'appstore',name:'Apple App Store & iTunes',publisher:'Apple Inc.',firstHand:true,
 homepage:'https://www.apple.com/app-store/',docs:'https://performance-partners.apple.com/search-api',
 terms:{licence:'Apple Media Services / Search API terms',use:'Allowed to promote and link to Apple store content (as an affiliate or otherwise); not to build a competing store; artwork only to link to the item.',attribution:'Apple'},
 access:{auth:'none',rateLimit:'Search and lookup about 20 calls a minute per address.',notes:'Charts (RSS generator) give rank only; ratings and prices come from lookup by id.'},
 updates:'Charts several times a day; ratings continuously.',
 coverage:'Apple top charts per country (apps, books, music, podcasts) and every App Store / iTunes item.',
 operations:{
  top_charts:{means:'Current Apple top chart for a country.',params:{chart:{type:'string',means:'Chart (top-free-apps, top-paid-apps, …).',required:true},country:{type:'string',means:'ISO2 storefront.',example:'us'},count:{type:'integer',means:'Entries (up to 100).'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Chart position',type:'number'},{name:'id',means:'Apple id',type:'id'},{name:'name',means:'Name',type:'string'},{name:'artist',means:'Developer or artist',type:'string'}]},
   examples:[{args:{chart:'top-free-apps',country:'us',count:100},finds:'Today\'s top 100 free iPhone apps in the US.'}],pitfalls:['A chart is a snapshot: store its date.','Only the top 100 are available.']},
  search:{means:'Search the store.',params:{term:{type:'string',means:'Search term.',required:true},country:{type:'string',means:'Storefront.'},entity:{type:'string',means:'Media type.'},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Apple id',type:'id'},{name:'name',means:'Name',type:'string'},{name:'rating',means:'Average user rating',unit:'stars (1–5)',type:'number'},{name:'ratingCount',means:'Number of ratings',type:'number'},{name:'price',means:'Price in the storefront currency',type:'number'}]},
   examples:[{args:{term:'photo editor',count:50},finds:'Photo editing apps with ratings.'}]},
  lookup:{means:'Details of up to 100 ids.',params:{ids:{type:'list',means:'Apple ids.',required:true},country:{type:'string',means:'Storefront.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Apple id',type:'id'},{name:'rating',means:'Average rating',unit:'stars (1–5)',type:'number'},{name:'ratingCount',means:'Ratings',type:'number'}]},examples:[{args:{ids:['284882215']},finds:'Facebook\'s app record.'}],
   pitfalls:['Ratings are per storefront: the US count is not the world count.']},
 },
 check:{operation:'top_charts',args:{chart:'top-free-apps',country:'us',count:10},expect:{minRows:10,fields:['rank','id','name']}},
};
