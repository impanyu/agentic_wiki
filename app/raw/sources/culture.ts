import type {SourceSpec} from '../spec';
// Europeana, studied 2026-12-01 (live calls). Implementation: app/raw/providers/culture.ts.
export const europeanaSpec:SourceSpec={
 id:'europeana',name:'Europeana',publisher:'Europeana Foundation (aggregating ~4,000 European cultural heritage institutions)',firstHand:false,copyOf:'Aggregates metadata from museums, libraries and archives (each object names its institution, the original).',
 homepage:'https://www.europeana.eu',docs:'https://europeana.atlassian.net/wiki/spaces/EF/pages/2385739812/Search+API+Documentation',
 terms:{licence:'Metadata CC0; media under each object\'s rights statement',use:'Metadata any use; media per rights.',attribution:'Europeana and the providing institution'},access:{auth:'key',keyEnv:'EUROPEANA_API_KEY',rateLimit:'Demo key api2demo is shared and throttled; a personal key (free) allows ~10,000 calls a day.'},
 updates:'Continuously as institutions publish.',coverage:'37 M objects from 40 countries.',
 operations:{
  search:{means:'Objects matching words.',params:{query:{type:'string',means:'Words.',required:true},type:{type:'string',means:'Type.',values:['IMAGE','TEXT','SOUND','VIDEO','3D']},country:{type:'string',means:'Country.'},provider:{type:'string',means:'Institution.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'title',means:'Title',type:'string'},{name:'creator',means:'Creator',type:'string'},{name:'provider',means:'Institution',type:'string'},{name:'url',means:'Object page',type:'url'}]},examples:[{args:{query:'Vermeer',type:'IMAGE'},finds:'Vermeer images.'}]},
  counts:{means:'Object counts by institution, country, type, year, rights or language.',params:{by:{type:'string',means:'Grouping.',values:['DATA_PROVIDER','PROVIDER','COUNTRY','TYPE','YEAR','RIGHTS','LANGUAGE'],required:true},query:{type:'string',means:'Words.'},type:{type:'string',means:'Type.'},country:{type:'string',means:'Country.'},count:{type:'integer',means:'Groups.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'objects',means:'Objects in Europeana',unit:'objects',type:'number'}]},examples:[{args:{by:'DATA_PROVIDER'},finds:'Institutions with the most digitised objects.'}],pitfalls:['Counts measure what is digitised and shared with Europeana, not collection size.']},
 },
 check:{operation:'counts',args:{by:'COUNTRY',count:10},expect:{minRows:10,fields:['rank','objects']}},
};
