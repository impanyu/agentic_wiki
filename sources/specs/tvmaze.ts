import type {SourceSpec} from '../spec';
// TVmaze, studied 2026-12-01 (api.tvmaze.com; live calls). Implementation: app/raw/providers/tvmaze.ts.
export const tvmazeSpec:SourceSpec={
 id:'tvmaze',name:'TVmaze',publisher:'TVmaze (community-maintained TV guide)',firstHand:true,
 homepage:'https://www.tvmaze.com',docs:'https://www.tvmaze.com/api',
 terms:{licence:'CC BY-SA 4.0',use:'Any use with attribution and a link to TVmaze, share alike.',attribution:'TVmaze (tvmaze.com)'},
 access:{auth:'none',rateLimit:'At least 20 calls per 10 seconds per address (HTTP 429 beyond).',notes:'No filtered listing: /shows?page=N walks every show by id (250 a page); filters are applied here.'},
 updates:'Continuously (community edits; schedules daily).',
 coverage:'~90,000 shows from about 100 countries, with networks, web channels and external ids (IMDb, TheTVDB).',
 operations:{
  shows:{means:'Shows of a country, language, type or minimum rating, most followed first (weight).',
   params:{country:{type:'string',means:'Network country ISO2.',example:'GB'},language:{type:'string',means:'Language.',example:'English'},type:{type:'string',means:'Show type.',example:'Scripted'},
    minRating:{type:'integer',means:'Minimum rating.'},pages:{type:'integer',means:'Index pages to read (250 each).'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'tvmaze',means:'TVmaze show id',type:'id'},{name:'name',means:'Name',type:'string'},{name:'type',means:'Scripted, Animation, Reality…',type:'string'},
    {name:'premiered',means:'First air date',type:'date'},{name:'ended',means:'Last air date',type:'date'},{name:'rating',means:'TVmaze user rating',unit:'points (0–10)',type:'number'},
    {name:'weight',means:'TVmaze popularity weight (followers and traffic)',unit:'0–100',type:'number'},{name:'network',means:'Network or web channel',type:'string'},{name:'country',means:'Country ISO2',type:'id'},{name:'imdb',means:'IMDb id',type:'id'}]},
   examples:[{args:{country:'GB',count:200},finds:'The 200 most followed British shows.'}],
   pitfalls:['Reading all pages takes ~370 calls (cached a day).','Web-only shows have no network country: they carry the web channel\'s country if any.']},
  lookup:{means:'Shows by IMDb id or name.',params:{imdb:{type:'list',means:'IMDb ids.'},names:{type:'list',means:'Show names (best match).'}},
   returns:{shape:'records',fields:[{name:'tvmaze',means:'TVmaze id',type:'id'},{name:'name',means:'Name',type:'string'},{name:'imdb',means:'IMDb id',type:'id'}]},
   examples:[{args:{imdb:['tt0944947']},finds:'Game of Thrones on TVmaze.'}]},
 },
 check:{operation:'lookup',args:{imdb:['tt0944947','tt0306414']},expect:{minRows:2,fields:['tvmaze','name','premiered','network']}},
};
