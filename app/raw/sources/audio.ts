import type {SourceSpec} from '../spec';
// Music and radio, studied 2026-12-02 (live calls). Implementation: app/raw/providers/audio.ts.

export const deezerSpec:SourceSpec={
 id:'deezer',name:'Deezer',publisher:'Deezer S.A.',firstHand:true,homepage:'https://www.deezer.com',docs:'https://developers.deezer.com/api',
 terms:{licence:'Deezer API terms (free, attribution, no bulk redistribution)',use:'Facts with attribution.'},access:{auth:'none',rateLimit:'50 requests per 5 seconds.'},
 updates:'Charts daily; fan counts live.',coverage:'Deezer\'s global charts and every artist on Deezer (fans, albums).',
 operations:{
  chart:{means:'Current global chart, optionally of a genre.',params:{of:{type:'string',means:'What.',values:['tracks','albums','artists','podcasts'],required:true},genre:{type:'integer',means:'Genre id (0 all).'},count:{type:'integer',means:'How many (up to 100).'}},
   returns:{shape:'records',fields:[{name:'position',means:'Chart position',type:'number'},{name:'id',means:'Deezer id',type:'id'},{name:'name',means:'Track, album, artist or podcast',type:'string'},{name:'artist',means:'Artist (tracks, albums)',type:'string'},{name:'album',means:'Album (tracks)',type:'string'},{name:'durationSec',means:'Duration',type:'number',unit:'s'},{name:'explicit',means:'Explicit lyrics',type:'string'},{name:'rankScore',means:'Deezer popularity score',type:'number'},{name:'fans',means:'Fans (podcasts)',type:'number'}]},
   examples:[{args:{of:'artists'},finds:'Deezer\'s global top artists.'}]},
  artists:{means:'Artists by name with fan and album counts.',params:{query:{type:'string',means:'Artist name.',required:true,example:'daft punk'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Deezer id',type:'id'},{name:'name',means:'Artist',type:'string'},{name:'fans',means:'Deezer fans (followers)',type:'number'},{name:'albums',means:'Albums on Deezer',type:'number'},{name:'link',means:'Page',type:'url'}]},
   examples:[{args:{query:'daft punk'},finds:'Daft Punk: 5.2M fans.'}],pitfalls:['Deezer is strongest in France and Brazil: fan counts are not global popularity.']},
 },
 check:{operation:'chart',args:{of:'artists',count:5},expect:{minRows:5,fields:['name','position']}},
};
export const radioBrowserSpec:SourceSpec={
 id:'radio_browser',name:'Radio Browser',publisher:'radio-browser.info (community directory)',firstHand:true,homepage:'https://www.radio-browser.info',docs:'https://api.radio-browser.info',
 terms:{licence:'Public domain (data)',use:'Free reuse.'},access:{auth:'none',rateLimit:'Not stated; use a mirror server.'},
 updates:'Live.',coverage:'50,000+ internet radio stations in 200+ countries.',
 operations:{
  stations:{means:'Working stations ranked by votes, clicks or click trend.',params:{order:{type:'string',means:'Order.',values:['votes','clickcount','clicktrend'],required:true},country:{type:'string',means:'ISO2.',example:'DE'},language:{type:'string',means:'Language name.'},tag:{type:'string',means:'Genre tag.',example:'jazz'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Station uuid',type:'id'},{name:'name',means:'Station',type:'string'},{name:'country',means:'ISO2',type:'string'},{name:'language',means:'Languages',type:'string'},{name:'tags',means:'Tags',type:'string'},{name:'votes',means:'Votes (all time)',type:'number'},{name:'clicks',means:'Listener clicks in the last 24 h',type:'number'},{name:'clickTrend',means:'Change in clicks',type:'number'},{name:'codec',means:'Codec',type:'string'},{name:'bitrate',means:'Bitrate',type:'number',unit:'kbit/s'},{name:'homepage',means:'Homepage',type:'url'}]},
   examples:[{args:{order:'clickcount',country:'DE'},finds:'The most listened German stations today.'}],pitfalls:['Votes are easy to inflate (a station with 832,974 votes had 833 clicks): rank by clicks.']},
 },
 check:{operation:'stations',args:{order:'clickcount',count:5},expect:{minRows:5,fields:['name','clicks']}},
};
