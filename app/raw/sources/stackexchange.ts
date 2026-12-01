import type {SourceSpec} from '../spec';
// Stack Exchange, studied 2026-12-01 (api.stackexchange.com/2.3). Implementation: app/public-data/sources.ts (stackexchange).
export const stackexchangeSpec:SourceSpec={
 id:'stackexchange',name:'Stack Exchange',publisher:'Stack Exchange, Inc.',firstHand:true,
 homepage:'https://stackexchange.com',docs:'https://api.stackexchange.com/docs',
 terms:{licence:'User content CC BY-SA 4.0; API terms of use',use:'Attribution to the site and author with links; API data may not be resold.',attribution:'Stack Overflow / Stack Exchange (with link)'},
 access:{auth:'none',rateLimit:'300 calls a day per address without an app key (10,000 with one); quotaRemaining is returned; backoff field must be honoured.'},
 updates:'Continuously.',
 coverage:'Stack Overflow and ~180 Q&A sites: questions, answers, tags.',
 operations:{
  tags:{means:'Tags by number of questions: technology popularity.',params:{site:{type:'string',means:'Site.',example:'stackoverflow'},count:{type:'integer',means:'Tags.'},page:{type:'integer',means:'Page.'},contains:{type:'string',means:'Name contains.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank by questions',type:'number'},{name:'name',means:'Tag',type:'string'},{name:'questions',means:'Questions with the tag (all time)',unit:'questions',type:'number'}]},
   examples:[{args:{count:100},finds:'The 100 biggest Stack Overflow tags.'}],pitfalls:['All-time counts favour old technologies; question volume has fallen since 2022.']},
  search:{means:'Questions by words and tags.',params:{query:{type:'string',means:'Words.',required:true},site:{type:'string',means:'Site.'},tagged:{type:'string',means:'Tags ;-separated.'},sort:{type:'string',means:'Order.',values:['votes','relevance','activity','creation']},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'title',means:'Question title',type:'string'},{name:'score',means:'Votes',type:'number'},{name:'views',means:'Views',type:'number'},{name:'link',means:'URL',type:'url'}]},examples:[{args:{query:'async await',tagged:'python'},finds:'Top Python async questions.'}]},
 },
 check:{operation:'tags',args:{count:10},expect:{minRows:10,fields:['rank','name','questions']}},
};
