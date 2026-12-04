import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/museums.ts.

const artFields=[{name:'title',means:'Title',type:'string' as const},{name:'artist',means:'Artist',type:'string' as const},{name:'date',means:'Date as written',type:'string' as const},{name:'medium',means:'Medium',type:'string' as const},{name:'department',means:'Department',type:'string' as const},{name:'image',means:'Image',type:'url' as const},{name:'url',means:'Museum page',type:'url' as const}];

export const metMuseumSpec:SourceSpec={
 id:'met_museum',name:'The Metropolitan Museum of Art collection',publisher:'The Metropolitan Museum of Art',firstHand:true,homepage:'https://www.metmuseum.org/art/collection',docs:'https://metmuseum.github.io/',
 terms:{licence:'CC0 for open access data and public-domain images',use:'Free to use, including commercially.',attribution:'The Metropolitan Museum of Art'},access:{auth:'none',notes:'collectionapi.metmuseum.org (v1.1 search returns ids; one request per object; at most 80 requests a second).'},
 updates:'Continuously.',coverage:'About 490,000 objects in 19 departments with artist, date, medium, culture, highlight flag, gallery and images.',
 operations:{
  search:{means:'Artworks matching text.',params:{query:{type:'string',means:'Text.',required:true},highlights:{type:'boolean',means:'Highlights only.'},onView:{type:'boolean',means:'On view only.'},hasImages:{type:'boolean',means:'With images.'},departmentId:{type:'integer',means:'Department id.'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[...artFields,{name:'highlight',means:'Collection highlight',type:'string'},{name:'onView',means:'Gallery or no',type:'string'},{name:'publicDomain',means:'Public domain',type:'string'},{name:'objectId',means:'Object id',type:'id'},{name:'wikidata',means:'Wikidata page',type:'url'}]},
   examples:[{args:{query:'sunflowers',count:5},finds:'Van Gogh\'s Sunflowers (1887), gallery 825.'}],pitfalls:['One request per object, so counts above 80 are not offered.']},
  object:{means:'One object.',params:{objectId:{type:'integer',means:'Object id.',required:true}},returns:{shape:'records',fields:artFields},examples:[{args:{objectId:436524},finds:'Sunflowers.'}],pitfalls:[]},
  departments:{means:'Department ids.',params:{},returns:{shape:'records',fields:[{name:'departmentId',means:'Id',type:'id'},{name:'department',means:'Department',type:'string'}]},examples:[{args:{},finds:'19 departments.'}],pitfalls:[]},
 },
 check:{operation:'departments',args:{},expect:{minRows:15,fields:['department']}},
};

export const articSpec:SourceSpec={
 id:'artic',name:'Art Institute of Chicago collection',publisher:'Art Institute of Chicago',firstHand:true,homepage:'https://www.artic.edu/collection',docs:'https://api.artic.edu/docs/',
 terms:{licence:'CC0 for data; descriptions CC BY 4.0; images of public-domain works CC0',use:'Free to use with the stated licences.',attribution:'Art Institute of Chicago'},access:{auth:'none',notes:'api.artic.edu/api/v1/artworks/search (up to 100 per request).'},
 updates:'Continuously.',coverage:'About 130,000 artworks with artist, date, place of origin, medium, department, type, on-view status and images.',
 operations:{search:{means:'Artworks matching text.',params:{query:{type:'string',means:'Text.',required:true},onView:{type:'boolean',means:'On view.'},publicDomain:{type:'boolean',means:'Public domain.'},type:{type:'string',means:'Artwork type.'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[...artFields,{name:'placeOfOrigin',means:'Place of origin',type:'string'},{name:'type',means:'Type',type:'string'},{name:'onView',means:'On view',type:'string'},{name:'artworkId',means:'Id',type:'id'}]},
  examples:[{args:{query:'Hopper',onView:true},finds:'Nighthawks (1942), on view.'}],pitfalls:['Filters apply to the 100 most relevant results only.']}},
 check:{operation:'search',args:{query:'Monet'},expect:{minRows:10,fields:['title','artist']}},
};

export const clevelandArtSpec:SourceSpec={
 id:'cleveland_art',name:'Cleveland Museum of Art open access',publisher:'Cleveland Museum of Art',firstHand:true,homepage:'https://www.clevelandart.org/open-access',docs:'https://openaccess-api.clevelandart.org/',
 terms:{licence:'CC0',use:'Free to use, including commercially.',attribution:'Cleveland Museum of Art'},access:{auth:'none',notes:'openaccess-api.clevelandart.org/api/artworks/.'},
 updates:'Continuously.',coverage:'About 68,000 open access artwork records with creators, dates, culture, technique, type, department, exhibitions and citations.',
 operations:{search:{means:'Artworks matching text or filters.',params:{query:{type:'string',means:'Text.'},type:{type:'string',means:'Type.'},department:{type:'string',means:'Department.'},highlights:{type:'boolean',means:'Highlights.'},hasImage:{type:'boolean',means:'With images.'},order:{type:'string',means:'Order.',values:['relevance','most_exhibited','most_cited']},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[...artFields,{name:'culture',means:'Culture',type:'string'},{name:'type',means:'Type',type:'string'},{name:'exhibitions',means:'Exhibitions shown in',type:'number'},{name:'citations',means:'Publications citing it',type:'number'},{name:'license',means:'Licence',type:'string'},{name:'accession',means:'Accession number',type:'id'}]},
  examples:[{args:{query:'Monet',order:'most_exhibited'},finds:'Gardener\'s House at Antibes, 26 exhibitions.'}],pitfalls:['Ordering by exhibitions or citations looks at the first 200 matches.']}},
 check:{operation:'search',args:{query:'Monet'},expect:{minRows:5,fields:['title','artist']}},
};
