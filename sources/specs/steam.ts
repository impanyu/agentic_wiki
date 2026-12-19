import type {SourceSpec} from '../spec';
// Steam, studied 2026-12-01 (store.steampowered.com, api.steampowered.com charts, steamspy.com). Implementation: app/public-data/sources.ts (steam).
export const steamSpec:SourceSpec={
 id:'steam',name:'Steam',publisher:'Valve Corporation (store, charts, players); SteamSpy (owner and review estimates)',firstHand:true,
 homepage:'https://store.steampowered.com',docs:'https://partner.steamgames.com/doc/webapi_overview',
 terms:{licence:'Steam Web API Terms of Use (Valve); SteamSpy data free with attribution',use:'Display with attribution to Valve/Steam; do not imply endorsement. SteamSpy numbers are third-party estimates.',attribution:'Valve / Steam; SteamSpy'},
 access:{auth:'none',rateLimit:'Store about 200 calls per 5 minutes; SteamSpy 1 call a second (top lists 1 a minute).',notes:'Most played = Valve\'s own daily peak concurrent players; owners come only as SteamSpy ranges (estimates).'},
 updates:'Charts daily; store data continuously.',
 coverage:'Every Steam app (~200,000) and Valve\'s charts.',
 operations:{
  most_played:{means:'Valve\'s most played chart: yesterday\'s peak concurrent players.',params:{count:{type:'integer',means:'Entries (up to 100).'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'appid',means:'Steam appid',type:'id'},{name:'name',means:'Game',type:'string'},{name:'peakPlayers',means:'Peak concurrent players yesterday',unit:'players',type:'number'}]},
   examples:[{args:{count:100},finds:'The 100 most played Steam games.'}],pitfalls:['A daily snapshot: store the date.']},
  store_charts:{means:'Store lists: top sellers, new releases, specials, coming soon.',params:{list:{type:'string',means:'Which list.',values:['top_sellers','new_releases','specials','coming_soon'],required:true},country:{type:'string',means:'Store country.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Position',type:'number'},{name:'appid',means:'Appid',type:'id'},{name:'name',means:'Name',type:'string'},{name:'price',means:'Price in the store currency',type:'number'}]},examples:[{args:{list:'top_sellers'},finds:'Current top sellers.'}],
   pitfalls:['Top sellers rank by revenue in a short window, not units.']},
  app:{means:'One app: details, Metacritic, recommendations, current players, SteamSpy estimates.',params:{appid:{type:'integer',means:'Steam appid.',required:true}},
   returns:{shape:'record',fields:[{name:'name',means:'Name',type:'string'},{name:'metacritic',means:'Metacritic score',unit:'points (0–100)',type:'number'},{name:'recommendations',means:'Steam recommendations count',type:'number'},{name:'currentPlayers',means:'Players now',type:'number'}]},
   examples:[{args:{appid:730},finds:'Counter-Strike 2.'}]},
  steamspy_top:{means:'SteamSpy top 100 by recent play, all-time play or owners.',params:{list:{type:'string',means:'Which list.',values:['top100in2weeks','top100forever','top100owned'],required:true}},
   returns:{shape:'records',fields:[{name:'appid',means:'Appid',type:'id'},{name:'name',means:'Name',type:'string'},{name:'owners',means:'Owner range estimate ("20,000,000 .. 50,000,000")',type:'string'},{name:'positive',means:'Positive reviews',type:'number'},{name:'negative',means:'Negative reviews',type:'number'}]},
   examples:[{args:{list:'top100owned'},finds:'Most owned games (estimated ranges).'}],pitfalls:['Owners are wide ranges, not counts: never store the midpoint as a fact.']},
 },
 check:{operation:'most_played',args:{count:20},expect:{minRows:20,fields:['rank','appid','name','peakPlayers']}},
};
