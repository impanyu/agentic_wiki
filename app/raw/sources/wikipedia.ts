import type {SourceSpec} from '../spec';
// Wikipedia, studied 2026-12-01 (REST v1, action API, Wikimedia pageviews API). Implementation: app/public-data/sources.ts (wikipedia).
export const wikipediaSpec:SourceSpec={
 id:'wikipedia',name:'Wikipedia',publisher:'Wikimedia Foundation (community-written encyclopedia)',firstHand:false,
 copyOf:'An encyclopedia summarising published sources: facts in articles and tables cite originals (statistics offices, publishers, records bodies). Page views are first-hand Wikimedia measurements.',
 homepage:'https://www.wikipedia.org',docs:'https://www.mediawiki.org/wiki/API:Main_page',
 terms:{licence:'Text CC BY-SA 4.0; page view statistics CC0',use:'Any use; text reuse needs attribution and share alike.',attribution:'Wikipedia contributors'},
 access:{auth:'none',rateLimit:'No hard limit for polite clients (descriptive User-Agent, serial calls); pageviews API about 100 calls a second.',notes:'Tables in an article are read with extract_tables on its URL.'},
 updates:'Continuously; page views daily (monthly totals after month end).',
 coverage:'~6.9 M English articles, 340 language editions; page views from July 2015.',
 operations:{
  search:{means:'Find articles by words.',params:{query:{type:'string',means:'Search text.',required:true},language:{type:'string',means:'Edition code.',example:'en'},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'title',means:'Article title',type:'string'},{name:'description',means:'Short description',type:'string'},{name:'url',means:'Article URL',type:'url'}]},examples:[{args:{query:'longest suspension bridge'},finds:'Articles about long suspension bridges.'}]},
  summary:{means:'Lead summary, image, Wikidata id and coordinates of one article.',params:{title:{type:'string',means:'Title (redirects followed).',required:true},language:{type:'string',means:'Edition code.'}},
   returns:{shape:'record',fields:[{name:'title',means:'Title',type:'string'},{name:'extract',means:'Lead text',type:'string'},{name:'wikidata',means:'Wikidata QID',type:'id'},{name:'image',means:'Image URL',type:'url'},{name:'coordinates',means:'Lat/lon',type:'object'}]},
   examples:[{args:{title:'Lake Baikal'},finds:'Lake Baikal\'s lead, image and Q5513.'}]},
  category_members:{means:'Every article (or subcategory) in a category: enumerate a scope.',params:{category:{type:'string',means:'Category name.',required:true,example:'Category:Universities in Germany'},language:{type:'string',means:'Edition.'},type:{type:'string',means:'Members.',values:['page','subcat']},count:{type:'integer',means:'Max members.'}},
   returns:{shape:'records',fields:[{name:'title',means:'Member title',type:'string'},{name:'url',means:'Article URL',type:'url'}]},examples:[{args:{category:'Category:Universities in Germany'},finds:'German university articles.'}],
   pitfalls:['Categories nest: members of subcategories are not included.']},
  pageviews:{means:'Monthly human page views of up to 25 articles: a popularity measure.',params:{titles:{type:'list',means:'Article titles.',required:true},language:{type:'string',means:'Edition.'},months:{type:'integer',means:'Months back.'}},
   returns:{shape:'records',fields:[{name:'title',means:'Title',type:'string'},{name:'views',means:'Total human views over the months',unit:'views',type:'number'},{name:'monthly',means:'Views per month',type:'object'}]},
   examples:[{args:{titles:['Python (programming language)','JavaScript'],months:12},finds:'Their views over the last year.'}],
   pitfalls:['Views of the title asked only: redirects and other languages are separate.','Spikes (news, bots marked as users) distort single months: use 12 months.']},
 },
 check:{operation:'category_members',args:{category:'Category:Great Lakes',count:20},expect:{minRows:5,fields:['title','url']}},
};
