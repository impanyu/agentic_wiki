import type {SourceSpec} from '../spec';
// GBIF, studied 2026-12-01 (api.gbif.org/v1 species and occurrence). Implementation: app/public-data/sources.ts (gbif).
export const gbifSpec:SourceSpec={
 id:'gbif',name:'GBIF',publisher:'Global Biodiversity Information Facility (aggregating ~2,000 publishing institutions)',firstHand:false,
 copyOf:'An aggregator of occurrence records published by museums, herbaria and surveys (each record names its dataset); the backbone taxonomy merges Catalogue of Life and others.',
 homepage:'https://www.gbif.org',docs:'https://techdocs.gbif.org/en/openapi/',
 terms:{licence:'Per dataset: CC0, CC BY or CC BY-NC (occurrence counts are facts)',use:'Counts and taxonomy usable with attribution to GBIF; record-level reuse follows each dataset\'s licence.',attribution:'GBIF.org'},
 access:{auth:'none',rateLimit:'No hard limit for searches; downloads need an account.'},
 updates:'Continuously (datasets re-indexed weekly).',
 coverage:'2.9 billion occurrence records; backbone taxonomy of ~7 M names.',
 operations:{
  species_search:{means:'Taxa by name, with rank and classification.',params:{query:{type:'string',means:'Name.',required:true},rank:{type:'string',means:'Rank.',values:['KINGDOM','PHYLUM','CLASS','ORDER','FAMILY','GENUS','SPECIES','SUBSPECIES']},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'key',means:'GBIF taxon key',type:'id'},{name:'scientificName',means:'Scientific name with author',type:'string'},{name:'rank',means:'Rank',type:'string'},{name:'status',means:'Taxonomic status',type:'string'}]},examples:[{args:{query:'Panthera leo'},finds:'Lion\'s taxon key.'}]},
  occurrences:{means:'Occurrence record counts of a taxon by country or year.',params:{taxonKey:{type:'integer',means:'Taxon key.',required:true},by:{type:'string',means:'Grouping.',values:['country','year','none']},count:{type:'integer',means:'Groups.'}},
   returns:{shape:'records',fields:[{name:'country',means:'ISO2 (when by country)',type:'id'},{name:'occurrences',means:'Occurrence records',unit:'records',type:'number'}]},examples:[{args:{taxonKey:5219404,by:'country'},finds:'Where lions are recorded.'}],
   pitfalls:['Record counts reflect observation effort (birders, museums), not abundance.']},
 },
 check:{operation:'species_search',args:{query:'Panthera leo',rank:'SPECIES',count:3},expect:{minRows:1,fields:['key','scientificName','rank']}},
};
