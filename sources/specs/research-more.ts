import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/research-more.ts.

export const pubmedSpec:SourceSpec={
 id:'pubmed',name:'PubMed (biomedical literature)',publisher:'US National Library of Medicine (NCBI)',firstHand:true,homepage:'https://pubmed.ncbi.nlm.nih.gov',docs:'https://www.ncbi.nlm.nih.gov/books/NBK25501/',
 terms:{licence:'Citation data public; abstracts may be copyrighted by publishers',use:'E-utilities free; without an API key at most 3 requests a second.',attribution:'PubMed, US National Library of Medicine'},access:{auth:'none',notes:'eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&term=…&retmax (counts and ids; [pdat] for publication year) and esummary.fcgi (article summaries). Host interval 400 ms.'},
 updates:'Daily.',coverage:'More than 38 million citations in biomedicine and life sciences since the 1940s (some older), searchable by text, MeSH terms ([mh]), journal ([ta]), author ([au]), affiliation ([ad]), publication type and date.',
 operations:{
  counts_by_year:{means:'Articles per publication year for a search.',params:{term:{type:'string',means:'PubMed search.',required:true},from:{type:'integer',means:'From year.'},to:{type:'integer',means:'To year.'}},returns:{shape:'series',fields:[{name:'year',means:'Publication year',type:'number'},{name:'articles',means:'Matching articles',type:'number'}]},
   examples:[{args:{term:'semaglutide',from:2022},finds:'About 340 in 2022 rising sharply after.'}],pitfalls:['The current year is incomplete; PubMed searches expand terms through MeSH automatically.']},
  compare:{means:'Searches ranked by article count.',params:{terms:{type:'list',means:'Searches (2 to 25).',required:true},year:{type:'integer',means:'Publication year.'}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'term',means:'Search',type:'string'},{name:'articles',means:'Matching articles',type:'number'}]},
   examples:[{args:{terms:['semaglutide','tirzepatide','liraglutide']},finds:'Semaglutide about 6,200 articles, just ahead of liraglutide.'}],pitfalls:['Article counts measure research attention, not quality.']},
  articles:{means:'Matching articles.',params:{term:{type:'string',means:'PubMed search.',required:true},sort:{type:'string',means:'Order.',values:['relevance','date']},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'rank',means:'Position',type:'number'},{name:'pmid',means:'PubMed id',type:'id'},{name:'title',means:'Title',type:'string'},{name:'journal',means:'Journal',type:'string'},{name:'published',means:'Publication date as printed',type:'string'},{name:'firstAuthor',means:'First author',type:'string'},{name:'lastAuthor',means:'Last author',type:'string'},{name:'authors',means:'Number of authors',type:'number'},{name:'types',means:'Publication types',type:'string'},{name:'doi',means:'DOI',type:'string'},{name:'url',means:'PubMed page',type:'url'}]},
   examples:[{args:{term:'crispr',sort:'date'},finds:'Newest CRISPR articles.'}],pitfalls:['Date order uses the publication date, which can be in the future for issues not yet printed.']},
 },
 check:{operation:'compare',args:{terms:['insulin','aspirin']},expect:{minRows:2,fields:['term','articles']}},
};

export const wikiTopViewsSpec:SourceSpec={
 id:'wiki_top_views',name:'Wikipedia most-viewed articles',publisher:'Wikimedia Foundation',firstHand:true,homepage:'https://pageviews.wmcloud.org/topviews/',docs:'https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/reference/page-views.html',
 terms:{licence:'CC0 (pageview data)',use:'Free to use; API asks for a descriptive User-Agent.',attribution:'Wikimedia pageviews'},access:{auth:'none',notes:'wikimedia.org/api/rest_v1/metrics/pageviews/top/{project}/all-access/{y}/{m}/{d|all-days} (top 1,000) and /top-per-country/{CC}/all-access/{y}/{m}/{d}.'},
 updates:'Daily, about a day behind.',coverage:'Top 1,000 articles per day or month for every Wikimedia project (human traffic), and the top articles across projects by readers in each country per day (views rounded up to 100) since 2015.',
 operations:{
  top:{means:'Most-viewed articles of a project on a day or month.',params:{project:{type:'string',means:'Project.'},date:{type:'string',means:'YYYY-MM-DD or YYYY-MM.'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'rank',means:'Rank among articles',type:'number'},{name:'article',means:'Article',type:'string'},{name:'views',means:'Views',type:'number'},{name:'url',means:'Article URL',type:'url'}]},
   examples:[{args:{date:'2026-11'},finds:'Jensen Huang among the most-read English articles of November 2026.'}],pitfalls:['Automated traffic that passes as human sometimes puts odd pages near the top (e.g. .xxx).','Main, search and project pages are left out, so ranks are among articles.']},
  top_in_country:{means:'Most-viewed articles by readers in a country.',params:{country:{type:'string',means:'ISO country code.',required:true},date:{type:'string',means:'YYYY-MM-DD.'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'article',means:'Article',type:'string'},{name:'project',means:'Project',type:'string'},{name:'views',means:'Views (rounded up to 100)',type:'number'},{name:'url',means:'Article URL',type:'url'}]},
   examples:[{args:{country:'JP'},finds:'Japanese Wikipedia articles read most in Japan.'}],pitfalls:['Days only; counts are rounded for privacy.']},
 },
 check:{operation:'top',args:{count:50},expect:{minRows:50,fields:['article','views']}},
};
