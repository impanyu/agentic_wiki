import type {SourceSpec} from '../spec';
// GitHub, studied 2026-12-01 (api.github.com search and repos; GITHUB_TOKEN when set). Implementation: app/public-data/sources.ts (github).
export const githubSpec:SourceSpec={
 id:'github',name:'GitHub',publisher:'GitHub, Inc. (Microsoft)',firstHand:true,
 homepage:'https://github.com',docs:'https://docs.github.com/en/rest',
 terms:{licence:'GitHub Terms of Service (API use allowed; repository contents under their own licences)',use:'Metadata (stars, forks) may be shown with links; no selling of user data; respect rate limits.',attribution:'GitHub'},
 access:{auth:'key',keyEnv:'GITHUB_TOKEN',rateLimit:'Search 30 calls a minute with a token (10 without); REST 5,000 an hour with a token (60 without). Search returns at most 1,000 results per query.'},
 updates:'Continuously.',
 coverage:'All public repositories (~400 M), issues and pull requests.',
 operations:{
  search_repositories:{means:'Repositories by GitHub search syntax, sorted by stars or forks.',params:{query:{type:'string',means:'Search query.',required:true,example:'topic:llm stars:>1000'},sort:{type:'string',means:'Order.',values:['stars','forks','updated','best-match']},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'fullName',means:'owner/name',type:'id'},{name:'stars',means:'Stargazers',unit:'stars',type:'number'},{name:'forks',means:'Forks',type:'number'},{name:'language',means:'Main language',type:'string'}]},
   examples:[{args:{query:'stars:>100000',sort:'stars'},finds:'The most starred repositories.'}],pitfalls:['At most 1,000 results per query: split by language or date for more.','Stars can be inflated by campaigns.']},
  get_repository:{means:'One repository with its README.',params:{owner:{type:'string',means:'Owner.',required:true},repo:{type:'string',means:'Repository.',required:true}},
   returns:{shape:'record',fields:[{name:'fullName',means:'owner/name',type:'id'},{name:'stars',means:'Stars',type:'number'},{name:'readme',means:'README text',type:'string'}]},examples:[{args:{owner:'torvalds',repo:'linux'},finds:'Linux repository.'}]},
  search_issues:{means:'Issues and pull requests by search syntax.',params:{query:{type:'string',means:'Query.',required:true},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'title',means:'Title',type:'string'},{name:'state',means:'open/closed',type:'string'},{name:'comments',means:'Comments',type:'number'}]},examples:[{args:{query:'repo:nodejs/node is:issue label:bug'},finds:'Node bug issues.'}]},
 },
 check:{operation:'search_repositories',args:{query:'stars:>150000',sort:'stars',count:5},expect:{minRows:3,fields:['fullName','stars']}},
};
