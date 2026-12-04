import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): open-access museum collection APIs with no key.
// The Met: collectionapi.metmuseum.org/public/collection/v1.1/search (v1 search retired 2026-10-01; returns object ids)
// then v1/objects/{id}; departments. Art Institute of Chicago: api.artic.edu/api/v1/artworks/search?q=&fields=&limit=
// (data CC0, descriptions CC BY). Cleveland Museum of Art: openaccess-api.clevelandart.org/api/artworks/?q=&has_image=
// &type=&department=&limit= (CC0 open access records with creators, exhibitions and citations).

const msTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const metMuseum:ProviderDef=(()=>{
const {str,int,opt}=A;
const B='https://collectionapi.metmuseum.org/public/collection/';
const obj=(o:any)=>({title:o.title,artist:o.artistDisplayName||null,artistNationality:o.artistNationality||null,date:o.objectDate||null,beginYear:o.objectBeginDate??null,medium:o.medium||null,department:o.department||null,objectName:o.objectName||null,culture:o.culture||null,highlight:o.isHighlight?'yes':'no',publicDomain:o.isPublicDomain?'yes':'no',onView:o.GalleryNumber?'gallery '+o.GalleryNumber:'no',accessionYear:o.accessionYear||null,objectId:o.objectID,image:o.primaryImageSmall||null,wikidata:o.objectWikidata_URL||null,url:o.objectURL});
return {id:'met_museum',name:'The Metropolitan Museum of Art collection',description:'The Met\'s open access collection API: about 490,000 artworks across 19 departments with artist, date, medium, culture, highlight flag, whether on view and public-domain images.',tools:[
 msTool('search','Artworks matching text, optionally only highlights, on view, with images or in one department.',{query:str('Text (e.g. sunflowers, samurai armor, Vermeer).',100),highlights:opt(A.bool('Only highlights of the collection.')),onView:opt(A.bool('Only works on view.')),hasImages:opt(A.bool('Only works with images.')),departmentId:opt(int('Department id (see departments).',1,100)),count:opt(int('How many (default 20, up to 80).',1,80))},
  async(a,{http})=>{const q=new URLSearchParams({q:a.query,limit:String(Math.min(200,(a.count||20)*2))});if(a.highlights)q.set('isHighlight','true');if(a.onView)q.set('isOnView','true');if(a.hasImages)q.set('hasImages','true');if(a.departmentId)q.set('departmentId',String(a.departmentId));
   const r=await http.json(B+'v1.1/search?'+q,{cacheMs:24*3600_000,timeoutMs:60_000});const ids=((r.objectIDs||[]) as number[]).slice(0,a.count||20);const out:any[]=[];for(const id of ids){try{out.push(obj(await http.json(B+'v1/objects/'+id,{cacheMs:7*24*3600_000,timeoutMs:60_000})));}catch{}}
   return {source:'The Metropolitan Museum of Art ('+(r.total??ids.length)+' matching objects)',rows:out};}),
 msTool('object','One artwork by Met object id.',{objectId:int('Object id.',1,100000000)},async(a,{http})=>({source:'The Metropolitan Museum of Art',rows:[obj(await http.json(B+'v1/objects/'+a.objectId,{cacheMs:7*24*3600_000,timeoutMs:60_000}))]})),
 msTool('departments','Curatorial departments with their ids.',{},async(a,{http})=>{const r=await http.json(B+'v1/departments',{cacheMs:30*24*3600_000,timeoutMs:60_000});return {source:'The Metropolitan Museum of Art',rows:(r.departments||[]).map((d:any)=>({departmentId:d.departmentId,department:d.displayName}))};}),
]};
})();

