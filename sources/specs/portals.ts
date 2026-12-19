import type {SourceSpec} from '../spec';
// Open data portal platforms, studied 2026-12-01 (live calls). Implementation: app/raw/providers/portals.ts. Each portal
// found by probing (app/raw/portals.json) becomes its own source "portal:<host>" built from these (app/raw/portal-specs.ts).
const per={licence:'Per dataset (each dataset states its licence; mostly open government licences: CC BY, CC0, OGL, Etalab)',use:'Reuse per each dataset\'s licence, with attribution to its publisher.'};
const portalParam={type:'string' as const,means:'Portal (fixed for a portal source).',required:true};
export const ckanSpec:SourceSpec={
 id:'ckan',name:'CKAN open data portals',publisher:'Each portal\'s operator (governments, cities, agencies, international bodies)',firstHand:true,homepage:'https://ckan.org',docs:'https://docs.ckan.org/en/latest/api/',
 terms:per,access:{auth:'none',rateLimit:'Per portal; be gentle (one call a second).',notes:'package_search finds datasets; resources are files or APIs; resources with datastore true can be queried row by row.'},
 updates:'Per dataset.',coverage:'Hundreds of national, regional and city portals (see portal:<host> sources).',
 operations:{
  search:{means:'Datasets matching words, with their resources.',params:{portal:portalParam,query:{type:'string',means:'Words in the portal\'s language.',example:'population'},organization:{type:'string',means:'Publisher id.'},format:{type:'string',means:'Resource format.',example:'CSV'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Dataset id (name)',type:'id'},{name:'title',means:'Title',type:'string'},{name:'organization',means:'Publisher',type:'string'},{name:'license',means:'Licence',type:'string'},{name:'modified',means:'Last modified',type:'date'},{name:'resources',means:'Files and APIs: id, name, format, url, datastore',type:'list'}]},
   examples:[{args:{portal:'https://data.gov.uk',query:'school census'},finds:'UK school census datasets with their CSV links.'}],pitfalls:['Search words work best in the portal\'s own language.','Many datasets link to files hosted elsewhere: read them with file.']},
  dataset:{means:'One dataset with all resources.',params:{portal:portalParam,id:{type:'string',means:'Dataset id.',required:true}},returns:{shape:'record',fields:[{name:'resources',means:'All resources',type:'list'}]},examples:[{args:{portal:'https://data.gov.uk',id:'school-census'},finds:'Its files.'}]},
  datastore:{means:'Rows of a datastore resource, filtered and sorted.',params:{portal:portalParam,resource:{type:'string',means:'Resource id.',required:true},filters:{type:'string',means:'JSON column → value.'},q:{type:'string',means:'Full text.'},sort:{type:'string',means:'Sort.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'(columns)',means:'The resource\'s columns',type:'object'}]},examples:[{args:{portal:'https://open.canada.ca/data',resource:'…',sort:'value desc'},finds:'Rows of a table.'}]},
  file:{means:'Rows of a linked CSV, JSON or Excel file (or a zip of them).',params:{url:{type:'string',means:'File URL.',required:true},format:{type:'string',means:'Format hint.'},sheet:{type:'string',means:'Excel sheet.'},entry:{type:'string',means:'File inside a zip.'}},returns:{shape:'records',fields:[{name:'(columns)',means:'The file\'s columns (numbers parsed)',type:'object'}]},examples:[{args:{url:'https://…/file.csv'},finds:'Its rows.'}],pitfalls:['Files over 8 MB are refused (bulk files belong in a studied source).','Excel sheets with titles above the table: the header is the first row filled at least half.']},
 },
 check:{operation:'search',args:{portal:'https://data.gov.uk',query:'population',count:3},expect:{minRows:1,fields:['id','title']}},
};
export const socrataSpec:SourceSpec={
 id:'socrata',name:'Socrata open data portals',publisher:'Each portal\'s operator (US states, cities, federal agencies)',firstHand:true,homepage:'https://dev.socrata.com',docs:'https://dev.socrata.com/docs/queries/',
 terms:per,access:{auth:'none',rateLimit:'Throttled per address without an app token; pages of 1,000.'},updates:'Per dataset (often daily).',coverage:'US federal, state and city portals and some abroad.',
 operations:{
  search:{means:'Datasets of a portal, most viewed first.',params:{portal:portalParam,query:{type:'string',means:'Words.'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'id',means:'Dataset id (xxxx-xxxx)',type:'id'},{name:'title',means:'Title',type:'string'},{name:'columns',means:'Column field names',type:'list'}]},examples:[{args:{portal:'data.cityofnewyork.us',query:'restaurant inspections'},finds:'NYC restaurant inspections.'}]},
  columns:{means:'Columns with types and descriptions.',params:{portal:portalParam,dataset:{type:'string',means:'Dataset id.',required:true}},returns:{shape:'records',fields:[{name:'field',means:'API field name',type:'id'},{name:'type',means:'Type',type:'string'}]},examples:[{args:{portal:'data.cdc.gov',dataset:'…'},finds:'Its columns.'}]},
  records:{means:'Rows with SoQL filters, order and aggregation.',params:{portal:portalParam,dataset:{type:'string',means:'Dataset id.',required:true},where:{type:'string',means:'SoQL where.'},order:{type:'string',means:'SoQL order.'},select:{type:'string',means:'SoQL select.'},group:{type:'string',means:'SoQL group.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'(columns)',means:'Selected columns',type:'object'}]},examples:[{args:{portal:'data.cityofchicago.org',dataset:'…',select:'community_area, count(*)',group:'community_area'},finds:'Counts per community area.'}],pitfalls:['Numbers arrive as text and are parsed; codes and ids stay text.']},
 },
 check:{operation:'search',args:{portal:'data.cityofnewyork.us',count:3},expect:{minRows:1,fields:['id','title']}},
};
export const opendatasoftSpec:SourceSpec={
 id:'opendatasoft',name:'OpenDataSoft portals',publisher:'Each portal\'s operator (French ministries, cities and regions, utilities, Swiss and Belgian bodies)',firstHand:true,homepage:'https://www.opendatasoft.com',docs:'https://help.opendatasoft.com/apis/ods-explore-v2/',
 terms:per,access:{auth:'none',rateLimit:'Anonymous quota per portal (typically 10,000 calls a day).'},updates:'Per dataset.',coverage:'Hundreds of European portals.',
 operations:{
  search:{means:'Datasets matching words with their fields and units.',params:{portal:portalParam,query:{type:'string',means:'Words.'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'id',means:'Dataset id',type:'id'},{name:'title',means:'Title',type:'string'},{name:'records',means:'Record count',type:'number'},{name:'fields',means:'Fields (with units)',type:'list'}]},examples:[{args:{portal:'data.economie.gouv.fr',query:'carburants'},finds:'Fuel price datasets.'}]},
  records:{means:'Records with ODSQL filters, order and aggregation.',params:{portal:portalParam,dataset:{type:'string',means:'Dataset id.',required:true},where:{type:'string',means:'ODSQL where.'},order_by:{type:'string',means:'Order.'},select:{type:'string',means:'Select.'},group_by:{type:'string',means:'Group.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'(fields)',means:'Dataset fields',type:'object'}]},examples:[{args:{portal:'public.opendatasoft.com',dataset:'geonames-all-cities-with-a-population-1000',order_by:'population desc',count:100},finds:'The 100 largest cities.'}]},
 },
 check:{operation:'search',args:{portal:'public.opendatasoft.com',count:3},expect:{minRows:1,fields:['id','title']}},
};
export const udataSpec:SourceSpec={
 id:'udata',name:'udata portals (data.gouv.fr)',publisher:'Each portal\'s operator (French State — Etalab — for data.gouv.fr)',firstHand:true,homepage:'https://www.data.gouv.fr',docs:'https://guides.data.gouv.fr/guide-data.gouv.fr/api',
 terms:{licence:'Mostly Licence Ouverte 2.0 (per dataset)',use:'Reuse with attribution.'},access:{auth:'none',rateLimit:'Generous.'},updates:'Per dataset.',coverage:'~50,000 French public datasets.',
 operations:{
  search:{means:'Datasets matching words.',params:{portal:portalParam,query:{type:'string',means:'Words (French).'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'id',means:'Dataset id',type:'id'},{name:'title',means:'Title',type:'string'},{name:'resources',means:'Files: id, title, format, url',type:'list'}]},examples:[{args:{portal:'www.data.gouv.fr',query:'population communes'},finds:'Commune population datasets.'}]},
  table:{means:'Rows of a tabular resource, filtered and sorted at the source.',params:{resource:{type:'string',means:'Resource id.',required:true},filters:{type:'string',means:'Filters JSON.'},sort:{type:'string',means:'column:asc|desc.'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'(columns)',means:'Columns',type:'object'}]},examples:[{args:{resource:'…',sort:'population:desc'},finds:'Largest first.'}]},
  file:{means:'Rows of a linked file.',params:{url:{type:'string',means:'File URL.',required:true},format:{type:'string',means:'Format.'},sheet:{type:'string',means:'Excel sheet.'},entry:{type:'string',means:'File inside a zip.'}},returns:{shape:'records',fields:[{name:'(columns)',means:'Columns',type:'object'}]},examples:[{args:{url:'https://…csv'},finds:'Rows.'}]},
 },
 check:{operation:'search',args:{portal:'www.data.gouv.fr',query:'population',count:3},expect:{minRows:1,fields:['id','title']}},
};
export const arcgisHubSpec:SourceSpec={
 id:'arcgis_hub',name:'ArcGIS Hub open data sites',publisher:'Each site\'s operator (cities, counties, states, agencies)',firstHand:true,homepage:'https://hub.arcgis.com',docs:'https://doc.arcgis.com/en/hub/',
 terms:per,access:{auth:'none',rateLimit:'Layers return 1,000–2,000 features a page.'},updates:'Per dataset.',coverage:'Thousands of government GIS open data sites.',
 operations:{
  search:{means:'Datasets of a site from its DCAT feed.',params:{portal:portalParam,query:{type:'string',means:'Words.'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'title',means:'Title',type:'string'},{name:'itemId',means:'ArcGIS item id (pass to layer)',type:'id'},{name:'layer',means:'FeatureServer/MapServer layer URL when the feed gives it',type:'url'},{name:'files',means:'Downloads',type:'list'}]},examples:[{args:{portal:'opendata.dc.gov',query:'schools'},finds:'DC school layers.'}]},
  layer:{means:'Rows of a layer.',params:{url:{type:'string',means:'Layer URL.'},itemId:{type:'string',means:'Item id from search.'},where:{type:'string',means:'SQL where.'},orderBy:{type:'string',means:'Order.'},outFields:{type:'string',means:'Fields.'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'(attributes)',means:'Layer attributes',type:'object'}]},examples:[{args:{url:'https://…/FeatureServer/0'},finds:'Rows.'}]},
 },
 check:{operation:'search',args:{portal:'opendata.dc.gov',count:3},expect:{minRows:1,fields:['title']}},
};

// National portals with their own APIs (not one of the platforms above), studied 2026-12-01.
export const europaSpec:SourceSpec={
 id:'europa',name:'data.europa.eu',publisher:'Publications Office of the European Union',firstHand:false,copyOf:'The national, regional and city portals of EU and EEA countries (harvested metadata; the files stay with each publisher)',
 homepage:'https://data.europa.eu',docs:'https://data.europa.eu/api/hub/search/',terms:per,
 access:{auth:'none',rateLimit:'Not stated; one call a second.',notes:'A metadata catalogue: each dataset\'s files are on its publisher\'s site (read them with ckan.file or the national portal\'s own source).'},
 updates:'Harvested daily from each member state\'s portal.',coverage:'2 M+ datasets from all EU and EEA countries and EU institutions, titles in all EU languages.',country:'EU',languages:['en','de','fr','es','it','pl','nl','pt','sv','cs','ro','hu','el','da','fi','sk','bg','hr','lt','lv','sl','et','ga','mt'],
 operations:{
  search:{means:'Datasets matching words, optionally of one country and file format.',
   params:{query:{type:'string',means:'Words in any EU language.',example:'unemployment'},country:{type:'string',means:'Country code in lower case (ISO2).',example:'de'},format:{type:'string',means:'Distribution format.',example:'CSV'},language:{type:'string',means:'Language for titles (ISO 639-1, default en).',example:'fr'},count:{type:'integer',means:'How many (default 20, up to 100).'}},
   returns:{shape:'records',fields:[{name:'id',means:'Dataset id on data.europa.eu',type:'id'},{name:'title',means:'Title in the asked language (or another when missing)',type:'string'},{name:'country',means:'Country code',type:'string'},{name:'catalog',means:'The national or regional portal it was harvested from',type:'string'},{name:'publisher',means:'Publishing body',type:'string'},{name:'modified',means:'Last modified',type:'date'},{name:'files',means:'Up to 8 distributions: format and URL',type:'list'}]},
   examples:[{args:{query:'Arbeitslosenquote',country:'de',format:'CSV'},finds:'German unemployment rate CSV files from federal and state portals.'}],
   pitfalls:['Titles are often only in the publisher\'s language: search in that language.','Prefer the national portal\'s own source (portal:<host>) when it is studied: it has the row-level API.']},
 },
 check:{operation:'search',args:{query:'population',count:3},expect:{minRows:1,fields:['id','title']}},
};
export const datagovsgSpec:SourceSpec={
 id:'datagovsg',name:'data.gov.sg (Singapore)',publisher:'Government Technology Agency of Singapore (GovTech), for Singapore government agencies',firstHand:true,
 homepage:'https://data.gov.sg',docs:'https://guide.data.gov.sg/developer-guide/api-overview',terms:{licence:'Singapore Open Data Licence v1.0',use:'Free reuse, commercial included, with attribution.',attribution:'Contains information from <dataset> accessed from data.gov.sg, made available under the Singapore Open Data Licence v1.0.'},
 access:{auth:'none',rateLimit:'Unauthenticated calls are throttled (a few a second).'},
 updates:'Per dataset (daily to yearly).',coverage:'~5,600 datasets from the Department of Statistics, LTA, HDB, MOE, URA and other agencies.',country:'SG',languages:['en'],
 operations:{
  search:{means:'Datasets matching all the words (in title, agency or description), title matches and newest first.',params:{query:{type:'string',means:'Words (all must appear).',example:'resale flat prices'},count:{type:'integer',means:'How many (default 20, up to 500).'}},
   returns:{shape:'records',fields:[{name:'id',means:'Dataset id (d_…), pass to rows',type:'id'},{name:'title',means:'Name',type:'string'},{name:'format',means:'CSV, GEOJSON …',type:'string'},{name:'updated',means:'Last updated',type:'date'},{name:'source',means:'Agency named in the description',type:'string'}]},
   examples:[{args:{query:'resale flat prices'},finds:'HDB resale flat price datasets.'}],pitfalls:['The API itself has no word search: the whole catalogue (~5,600 datasets) is read once a week and matched locally, so the first call takes about a minute.']},
  rows:{means:'Rows of a tabular dataset, filtered by column values.',params:{dataset:{type:'string',means:'Dataset id (d_…).',required:true,example:'d_8b84c4ee58e3cfc0ece0d773c8ca6abc'},filters:{type:'string',means:'JSON object column → value.',example:'{"town":"BEDOK"}'},count:{type:'integer',means:'How many (default 1,000, up to 20,000).'}},
   returns:{shape:'records',fields:[{name:'(columns)',means:'The dataset\'s own columns (values arrive as text)',type:'object'}]},
   examples:[{args:{dataset:'d_8b84c4ee58e3cfc0ece0d773c8ca6abc',filters:'{"town":"BEDOK"}',count:500},finds:'Recent HDB resale transactions in Bedok.'}],
   pitfalls:['Only CSV datasets have rows; GeoJSON and others are files.']},
 },
 check:{operation:'search',args:{query:'population'},expect:{minRows:1,fields:['id','title']}},
};
export const danegovplSpec:SourceSpec={
 id:'danegovpl',name:'dane.gov.pl (Poland)',publisher:'Ministry of Digital Affairs of Poland, for Polish public institutions',firstHand:true,
 homepage:'https://dane.gov.pl',docs:'https://api.dane.gov.pl/doc',terms:{licence:'Per resource (mostly CC BY 4.0 or no restrictions under the Polish reuse act)',use:'Reuse per each resource\'s terms, with attribution.'},
 access:{auth:'none',rateLimit:'Not stated; one call a second.'},
 updates:'Per resource.',coverage:'~40,000 resources from ministries, Statistics Poland (GUS), voivodeships and cities.',country:'PL',languages:['pl','en'],
 operations:{
  search:{means:'Datasets matching words (Polish).',params:{query:{type:'string',means:'Words, in Polish.',example:'ludność'},count:{type:'integer',means:'How many (default 20, up to 100).'}},
   returns:{shape:'records',fields:[{name:'id',means:'Dataset id, pass to resources',type:'id'},{name:'title',means:'Title',type:'string'},{name:'institution',means:'Publishing institution id',type:'id'},{name:'modified',means:'Last modified',type:'date'},{name:'license',means:'Licence name',type:'string'}]},
   examples:[{args:{query:'ludność gmin'},finds:'Population of municipalities datasets.'}]},
  resources:{means:'A dataset\'s resources (files), with download links and whether rows can be read.',params:{dataset:{type:'integer',means:'Dataset id.',required:true,example:'1234'}},
   returns:{shape:'records',fields:[{name:'id',means:'Resource id, pass to rows',type:'id'},{name:'title',means:'Title',type:'string'},{name:'format',means:'File format',type:'string'},{name:'url',means:'Download link',type:'url'},{name:'tabular',means:'true when rows can be read',type:'string'}]},
   examples:[{args:{dataset:1234},finds:'Its files.'}]},
  rows:{means:'Rows of a tabular resource.',params:{resource:{type:'integer',means:'Resource id (tabular true).',required:true},count:{type:'integer',means:'How many (default 1,000, up to 10,000).'}},
   returns:{shape:'records',fields:[{name:'(columns)',means:'The resource\'s columns (col1, col2 … with values)',type:'object'}]},
   examples:[{args:{resource:12345,count:100},finds:'The first 100 rows.'}],pitfalls:['Columns are named col1, col2…: read their titles from the resource\'s schema on the site.']},
 },
 check:{operation:'search',args:{query:'ludność',count:3},expect:{minRows:1,fields:['id','title']}},
};
