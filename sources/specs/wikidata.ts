import type {SourceSpec} from '../spec';
// Wikidata, studied 2026-11-30 (query.wikidata.org, wikidata.org/w/api.php; live calls).
export const wikidataSpec:SourceSpec={
 id:'wikidata',name:'Wikidata',publisher:'Wikimedia Foundation (community-edited)',firstHand:false,
 copyOf:'A collaborative knowledge base: most statements cite an original (statistics office, registry, publisher) in their references; quality varies by statement. Prefer the cited original for figures that rank.',
 homepage:'https://www.wikidata.org',docs:'https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service/Wikidata_Query_Help',
 terms:{licence:'CC0 (public domain)',use:'Any use. The query service requires a descriptive User-Agent.',attribution:'Wikidata'},
 access:{auth:'none',rateLimit:'Query service: each query at most 60 s; per IP about 60 s of query time per minute and a few queries at once (HTTP 429 beyond, with Retry-After).',
  notes:'Since 2025 the graph is split: scholarly articles (Q13442814) are only in query-scholarly.wikidata.org; the main endpoint has everything else.'},
 updates:'Continuously (edits within minutes; the query service lags seconds to minutes).',
 coverage:'~115 M items: places, people, organisations, works, products, taxa, events; identifiers to hundreds of other databases (ISO, VIAF, IMDb, GeoNames, OpenAlex…).',
 operations:{
  sparql:{means:'Any structured question over the whole graph: every lake in Canada with its area, every film of a director, every member of a class with an identifier.',
   params:{query:{type:'string',means:'A read-only SPARQL query. Use SERVICE wikibase:label for names; wdt: for the best value, p:/ps:/pq: for every value with its qualifiers (point in time) and psv:…/wikibase:quantityUnit for units.',example:'SELECT ?item ?itemLabel ?area WHERE { ?item wdt:P31 wd:Q23397; wdt:P17 wd:Q16; wdt:P2046 ?area. SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }',required:true},limit:{type:'integer',means:'Row limit appended when the query has none (default 1000).',example:'5000'}},
   returns:{shape:'records',limits:'60 s per query: page big classes with LIMIT/OFFSET or split them (by country, by letter)',fields:[
    {name:'(your variables)',means:'One column per SELECT variable: items as QIDs ("Q142"), numbers as numbers, dates as YYYY-MM-DD, images as Commons URLs',type:'object'},
   ]},
   examples:[
    {args:{query:'SELECT ?item ?itemLabel ?pop WHERE { ?item wdt:P31 wd:Q6256; wdt:P1082 ?pop. SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }'},finds:'Every country with its population (best value).'},
    {args:{query:'SELECT ?item ?area ?unitLabel WHERE { VALUES ?item {wd:Q142} ?item p:P2046/psv:P2046 [wikibase:quantityAmount ?area; wikibase:quantityUnit ?unit]. SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }'},finds:'An area with its unit.'},
   ],
   pitfalls:['wdt: gives the number without its unit (an area may be in km², m² or ha): read the unit with psv:/wikibase:quantityUnit before storing.','A property can hold several values (population per year): wdt: returns the preferred-rank ones; p:/pq:P585 gives every value with its date.','P31 (instance of) misses subclasses: use wdt:P31/wdt:P279* for "any kind of lake", which is slower.','Deprecated statements are excluded by wdt: only.','Scholarly articles are not in the main graph (graph split, 2025).','Labels may be missing in English: fall back to another language or the QID is shown as a name.']},
  entity:{means:'One item by QID or by name: label, description, aliases, Wikipedia link, image and key claims with labels resolved.',
   params:{id:{type:'string',means:'A QID ("Q90").',example:'Q90'},search:{type:'string',means:'A name to search when the QID is unknown (the best match; others listed).',example:'Paris'},
    language:{type:'string',means:'Label language (default en).',example:'en'},properties:{type:'list',means:'Only these properties (P ids); default key properties.',example:'P1082,P2046'}},
   returns:{shape:'record',fields:[
    {name:'id',means:'QID',type:'id'},{name:'label',means:'Name in English',type:'string'},{name:'description',means:'Short description',type:'string'},
    {name:'aliases',means:'Other names',type:'list'},{name:'wikipedia',means:'English Wikipedia URL',type:'url'},{name:'image',means:'Commons image URL',type:'url'},
    {name:'claims',means:'Key statements: property label → values (quantities with units, dates with precision)',type:'object'},
   ]},
   examples:[{args:{id:'Q90'},finds:'Paris: its labels, coordinates, population with date, area with unit.'}]},
 },
 check:{operation:'sparql',args:{query:'SELECT ?item ?itemLabel ?pop WHERE { VALUES ?item {wd:Q142 wd:Q183 wd:Q17} ?item wdt:P1082 ?pop. SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }'},expect:{minRows:3,fields:['item','itemLabel','pop']}},
};