export const articArtworks:ProviderDef=(()=>{
const {str,int,opt}=A;
const B='https://api.artic.edu/api/v1/artworks/search';
const F='id,title,artist_title,date_display,date_start,place_of_origin,medium_display,department_title,artwork_type_title,is_public_domain,is_on_view,image_id,fiscal_year';
return {id:'artic',name:'Art Institute of Chicago collection',description:'The Art Institute of Chicago\'s public API: about 130,000 artworks with artist, date, place of origin, medium, department, type, whether on view and public-domain images (data CC0).',tools:[
 msTool('search','Artworks matching text, most relevant first, optionally only on view or public domain.',{query:str('Text (e.g. Monet, Hopper Nighthawks, Japanese prints).',100),onView:opt(A.bool('Only works on view.')),publicDomain:opt(A.bool('Only public-domain works.')),type:opt(str('Artwork type (e.g. Painting, Print, Photograph, Sculpture).',40)),count:opt(int('How many (default 25, up to 100).',1,100))},
  async(a,{http})=>{const q=new URLSearchParams({q:a.query,limit:String(Math.min(100,(a.count||25)*(a.onView||a.publicDomain||a.type?4:1))),fields:F});const r=await http.json(B+'?'+q,{cacheMs:24*3600_000,timeoutMs:60_000});let d=(r.data||[]) as any[];
   if(a.onView)d=d.filter(x=>x.is_on_view);if(a.publicDomain)d=d.filter(x=>x.is_public_domain);if(a.type){const t=a.type.toLowerCase();d=d.filter(x=>String(x.artwork_type_title||'').toLowerCase()===t);}
   return {source:'Art Institute of Chicago ('+(r.pagination?.total??d.length)+' matching artworks)',rows:d.slice(0,a.count||25).map(x=>({title:x.title,artist:x.artist_title??null,date:x.date_display??null,startYear:x.date_start??null,placeOfOrigin:x.place_of_origin??null,medium:x.medium_display??null,department:x.department_title??null,type:x.artwork_type_title??null,onView:x.is_on_view?'yes':'no',publicDomain:x.is_public_domain?'yes':'no',acquiredFiscalYear:x.fiscal_year??null,artworkId:x.id,image:x.image_id?'https://www.artic.edu/iiif/2/'+x.image_id+'/full/843,/0/default.jpg':null,url:'https://www.artic.edu/artworks/'+x.id}))};}),
]};
})();

export const clevelandArt:ProviderDef=(()=>{
const {str,int,opt}=A;
const B='https://openaccess-api.clevelandart.org/api/artworks/';
return {id:'cleveland_art',name:'Cleveland Museum of Art open access',description:'The Cleveland Museum of Art\'s open access API: about 68,000 artworks (CC0) with creators, dates, culture, technique, department and type, exhibition history and citation counts, highlights and recent acquisitions.',tools:[
 msTool('search','Artworks matching text or filters, optionally only highlights, with images or of one type or department.',{query:opt(str('Text (e.g. Monet, armor, Egyptian).',100)),type:opt(str('Type (e.g. Painting, Sculpture, Print, Photograph, Textile, Ceramic).',40)),department:opt(str('Department (e.g. Modern European Painting and Sculpture, Egyptian and Ancient Near Eastern Art).',80)),highlights:opt(A.bool('Only collection highlights.')),hasImage:opt(A.bool('Only works with images.')),order:opt(A.oneOf(['relevance','most_exhibited','most_cited'],'Order (default relevance).')),count:opt(int('How many (default 25, up to 200).',1,200))},
  async(a,{http})=>{const q=new URLSearchParams({limit:String(a.order&&a.order!=='relevance'?Math.max(200,a.count||25):a.count||25)});if(a.query)q.set('q',a.query);if(a.type)q.set('type',a.type);if(a.department)q.set('department',a.department);if(a.highlights)q.set('highlight','1');if(a.hasImage)q.set('has_image','1');
   const r=await http.json(B+'?'+q,{cacheMs:24*3600_000,timeoutMs:60_000});let d=((r.data||[]) as any[]).map(x=>({title:x.title,artist:(x.creators||[]).map((c:any)=>c.description).join('; ')||null,date:x.creation_date??null,earliestYear:x.creation_date_earliest??null,culture:(x.culture||[]).join('; ')||null,technique:x.technique??null,type:x.type??null,department:x.department??null,collection:x.collection??null,exhibitions:(x.exhibitions?.current?.length||0)+(x.exhibitions?.legacy?.length||0),citations:(x.citations||[]).length,highlight:x.is_highlight?'yes':'no',license:x.share_license_status??null,accession:x.accession_number,image:x.images?.web?.url??null,url:x.url}));
   if(a.order==='most_exhibited')d=d.sort((x,z)=>z.exhibitions-x.exhibitions);if(a.order==='most_cited')d=d.sort((x,z)=>z.citations-x.citations);
   return {source:'Cleveland Museum of Art open access ('+(r.info?.total??d.length)+' matching)',rows:d.slice(0,a.count||25)};}),
]};
})();

