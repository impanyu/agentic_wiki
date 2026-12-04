import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/social.ts.

export const blueskySpec:SourceSpec={
 id:'bluesky',name:'Bluesky',publisher:'Bluesky Social PBC',firstHand:true,homepage:'https://bsky.app',docs:'https://docs.bsky.app/docs/advanced-guides/api-directory',
 terms:{licence:'Public profile data under the Bluesky developer guidelines',use:'Public API open to any client; respect rate limits and users\' content; credit Bluesky.',attribution:'Bluesky'},access:{auth:'none',rateLimit:'Public AppView rate limits; 429 means back off.',notes:'public.api.bsky.app/xrpc app.bsky.actor.getProfiles (25 per call) and searchActors (100 per page); cached 6 hours.'},
 updates:'Live.',coverage:'Every public Bluesky account: followers, following, posts, join date, verification (blue check or trusted verifier) and bot labels.',
 operations:{
  profiles:{means:'Named accounts, most followed first.',params:{handles:{type:'string',means:'Handles or DIDs, comma separated.',required:true}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'account',means:'Display name',type:'string'},{name:'handle',means:'Handle',type:'id'},{name:'followers',means:'Followers',type:'number'},{name:'following',means:'Following',type:'number'},{name:'posts',means:'Posts',type:'number'},{name:'joined',means:'Joined',type:'date'},{name:'verified',means:'yes, verifier or no',type:'string'},{name:'bot',means:'Labelled bot',type:'string'},{name:'description',means:'Bio (200 characters)',type:'string'},{name:'did',means:'DID',type:'id'},{name:'url',means:'Profile',type:'url'}]},
   examples:[{args:{handles:'bsky.app,nytimes.com'},finds:'bsky.app about 36 million followers; The New York Times about 1.4 million.'}],pitfalls:['Handles change; the DID is the stable id.']},
  search:{means:'Accounts matching text by followers.',params:{query:{type:'string',means:'Text.',required:true},verifiedOnly:{type:'boolean',means:'Only verified.'},noBots:{type:'boolean',means:'No bots or mirrors.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'account',means:'Name',type:'string'},{name:'handle',means:'Handle',type:'id'},{name:'followers',means:'Followers',type:'number'},{name:'url',means:'Profile',type:'url'}]},
   examples:[{args:{query:'astronomy',noBots:true},finds:'Phil Plait leads.'}],pitfalls:['Ranks only the top 300 search hits, so a big account whose name or bio lacks the words can be missed; use profiles for known handles.']},
 },
 check:{operation:'profiles',args:{handles:'bsky.app,nytimes.com,nasa.gov'},expect:{minRows:2,fields:['handle','followers']}},
};
