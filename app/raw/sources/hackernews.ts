import type {SourceSpec} from '../spec';
// Hacker News via Algolia, studied 2026-12-01 (hn.algolia.com/api/v1). Implementation: app/public-data/sources.ts (hackernews).
export const hackernewsSpec:SourceSpec={
 id:'hackernews',name:'Hacker News',publisher:'Y Combinator (Hacker News); search index by Algolia',firstHand:true,
 homepage:'https://news.ycombinator.com',docs:'https://hn.algolia.com/api',
 terms:{licence:'No stated licence; posts belong to their authors',use:'Cite and link; short quotes and counts only.',attribution:'Hacker News'},
 access:{auth:'none',rateLimit:'10,000 calls an hour per address.'},
 updates:'Continuously (points update within minutes).',
 coverage:'Every Hacker News story and comment since 2006.',
 operations:{
  search:{means:'Stories or comments by words, with points: the most upvoted stories about a topic.',params:{query:{type:'string',means:'Words ("" for all).',required:true},type:{type:'string',means:'Kind.',values:['story','comment','show_hn','ask_hn','front_page']},sortBy:{type:'string',means:'Order.',values:['relevance','date']},since:{type:'string',means:'Created after (YYYY-MM-DD).'},minPoints:{type:'integer',means:'Minimum points.'},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'title',means:'Title',type:'string'},{name:'url',means:'Linked URL',type:'url'},{name:'points',means:'Upvotes',unit:'points',type:'number'},{name:'comments',means:'Comment count',type:'number'},{name:'created',means:'Date',type:'date'},{name:'hnUrl',means:'Discussion URL',type:'url'}]},
   examples:[{args:{query:'rust',minPoints:500},finds:'Rust stories with 500+ points.'}],pitfalls:['Points measure one community\'s interest, not general popularity.']},
 },
 check:{operation:'search',args:{query:'',type:'front_page',count:10},expect:{minRows:5,fields:['title','points','hnUrl']}},
};
