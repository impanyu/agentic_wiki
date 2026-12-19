import type {SourceSpec} from '../spec';
// OpenStreetMap, studied 2026-12-01 (Overpass API mirrors, Nominatim). Implementation: app/public-data/sources.ts (openstreetmap).
export const openstreetmapSpec:SourceSpec={
 id:'openstreetmap',name:'OpenStreetMap',publisher:'OpenStreetMap Foundation and contributors',firstHand:true,
 homepage:'https://www.openstreetmap.org',docs:'https://wiki.openstreetmap.org/wiki/Overpass_API',
 terms:{licence:'ODbL 1.0',use:'Any use with attribution; a database derived from OSM and made public must be shared under ODbL (produced works such as pages need only attribution).',attribution:'© OpenStreetMap contributors'},
 access:{auth:'none',rateLimit:'Overpass: a few queries at once per address, each ≤ 120 s; Nominatim: 1 call a second, no bulk geocoding.',notes:'Three Overpass mirrors are tried in turn.'},
 updates:'Continuously (minutely diffs).',
 coverage:'Worldwide map features with tags: buildings, stadiums, peaks, airports, museums, roads, lakes.',
 operations:{
  overpass:{means:'Every feature of a kind in an area with its tags: stadiums with capacity in Germany, peaks above 4,000 m in the Alps.',params:{query:{type:'string',means:'Overpass QL ending in "out center tags N;".',required:true},timeoutSeconds:{type:'integer',means:'Server timeout.'}},
   returns:{shape:'records',fields:[{name:'osmType',means:'node, way or relation',type:'string'},{name:'osmId',means:'OSM id',type:'id'},{name:'name',means:'Name tag',type:'string'},{name:'lat',means:'Latitude (center for areas)',unit:'degree',type:'number'},{name:'lon',means:'Longitude',unit:'degree',type:'number'},{name:'(tags)',means:'Each OSM tag as a column (capacity, ele, wikidata…) — values are text as tagged',type:'object'}]},
   examples:[{args:{query:'area["ISO3166-1"="DE"][admin_level=2]->.a; nwr[leisure=stadium][capacity](area.a); out center tags 500;'},finds:'German stadiums with a capacity tag.'}],
   pitfalls:['Tag values are free text ("45,000", "approx 30000", "4810 m"): parse with care.','Coverage of tags (capacity, height) is uneven by country.','Large areas time out: split by country or region.']},
  geocode:{means:'Places by name or address.',params:{query:{type:'string',means:'Name or address.',required:true},count:{type:'integer',means:'Results.'},countryCodes:{type:'string',means:'ISO2 list.'}},
   returns:{shape:'records',fields:[{name:'name',means:'Display name',type:'string'},{name:'lat',means:'Latitude',unit:'degree',type:'number'},{name:'lon',means:'Longitude',unit:'degree',type:'number'},{name:'wikidata',means:'Wikidata QID when tagged',type:'id'}]},
   examples:[{args:{query:'Lincoln, Nebraska'},finds:'Its coordinates.'}],pitfalls:['No bulk geocoding (usage policy).']},
 },
 check:{operation:'geocode',args:{query:'Eiffel Tower, Paris',count:3},expect:{minRows:1,fields:['name','lat','lon']}},
};
