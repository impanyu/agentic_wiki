import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/stores.ts.

export const openVsxSpec:SourceSpec={
 id:'open_vsx',name:'Open VSX Registry',publisher:'Eclipse Foundation',firstHand:true,homepage:'https://open-vsx.org',docs:'https://open-vsx.org/swagger-ui/index.html',
 terms:{licence:'Registry metadata public; each extension under its own licence',use:'Public API for reading registry metadata; credit Open VSX.',attribution:'Open VSX Registry (Eclipse Foundation)'},access:{auth:'none',notes:'open-vsx.org/api/-/search (sortBy downloadCount|averageRating|timestamp|relevance, size up to 100, offset, category) and /api/{namespace}/{name}.'},
 updates:'Live.',coverage:'About 24,000 extensions for VS Code-compatible editors (VSCodium, Cursor, Windsurf, Gitpod, Theia): downloads from Open VSX, average rating, reviews, categories, licence, repository.',
 operations:{
  extensions:{means:'Extensions ranked by downloads or rating.',params:{query:{type:'string',means:'Search text.'},category:{type:'string',means:'Category.'},by:{type:'string',means:'Order.',values:['downloads','rating','updated','relevance']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'extension',means:'Display name',type:'string'},{name:'id',means:'publisher.name',type:'id'},{name:'publisher',means:'Namespace',type:'string'},{name:'downloads',means:'Downloads from Open VSX',type:'number'},{name:'averageRating',means:'Average rating 1-5',type:'number'},{name:'reviews',means:'Reviews',type:'number'},{name:'verified',means:'Verified publisher',type:'string'},{name:'version',means:'Latest version',type:'string'},{name:'updated',means:'Last published',type:'date'},{name:'url',means:'Page',type:'url'}]},
   examples:[{args:{},finds:'Pyrefly and Claude Code for VS Code lead by downloads.'}],pitfalls:['Counts only Open VSX downloads, not the Microsoft Visual Studio Marketplace.','Ratings rest on few reviews.']},
  extension:{means:'One extension.',params:{id:{type:'string',means:'publisher.name',required:true}},
   returns:{shape:'records',fields:[{name:'extension',means:'Name',type:'string'},{name:'id',means:'Id',type:'id'},{name:'description',means:'Description',type:'string'},{name:'downloads',means:'Downloads',type:'number'},{name:'license',means:'Licence',type:'string'},{name:'categories',means:'Categories',type:'string'},{name:'repository',means:'Source repository',type:'url'},{name:'published',means:'Latest version date',type:'date'}]},
   examples:[{args:{id:'redhat.java'},finds:'About 49 million downloads, EPL-2.0.'}],pitfalls:[]},
 },
 check:{operation:'extensions',args:{count:50},expect:{minRows:50,fields:['extension','downloads']}},
};

export const flathubSpec:SourceSpec={
 id:'flathub',name:'Flathub (Linux app store)',publisher:'Flathub (GNOME Foundation project)',firstHand:true,homepage:'https://flathub.org',docs:'https://flathub.org/api/v2/docs',
 terms:{licence:'Store metadata public; each app under its own licence',use:'Public API; credit Flathub.',attribution:'Flathub'},access:{auth:'none',notes:'flathub.org/api/v2/collection/popular|trending (page, per_page up to 100) and /stats/{appId}.'},
 updates:'Install statistics daily.',coverage:'About 3,400 Linux desktop apps: installs in the last 30 days, trending score, favourites, category, licence, developer, verification; per-app total and daily installs.',
 operations:{
  apps:{means:'Apps ranked by monthly installs or trending score.',params:{collection:{type:'string',means:'Ranking.',values:['popular','trending']},category:{type:'string',means:'Main category.'},query:{type:'string',means:'Name or summary text.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'app',means:'App',type:'string'},{name:'appId',means:'Flatpak id',type:'id'},{name:'summary',means:'Summary',type:'string'},{name:'developer',means:'Developer',type:'string'},{name:'category',means:'Main category',type:'string'},{name:'installsLastMonth',means:'Installs and updates in the last 30 days',type:'number'},{name:'favorites',means:'Favourites',type:'number'},{name:'trending',means:'Trending score',type:'number'},{name:'freeLicense',means:'Free software licence',type:'string'},{name:'license',means:'Licence',type:'string'},{name:'verified',means:'Verified developer',type:'string'},{name:'added',means:'Added to Flathub',type:'date'},{name:'url',means:'Page',type:'url'}]},
   examples:[{args:{},finds:'Sober (Roblox client) and Firefox-class apps lead.'}],pitfalls:['Installs include updates and count Flatpak users only (many distributions ship apps natively).']},
  app_stats:{means:'One app\'s installs per day or month.',params:{appId:{type:'string',means:'App id.',required:true},monthly:{type:'boolean',means:'Monthly.'}},
   returns:{shape:'series',fields:[{name:'date',means:'Day',type:'date'},{name:'month',means:'Month (monthly)',type:'string'},{name:'installs',means:'Installs',type:'number'}]},
   examples:[{args:{appId:'org.mozilla.firefox',monthly:true},finds:'About 200,000 a month.'}],pitfalls:['Only about the last six months of days are returned.']},
 },
 check:{operation:'apps',args:{count:50},expect:{minRows:50,fields:['app','installsLastMonth']}},
};

export const jetbrainsPluginsSpec:SourceSpec={
 id:'jetbrains_plugins',name:'JetBrains Marketplace plugins',publisher:'JetBrains s.r.o.',firstHand:true,homepage:'https://plugins.jetbrains.com',docs:'https://plugins.jetbrains.com/docs/marketplace/api-reference.html',
 terms:{licence:'Marketplace metadata public; each plugin under its own licence',use:'Public API; credit JetBrains Marketplace.',attribution:'JetBrains Marketplace'},access:{auth:'none',notes:'plugins.jetbrains.com/api/searchPlugins (max at most 24 per call, offset, orderBy downloads|rating|update date|publish date, search, tags, products, pricingModels); results stop at 10,000.'},
 updates:'Live.',coverage:'Plugins for IntelliJ-based IDEs: downloads, rating, pricing model, vendor and verification, tags.',
 operations:{
  plugins:{means:'Plugins ranked by downloads, rating or date.',params:{query:{type:'string',means:'Search text.'},tag:{type:'string',means:'Tag.'},product:{type:'string',means:'IDE code.'},pricing:{type:'string',means:'Pricing.',values:['free','paid','freemium']},by:{type:'string',means:'Order.',values:['downloads','rating','updated','published','relevance']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'plugin',means:'Plugin',type:'string'},{name:'pluginId',means:'Numeric id',type:'id'},{name:'xmlId',means:'Plugin id',type:'id'},{name:'vendor',means:'Vendor',type:'string'},{name:'vendorVerified',means:'Verified vendor',type:'string'},{name:'downloads',means:'Downloads',type:'number'},{name:'rating',means:'Rating 0-5',type:'number'},{name:'pricing',means:'FREE, PAID or FREEMIUM',type:'string'},{name:'tags',means:'Tags',type:'string'},{name:'summary',means:'Summary',type:'string'},{name:'url',means:'Page',type:'url'}]},
   examples:[{args:{},finds:'JetBrains AI Assistant (270 million downloads) first.'}],pitfalls:['Bundled JetBrains plugins have inflated download counts from automatic updates.']},
 },
 check:{operation:'plugins',args:{count:48},expect:{minRows:48,fields:['plugin','downloads']}},
};
