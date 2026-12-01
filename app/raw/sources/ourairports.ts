import type {SourceSpec} from '../spec';
// OurAirports, studied 2026-12-01 (davidmegginson.github.io/ourairports-data; live file). Implementation: app/raw/providers/ourairports.ts.
export const ourairportsSpec:SourceSpec={
 id:'ourairports',name:'OurAirports',publisher:'OurAirports (David Megginson and contributors)',firstHand:true,
 homepage:'https://ourairports.com',docs:'https://ourairports.com/help/data-dictionary.html',
 terms:{licence:'Public domain',use:'Any use; no attribution required (credit appreciated).',attribution:'OurAirports'},
 access:{auth:'none',rateLimit:'Static files on GitHub Pages; read once a day.',notes:'Bulk files (airports.csv 12 MB, runways.csv 4 MB) rebuilt nightly; filtered locally.'},
 updates:'Nightly (community edits).',
 coverage:'~86,000 places: 1,174 large, 4,106 medium and 42,791 small airports, 23,300 heliports, seaplane bases, 13,700 closed; ~4,300 with scheduled airline service.',
 operations:{
  airports:{means:'Airports by country, type, scheduled service or IATA code: every large airport in Brazil, the highest airports with airline service.',
   params:{country:{type:'string',means:'ISO2 country code.',example:'US'},types:{type:'list',means:'Airport types.',values:['large_airport','medium_airport','small_airport','heliport','seaplane_base','balloonport','closed']},
    scheduledOnly:{type:'boolean',means:'Only airports with scheduled airline service.'},iata:{type:'list',means:'IATA codes.',example:'LHR,JFK'},
    sort:{type:'string',means:'Order.',values:['elevation_ft','name']},count:{type:'integer',means:'How many (up to 90,000).'}},
   returns:{shape:'records',fields:[
    {name:'ident',means:'OurAirports identifier (ICAO code when there is one)',type:'id'},{name:'type',means:'Airport type',type:'string'},{name:'name',means:'Name',type:'string'},
    {name:'lat',means:'Latitude',unit:'degree',type:'number'},{name:'lon',means:'Longitude',unit:'degree',type:'number'},{name:'elevationFt',means:'Field elevation',unit:'ft',type:'number'},
    {name:'country',means:'ISO2 country',type:'id'},{name:'region',means:'ISO 3166-2 region',type:'id'},{name:'municipality',means:'City served',type:'string'},
    {name:'scheduledService',means:'Has scheduled airline service',type:'string'},{name:'icao',means:'ICAO code',type:'id'},{name:'iata',means:'IATA code',type:'id'},{name:'wikipedia',means:'Wikipedia article',type:'url'},
   ]},
   examples:[{args:{country:'NP',sort:'elevation_ft',count:10},finds:'Highest airfields in Nepal (Everest heliports first).'},{args:{types:['large_airport'],scheduledOnly:true,count:2000},finds:'Every large airport with airline service.'}],
   pitfalls:['"large_airport" is OurAirports\' own size class, not passenger traffic: rank by traffic from another source.','Heliports and closed fields are included unless types is given.','Elevation is in feet.']},
  runways:{means:'Runways, longest first: of given airports or worldwide above a length.',
   params:{airports:{type:'list',means:'Airport idents.',example:'KDEN,EGLL'},minLengthFt:{type:'integer',means:'Minimum length in feet.'},includeClosed:{type:'boolean',means:'Keep closed runways.'},
    includeWater:{type:'boolean',means:'Keep seaplane water lanes (default no).'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'airport',means:'Airport ident',type:'id'},{name:'lengthFt',means:'Length',unit:'ft',type:'number'},{name:'widthFt',means:'Width',unit:'ft',type:'number'},
    {name:'surface',means:'Surface code as entered (ASP, CON, GRS, Snow…; not standardised)',type:'string'},{name:'lighted',means:'Lighted',type:'string'},{name:'ends',means:'Runway end identifiers',type:'string'}]},
   examples:[{args:{minLengthFt:13000,count:50},finds:'The longest paved and unpaved runways in the world.'}],
   pitfalls:['Surface codes are free text: snow and ice runways (Antarctica, Greenland) top the list unless filtered.','Lengths of some private strips are rough estimates.']},
 },
 check:{operation:'airports',args:{iata:['LHR','JFK','HND']},expect:{minRows:3,fields:['ident','name','lat','lon','country','iata']}},
};
