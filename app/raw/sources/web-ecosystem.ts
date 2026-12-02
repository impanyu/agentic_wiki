import type {SourceSpec} from '../spec';
// Software ecosystems and listening, studied 2026-12-02 (live calls). Implementation: app/raw/providers/web-ecosystem.ts.

export const wordpressSpec:SourceSpec={
 id:'wordpress',name:'WordPress.org plugin directory',publisher:'WordPress.org',firstHand:true,homepage:'https://wordpress.org/plugins/',docs:'https://codex.wordpress.org/WordPress.org_API',
 terms:{licence:'Open API (directory metadata; plugins are GPL)',use:'Facts with attribution.'},access:{auth:'none'},
 updates:'Live; active installs are rounded bands refreshed weekly.',coverage:'60,000+ plugins and 13,000+ themes in the official directory (not commercial plugins sold elsewhere).',
 operations:{
  plugins:{means:'Plugins (or themes) by popularity, words or tag.',params:{search:{type:'string',means:'Words.'},tag:{type:'string',means:'Tag.',example:'seo'},of:{type:'string',means:'Plugins or themes.',values:['plugins','themes']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'name',means:'Name',type:'string'},{name:'slug',means:'Directory id',type:'id'},{name:'activeInstalls',means:'Active installs (rounded band: 10,000,000 means 10M+)',type:'number'},{name:'downloads',means:'All-time downloads',type:'number'},{name:'ratingPct',means:'Rating (0–100)',type:'number'},{name:'ratings',means:'Number of ratings',type:'number'},{name:'version',means:'Current version',type:'string'},{name:'author',means:'Author',type:'string'},{name:'added',means:'Added to the directory',type:'date'},{name:'updated',means:'Last updated',type:'date'},{name:'requiresWp',means:'Minimum WordPress version',type:'string'}]},
   examples:[{args:{tag:'seo'},finds:'Yoast SEO first (10M+ installs).'}],pitfalls:['Active installs are floored bands (10M+, 9M+ … 1M+, 900k+…): ties are common at the top; break them with downloads.']},
 },
 check:{operation:'plugins',args:{count:5},expect:{minRows:5,fields:['name','activeInstalls']}},
};
export const amoSpec:SourceSpec={
 id:'amo',name:'Firefox Add-ons (AMO)',publisher:'Mozilla',firstHand:true,homepage:'https://addons.mozilla.org',docs:'https://mozilla.github.io/addons-server/topics/api/addons.html',
 terms:{licence:'Open API (Mozilla terms)',use:'Facts with attribution.'},access:{auth:'none'},
 updates:'Daily users daily; listings live.',coverage:'120,000+ Firefox extensions and themes.',
 operations:{
  addons:{means:'Add-ons ranked by daily users, rating, downloads, update or creation.',params:{sort:{type:'string',means:'Order.',values:['users','rating','downloads','updated','created'],required:true},query:{type:'string',means:'Words.'},category:{type:'string',means:'Category slug.',example:'privacy-security'},type:{type:'string',means:'Type.',values:['extension','statictheme']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'name',means:'Name',type:'string'},{name:'slug',means:'AMO id',type:'id'},{name:'dailyUsers',means:'Average daily users',type:'number'},{name:'weeklyDownloads',means:'Downloads last week',type:'number'},{name:'rating',means:'Average rating (1–5)',type:'number'},{name:'ratings',means:'Number of ratings',type:'number'},{name:'categories',means:'Categories',type:'string'},{name:'authors',means:'Authors',type:'string'},{name:'created',means:'Created',type:'date'},{name:'updated',means:'Last updated',type:'date'},{name:'recommended',means:'Mozilla-recommended',type:'string'},{name:'url',means:'Page',type:'url'}]},
   examples:[{args:{sort:'users'},finds:'uBlock Origin first (11.6M daily users).'}]},
 },
 check:{operation:'addons',args:{sort:'users',count:5},expect:{minRows:5,fields:['name','dailyUsers']}},
};
export const homebrewSpec:SourceSpec={
 id:'homebrew',name:'Homebrew analytics',publisher:'Homebrew project',firstHand:true,homepage:'https://formulae.brew.sh/analytics/',docs:'https://formulae.brew.sh/docs/api/',
 terms:{licence:'Public analytics (BSD-2 project)',use:'Facts with attribution.'},access:{auth:'none'},
 updates:'Daily.',coverage:'Every Homebrew formula (22,000+) and cask (14,000+) with installs reported by users who did not opt out.',
 operations:{
  installs:{means:'Formulae or casks ranked by installs in a period.',params:{of:{type:'string',means:'What.',values:['formula','formula-on-request','cask'],required:true},period:{type:'string',means:'Period.',values:['30d','90d','365d']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'name',means:'Formula or cask',type:'id'},{name:'installs',means:'Installs in the period',type:'number'},{name:'sharePct',means:'Share of all installs',type:'number',unit:'%'},{name:'period',means:'Period',type:'string'}]},
   examples:[{args:{of:'cask'},finds:'The most installed Mac apps through Homebrew this month.'}],pitfalls:['"formula" counts dependencies pulled in automatically (ca-certificates, openssl); use formula-on-request for what people choose.','Only users who keep analytics on are counted.']},
 },
 check:{operation:'installs',args:{of:'formula-on-request',count:5},expect:{minRows:5,fields:['name','installs']}},
};
export const dockerhubSpec:SourceSpec={
 id:'dockerhub',name:'Docker Hub',publisher:'Docker, Inc.',firstHand:true,homepage:'https://hub.docker.com',docs:'https://docs.docker.com/docker-hub/api/latest/',
 terms:{licence:'Docker Hub terms (public metadata)',use:'Facts with attribution.'},access:{auth:'none',rateLimit:'Anonymous requests are rate-limited per IP.'},
 updates:'Live.',coverage:'Millions of public repositories; 180 official images.',
 operations:{
  repositories:{means:'A namespace\'s repositories ranked by pulls (official images by default).',params:{namespace:{type:'string',means:'Namespace (default library).',example:'bitnami'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'name',means:'namespace/repository',type:'id'},{name:'pulls',means:'All-time pulls',type:'number'},{name:'stars',means:'Stars',type:'number'},{name:'official',means:'Docker official image',type:'string'},{name:'description',means:'Description',type:'string'},{name:'updated',means:'Last pushed',type:'date'}]},
   examples:[{args:{},finds:'nginx (13.7B pulls), memcached…'}],pitfalls:['Pulls include automated CI pulls; they measure use by machines, not people.']},
  search:{means:'Repositories matching words.',params:{query:{type:'string',means:'Words.',required:true,example:'postgres'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'name',means:'namespace/repository',type:'id'},{name:'pulls',means:'All-time pulls',type:'number'},{name:'stars',means:'Stars',type:'number'},{name:'official',means:'Official image',type:'string'},{name:'description',means:'Description',type:'string'},{name:'updated',means:'Last pushed',type:'date'}]},
   examples:[{args:{query:'postgres'},finds:'library/postgres first.'}]},
 },
 check:{operation:'repositories',args:{count:5},expect:{minRows:5,fields:['name','pulls']}},
};
export const listenbrainzSpec:SourceSpec={
 id:'listenbrainz',name:'ListenBrainz',publisher:'MetaBrainz Foundation',firstHand:true,homepage:'https://listenbrainz.org',docs:'https://listenbrainz.readthedocs.io/en/latest/users/api/statistics.html',
 terms:{licence:'CC0 (statistics)',use:'Free reuse.'},access:{auth:'none'},
 updates:'Statistics recomputed daily.',coverage:'Listens scrobbled by ListenBrainz users (~1.8M artists).',
 operations:{
  top:{means:'Site-wide top artists, recordings or release groups for a period.',params:{of:{type:'string',means:'What.',values:['artists','recordings','release-groups'],required:true},range:{type:'string',means:'Period.',values:['week','month','quarter','year','all_time','this_week','this_month','this_year'],required:true},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'artist',means:'Artist',type:'string'},{name:'title',means:'Recording or release group',type:'string'},{name:'release',means:'Release (recordings)',type:'string'},{name:'listens',means:'Listens in the period',type:'number'},{name:'artistMbid',means:'MusicBrainz artist id',type:'id'},{name:'mbid',means:'MusicBrainz recording or release-group id',type:'id'}]},
   examples:[{args:{of:'artists',range:'year'},finds:'Linkin Park and Kendrick Lamar lead last year.'}],pitfalls:['A small, engaged user base: organised fan scrobbling (K-pop) weighs heavily; not general popularity.','Release groups may appear once per cover release; duplicates are dropped.']},
 },
 check:{operation:'top',args:{of:'artists',range:'month',count:5},expect:{minRows:5,fields:['artist','listens']}},
};