// Victoria and Albert Museum (studied 2026-12-03): api.vam.ac.uk/v2/objects/search (open, no key; data CC0 per the
// V&A API terms; images under the V&A's own terms). About 1.2 million records; clusters give the top places, types etc.
export const vamCollections:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://api.vam.ac.uk/v2/objects/search';
const CL=['object_type','place','material','technique','style','person','category','collection','gallery'];
return {id:'vam',name:'Victoria and Albert Museum collection',description:'The V&A (London) collections API: about 1.2 million objects of art, design and performance with type, title, maker, date, place, whether on display, accession number and images, plus counts of the most common types, places, materials, techniques, styles and makers for any search.',tools:[
 msTool('search','Objects matching text, optionally only on display or with images, most relevant or oldest first.',{query:str('Text (e.g. teapot, William Morris, kimono).',100),maker:opt(str('Maker name.',80)),place:opt(str('Place of origin.',60)),onDisplay:opt(A.bool('Only objects on display.')),withImages:opt(A.bool('Only objects with images.')),order:opt(oneOf(['relevance','oldest','newest'],'Order (default relevance).')),count:opt(int('How many (default 25, up to 100).',1,100))},
  async(a,{http})=>{const q=new URLSearchParams({q:a.query,page_size:String(a.count||25),response_format:'json'});if(a.maker)q.set('q_actor',a.maker);if(a.place)q.set('q_place_name',a.place);if(a.onDisplay)q.set('on_display','true');if(a.withImages)q.set('images_exist','1');if(a.order&&a.order!=='relevance'){q.set('order_by','date');q.set('order_sort',a.order==='oldest'?'asc':'desc');}
   const r=await http.json(B+'?'+q,{cacheMs:24*3600_000,timeoutMs:60_000});
   return {source:'Victoria and Albert Museum collections API ('+(r.info?.record_count??'?')+' matches)',rows:(r.records||[]).map((o:any)=>({object:o._primaryTitle||o.objectType,type:o.objectType,maker:o._primaryMaker?.name??null,makerRole:o._primaryMaker?.association??null,date:o._primaryDate||null,place:o._primaryPlace||null,onDisplay:o._currentLocation?.onDisplay?'yes':'no',location:o._currentLocation?.displayName??null,accessionNumber:o.accessionNumber,image:o._images?._iiif_image_base_url?o._images._iiif_image_base_url+'full/!800,800/0/default.jpg':null,url:'https://collections.vam.ac.uk/item/'+o.systemNumber+'/'}))};}),
 msTool('facets','Most common object types, places, materials, techniques, styles, makers or galleries among objects matching text (or the whole collection).',{facet:oneOf(CL,'What to count.'),query:opt(str('Text (default whole collection).',100)),onDisplay:opt(A.bool('Only objects on display.'))},
  async(a,{http})=>{const q=new URLSearchParams({q:a.query||'',page_size:'1',cluster_size:'100',response_format:'json'});if(a.onDisplay)q.set('on_display','true');const r=await http.json(B+'?'+q,{cacheMs:24*3600_000,timeoutMs:60_000});const t=r.clusters?.[a.facet]?.terms||[];
   return {source:'Victoria and Albert Museum collections API, '+a.facet+' among '+(r.info?.record_count??'?')+' objects',rows:t.map((x:any,i:number)=>({rank:i+1,[a.facet]:x.value,objects:x.count,id:x.id}))};}),
]};
})();

