import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/events-collections.ts.

export const nasaEonetSpec:SourceSpec={
 id:'nasa_eonet',name:'NASA EONET natural events',publisher:'NASA Earth Observatory',firstHand:false,copyOf:'IRWIN, JTWC, GDACS, Smithsonian GVP, NOAA and other agencies',homepage:'https://eonet.gsfc.nasa.gov',docs:'https://eonet.gsfc.nasa.gov/docs/v3',
 terms:{licence:'NASA data, no restrictions (US government)',use:'Free to use; cite NASA EONET and the event\'s source.',attribution:'NASA Earth Observatory Natural Event Tracker (EONET)'},access:{auth:'none',notes:'eonet.gsfc.nasa.gov/api/v3/events and categories; cached an hour.'},
 updates:'Continuously as source agencies report.',coverage:'Natural events worldwide in 13 categories (wildfires, severe storms, volcanoes, sea and lake ice, floods, drought, dust and haze, landslides, snow, temperature extremes, water colour, earthquakes, manmade) with dated locations, magnitudes and source links.',
 operations:{
  events:{means:'Events by category and status.',params:{category:{type:'string',means:'Category.',values:['drought','dustHaze','earthquakes','floods','landslides','manmade','seaLakeIce','severeStorms','snow','tempExtremes','volcanoes','waterColor','wildfires']},status:{type:'string',means:'Status.',values:['open','closed','all']},days:{type:'integer',means:'Active in the last days.'},order:{type:'string',means:'Order.',values:['newest','largest']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'event',means:'Event',type:'string'},{name:'category',means:'Category',type:'string'},{name:'firstSeen',means:'First date',type:'date'},{name:'lastSeen',means:'Latest date',type:'date'},{name:'closed',means:'Closed on',type:'date'},{name:'maxMagnitude',means:'Largest magnitude',type:'number'},{name:'magnitudeUnit',means:'Unit (acres, kts...)',type:'string'},{name:'longitude',means:'Longitude',type:'number'},{name:'latitude',means:'Latitude',type:'number'},{name:'sources',means:'Sources',type:'string'},{name:'eventId',means:'EONET id',type:'id'},{name:'url',means:'Source page',type:'url'}]},
   examples:[{args:{category:'severeStorms',status:'closed',days:90},finds:'Recent tropical cyclones with peak winds in knots.'}],pitfalls:['Thousands of US wildfire incidents stay open long after they end, because their source rarely closes them.']},
  categories:{means:'Event counts per category.',params:{days:{type:'integer',means:'Last days instead of open events.'}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'category',means:'Category',type:'string'},{name:'events',means:'Events',type:'number'}]},examples:[{args:{},finds:'Wildfires dominate open events.'}],pitfalls:[]},
 },
 check:{operation:'events',args:{status:'closed',days:120},expect:{minRows:5,fields:['event','category']}},
};

export const locSpec:SourceSpec={
 id:'loc',name:'Library of Congress digital collections',publisher:'Library of Congress',firstHand:true,homepage:'https://www.loc.gov/collections/',docs:'https://www.loc.gov/apis/json-and-yaml/',
 terms:{licence:'Metadata free to use; items carry their own rights statements (many public domain)',use:'Check each item\'s rights before reusing the item itself; cite the Library of Congress.',attribution:'Library of Congress'},access:{auth:'none',notes:'www.loc.gov/{format}/?q=&fo=json; robots.txt disallows /search and asks 5 seconds between requests. Responses can take up to a minute; cached a day.'},
 updates:'Continuously.',coverage:'Millions of digitized items: photographs and prints, maps, books, manuscripts, historic newspapers, recordings, films, sheet music, web archives and legislation.',
 operations:{search:{means:'Items of one format matching text.',params:{query:{type:'string',means:'Text.',required:true},format:{type:'string',means:'Format.',values:['photos','maps','books','manuscripts','newspapers','audio','film-and-videos','notated-music','web-archives','legislation']},order:{type:'string',means:'Order.',values:['relevance','oldest','newest']},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'title',means:'Title',type:'string'},{name:'date',means:'Date',type:'string'},{name:'contributor',means:'Contributors',type:'string'},{name:'format',means:'Original format',type:'string'},{name:'subjects',means:'Subjects',type:'string'},{name:'location',means:'Places',type:'string'},{name:'collection',means:'Collections',type:'string'},{name:'description',means:'Description (first 300 characters)',type:'string'},{name:'image',means:'Image',type:'url'},{name:'url',means:'Item page',type:'url'}]},
  examples:[{args:{query:'Nebraska',format:'maps',order:'oldest'},finds:'Plan of Fort Atkinson, Nebraska (1819).'}],pitfalls:['Slow (20 to 60 seconds) on a cold search.']}},
 check:{operation:'search',args:{query:'baseball',count:10},expect:{minRows:5,fields:['title','url']}},
};
