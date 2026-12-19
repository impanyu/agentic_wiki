import type {SourceSpec} from '../spec';
// Catalogues for rankings, studied 2026-12-02 (live calls). Implementation: app/raw/providers/catalogs.ts.

export const unhcrSpec:SourceSpec={
 id:'unhcr',name:'UNHCR Refugee Data Finder',publisher:'UN Refugee Agency (UNHCR)',firstHand:true,homepage:'https://www.unhcr.org/refugee-statistics',docs:'https://api.unhcr.org/docs/refugee-statistics.html',
 terms:{licence:'CC BY 4.0',use:'Free reuse with attribution.',attribution:'UNHCR Refugee Data Finder'},access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Yearly (mid-year figures in November).',coverage:'Every country of origin and asylum, 1951 onwards.',
 operations:{
  population:{means:'Displaced populations for a year by country of origin or of asylum.',params:{year:{type:'integer',means:'Year.',required:true,example:'2024'},by:{type:'string',means:'Country of origin or of asylum.',values:['origin','asylum'],required:true},country:{type:'string',means:'Only this country (ISO3).',example:'SYR'}},
   returns:{shape:'records',fields:[{name:'year',means:'Year',type:'number'},{name:'country',means:'Country',type:'string'},{name:'iso3',means:'ISO3',type:'id'},{name:'refugees',means:'Refugees under UNHCR\'s mandate',type:'number',unit:'people'},{name:'asylumSeekers',means:'Asylum-seekers',type:'number',unit:'people'},{name:'returnedRefugees',means:'Refugees returned in the year',type:'number',unit:'people'},{name:'idps',means:'Internally displaced (UNHCR-protected)',type:'number',unit:'people'},{name:'returnedIdps',means:'IDPs returned',type:'number',unit:'people'},{name:'stateless',means:'Stateless',type:'number',unit:'people'},{name:'othersOfConcern',means:'Others of concern',type:'number',unit:'people'},{name:'otherInNeed',means:'Other people in need of international protection',type:'number',unit:'people'},{name:'hostCommunity',means:'Host community members assisted',type:'number',unit:'people'}]},
   examples:[{args:{year:2024,by:'asylum'},finds:'Refugees hosted by each country in 2024.'}],pitfalls:['Palestine refugees under UNRWA are not in "refugees".']},
 },
 check:{operation:'population',args:{year:2023,by:'origin',country:'SYR'},expect:{minRows:1,fields:['refugees']}},
};
export const anilistSpec:SourceSpec={
 id:'anilist',name:'AniList',publisher:'AniList (user-built database)',firstHand:true,homepage:'https://anilist.co',docs:'https://docs.anilist.co',
 terms:{licence:'AniList API terms: free non-commercial use; commercial use needs permission',use:'Reuse with attribution.'},access:{auth:'none',rateLimit:'90 requests a minute (30 while degraded).'},
 updates:'Live (user scores and popularity change daily).',coverage:'500,000+ anime and manga titles with community scores and popularity.',
 operations:{
  media:{means:'Anime or manga ranked by score, popularity, trending or favourites, with optional year, season, genre, search.',
   params:{type:{type:'string',means:'Anime or manga.',values:['ANIME','MANGA'],required:true},sort:{type:'string',means:'Order.',values:['SCORE_DESC','POPULARITY_DESC','TRENDING_DESC','FAVOURITES_DESC','START_DATE_DESC'],required:true},year:{type:'integer',means:'Season year or start year.'},season:{type:'string',means:'Anime season.',values:['WINTER','SPRING','SUMMER','FALL']},genre:{type:'string',means:'Genre.',example:'Action'},search:{type:'string',means:'Title words.'},count:{type:'integer',means:'How many (default 50, up to 500).'}},
   returns:{shape:'records',fields:[{name:'id',means:'AniList id',type:'id'},{name:'malId',means:'MyAnimeList id',type:'id'},{name:'title',means:'English title (else romaji)',type:'string'},{name:'romaji',means:'Romaji title',type:'string'},{name:'native',means:'Native title',type:'string'},{name:'format',means:'TV, MOVIE, OVA, MANGA, ONE_SHOT…',type:'string'},{name:'status',means:'FINISHED, RELEASING…',type:'string'},{name:'episodes',means:'Episodes',type:'number'},{name:'chapters',means:'Chapters',type:'number'},{name:'year',means:'Year',type:'number'},{name:'season',means:'Season',type:'string'},{name:'averageScore',means:'Weighted average user score',type:'number',unit:'/100'},{name:'meanScore',means:'Mean user score',type:'number',unit:'/100'},{name:'popularity',means:'Users with it on their list',type:'number'},{name:'favourites',means:'Users who favourited it',type:'number'},{name:'genres',means:'Genres',type:'string'},{name:'country',means:'Country of origin (JP, KR, CN)',type:'string'},{name:'studio',means:'Main studio',type:'string'}]},
   examples:[{args:{type:'ANIME',sort:'SCORE_DESC',count:100},finds:'The 100 highest-scored anime.'}],pitfalls:['Score ranking favours titles with few, devoted users: pair it with popularity.']},
 },
 check:{operation:'media',args:{type:'ANIME',sort:'POPULARITY_DESC',count:3},expect:{minRows:3,fields:['title','popularity']}},
};
export const hygStarsSpec:SourceSpec={
 id:'hyg_stars',name:'HYG star database',publisher:'David Nash (astronexus), compiled from ESA Hipparcos, the Yale Bright Star and Gliese catalogues',firstHand:false,copyOf:'ESA Hipparcos, Yale Bright Star and Gliese nearby-star catalogues',homepage:'https://www.astronexus.com/hyg',docs:'https://github.com/astronexus/HYG-Database',
 terms:{licence:'CC BY-SA 4.0',use:'Reuse with attribution and share-alike.'},access:{auth:'none',rateLimit:'One file, read monthly.'},
 updates:'Occasional versions (v4.1).',coverage:'~120,000 stars: all naked-eye stars and many fainter ones.',
 operations:{
  stars:{means:'Stars by constellation, brightness or distance, brightest or nearest first.',params:{constellation:{type:'string',means:'Constellation abbreviation.',example:'Ori'},maxMagnitude:{type:'number',means:'Brightness limit (apparent magnitude).',example:'2'},maxDistancePc:{type:'number',means:'Distance limit (parsecs).',example:'5'},named:{type:'boolean',means:'Only named stars.'},order:{type:'string',means:'Order.',values:['brightest','nearest']},count:{type:'integer',means:'How many (default 200, up to 20000).'}},
   returns:{shape:'records',fields:[{name:'id',means:'HYG id',type:'id'},{name:'name',means:'Proper name',type:'string'},{name:'bayer',means:'Bayer designation',type:'string'},{name:'hip',means:'Hipparcos number',type:'id'},{name:'hd',means:'Henry Draper number',type:'id'},{name:'gliese',means:'Gliese number',type:'id'},{name:'constellation',means:'Constellation',type:'string'},{name:'magnitude',means:'Apparent visual magnitude (lower = brighter)',type:'number'},{name:'absMagnitude',means:'Absolute magnitude',type:'number'},{name:'distancePc',means:'Distance',type:'number',unit:'pc'},{name:'distanceLy',means:'Distance',type:'number',unit:'light-year'},{name:'spectralType',means:'Spectral type',type:'string'},{name:'colorIndex',means:'B-V colour index',type:'number'},{name:'ra',means:'Right ascension',type:'number',unit:'hour'},{name:'dec',means:'Declination',type:'number',unit:'degree'}]},
   examples:[{args:{named:true,count:20},finds:'The 20 brightest named stars (Sirius first).'}],pitfalls:['The Sun is left out; multiple stars may be listed as separate components.']},
 },
 check:{operation:'stars',args:{named:true,count:5},expect:{minRows:5,fields:['name','magnitude']}},
};
export const epochAiSpec:SourceSpec={
 id:'epoch_ai',name:'Epoch AI models database',publisher:'Epoch AI',firstHand:true,homepage:'https://epoch.ai/data/ai-models',docs:'https://epoch.ai/data/ai-models-documentation',
 terms:{licence:'CC BY 4.0',use:'Free reuse with attribution.',attribution:'Epoch AI, "Data on AI Models"'},access:{auth:'none',rateLimit:'CSV files, read daily.'},
 updates:'Continuous.',coverage:'3,000+ AI models since 1950 (900+ notable): organization, country, date, domain, parameters, training compute, dataset, hardware, cost, access.',
 operations:{
  models:{means:'AI models by organization, domain, country or year, ordered by compute, parameters or date.',params:{set:{type:'string',means:'Notable (curated) or all.',values:['notable','all'],required:true},organization:{type:'string',means:'Organization contains.',example:'OpenAI'},domain:{type:'string',means:'Domain contains.',example:'Language'},country:{type:'string',means:'Country contains.'},fromYear:{type:'integer',means:'Published in or after.'},order:{type:'string',means:'Order.',values:['compute','parameters','date']},count:{type:'integer',means:'How many (default 100, up to 5000).'}},
   returns:{shape:'records',fields:[{name:'model',means:'Model',type:'string'},{name:'organization',means:'Organization(s)',type:'string'},{name:'country',means:'Country of organization',type:'string'},{name:'date',means:'Publication date',type:'date'},{name:'domain',means:'Domain(s)',type:'string'},{name:'task',means:'Task(s)',type:'string'},{name:'parameters',means:'Parameters',type:'number'},{name:'trainingComputeFlop',means:'Training compute',type:'number',unit:'FLOP'},{name:'datasetSize',means:'Training dataset size (data points / tokens)',type:'number'},{name:'hardware',means:'Training hardware',type:'string'},{name:'hardwareQuantity',means:'Number of chips',type:'number'},{name:'trainingCostUsd2023',means:'Training compute cost',type:'number',unit:'US$ (2023)'},{name:'accessibility',means:'Open weights, API access, unreleased…',type:'string'},{name:'frontier',means:'Frontier model flag',type:'string'},{name:'confidence',means:'Epoch\'s confidence in the estimates',type:'string'},{name:'link',means:'Source link',type:'url'}]},
   examples:[{args:{set:'notable',domain:'Language',fromYear:2024,order:'compute'},finds:'The largest language models since 2024 by training compute.'}],pitfalls:['Compute and cost of closed models are Epoch estimates: read confidence.']},
 },
 check:{operation:'models',args:{set:'notable',count:5},expect:{minRows:5,fields:['model','organization']}},
};
export const openbrewerydbSpec:SourceSpec={
 id:'openbrewerydb',name:'Open Brewery DB',publisher:'Open Brewery DB (community project)',firstHand:true,homepage:'https://www.openbrewerydb.org',docs:'https://www.openbrewerydb.org/documentation',
 terms:{licence:'MIT (data)',use:'Free reuse.'},access:{auth:'none',rateLimit:'Not stated; 200 a page.'},
 updates:'Community edits.',coverage:'~9,000 breweries, mostly United States, plus Ireland, England, Scotland, Australia and others.',
 operations:{
  breweries:{means:'Breweries by country, state, city or type.',params:{country:{type:'string',means:'Country in snake_case.',example:'united_states'},state:{type:'string',means:'State or province.'},city:{type:'string',means:'City.'},type:{type:'string',means:'Brewery type (micro, brewpub, regional, large…).'},count:{type:'integer',means:'How many (default 200, up to 2000).'}},
   returns:{shape:'records',fields:[{name:'id',means:'Id',type:'id'},{name:'name',means:'Name',type:'string'},{name:'type',means:'Brewery type',type:'string'},{name:'city',means:'City',type:'string'},{name:'state',means:'State / province',type:'string'},{name:'country',means:'Country',type:'string'},{name:'lat',means:'Latitude',type:'number'},{name:'lon',means:'Longitude',type:'number'},{name:'website',means:'Website',type:'url'}]},
   examples:[{args:{country:'united_states',type:'large'},finds:'Large US breweries.'}],pitfalls:['Community data: closed and planned breweries are flagged by type; no production volumes.']},
 },
 check:{operation:'breweries',args:{country:'ireland',count:3},expect:{minRows:3,fields:['name','city']}},
};
