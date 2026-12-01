import type {SourceSpec} from '../spec';
// Package registries, studied 2026-12-01 (registry.npmjs.org search, api.npmjs.org downloads, pypistats.org, crates.io). Implementation: app/public-data/sources.ts (packages).
export const packagesSpec:SourceSpec={
 id:'packages',name:'Package registries',publisher:'npm, Inc. (GitHub); Python Software Foundation (via pypistats.org); Rust Foundation (crates.io)',firstHand:true,
 homepage:'https://www.npmjs.com',docs:'https://github.com/npm/registry/blob/main/docs/download-counts.md',
 terms:{licence:'Registry metadata public; pypistats.org data from the PyPI BigQuery dataset (free)',use:'Any use of counts with attribution; crates.io requires a User-Agent with contact and 1 call a second.',attribution:'npm, PyPI (pypistats.org), crates.io'},
 access:{auth:'none',rateLimit:'npm downloads: bulk up to 128 packages a call; pypistats: gentle (cached); crates.io 1 call a second.',notes:'pypistats.org is a volunteer service over PyPI\'s public BigQuery logs (a copy, but the only free API).'},
 updates:'Daily download counts.',
 coverage:'npm (3 M packages), PyPI (600,000), crates.io (180,000).',
 operations:{
  npm_search:{means:'Search npm with download counts.',params:{query:{type:'string',means:'Text or qualifiers.',required:true},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'name',means:'Package',type:'string'},{name:'monthlyDownloads',means:'Downloads last month',unit:'downloads',type:'number'},{name:'dependents',means:'Dependent packages',type:'number'}]},examples:[{args:{query:'keywords:react'},finds:'React packages.'}]},
  npm_downloads:{means:'Downloads of given npm packages over a period, ranked.',params:{packages:{type:'list',means:'Names.',required:true},period:{type:'string',means:'Period.',values:['last-day','last-week','last-month','last-year']}},
   returns:{shape:'records',fields:[{name:'package',means:'Package',type:'string'},{name:'downloads',means:'Downloads in the period',unit:'downloads',type:'number'},{name:'start',means:'Period start',type:'date'},{name:'end',means:'Period end',type:'date'}]},examples:[{args:{packages:['react','vue','svelte']},finds:'Their monthly downloads.'}],
   pitfalls:['Downloads count CI and mirrors, not people.']},
  pypi_downloads:{means:'Recent PyPI downloads of up to 30 packages.',params:{packages:{type:'list',means:'Names.',required:true}},
   returns:{shape:'records',fields:[{name:'package',means:'Package',type:'string'},{name:'lastMonth',means:'Downloads last month',unit:'downloads',type:'number'}]},examples:[{args:{packages:['numpy','pandas']},finds:'Their downloads.'}]},
  crates:{means:'Rust crates by total or recent downloads.',params:{query:{type:'string',means:'Search text.'},sort:{type:'string',means:'Order.',values:['downloads','recent-downloads','relevance','new']},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'name',means:'Crate',type:'string'},{name:'downloads',means:'All-time downloads',type:'number'},{name:'recentDownloads',means:'Last 90 days',type:'number'}]},examples:[{args:{sort:'downloads',count:100},finds:'Most downloaded crates.'}]},
 },
 check:{operation:'npm_downloads',args:{packages:['react','vue','lodash']},expect:{minRows:3,fields:['package','downloads']}},
};
