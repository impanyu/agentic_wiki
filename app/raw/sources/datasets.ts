import type {SourceSpec} from '../spec';
// Dataset repositories, studied 2026-12-02 (live calls). Implementation: app/raw/providers/datasets.ts. They hold other
// people's data: a dataset found here is a copy or a derived set unless its publisher is the original producer — record
// the dataset's own publisher and licence, and prefer the producer's own source when it is studied.
const per={licence:'Per dataset (each record states it: CC0, CC BY, others; some restricted)',use:'Reuse per each dataset\'s licence, citing its DOI.'};
const tableFields=[{name:'(columns)',means:'The file\'s own columns (numbers parsed)',type:'object' as const}];

export const dataciteSpec:SourceSpec={
 id:'datacite',name:'DataCite (datasets with DOIs)',publisher:'DataCite (metadata registered by each repository)',firstHand:false,copyOf:'The metadata of datasets registered by their repositories (Zenodo, Figshare, Dryad, Dataverse, ICPSR, Mendeley Data, PANGAEA, agencies)',
 homepage:'https://datacite.org',docs:'https://support.datacite.org/docs/api-queries',terms:{licence:'Metadata CC0',use:'Free reuse of the metadata; the data follow each dataset\'s licence.'},
 access:{auth:'none',rateLimit:'Not stated; one call a second.',notes:'A finder: read the data from the repository the DOI points to (zenodo, dataverse, or the publisher\'s site).'},
 updates:'Continuous (as repositories register DOIs).',coverage:'20M+ datasets with DOIs in every field: science, economics, industry, health, environment, transport.',
 operations:{
  search:{means:'Datasets matching words, optionally by publisher and year.',
   params:{query:{type:'string',means:'Words (Elasticsearch syntax allowed).',required:true,example:'electric vehicle registrations'},publisher:{type:'string',means:'Publisher or repository name.',example:'Zenodo'},fromYear:{type:'integer',means:'Published in or after this year.'},sort:{type:'string',means:'Order.',values:['relevance','-published']},count:{type:'integer',means:'How many (default 25, up to 100).'}},
   returns:{shape:'records',fields:[{name:'doi',means:'DOI',type:'id'},{name:'title',means:'Title',type:'string'},{name:'publisher',means:'Publisher / repository',type:'string'},{name:'year',means:'Publication year',type:'number'},{name:'creators',means:'Up to 5 creators',type:'string'},{name:'subjects',means:'Subjects',type:'string'},{name:'licence',means:'Licence id',type:'string'},{name:'url',means:'Landing page',type:'url'},{name:'repository',means:'DataCite client id (e.g. cern.zenodo)',type:'id'},{name:'description',means:'First 400 characters of the description',type:'string'}]},
   examples:[{args:{query:'"passenger car registrations"',fromYear:2020},finds:'Datasets of car registrations, e.g. the JRC\'s EU registrations data.'}],pitfalls:['Many records are versions of one dataset: prefer the latest.','Theses, student projects and model outputs are mixed in: read the publisher and description before using a number.']},
 },
 check:{operation:'search',args:{query:'population',count:3},expect:{minRows:1,fields:['doi','title']}},
};
export const zenodoSpec:SourceSpec={
 id:'zenodo',name:'Zenodo',publisher:'CERN (repository); each record is published by its uploader',firstHand:false,copyOf:'Each record\'s uploader (research groups, companies, agencies); often a copy of data published elsewhere',
 homepage:'https://zenodo.org',docs:'https://developers.zenodo.org',terms:per,
 access:{auth:'none',rateLimit:'60 requests a minute, 2,000 an hour for anonymous calls.'},
 updates:'Continuous; records are versioned.',coverage:'3M+ records; datasets in every field, with their files.',
 operations:{
  search:{means:'Datasets matching words.',params:{query:{type:'string',means:'Words (Elasticsearch syntax).',required:true,example:'electric vehicle charging'},count:{type:'integer',means:'How many (default 20, up to 100).'},sort:{type:'string',means:'Order.',values:['bestmatch','mostrecent','mostviewed']}},
   returns:{shape:'records',fields:[{name:'id',means:'Record id (pass to files, table)',type:'id'},{name:'doi',means:'DOI',type:'id'},{name:'title',means:'Title',type:'string'},{name:'published',means:'Publication date',type:'date'},{name:'creators',means:'Creators',type:'string'},{name:'licence',means:'Licence id',type:'string'},{name:'keywords',means:'Keywords',type:'string'},{name:'files',means:'Number of files',type:'number'},{name:'description',means:'Description (first 400 characters)',type:'string'}]},
   examples:[{args:{query:'electric vehicle charging'},finds:'EV charging datasets with CSV/Excel files.'}]},
  files:{means:'A record\'s files.',params:{record:{type:'integer',means:'Record id.',required:true,example:'5768042'}},
   returns:{shape:'records',fields:[{name:'name',means:'File name (pass to table)',type:'string'},{name:'bytes',means:'Size',type:'number',unit:'bytes'},{name:'url',means:'Download address',type:'url'}]},examples:[{args:{record:5768042},finds:'Its CSV files.'}]},
  table:{means:'Rows of a CSV, TSV, JSON, Excel (.xlsx) or zipped file (up to 50 MB).',params:{record:{type:'integer',means:'Record id.',required:true},file:{type:'string',means:'File name.',required:true,example:'WorldBank_data_Combined_PPPConversion_Ag_Ind_GDP.csv'},sheet:{type:'string',means:'Excel sheet name.'}},
   returns:{shape:'records',fields:tableFields},examples:[{args:{record:5768042,file:'WorldBank_data_Combined_PPPConversion_Ag_Ind_GDP.csv'},finds:'264 countries with GDP and PPP figures.'}],pitfalls:['Old .xls files are not read.']},
 },
 check:{operation:'search',args:{query:'population',count:3},expect:{minRows:1,fields:['id','title']}},
};
export const dataverseSpec:SourceSpec={
 id:'dataverse',name:'Harvard Dataverse',publisher:'Harvard University (repository); each dataset by its depositor',firstHand:false,copyOf:'Each dataset\'s depositor (researchers, journals, NGOs, agencies)',
 homepage:'https://dataverse.harvard.edu',docs:'https://guides.dataverse.org/en/latest/api/',terms:per,
 access:{auth:'none',rateLimit:'Not stated.',notes:'Restricted files need the depositor\'s permission (HTTP 403).'},
 updates:'Continuous; datasets are versioned.',coverage:'200,000+ datasets: social science, economics, politics, health, with tabular files.',
 operations:{
  search:{means:'Datasets matching words.',params:{query:{type:'string',means:'Words.',required:true,example:'electric vehicle'},count:{type:'integer',means:'How many (default 20, up to 100).'}},
   returns:{shape:'records',fields:[{name:'doi',means:'DOI (pass to files)',type:'id'},{name:'title',means:'Title',type:'string'},{name:'publisher',means:'The dataverse (collection) holding it',type:'string'},{name:'published',means:'Publication date',type:'date'},{name:'files',means:'Number of files',type:'number'},{name:'subjects',means:'Subjects',type:'string'},{name:'description',means:'Description',type:'string'}]},
   examples:[{args:{query:'election results county'},finds:'County election returns datasets.'}]},
  files:{means:'A dataset\'s files.',params:{doi:{type:'string',means:'Dataset DOI.',required:true,example:'10.7910/DVN/ZXB6BA'}},
   returns:{shape:'records',fields:[{name:'id',means:'File id (pass to table)',type:'id'},{name:'name',means:'File name',type:'string'},{name:'bytes',means:'Size',type:'number',unit:'bytes'},{name:'tabular',means:'true when ingested as a table',type:'string'},{name:'format',means:'Original format',type:'string'}]},
   examples:[{args:{doi:'10.7910/DVN/ZXB6BA'},finds:'Its 18 files.'}]},
  table:{means:'Rows of a tabular file (up to 50 MB), in its original format.',params:{file:{type:'integer',means:'File id.',required:true,example:'2731638'},sheet:{type:'string',means:'Excel sheet name.'}},
   returns:{shape:'records',fields:tableFields},examples:[{args:{file:2731638},finds:'The rows of a tabular file.'}],pitfalls:['Files ingested from Stata/SPSS come back in that original format, which is not read: pick CSV/Excel files.']},
 },
 check:{operation:'search',args:{query:'population',count:3},expect:{minRows:1,fields:['doi','title']}},
};
