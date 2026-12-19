import type {SourceSpec} from '../spec';
// YouTube Data API v3, studied 2026-12-01 (YOUTUBE_API_KEY). Implementation: app/public-data/sources.ts (youtube).
export const youtubeSpec:SourceSpec={
 id:'youtube',name:'YouTube',publisher:'Google LLC (YouTube)',firstHand:true,
 homepage:'https://www.youtube.com',docs:'https://developers.google.com/youtube/v3/docs',
 terms:{licence:'YouTube API Services Terms of Service and Developer Policies',use:'Statistics may be displayed; stored API data must be refreshed or deleted within 30 days (Developer Policies III.E.4); no selling of API data; show YouTube branding and links.',attribution:'YouTube'},
 access:{auth:'key',keyEnv:'YOUTUBE_API_KEY',rateLimit:'10,000 quota units a day: search costs 100 units, statistics 1 unit per call of up to 50 ids.',notes:'Subscriber counts are rounded to 3 significant figures by YouTube.'},
 updates:'Continuously (view counts near real time).',
 coverage:'All public videos, channels and playlists.',
 operations:{
  search:{means:'Find videos, channels or playlists by words.',params:{query:{type:'string',means:'Words.',required:true},type:{type:'string',means:'Kind.',values:['video','channel','playlist']},count:{type:'integer',means:'Results.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Video or channel id',type:'id'},{name:'title',means:'Title',type:'string'},{name:'channel',means:'Channel name',type:'string'}]},examples:[{args:{query:'MrBeast',type:'channel'},finds:'The MrBeast channel id.'}],
   pitfalls:['Search costs 100 units: resolve ids once and keep them.']},
  statistics:{means:'Views, likes, comments of videos; subscribers, views, video counts of channels.',params:{kind:{type:'string',means:'Kind.',values:['videos','channels'],required:true},ids:{type:'list',means:'Up to 50 ids.',required:true}},
   returns:{shape:'records',fields:[{name:'id',means:'Id',type:'id'},{name:'title',means:'Title',type:'string'},{name:'views',means:'Views',unit:'views',type:'number'},{name:'subscribers',means:'Subscribers (channels, rounded by YouTube)',unit:'subscribers',type:'number'}]},
   examples:[{args:{kind:'channels',ids:['UCX6OQ3DkcsbYNE6H8uQQuVA']},finds:'MrBeast channel statistics.'}],
   pitfalls:['Stored statistics must be refreshed within 30 days (terms).','Hidden subscriber counts return null.']},
 },
 check:{operation:'statistics',args:{kind:'channels',ids:['UCX6OQ3DkcsbYNE6H8uQQuVA','UC-lHJZR3Gqxm24_Vd_AJ5Yw']},expect:{minRows:2,fields:['id','title','views']}},
};
