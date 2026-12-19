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

// FediDB studied 2026-12-03 (live calls). Implementation: app/raw/providers/social.ts (fedidb).
export const fedidbSpec:SourceSpec={
 id:'fedidb',name:'FediDB (fediverse statistics)',publisher:'FediDB (independent project by the Pixelfed developer)',firstHand:false,copyOf:'Each fediverse server\'s public NodeInfo statistics, crawled by FediDB',homepage:'https://fedidb.org/',docs:'https://api.fedidb.org/v1/software',
 terms:{licence:'No licence or terms published for the API; the figures are servers\' self-reported public NodeInfo statistics.',use:'Public keyless API with a stated rate limit; cite FediDB and keep volumes low.',attribution:'Data from FediDB (fedidb.org)'},
 access:{auth:'none',rateLimit:'100 requests a minute (x-ratelimit-limit header).',notes:'api.fedidb.org/v1/software (one call, about 750 platforms) and /v1/servers?limit=100&cursor=&software=<slug> (ordered by registered users; cursor paging via meta.next_cursor). robots.txt allows all.'},
 updates:'Continuously as servers are re-crawled (daily for large servers).',coverage:'About 750 ActivityPub platforms and the servers FediDB has found (about 8,700 Mastodon servers, 600 Pixelfed, 400 Lemmy, 1,500 PeerTube).',
 operations:{
  software:{means:'Platforms by registered users, monthly active users, servers or posts.',params:{by:{type:'string',means:'Order.',values:['users','monthly_active_users','servers','statuses']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'software',means:'Platform',type:'string'},{name:'monthlyActiveUsers',means:'Monthly active users (summed over servers reporting it)',type:'number'},{name:'users',means:'Registered accounts',type:'number'},{name:'servers',means:'Servers known to FediDB',type:'number'},{name:'statuses',means:'Posts',type:'number'},{name:'licence',means:'Software licence',type:'string'},{name:'latestVersion',means:'Latest release',type:'string'},{name:'released',means:'Latest release date',type:'date'},{name:'website',means:'Project site',type:'url'},{name:'url',means:'FediDB page',type:'url'}]},
   examples:[{args:{count:3},finds:'Mastodon 650,830 monthly active users of 8.76 million accounts on 8,693 servers; Pixelfed 134,597 of 1.28 million.'}],
   pitfalls:['Self-reported NodeInfo figures; some servers hide or inflate counts, and Misskey servers often report no active users.','FediDB does not see every server, so totals are lower bounds.','Bluesky and Threads are not ActivityPub servers here.']},
  servers:{means:'Largest servers by registered users, optionally of one platform or hosting country.',params:{software:{type:'string',means:'Platform slug.'},country:{type:'string',means:'Country as FediDB writes it.'},count:{type:'integer',means:'How many (up to 500 read).'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'server',means:'Server domain',type:'id'},{name:'software',means:'Platform',type:'string'},{name:'version',means:'Software version',type:'string'},{name:'users',means:'Registered accounts',type:'number'},{name:'monthlyActiveUsers',means:'Monthly active users',type:'number'},{name:'statuses',means:'Posts',type:'number'},{name:'openRegistration',means:'Open for sign-ups',type:'string'},{name:'country',means:'Hosting country (FediDB location)',type:'string'},{name:'firstSeen',means:'First seen by FediDB',type:'date'},{name:'url',means:'Server',type:'url'}]},
   examples:[{args:{count:2},finds:'mastodon.social 3.51 million accounts (272,553 monthly active), misskey.io 746,000.'},{args:{software:'mastodon',country:'Germany',count:3},finds:'mstdn.social 275,891 accounts, masto.ai 73,000.'}],
   pitfalls:['Ordered by registered accounts, not activity; country filtering applies to the first 500 servers read.','Location is where the server is hosted, not where its users are.']},
 },
 check:{operation:'software',args:{count:20},expect:{minRows:20,fields:['software','users']}},
};