// SMK, the National Gallery of Denmark (studied 2026-12-03): api.smk.dk/api/v1/art/search/?keys=&offset=&rows=&lang=en
// &filters=[field:value],[field:value]&facets=field (about 205,600 works: prints, drawings, paintings, casts; open
// data, public-domain images). Facet lists stop at 100 values.
export const smkArt:ProviderDef=(()=>{
const {str,int,opt,oneOf,bool}=A;
const B='https://api.smk.dk/api/v1/art/search/';
const FACETS=['creator','creator_nationality','creator_gender','object_names','techniques','materials','responsible_department'];
const flt=(a:any)=>{const f:string[]=[];if(a.objectType)f.push('[object_names:'+a.objectType.toLowerCase()+']');if(a.nationality)f.push('[creator_nationality:'+a.nationality.toLowerCase()+']');if(a.onDisplay)f.push('[on_display:true]');if(a.hasImage)f.push('[has_image:true]');return f.join(',');};
const title=(t:any[])=>((t||[]).find((x:any)=>/engelsk|english/i.test(x.language||''))||(t||[])[0]||{}).title||null;
const sargs={objectType:opt(str('Object type (e.g. painting, drawing, print, sculpture, etching).',40)),nationality:opt(str('Artist nationality in English, lower case (e.g. danish, french, dutch).',40)),onDisplay:opt(bool('Only works on display.'))};
return {id:'smk',name:'SMK – National Gallery of Denmark collection',description:'Statens Museum for Kunst\'s open collection API: about 205,600 works (paintings, drawings, prints, sculpture casts) with artist, nationality, date, object type, technique, whether on display and public-domain images; counts of works by artist, nationality, gender, object type, technique or material.',tools:[
 msTool('search','Artworks matching text, optionally one object type or artist nationality, on display or with images.',{query:str('Text (e.g. Hammershøi, Købke, harbour, portrait).',100),...sargs,hasImage:opt(bool('Only works with an image.')),count:opt(int('How many (default 20).',1,100))},
  async(a,{http})=>{const q=new URLSearchParams({keys:a.query,offset:'0',rows:String(a.count||20),lang:'en'});const f=flt(a);if(f)q.set('filters',f);const r=await http.json(B+'?'+q,{cacheMs:24*3600_000,timeoutMs:60_000});
   return {source:'SMK open API ('+(r.found??0)+' matching works)',rows:(r.items||[]).map((o:any)=>({title:title(o.titles),artist:(o.artist||[]).join(', ')||null,date:o.production_date?.[0]?.period||null,objectType:(o.object_names||[]).map((n:any)=>n.name).join(', ')||null,technique:(o.techniques||[]).join(', ')||null,onDisplay:!!o.on_display,publicDomain:!!o.public_domain,objectNumber:o.object_number,image:o.image_thumbnail||null,url:o.frontend_url||null}))};}),
 msTool('facets','Works counted by artist, artist nationality or gender, object type, technique, material or department (top 100), optionally among works matching text or filters.',{facet:oneOf(FACETS,'What to count.'),query:opt(str('Text to match first (default the whole collection).',100)),...sargs},
  async(a,{http})=>{const q=new URLSearchParams({keys:a.query||'*',offset:'0',rows:'0',lang:'en',facets:a.facet});const f=flt(a);if(f)q.set('filters',f);const r=await http.json(B+'?'+q,{cacheMs:24*3600_000,timeoutMs:60_000});const l=r.facets?.[a.facet]||[];
   const rows:any[]=[];for(let i=0;i+1<l.length;i+=2)rows.push({rank:rows.length+1,[a.facet]:l[i],works:l[i+1]});
   return {source:'SMK open API, '+a.facet+' among '+(r.found??'?')+' works',rows};}),
]};
})();
