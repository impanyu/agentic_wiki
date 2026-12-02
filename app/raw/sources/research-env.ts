import type {SourceSpec} from '../spec';
// Research organisations, publishing, emissions, tenders and crime, studied 2026-12-02 (live calls).
// Implementation: app/raw/providers/research-env.ts.

export const rorSpec:SourceSpec={
 id:'ror',name:'ROR (Research Organization Registry)',publisher:'ROR (community registry run by California Digital Library, Crossref and DataCite)',firstHand:true,homepage:'https://ror.org',docs:'https://ror.readme.io/v2/docs/rest-api',
 terms:{licence:'CC0',use:'Free reuse.'},access:{auth:'none',rateLimit:'2,000 requests per 5 minutes; 20 a page.'},
 updates:'Monthly releases.',coverage:'120,000+ research organisations worldwide.',
 operations:{
  organizations:{means:'Active organisations by name, type and country.',params:{query:{type:'string',means:'Name words.',example:'stanford university'},type:{type:'string',means:'Type.',values:['education','healthcare','company','archive','nonprofit','government','facility','funder','other']},country:{type:'string',means:'ISO2.',example:'IS'},count:{type:'integer',means:'How many (default 100, up to 1000).'}},
   returns:{shape:'records',fields:[{name:'ror',means:'ROR id',type:'id'},{name:'name',means:'Display name',type:'string'},{name:'types',means:'Types',type:'string'},{name:'country',means:'ISO2',type:'string'},{name:'city',means:'City',type:'string'},{name:'region',means:'Region / state',type:'string'},{name:'established',means:'Founding year',type:'number'},{name:'website',means:'Website',type:'url'},{name:'wikidata',means:'Wikidata id',type:'id'},{name:'grid',means:'GRID id',type:'id'}]},
   examples:[{args:{type:'education',country:'IS'},finds:'Iceland\'s universities and research institutes.'}],pitfalls:['"education" includes institutes and schools, not only universities.']},
 },
 check:{operation:'organizations',args:{query:'stanford university',count:2},expect:{minRows:1,fields:['ror','name']}},
};
export const crossrefSpec:SourceSpec={
 id:'crossref',name:'Crossref',publisher:'Crossref (metadata deposited by publishers)',firstHand:true,homepage:'https://www.crossref.org',docs:'https://api.crossref.org/swagger-ui/index.html',
 terms:{licence:'Metadata free to reuse (facts; abstracts may carry publisher terms)',use:'Free reuse.'},access:{auth:'none',rateLimit:'About 50 requests a second; add a contact for the polite pool.'},
 updates:'Continuous.',coverage:'170M+ scholarly works, 100,000+ journals.',
 operations:{
  journals:{means:'Journals by title words.',params:{query:{type:'string',means:'Title words.',required:true,example:'lancet'},count:{type:'integer',means:'How many (default 50).'}},
   returns:{shape:'records',fields:[{name:'title',means:'Journal',type:'string'},{name:'publisher',means:'Publisher',type:'string'},{name:'issn',means:'ISSNs',type:'string'},{name:'totalDois',means:'Articles with DOIs, all years',type:'number'},{name:'currentDois',means:'Articles in the current and two previous years',type:'number'},{name:'subjects',means:'Subjects',type:'string'}]},
   examples:[{args:{query:'lancet'},finds:'The Lancet family of journals.'}]},
  works_count:{means:'How many works match a query and filters.',params:{query:{type:'string',means:'Words.'},filter:{type:'string',means:'Crossref filters.',example:'from-pub-date:2025,until-pub-date:2025,type:journal-article'}},
   returns:{shape:'records',fields:[{name:'works',means:'Matching works',type:'number'}]},examples:[{args:{filter:'from-pub-date:2025,until-pub-date:2025,type:journal-article'},finds:'Journal articles published in 2025 (~6.7M).'}]},
 },
 check:{operation:'journals',args:{query:'lancet',count:2},expect:{minRows:1,fields:['title','totalDois']}},
};
export const climatetraceSpec:SourceSpec={
 id:'climatetrace',name:'Climate TRACE',publisher:'Climate TRACE coalition (independent emissions inventory)',firstHand:true,homepage:'https://climatetrace.org',docs:'https://api.climatetrace.org/v6/swagger/index.html',
 terms:{licence:'CC BY 4.0',use:'Free reuse with attribution.'},access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Yearly inventory, monthly asset updates.',coverage:'Every country\'s greenhouse-gas emissions since 2015 by sector, and 700M+ emitting assets with owners.',
 operations:{
  countries:{means:'Every country\'s emissions for a year, ranked.',params:{year:{type:'integer',means:'Year.',required:true,example:'2023'},countries:{type:'string',means:'ISO3 codes.'},sector:{type:'string',means:'Sector.',values:['power','manufacturing','fossil-fuel-operations','transportation','buildings','agriculture','waste','mineral-extraction','forestry-and-land-use','fluorinated-gases']}},
   returns:{shape:'records',fields:[{name:'country',means:'ISO3',type:'id'},{name:'rank',means:'Climate TRACE rank',type:'number'},{name:'co2eTonnes100yr',means:'Total GHG, 100-year GWP',type:'number',unit:'t CO2e'},{name:'co2Tonnes',means:'CO2',type:'number',unit:'t'},{name:'ch4Tonnes',means:'Methane',type:'number',unit:'t'},{name:'n2oTonnes',means:'Nitrous oxide',type:'number',unit:'t'},{name:'year',means:'Year',type:'number'}]},
   examples:[{args:{year:2023},finds:'Countries by 2023 emissions (China, USA, India).'}],pitfalls:['Estimates from remote sensing and models: they differ from national inventories (UNFCCC); say which.']},
  emitters:{means:'The largest emitting assets of a sector.',params:{sector:{type:'string',means:'Sector.',values:['power','manufacturing','fossil-fuel-operations','transportation','buildings','agriculture','waste','mineral-extraction','forestry-and-land-use','fluorinated-gases'],required:true},country:{type:'string',means:'ISO3.'},year:{type:'integer',means:'Year.'},count:{type:'integer',means:'How many (default 100).'}},
   returns:{shape:'records',fields:[{name:'id',means:'Asset id',type:'id'},{name:'name',means:'Asset',type:'string'},{name:'country',means:'ISO3',type:'string'},{name:'sector',means:'Subsector',type:'string'},{name:'type',means:'Asset type (coal, gas…)',type:'string'},{name:'owners',means:'Owners',type:'string'},{name:'co2eTonnes100yr',means:'Emissions',type:'number',unit:'t CO2e'},{name:'activity',means:'Activity (output)',type:'number'},{name:'activityUnit',means:'Activity unit',type:'string'},{name:'capacity',means:'Capacity',type:'number'},{name:'capacityUnit',means:'Capacity unit',type:'string'},{name:'lat',means:'Latitude',type:'number'},{name:'lon',means:'Longitude',type:'number'}]},
   examples:[{args:{sector:'power',country:'USA',year:2023},finds:'The highest-emitting US power plants in 2023.'}]},
 },
 check:{operation:'countries',args:{year:2023,countries:'CHN,USA,IND'},expect:{minRows:3,fields:['country','co2eTonnes100yr']}},
};
export const tedSpec:SourceSpec={
 id:'ted',name:'TED (EU public tenders)',publisher:'Publications Office of the European Union',firstHand:true,homepage:'https://ted.europa.eu',docs:'https://docs.ted.europa.eu/api/latest/search.html',
 terms:{licence:'Free reuse (EU Decision 2011/833/EU)',use:'Free reuse with attribution.'},access:{auth:'none',rateLimit:'Not stated; 250 a page.'},
 updates:'Five days a week.',coverage:'Every EU/EEA public procurement notice above the thresholds (~800,000 a year), in 24 languages.',country:'EU',
 operations:{
  notices:{means:'Notices matching an expert query, newest first.',params:{query:{type:'string',means:'TED expert query.',required:true,example:'buyer-country=DEU AND publication-date>=20260101'},count:{type:'integer',means:'How many (default 100, up to 250).'}},
   returns:{shape:'records',fields:[{name:'notice',means:'Publication number',type:'id'},{name:'date',means:'Publication date',type:'date'},{name:'type',means:'Notice type (cn = contract notice, can = award)',type:'string'},{name:'title',means:'Title (English when given)',type:'string'},{name:'buyer',means:'Buyer',type:'string'},{name:'country',means:'Buyer country (ISO3)',type:'string'},{name:'cpv',means:'Main CPV code',type:'id'},{name:'value',means:'Total value',type:'number'},{name:'currency',means:'Currency',type:'string'},{name:'winner',means:'Winner (award notices)',type:'string'},{name:'url',means:'Notice page',type:'url'}]},
   examples:[{args:{query:'classification-cpv=34144910 AND publication-date>=20260101'},finds:'2026 tenders for electric buses.'}],pitfalls:['Below-threshold tenders are only on national portals.']},
 },
 check:{operation:'notices',args:{query:'buyer-country=DEU AND publication-date>=20260101',count:3},expect:{minRows:3,fields:['notice','buyer']}},
};
export const policeUkSpec:SourceSpec={
 id:'police_uk',name:'police.uk crime data',publisher:'Home Office (data from every police force of England, Wales and Northern Ireland)',firstHand:true,homepage:'https://data.police.uk',docs:'https://data.police.uk/docs/',
 terms:{licence:'Open Government Licence v3.0',use:'Free reuse with attribution.'},access:{auth:'none',rateLimit:'15 requests a second.'},
 updates:'Monthly (about two months behind).',coverage:'Street-level crime since 2010 (locations anonymised to nearby points).',country:'GB',
 operations:{
  crimes:{means:'Crimes within a mile of a point in a month, by category.',params:{lat:{type:'number',means:'Latitude.',required:true,example:'51.5074'},lon:{type:'number',means:'Longitude.',required:true,example:'-0.1278'},month:{type:'string',means:'YYYY-MM.',example:'2026-09'},list:{type:'boolean',means:'List each crime.'}},
   returns:{shape:'records',fields:[{name:'category',means:'Crime category',type:'string'},{name:'crimes',means:'Crimes in the month',type:'number'},{name:'month',means:'Month',type:'string'}]},
   examples:[{args:{lat:51.5074,lon:-0.1278,month:'2026-09'},finds:'Crimes around Charing Cross in September 2026.'}],pitfalls:['A one-mile circle, not a borough: compare places with the same radius.','More than 10,000 crimes in the area is refused (HTTP 503).']},
  forces:{means:'Police forces.',params:{},returns:{shape:'records',fields:[{name:'id',means:'Force id',type:'id'},{name:'name',means:'Force',type:'string'}]},examples:[{args:{},finds:'The 44 forces.'}]},
 },
 check:{operation:'forces',args:{},expect:{minRows:40,fields:['id','name']}},
};
