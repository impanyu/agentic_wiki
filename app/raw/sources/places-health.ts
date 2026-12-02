import type {SourceSpec} from '../spec';
// Places and practitioners, studied 2026-12-02 (live calls). Implementation: app/raw/providers/places-health.ts.

export const fsaHygieneSpec:SourceSpec={
 id:'fsa_hygiene',name:'UK Food Hygiene Rating Scheme (FSA)',publisher:'Food Standards Agency (with Food Standards Scotland and every local authority)',firstHand:true,homepage:'https://ratings.food.gov.uk',docs:'https://api.ratings.food.gov.uk/help',
 terms:{licence:'Open Government Licence v3.0',use:'Free reuse with attribution; FSA asks that ratings are shown with their date.',attribution:'Food Standards Agency, Open Government Licence'},access:{auth:'none',notes:'Header x-api-version: 2.'},
 updates:'Daily (as authorities upload inspections).',coverage:'600,000+ food businesses in England, Wales, Northern Ireland (FHRS 0–5) and Scotland (FHIS Pass / Improvement Required).',
 operations:{
  establishments:{means:'Rated businesses by name, local authority, business type or rating.',params:{name:{type:'string',means:'Business name words.',example:'Greggs'},authority:{type:'string',means:'Local authority.',example:'Leeds'},type:{type:'string',means:'Business type contains.',example:'Takeaway'},rating:{type:'string',means:'Rating.',values:['0','1','2','3','4','5','Pass','Improvement Required','Exempt','AwaitingInspection']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'name',means:'Business name',type:'string'},{name:'type',means:'Business type',type:'string'},{name:'rating',means:'Rating (0–5, Pass…)',type:'string'},{name:'ratingDate',means:'Inspection date',type:'date'},{name:'authority',means:'Local authority',type:'string'},{name:'address',means:'Address',type:'string'},{name:'postcode',means:'Postcode',type:'string'},{name:'hygieneScore',means:'Hygiene score (0 best … 25 worst)',type:'number'},{name:'structuralScore',means:'Structural score (0 best)',type:'number'},{name:'managementScore',means:'Confidence-in-management score (0 best)',type:'number'},{name:'lat',means:'Latitude',type:'number'},{name:'lon',means:'Longitude',type:'number'},{name:'fhrsId',means:'FHRS id',type:'id'}]},
   examples:[{args:{authority:'Westminster',rating:'0'},finds:'Westminster businesses rated 0 (urgent improvement necessary).'}],pitfalls:['Ratings are a snapshot of the last inspection, possibly years old: always keep ratingDate.','Scotland uses a different scheme (Pass / Improvement Required); do not mix it with 0–5 scores.','Name search matches words anywhere in the name.']},
  rating_mix:{means:'How the ratings of a chain or a local authority are spread.',params:{name:{type:'string',means:'Chain name words.'},authority:{type:'string',means:'Local authority.'},type:{type:'string',means:'Business type contains.'}},
   returns:{shape:'records',fields:[{name:'rating',means:'Rating',type:'string'},{name:'establishments',means:'Establishments',type:'number'},{name:'sharePct',means:'Share of all establishments',type:'number',unit:'%'}]},examples:[{args:{name:'greggs'},finds:'Most Greggs shops rated 5.'}],pitfalls:['meanRating covers 0–5 ratings only.']},
  authorities:{means:'Every local authority with its number of rated establishments.',params:{},returns:{shape:'records',fields:[{name:'authority',means:'Authority',type:'string'},{name:'establishments',means:'Rated establishments',type:'number'}]},examples:[{args:{},finds:'Birmingham (10,000+) first.'}]},
 },
 check:{operation:'establishments',args:{authority:'Westminster',rating:'0',count:5},expect:{minRows:1,fields:['name','rating']}},
};
export const osmTaginfoSpec:SourceSpec={
 id:'osm_taginfo',name:'OpenStreetMap taginfo',publisher:'OpenStreetMap Foundation (taginfo service over the OSM planet)',firstHand:true,homepage:'https://taginfo.openstreetmap.org',docs:'https://taginfo.openstreetmap.org/taginfo/apidoc',
 terms:{licence:'ODbL 1.0 (OpenStreetMap data)',use:'Any use with attribution; derived databases stay ODbL.',attribution:'© OpenStreetMap contributors'},access:{auth:'none',rateLimit:'Gentle use (about 1 call a second).'},
 updates:'Daily.',coverage:'Every tag on the 10B+ objects of the worldwide OpenStreetMap database.',
 operations:{
  values:{means:'Values of a key ranked by how many objects carry them.',params:{key:{type:'string',means:'Key.',required:true,example:'brand'},query:{type:'string',means:'Only values containing this text.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'value',means:'Tag value (brand name, cuisine…)',type:'string'},{name:'objects',means:'OSM objects with this value',type:'number'},{name:'sharePct',means:'Share of objects with the key',type:'number',unit:'%'}]},
   examples:[{args:{key:'brand'},finds:'Ozon, Shell, McDonald\'s… by mapped locations.'}],pitfalls:['Counts are mapped objects, not real-world locations: mapping is denser in Europe, and one shop can be both a node and a building.','Brand spellings differ ("McDonald\'s" vs "McDonalds"): sum variants or use brand:wikidata.']},
  tag:{means:'Objects carrying one key=value.',params:{key:{type:'string',means:'Key.',required:true},value:{type:'string',means:'Value.',required:true}},returns:{shape:'records',fields:[{name:'objects',means:'All objects',type:'number'},{name:'nodes',means:'Nodes',type:'number'},{name:'ways',means:'Ways',type:'number'}]},examples:[{args:{key:'brand',value:'Starbucks'},finds:'18,700 objects.'}]},
 },
 check:{operation:'values',args:{key:'brand',count:5},expect:{minRows:5,fields:['value','objects']}},
};
export const npiSpec:SourceSpec={
 id:'npi',name:'NPI Registry (NPPES)',publisher:'US Centers for Medicare & Medicaid Services',firstHand:true,homepage:'https://npiregistry.cms.hhs.gov',docs:'https://npiregistry.cms.hhs.gov/api-page',
 terms:{licence:'US government public data (FOIA-disclosable)',use:'Free reuse.'},access:{auth:'none',notes:'At most 200 results a call and 1,200 a query; a full monthly file exists for bulk work.'},
 updates:'Daily.',coverage:'Every HIPAA-covered US provider with an NPI: 7M+ individuals and 1.8M+ organisations.',
 operations:{
  providers:{means:'Providers by specialty, place, name or type.',params:{taxonomy:{type:'string',means:'Specialty words.',example:'Cardiology'},state:{type:'string',means:'State.'},city:{type:'string',means:'City.'},postalCode:{type:'string',means:'ZIP.'},organization:{type:'string',means:'Organisation name.'},lastName:{type:'string',means:'Last name.'},type:{type:'string',means:'Type.',values:['individual','organization']},count:{type:'integer',means:'How many (up to 1,200).'}},
   returns:{shape:'records',fields:[{name:'npi',means:'NPI',type:'id'},{name:'type',means:'Individual or organisation',type:'string'},{name:'name',means:'Name',type:'string'},{name:'credential',means:'Credential (MD, RN…)',type:'string'},{name:'specialty',means:'Primary taxonomy',type:'string'},{name:'taxonomyCode',means:'Taxonomy code',type:'id'},{name:'city',means:'Practice city',type:'string'},{name:'state',means:'Practice state',type:'string'},{name:'postalCode',means:'ZIP',type:'string'},{name:'enumerated',means:'Date the NPI was issued',type:'date'},{name:'status',means:'A = active',type:'string'}]},
   examples:[{args:{taxonomy:'General Acute Care Hospital',state:'NE',type:'organization'},finds:'Nebraska hospitals.'}],pitfalls:['One hospital system has many NPIs (one per site or billing unit).','Taxonomy search matches any of a provider\'s taxonomies, not only the primary one.','Capped at 1,200 results: narrow by state or city to count.']},
 },
 check:{operation:'providers',args:{taxonomy:'Family Medicine',state:'NE',count:5},expect:{minRows:5,fields:['npi','name']}},
};
export const npsVisitsSpec:SourceSpec={
 id:'nps_visits',name:'US National Park Service visitor use statistics',publisher:'US National Park Service (IRMA Visitor Use Statistics)',firstHand:true,homepage:'https://irma.nps.gov/Stats/',docs:'https://irmaservices.nps.gov/v3/rest/stats/help',
 terms:{licence:'US government work (public domain)',use:'Free reuse.'},access:{auth:'none',notes:'JSON with Accept: application/json; one call returns every unit\'s months for a span.'},
 updates:'Monthly (a few weeks after month end); annual figures final in February.',coverage:'~400 reporting units of the National Park System since 1979.',
 operations:{
  ranking:{means:'Units ranked by recreation visits in a year.',params:{year:{type:'integer',means:'Year.',required:true},type:{type:'string',means:'Words in the unit name.',example:'NP'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'unit',means:'Unit name (NP national park, NM monument, NHP historical park…)',type:'string'},{name:'code',means:'Unit code',type:'id'},{name:'recreationVisits',means:'Recreation visits in the year',type:'number'},{name:'nonRecreationVisits',means:'Non-recreation visits (commuters, through traffic)',type:'number'},{name:'monthsReported',means:'Months with data',type:'number'}]},
   examples:[{args:{year:2024,type:'NP'},finds:'Great Smoky Mountains NP first.'}],pitfalls:['Visits are entries counted by traffic counters and multipliers, not unique people.','Parkways (Blue Ridge, Golden Gate NRA) top the all-units list: filter by type for parks.','The current year is partial and provisional.']},
  series:{means:'Monthly visits of given units.',params:{units:{type:'list',means:'Unit codes.',required:true},from:{type:'integer',means:'From year.',required:true},to:{type:'integer',means:'To year.',required:true}},returns:{shape:'records',fields:[{name:'year',means:'Year',type:'number'},{name:'month',means:'Month',type:'number'},{name:'recreationVisits',means:'Visits',type:'number'}]},examples:[{args:{units:['YELL'],from:2023,to:2024},finds:'Yellowstone by month.'}]},
 },
 check:{operation:'ranking',args:{year:2024,type:'NP',count:10},expect:{minRows:10,fields:['unit','recreationVisits']}},
};
