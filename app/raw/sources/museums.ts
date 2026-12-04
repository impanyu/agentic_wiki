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

export const vamSpec:SourceSpec={
 id:'vam',name:'Victoria and Albert Museum collection',publisher:'Victoria and Albert Museum',firstHand:true,homepage:'https://collections.vam.ac.uk',docs:'https://developers.vam.ac.uk/guide/v2/welcome.html',
 terms:{licence:'Object data CC0; images under the V&A\'s terms (non-commercial use for most)',use:'Data free to reuse; check image terms before reusing images.',attribution:'Victoria and Albert Museum, London'},access:{auth:'none',notes:'api.vam.ac.uk/v2/objects/search; cached a day.'},
 updates:'Continuously.',coverage:'About 1.2 million objects of art, design and performance, with clusters of types, places, materials, techniques, styles, people and galleries.',
 operations:{
  search:{means:'Objects matching text.',params:{query:{type:'string',means:'Text.',required:true},maker:{type:'string',means:'Maker.'},place:{type:'string',means:'Place.'},onDisplay:{type:'boolean',means:'Only on display.'},withImages:{type:'boolean',means:'Only with images.'},order:{type:'string',means:'Order.',values:['relevance','oldest','newest']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'object',means:'Title or type',type:'string'},{name:'type',means:'Object type',type:'string'},{name:'maker',means:'Primary maker',type:'string'},{name:'makerRole',means:'Maker role',type:'string'},{name:'date',means:'Date text',type:'string'},{name:'place',means:'Place',type:'string'},{name:'onDisplay',means:'On display',type:'string'},{name:'location',means:'Gallery or store',type:'string'},{name:'accessionNumber',means:'Accession number',type:'id'},{name:'image',means:'Image',type:'url'},{name:'url',means:'Object page',type:'url'}]},
   examples:[{args:{query:'William Morris',onDisplay:true},finds:'Bird and Anemone fabric (1882) in the British Galleries.'}],pitfalls:['Maker names are not normalised ("William Morris" and "Morris, William").']},
  facets:{means:'Top values of one facet.',params:{facet:{type:'string',means:'Facet.',required:true,values:['object_type','place','material','technique','style','person','category','collection','gallery']},query:{type:'string',means:'Text.'},onDisplay:{type:'boolean',means:'Only on display.'}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'objects',means:'Objects',type:'number'},{name:'id',means:'V&A term id',type:'id'}]},
   examples:[{args:{facet:'place'},finds:'Great Britain (about 126,000) and London lead.'}],pitfalls:['At most 100 values.']},
 },
 check:{operation:'search',args:{query:'teapot',count:20},expect:{minRows:20,fields:['object','url']}},
};

// SMK studied 2026-12-03 (live calls). Implementation: app/raw/providers/museums.ts (smkArt).
export const smkSpec:SourceSpec={
 id:'smk',name:'SMK – National Gallery of Denmark collection',publisher:'Statens Museum for Kunst (SMK), National Gallery of Denmark',firstHand:true,homepage:'https://open.smk.dk/',docs:'https://www.smk.dk/article/smk-api/',
 terms:{licence:'Metadata openly available (SMK Open); images of public-domain works under Public Domain Mark 1.0 (each record carries its rights URL)',use:'Free to reuse, including commercially; credit SMK. Works still in copyright have no free image.',attribution:'SMK – National Gallery of Denmark, open.smk.dk'},
 access:{auth:'none',rateLimit:'None stated.',notes:'api.smk.dk/api/v1/art/search/?keys=&offset=&rows=&lang=en&filters=[field:value],[field:value]&facets=field. rows=0 with facets gives counts only; facet lists stop at 100 values.'},
 updates:'Continuously as records are edited (daily).',coverage:'About 205,600 works: about 114,500 prints, 75,300 drawings, 7,400 paintings, 3,700 casts; Danish art and European art since the 1400s.',
 operations:{
  search:{means:'Artworks matching text with optional filters.',params:{query:{type:'string',means:'Text.',required:true},objectType:{type:'string',means:'Object type (painting, drawing, print…).'},nationality:{type:'string',means:'Artist nationality, English lower case.'},onDisplay:{type:'boolean',means:'Only works on display.'},hasImage:{type:'boolean',means:'Only works with an image.'},count:{type:'integer',means:'How many (max 100).'}},
   returns:{shape:'records',fields:[{name:'title',means:'Title (English when given, else Danish)',type:'string'},{name:'artist',means:'Artist(s)',type:'string'},{name:'date',means:'Production date or period',type:'string'},{name:'objectType',means:'Object type(s)',type:'string'},{name:'technique',means:'Technique',type:'string'},{name:'onDisplay',means:'On display now',type:'string'},{name:'publicDomain',means:'Public domain',type:'string'},{name:'objectNumber',means:'Inventory number',type:'id'},{name:'image',means:'Image (1024 px)',type:'url'},{name:'url',means:'Work page',type:'url'}]},
   examples:[{args:{query:'Hammershøi',objectType:'painting',count:2},finds:'Svend Hammershøi, Landskab (1902-1903, KMS9216); Vilhelm Hammershøi, Self-Portrait (1890, KMS6692).'}],
   pitfalls:['Many titles are only in Danish.','Relevance order, not importance.']},
  facets:{means:'Works counted by a field (top 100), optionally among matches.',params:{facet:{type:'string',means:'Field.',values:['creator','creator_nationality','creator_gender','object_names','techniques','materials','responsible_department'],required:true},query:{type:'string',means:'Text first.'},objectType:{type:'string',means:'Object type.'},nationality:{type:'string',means:'Artist nationality.'},onDisplay:{type:'boolean',means:'Only works on display.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'<facet>',means:'Value of the counted field (key is the facet name)',type:'string'},{name:'works',means:'Works',type:'number'}]},
   examples:[{args:{facet:'creator_nationality'},finds:'Danish 92,614 works, French 30,937, German 25,517.'},{args:{facet:'creator',objectType:'painting'},finds:'Ubekendt (unknown) 357 paintings, Richard Mortensen 329.'},{args:{facet:'creator_gender',objectType:'painting'},finds:'Paintings: male 6,683, unknown 448.'}],
   pitfalls:['Unknown makers appear as "Ubekendt …" values.','A work with several creators counts for each.','Only the top 100 values are returned.']},
 },
 check:{operation:'facets',args:{facet:'object_names'},expect:{minRows:20,fields:['object_names','works']}},
};
