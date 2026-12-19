import type {SourceSpec} from '../spec';
// UNESCO, studied 2026-12-01 (api.uis.unesco.org, data.unesco.org whc001; live calls). Implementation: app/raw/providers/unesco.ts.
export const unescoSpec:SourceSpec={
 id:'unesco',name:'UNESCO',publisher:'UNESCO (Institute for Statistics; World Heritage Centre)',firstHand:true,
 homepage:'https://www.uis.unesco.org',docs:'https://api.uis.unesco.org/api/public/documentation/',
 terms:{licence:'CC BY-SA 3.0 IGO (UIS data); CC BY-SA 4.0 (World Heritage dataset)',use:'Any use with attribution, share alike.',attribution:'UNESCO Institute for Statistics; UNESCO World Heritage Centre'},
 access:{auth:'none',rateLimit:'No published limit; one call per indicator.',notes:'UIS: national (ISO3) and regional units come mixed; data versions are dated (versions/default). World Heritage: opendatasoft records API, 100 a page, ODSQL where=.'},
 updates:'UIS: data releases (education every spring and autumn, science yearly). World Heritage: after each Committee session (July) and on corrections.',
 coverage:'UIS: ~5,300 indicators (enrolment, teachers, literacy, spending, R&D, culture) for 200+ countries from 1970. World Heritage: 1,273 properties in 168 states.',
 operations:{
  uis_indicator:{means:'One UNESCO statistic for every country: tertiary enrolment, literacy rate, R&D researchers.',
   params:{indicator:{type:'string',means:'UIS indicator id.',example:'25053',required:true},countries:{type:'list',means:'ISO3 codes.'},year:{type:'integer',means:'One year.'},years:{type:'string',means:'Range from:to.',example:'2000:2023'},includeRegions:{type:'boolean',means:'Keep regional aggregates.'}},
   returns:{shape:'records',fields:[{name:'iso3',means:'Country ISO3',type:'id'},{name:'year',means:'Year',type:'number'},{name:'value',means:'Value in the unit the indicator name states',type:'number'},{name:'qualifier',means:'UIS estimate flag',type:'string'},{name:'magnitude',means:'Magnitude flag',type:'string'}]},
   examples:[{args:{indicator:'25053'},finds:'Students in tertiary education, latest year for every country.'}],
   pitfalls:['Indicator ids are numbers or codes; uis_search finds them.','Latest years differ by country: store each value with its year.','Values marked by qualifier are UIS estimates.']},
  uis_search:{means:'Find UIS indicator ids by words.',params:{query:{type:'string',means:'Words.',required:true,example:'tertiary enrolment'},theme:{type:'string',means:'Theme.',values:['EDUCATION','SCIENCE_TECHNOLOGY_INNOVATION','CULTURE','DEMOGRAPHIC_SOCIOECONOMIC']}},
   returns:{shape:'records',fields:[{name:'id',means:'Indicator id',type:'id'},{name:'name',means:'Name with unit',type:'string'},{name:'records',means:'Data points available',type:'number'},{name:'years',means:'Year span',type:'string'}]},
   examples:[{args:{query:'literacy rate adult'},finds:'Adult literacy rate ids.'}]},
  heritage_sites:{means:'World Heritage properties by country, category, danger status or region.',
   params:{country:{type:'string',means:'ISO2.',example:'IT'},category:{type:'string',means:'Category.',values:['Cultural','Natural','Mixed']},inDanger:{type:'boolean',means:'On the List in Danger.'},
    region:{type:'string',means:'UNESCO region.'},sort:{type:'string',means:'Order.',values:['area_hectares','date_inscribed']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'id',means:'WHC id_no',type:'id'},{name:'name',means:'English name',type:'string'},{name:'category',means:'Cultural, Natural or Mixed',type:'string'},
    {name:'inscribed',means:'Year inscribed',type:'number'},{name:'areaHectares',means:'Property area (core zone)',unit:'ha',type:'number'},{name:'inDanger',means:'On the List in Danger now',type:'string'},
    {name:'countries',means:'States parties',type:'list'},{name:'lat',means:'Latitude',unit:'degree',type:'number'},{name:'lon',means:'Longitude',unit:'degree',type:'number'}]},
   examples:[{args:{sort:'area_hectares',count:100},finds:'The 100 largest World Heritage properties.'}],
   pitfalls:['Area is in hectares (1 km² = 100 ha); some properties report no area.','Transboundary properties list several countries.']},
 },
 check:{operation:'heritage_sites',args:{country:'IT',count:20},expect:{minRows:20,fields:['id','name','category','inscribed']}},
};
