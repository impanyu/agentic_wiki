import type {SourceSpec} from '../spec';
// Tranco, studied 2026-12-01 (tranco-list.eu API and daily list; live calls). Implementation: app/raw/providers/tranco.ts.
export const trancoSpec:SourceSpec={
 id:'tranco',name:'Tranco',publisher:'Tranco (KU Leuven DistriNet, TU Delft, Stony Brook University)',firstHand:true,
 homepage:'https://tranco-list.eu',docs:'https://tranco-list.eu/api_documentation',
 terms:{licence:'Free to use with citation of the Tranco paper; the inputs carry their own terms (Cloudflare Radar CC BY-NC 4.0, Majestic CC BY 3.0, Chrome UX Report CC BY 4.0).',use:'Research use is the stated purpose; commercial use of a list that includes Cloudflare Radar input should be checked before income is earned.',attribution:'Le Pochat et al., "Tranco", NDSS 2019'},
 access:{auth:'none',rateLimit:'API about 1 call per second; the list itself is one daily file (~22 MB CSV).',notes:'The default list combines five providers over 30 days with the Dowdall rule and keeps registrable domains only.'},
 updates:'Daily (a new list id every day).',
 coverage:'The top 1,000,000 registrable domains worldwide.',
 operations:{
  top:{means:'The most popular websites, in rank order, worldwide or under a suffix (.de, .edu).',
   params:{count:{type:'integer',means:'How many (up to 1,000,000).'},suffix:{type:'string',means:'Keep domains ending in this suffix.',example:'.edu'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank in today\'s list (1 = most popular)',type:'number'},{name:'domain',means:'Registrable domain',type:'string'}]},
   examples:[{args:{count:100,suffix:'.edu'},finds:'The 100 most popular US university websites.'}],
   pitfalls:['A domain is not a company: google.com and youtube.com are separate rows.','Ranks below ~100,000 move a lot from day to day: store the date with each rank.']},
  rank:{means:'Today\'s rank of given domains.',params:{domains:{type:'list',means:'Registrable domains.',example:'github.com,unl.edu',required:true}},
   returns:{shape:'records',fields:[{name:'domain',means:'Domain asked',type:'string'},{name:'rank',means:'Rank, or null outside the top million',type:'number'}]},
   examples:[{args:{domains:['github.com','unl.edu']},finds:'Their ranks today.'}]},
 },
 check:{operation:'top',args:{count:20},expect:{minRows:20,fields:['rank','domain']}},
};
