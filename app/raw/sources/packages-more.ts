import type {SourceSpec} from '../spec';
// More package registries and iNaturalist, studied 2026-12-02 (live calls). Implementation: app/raw/providers/packages-more.ts.

export const rubygemsSpec:SourceSpec={
 id:'rubygems',name:'RubyGems',publisher:'Ruby Central (RubyGems.org)',firstHand:true,homepage:'https://rubygems.org',docs:'https://guides.rubygems.org/rubygems-org-api/',
 terms:{licence:'Open API (RubyGems.org terms)',use:'Facts with attribution.'},access:{auth:'none',rateLimit:'About 10 calls a second.'},
 updates:'Live.',coverage:'Every published Ruby gem (190,000+).',
 operations:{
  search:{means:'Gems matching words, ranked by all-time downloads.',params:{query:{type:'string',means:'Words.',required:true},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'gem',means:'Gem',type:'id'},{name:'downloads',means:'All-time downloads',type:'number',unit:'downloads'},{name:'versionDownloads',means:'Downloads of the latest version',type:'number',unit:'downloads'},{name:'version',means:'Latest version',type:'string'},{name:'authors',means:'Authors',type:'string'},{name:'licenses',means:'Licences',type:'string'},{name:'homepage',means:'Homepage',type:'url'},{name:'source',means:'Source code',type:'url'},{name:'url',means:'RubyGems page',type:'url'}]},
   examples:[{args:{query:'rails'},finds:'rails (826M downloads) first.'}],pitfalls:['There is no site-wide ranking API: search covers what matches the words (30 a page, up to 300).','Downloads include CI and dependency installs.']},
  gems:{means:'Details of named gems.',params:{gems:{type:'list',means:'Gem names.',required:true}},returns:{shape:'records',fields:[{name:'gem',means:'Gem',type:'id'},{name:'downloads',means:'All-time downloads',type:'number',unit:'downloads'}]},examples:[{args:{gems:['rails','sinatra']},finds:'Their downloads.'}]},
 },
 check:{operation:'search',args:{query:'rails',count:5},expect:{minRows:5,fields:['gem','downloads']}},
};
export const packagistSpec:SourceSpec={
 id:'packagist',name:'Packagist',publisher:'Packagist (Private Packagist / Composer project)',firstHand:true,homepage:'https://packagist.org',docs:'https://packagist.org/apidoc',
 terms:{licence:'Open API',use:'Facts with attribution.'},access:{auth:'none'},
 updates:'Live; install counts daily.',coverage:'Every public Composer (PHP) package (480,000+).',
 operations:{
  popular:{means:'Packages in Packagist\'s own popularity order, with all-time installs.',params:{count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'popularityRank',means:'Position in Packagist\'s popular list',type:'number'},{name:'package',means:'vendor/package',type:'id'},{name:'description',means:'Description',type:'string'},{name:'downloads',means:'All-time installs',type:'number',unit:'installs'},{name:'favers',means:'Stars',type:'number'},{name:'url',means:'Packagist page',type:'url'}]},
   examples:[{args:{count:100},finds:'Symfony and Laravel components first.'}],pitfalls:['The order is by recent installs, not by the all-time downloads shown: re-sort if you rank by all-time installs.']},
  search:{means:'Packages matching words, type or tag.',params:{query:{type:'string',means:'Words.',required:true},type:{type:'string',means:'Package type.',example:'symfony-bundle'},tag:{type:'string',means:'Tag.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'package',means:'vendor/package',type:'id'},{name:'downloads',means:'All-time installs',type:'number',unit:'installs'},{name:'favers',means:'Stars',type:'number'},{name:'repository',means:'Repository',type:'url'}]},examples:[{args:{query:'laravel'},finds:'laravel/framework (641M installs).'}]},
 },
 check:{operation:'popular',args:{count:5},expect:{minRows:5,fields:['package','downloads']}},
};
export const nugetSpec:SourceSpec={
 id:'nuget',name:'NuGet',publisher:'Microsoft / .NET Foundation (nuget.org)',firstHand:true,homepage:'https://www.nuget.org',docs:'https://learn.microsoft.com/nuget/api/search-query-service-resource',
 terms:{licence:'Open API (nuget.org terms)',use:'Facts with attribution.'},access:{auth:'none',notes:'Search paging stops at about 3,000 results.'},
 updates:'Downloads refreshed several times a day.',coverage:'Every listed .NET package on nuget.org (500,000+).',
 operations:{
  packages:{means:'Packages ranked by all-time downloads, optionally matching words or owner:/tags:/id: qualifiers.',params:{query:{type:'string',means:'Words or qualifiers.',example:'owner:Microsoft'},count:{type:'integer',means:'How many (up to 3,000).'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank by downloads',type:'number'},{name:'package',means:'Package id',type:'id'},{name:'downloads',means:'All-time downloads',type:'number',unit:'downloads'},{name:'version',means:'Latest stable version',type:'string'},{name:'owners',means:'nuget.org owner accounts',type:'string'},{name:'verified',means:'Reserved id prefix (verified owner), true or false',type:'string'},{name:'tags',means:'Tags',type:'string'},{name:'url',means:'nuget.org page',type:'url'}]},
   examples:[{args:{count:10},finds:'Newtonsoft.Json and Microsoft.Extensions.* (billions of downloads).'}],pitfalls:['nuget.org\'s download sort is approximate; rows are re-sorted by downloads within what was fetched.','Microsoft framework packages dominate the top because every build restores them.']},
 },
 check:{operation:'packages',args:{count:5},expect:{minRows:5,fields:['package','downloads']}},
};
export const cranSpec:SourceSpec={
 id:'cran',name:'CRAN download logs (cranlogs)',publisher:'R Consortium / Posit (cranlogs by Gábor Csárdi, from the Posit CRAN mirror logs)',firstHand:true,homepage:'https://cranlogs.r-pkg.org',docs:'https://github.com/r-hub/cranlogs.app',
 terms:{licence:'Open API',use:'Facts with attribution.'},access:{auth:'none'},
 updates:'Daily (a day or two behind).',coverage:'Downloads of every CRAN package from the Posit (RStudio) cloud mirror, the most used CRAN mirror — not all CRAN mirrors.',
 operations:{
  top:{means:'The most downloaded R packages of a period.',params:{period:{type:'string',means:'Period.',values:['last-day','last-week','last-month'],required:true},count:{type:'integer',means:'How many (up to 100).'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'package',means:'Package',type:'id'},{name:'downloads',means:'Downloads in the period',type:'number',unit:'downloads'}]},
   examples:[{args:{period:'last-month'},finds:'rlang, ggplot2, cli first (~2M a month each).'}],pitfalls:['Only the Posit mirror: absolute numbers are a lower bound, rankings are representative.','The top list stops at 100.']},
  downloads:{means:'Downloads of named packages, ranked.',params:{packages:{type:'list',means:'Packages.',required:true},period:{type:'string',means:'Period.',values:['last-day','last-week','last-month']}},
   returns:{shape:'records',fields:[{name:'package',means:'Package',type:'id'},{name:'downloads',means:'Downloads',type:'number',unit:'downloads'},{name:'start',means:'Period start',type:'date'},{name:'end',means:'Period end',type:'date'}]},examples:[{args:{packages:['ggplot2','dplyr']},finds:'Their monthly downloads.'}]},
 },
 check:{operation:'top',args:{period:'last-month',count:5},expect:{minRows:5,fields:['package','downloads']}},
};
export const inaturalistSpec:SourceSpec={
 id:'inaturalist',name:'iNaturalist',publisher:'iNaturalist (non-profit; formerly California Academy of Sciences and National Geographic)',firstHand:true,homepage:'https://www.inaturalist.org',docs:'https://api.inaturalist.org/v1/docs/',
 terms:{licence:'API free for non-commercial and low-volume use; observations and photos carry their own CC licences',use:'Counts with attribution; heavy or commercial use should use the GBIF export.',attribution:'iNaturalist'},
 access:{auth:'none',rateLimit:'About 1 call a second, 10,000 a day.'},
 updates:'Live.',coverage:'250M+ observations of 500,000+ species worldwide; "research grade" means the identification is community-confirmed.',
 operations:{
  species:{means:'Species ranked by research-grade observations in a place, optionally a group and year.',params:{place:{type:'string',means:'Place name (country, state, park…).',example:'Nebraska'},group:{type:'string',means:'Iconic group.',values:['Aves','Mammalia','Reptilia','Amphibia','Actinopterygii','Mollusca','Arachnida','Insecta','Plantae','Fungi','Protozoa','Chromista','Animalia']},year:{type:'integer',means:'Year observed.'},count:{type:'integer',means:'How many (up to 500).'}},
   returns:{shape:'records',fields:[{name:'species',means:'Scientific name',type:'string'},{name:'commonName',means:'Common name',type:'string'},{name:'taxonId',means:'iNaturalist taxon id',type:'id'},{name:'observations',means:'Research-grade observations',type:'number'},{name:'group',means:'Iconic group',type:'string'},{name:'conservationStatus',means:'Conservation status code (where recorded)',type:'string'},{name:'wikipedia',means:'Wikipedia',type:'url'}]},
   examples:[{args:{place:'Nebraska',group:'Aves'},finds:'American Robin, Northern Cardinal first.'}],pitfalls:['Counts measure how often people photograph a species, not how abundant it is: showy, urban species are over-represented.','Place names resolve to the first match — check with places when a name is ambiguous.']},
  observers:{means:'People with the most research-grade observations in a place.',params:{place:{type:'string',means:'Place name.'},group:{type:'string',means:'Iconic group.'},year:{type:'integer',means:'Year.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'login',means:'Public iNaturalist login',type:'string'},{name:'observations',means:'Observations',type:'number'},{name:'species',means:'Species observed',type:'number'}]},examples:[{args:{place:'Japan'},finds:'The top observers in Japan.'}]},
  places:{means:'Places matching a name.',params:{query:{type:'string',means:'Name.',required:true}},returns:{shape:'records',fields:[{name:'id',means:'Place id',type:'id'},{name:'name',means:'Display name',type:'string'}]},examples:[{args:{query:'Georgia'},finds:'The US state and the country.'}]},
 },
 check:{operation:'species',args:{place:'Nebraska',group:'Aves',count:5},expect:{minRows:5,fields:['species','observations']}},
};

export const terraformRegistrySpec:SourceSpec={
 id:'terraform_registry',name:'Terraform Registry',publisher:'HashiCorp',firstHand:true,homepage:'https://registry.terraform.io',docs:'https://developer.hashicorp.com/terraform/registry/api-docs',
 terms:{licence:'Public registry metadata',use:'Public API; credit the Terraform Registry.',attribution:'HashiCorp Terraform Registry'},access:{auth:'none',notes:'registry.terraform.io/v2/providers and /v2/modules, sort=-downloads, 100 per page; cached a day.'},
 updates:'Continuously.',coverage:'Providers (official, partner, community) and modules with all-time downloads.',
 operations:{
  providers:{means:'Providers by downloads.',params:{tier:{type:'string',means:'Tier.',values:['official','partner','community']},query:{type:'string',means:'Text.'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'provider',means:'namespace/name',type:'id'},{name:'tier',means:'Tier',type:'string'},{name:'downloads',means:'All-time downloads',type:'number'},{name:'description',means:'Description',type:'string'},{name:'source',means:'Source repository',type:'url'},{name:'url',means:'Registry page',type:'url'}]},
   examples:[{args:{},finds:'hashicorp/aws about 9 billion downloads.'}],pitfalls:['Downloads count automated CI installs, so they reflect usage volume, not users.']},
  modules:{means:'Modules by downloads.',params:{provider:{type:'string',means:'Target provider.'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'module',means:'namespace/name/provider',type:'id'},{name:'targetProvider',means:'Target provider',type:'string'},{name:'downloads',means:'Downloads',type:'number'},{name:'verified',means:'Partner-verified',type:'string'},{name:'source',means:'Source',type:'url'},{name:'url',means:'Registry page',type:'url'}]},
   examples:[{args:{provider:'aws'},finds:'terraform-aws-modules/iam about 450 million.'}],pitfalls:[]},
 },
 check:{operation:'providers',args:{count:50},expect:{minRows:50,fields:['provider','downloads']}},
};
