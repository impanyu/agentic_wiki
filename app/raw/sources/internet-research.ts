import type {SourceSpec} from '../spec';
// Internet networks, software packages and preprints, studied 2026-12-02 (live calls). Implementation: app/raw/providers/internet-research.ts.

export const caidaAsrankSpec:SourceSpec={
 id:'caida_asrank',name:'CAIDA AS Rank',publisher:'CAIDA (Center for Applied Internet Data Analysis, UC San Diego)',firstHand:true,homepage:'https://asrank.caida.org',docs:'https://api.asrank.caida.org/v2/docs',
 terms:{licence:'CAIDA Acceptable Use Agreement (free for research and non-commercial use; commercial use needs CAIDA\'s permission)',use:'Facts with attribution; check CAIDA\'s terms before commercial reuse.',attribution:'CAIDA AS Rank'},access:{auth:'none',notes:'GraphQL API, 1,000 rows a call.'},
 updates:'Monthly (from BGP data of RouteViews and RIPE RIS).',coverage:'Every autonomous system seen in BGP (~123,000) and the organisations behind them (~98,000).',
 operations:{
  networks:{means:'Networks or organisations ranked by customer cone.',params:{of:{type:'string',means:'Networks or organisations.',values:['asns','organizations']},country:{type:'string',means:'Country (ISO2), filtered within the top 20,000.'},name:{type:'string',means:'Name contains.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'AS Rank (by customer cone size)',type:'number'},{name:'asn',means:'AS number',type:'id'},{name:'name',means:'AS name',type:'string'},{name:'organization',means:'Organisation',type:'string'},{name:'country',means:'Registration country',type:'string'},{name:'coneAsns',means:'Networks in the customer cone',type:'number'},{name:'conePrefixes',means:'IP prefixes in the cone',type:'number'},{name:'coneAddresses',means:'IPv4 addresses in the cone',type:'number'},{name:'customers',means:'Direct customer networks',type:'number'},{name:'peers',means:'Peers',type:'number'},{name:'providers',means:'Upstream providers',type:'number'}]},
   examples:[{args:{},finds:'Lumen/Level 3 (AS3356) first.'}],pitfalls:['Ranks transit reach, not traffic or users: big content and eyeball networks (Google, Comcast) rank lower.','Inferred from public BGP views: private peering is invisible.','Organisation names come from registry WHOIS and can be odd (addresses instead of names).']},
  network:{means:'One AS by number.',params:{asn:{type:'integer',means:'AS number.',required:true}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'name',means:'Name',type:'string'}]},examples:[{args:{asn:4134},finds:'China Telecom backbone (rank ~129).'}]},
 },
 check:{operation:'networks',args:{count:5},expect:{minRows:5,fields:['asn','rank']}},
};
export const ecosystemsSpec:SourceSpec={
 id:'ecosystems',name:'ecosyste.ms packages',publisher:'ecosyste.ms (open-source project indexing package registries)',firstHand:false,copyOf:'Each package registry\'s own metadata and download counts',homepage:'https://packages.ecosyste.ms',docs:'https://packages.ecosyste.ms/docs',
 terms:{licence:'CC BY-SA 4.0',use:'Reuse with attribution; derived datasets share alike.',attribution:'ecosyste.ms'},access:{auth:'none',notes:'JSON API (Accept: application/json), 100 a page; anonymous rate limit about 5,000 an hour.'},
 updates:'Continuous.',coverage:'100+ registries: npm (6M packages), Go (2.7M), Hugging Face, Docker Hub, PyPI, NuGet, Maven, Packagist, crates.io, RubyGems, Conda, Hex, CocoaPods…',
 operations:{
  packages:{means:'Packages of a registry ranked by downloads or dependents.',params:{registry:{type:'string',means:'Registry name.',required:true,example:'pypi.org'},by:{type:'string',means:'Order.',values:['downloads','dependent_packages','dependent_repos'],required:true},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'package',means:'Package',type:'id'},{name:'downloads',means:'Downloads in downloadsPeriod (where the registry publishes them)',type:'number'},{name:'downloadsPeriod',means:'Period of downloads',type:'string'},{name:'dependentPackages',means:'Packages depending on it',type:'number'},{name:'dependentRepos',means:'Repositories depending on it',type:'number'},{name:'latestVersion',means:'Latest version',type:'string'},{name:'licenses',means:'Licences',type:'string'},{name:'repository',means:'Source repository',type:'url'}]},
   examples:[{args:{registry:'proxy.golang.org',by:'dependent_repos'},finds:'golang.org/x/sys first.'}],pitfalls:['Registries without public download counts (Go, Maven) have null downloads: rank them by dependents.','Download periods differ between registries (last month, total).']},
  registries:{means:'Indexed registries with package counts.',params:{},returns:{shape:'records',fields:[{name:'registry',means:'Registry',type:'id'},{name:'packages',means:'Packages',type:'number'}]},examples:[{args:{},finds:'npmjs.org (6.2M) first.'}]},
 },
 check:{operation:'packages',args:{registry:'pypi.org',by:'downloads',count:5},expect:{minRows:5,fields:['package','downloads']}},
};
export const arxivSpec:SourceSpec={
 id:'arxiv',name:'arXiv',publisher:'arXiv (Cornell University)',firstHand:true,homepage:'https://arxiv.org',docs:'https://info.arxiv.org/help/api/user-manual.html',
 terms:{licence:'Metadata CC0; papers under their own licences',use:'Metadata free to reuse; arXiv asks for one call every 3 seconds.',attribution:'arXiv.org'},access:{auth:'none',rateLimit:'One call every 3 seconds.'},
 updates:'Daily (new submissions announced Sunday–Thursday evenings US Eastern).',coverage:'2.5M+ preprints since 1991.',
 operations:{
  counts:{means:'Papers submitted in a period per category or query.',params:{categories:{type:'list',means:'Categories or queries.',required:true,example:'cs.AI,cs.LG'},from:{type:'string',means:'Start date YYYY-MM-DD.',required:true},to:{type:'string',means:'End date YYYY-MM-DD.',required:true}},
   returns:{shape:'records',fields:[{name:'category',means:'Category or query',type:'string'},{name:'papers',means:'Papers submitted in the period',type:'number'}]},
   examples:[{args:{categories:['cs.AI','cs.LG'],from:'2025-01-01',to:'2025-12-31'},finds:'cs.LG 46,000, cs.AI 45,000.'}],pitfalls:['cat: matches cross-listed papers too, so categories overlap and do not sum to a total.','Dates are first-version submission dates.']},
  papers:{means:'Newest or most relevant papers matching a query.',params:{query:{type:'string',means:'Query.',required:true},relevance:{type:'boolean',means:'Order by relevance.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'title',means:'Title',type:'string'},{name:'authors',means:'Authors (first 10)',type:'string'},{name:'published',means:'First version',type:'date'},{name:'category',means:'Primary category',type:'string'},{name:'id',means:'arXiv id',type:'id'},{name:'url',means:'Abstract page',type:'url'}]},examples:[{args:{query:'cat:cs.CL'},finds:'The newest computation-and-language papers.'}]},
 },
 check:{operation:'papers',args:{query:'cat:cs.AI',count:5},expect:{minRows:5,fields:['title','id']}},
};
