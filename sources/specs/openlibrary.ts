import type {SourceSpec} from '../spec';
// Open Library, studied 2026-12-01 (openlibrary.org/search.json, /search/authors.json). Implementation: app/public-data/sources.ts (openlibrary).
export const openlibrarySpec:SourceSpec={
 id:'openlibrary',name:'Open Library',publisher:'Internet Archive',firstHand:true,
 homepage:'https://openlibrary.org',docs:'https://openlibrary.org/developers/api',
 terms:{licence:'Catalogue data CC0 (dumps); covers per publisher',use:'Any use of catalogue data; no bulk scraping of the API (use the monthly dumps).',attribution:'Open Library'},
 access:{auth:'none',rateLimit:'About 1 call a second for the API; bulk work belongs to the dumps (openlibrary.org/developers/dumps).'},
 updates:'Continuously; dumps monthly.',
 coverage:'~40 M editions, ~20 M works; ratings and reading logs from Open Library users only.',
 operations:{
  search:{means:'Books by words, author or subject, sortable by rating, editions or reading-log counts.',params:{query:{type:'string',means:'Words.'},author:{type:'string',means:'Author.'},subject:{type:'string',means:'Subject.'},sort:{type:'string',means:'Order.',values:['relevance','rating','editions','new','old','readinglog','want_to_read']},count:{type:'integer',means:'Results (up to 100).'}},
   returns:{shape:'records',fields:[{name:'title',means:'Work title',type:'string'},{name:'authors',means:'Authors',type:'string'},{name:'firstPublished',means:'First publication year',type:'number'},{name:'editions',means:'Editions',type:'number'},
    {name:'rating',means:'Average Open Library rating',unit:'stars (1–5)',type:'number'},{name:'ratingsCount',means:'Ratings',type:'number'},{name:'wantToRead',means:'Users wanting to read',type:'number'}]},
   examples:[{args:{subject:'science fiction',sort:'readinglog'},finds:'Most-logged science fiction.'}],
   pitfalls:['Ratings come from a small user base: never a measure of general acclaim.','subject:nonfiction is a broad tag; the same work appears under several subjects.']},
  authors:{means:'Authors by name.',params:{query:{type:'string',means:'Name.',required:true},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'name',means:'Name',type:'string'},{name:'works',means:'Works count',type:'number'},{name:'topWork',means:'Best-known work',type:'string'}]},examples:[{args:{query:'Ursula K. Le Guin'},finds:'Her author record.'}]},
 },
 check:{operation:'search',args:{query:'the hobbit',count:5},expect:{minRows:3,fields:['title','authors','firstPublished']}},
};
