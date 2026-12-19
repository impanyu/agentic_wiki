import type {SourceSpec} from '../spec';
// Rankings and charts, studied 2026-12-01 (live calls). Implementation: app/raw/providers/charts.ts.
const noTerms={licence:'No published reuse licence (site terms reserve rights)',use:'Used best effort while the site is non-commercial; facts only, with attribution and links; revisit before income.'};
export const kworbSpec:SourceSpec={
 id:'kworb',name:'Kworb',publisher:'Kworb.net (compiles Spotify and YouTube public charts)',firstHand:false,copyOf:'Daily accumulation of Spotify Charts and YouTube view counts; Spotify itself publishes only the current charts, so all-time totals exist only here.',
 homepage:'https://kworb.net',terms:{...noTerms,attribution:'Kworb.net'},access:{auth:'none',rateLimit:'Static pages updated daily; cached 12 hours.'},updates:'Daily.',coverage:'Spotify charts of ~75 countries and global; YouTube music videos.',
 operations:{
  chart:{means:'Global all-time tables: songs by total streams, artists by monthly listeners or total streams, music videos by views.',params:{chart:{type:'string',means:'Table.',values:['spotify_song_totals','spotify_listeners','spotify_artists','youtube_videos','youtube_artists'],required:true},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'Artist',means:'Artist (or "Artist and Title")',type:'string'},{name:'Listeners',means:'Spotify monthly listeners',unit:'listeners',type:'number'},{name:'Total',means:'Total streams counted by Kworb',unit:'streams',type:'number'},{name:'Views',means:'YouTube views',unit:'views',type:'number'}]},
   examples:[{args:{chart:'spotify_listeners'},finds:'Artists by monthly listeners.'}],pitfalls:['Song totals count only streams while the song charted (Kworb\'s method), not Spotify\'s own play counter.','Columns differ per table.']},
  country_chart:{means:'A country\'s Spotify chart.',params:{country:{type:'string',means:'ISO2 lower case or global.',required:true,example:'jp'},period:{type:'string',means:'Period.',values:['daily','weekly'],required:true}},
   returns:{shape:'records',fields:[{name:'Pos',means:'Position',type:'number'},{name:'Artist and Title',means:'Song',type:'string'},{name:'Streams',means:'Streams in the period',type:'number'}]},examples:[{args:{country:'kr',period:'weekly'},finds:'South Korea weekly chart.'}]},
 },
 check:{operation:'chart',args:{chart:'spotify_listeners',count:20},expect:{minRows:20,fields:['Artist','Listeners']}},
};
export const forbesSpec:SourceSpec={
 id:'forbes',name:'Forbes lists',publisher:'Forbes Media',firstHand:true,homepage:'https://www.forbes.com/lists/',terms:{...noTerms,attribution:'Forbes'},
 access:{auth:'none',rateLimit:'One call per list.',notes:'The JSON behind forbes.com list pages: /forbesapi/{org|person}/{list}/{year}/position/true.json.'},updates:'Yearly per list (billionaires in April, Global 2000 in June).',coverage:'Global 2000, billionaires, Forbes 400, private companies, best employers and more.',
 operations:{list:{means:'A Forbes list for a year.',params:{kind:{type:'string',means:'org or person.',values:['org','person'],required:true},list:{type:'string',means:'List id.',example:'global2000',required:true},year:{type:'integer',means:'Year.',required:true},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'name',means:'Company or person',type:'string'},{name:'revenueMusd',means:'Revenue',unit:'million USD',type:'number'},{name:'marketValueMusd',means:'Market value',unit:'million USD',type:'number'},{name:'netWorthMusd',means:'Net worth (people)',unit:'million USD',type:'number'}]},
  examples:[{args:{kind:'person',list:'billionaires',year:2025},finds:'The 2025 billionaires list.'}],pitfalls:['Money is in millions of US dollars.','Net worth is measured on a date in March (list date).']}},
 check:{operation:'list',args:{kind:'org',list:'global2000',year:2025,count:20},expect:{minRows:20,fields:['rank','name','revenueMusd']}},
};
export const numbeoSpec:SourceSpec={
 id:'numbeo',name:'Numbeo',publisher:'Numbeo (crowd-sourced)',firstHand:true,homepage:'https://www.numbeo.com',terms:{licence:'Numbeo terms: data reuse needs a licence; citation of rankings allowed',use:'Used best effort; cite Numbeo.',attribution:'Numbeo'},
 access:{auth:'none',rateLimit:'Pages cached a week.'},updates:'Twice a year (start and mid-year), current index continuously.',coverage:'~140 countries and ~500 cities per index.',
 operations:{rankings:{means:'An index by country or city.',params:{index:{type:'string',means:'Index.',values:['cost_of_living','quality_of_life','crime','health_care','pollution','property_prices','traffic'],required:true},by:{type:'string',means:'Countries or cities.',values:['country','city'],required:true},year:{type:'integer',means:'Year.'}},
  returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'Country',means:'Country (or City)',type:'string'},{name:'(index columns)',means:'Index values (New York City = 100 for cost indices)',type:'object'}]},
  examples:[{args:{index:'crime',by:'city'},finds:'Cities by crime index.'}],pitfalls:['Crowd-sourced survey answers, not official statistics.','Cost indices are relative to New York (100).']}},
 check:{operation:'rankings',args:{index:'quality_of_life',by:'country'},expect:{minRows:50,fields:['rank','Country']}},
};
export const tiobeSpec:SourceSpec={
 id:'tiobe',name:'TIOBE index',publisher:'TIOBE Software',firstHand:true,homepage:'https://www.tiobe.com/tiobe-index/',terms:{...noTerms,attribution:'TIOBE index'},access:{auth:'none',rateLimit:'One page.'},updates:'Monthly.',coverage:'The top 50 programming languages.',
 operations:{index:{means:'This month\'s index.',params:{},returns:{shape:'records',fields:[{name:'position',means:'Position',type:'number'},{name:'language',means:'Language',type:'string'},{name:'ratingPct',means:'Share of search results',unit:'%',type:'number'}]},examples:[{args:{},finds:'Python first.'}],pitfalls:['Measures search-engine hits, not usage.']}},
 check:{operation:'index',args:{},expect:{minRows:40,fields:['position','language','ratingPct']}},
};
export const skyscrapersSpec:SourceSpec={
 id:'skyscrapers',name:'CTBUH Skyscraper Center',publisher:'Council on Tall Buildings and Urban Habitat',firstHand:true,homepage:'https://www.skyscrapercenter.com',terms:{...noTerms,attribution:'CTBUH Skyscraper Center'},
 access:{auth:'none',rateLimit:'One page (100 buildings); building pages hold more.'},updates:'As buildings complete.',coverage:'The 100 tallest completed buildings.',
 operations:{tallest:{means:'The 100 tallest buildings.',params:{count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'Name',means:'Building',type:'string'},{name:'City',means:'City',type:'string'},{name:'Height',means:'Height to architectural top',unit:'m',type:'number'},{name:'Floors',means:'Floors above ground',type:'number'},{name:'Completion',means:'Year completed',type:'number'}]},
  examples:[{args:{},finds:'Burj Khalifa first.'}],pitfalls:['Height is the CTBUH architectural height (spires count, antennas do not).']}},
 check:{operation:'tallest',args:{count:20},expect:{minRows:20,fields:['Name','City','Height']}},
};
export const wdpaSpec:SourceSpec={
 id:'wdpa',name:'World Database on Protected Areas',publisher:'UNEP-WCMC and IUCN (Protected Planet)',firstHand:true,homepage:'https://www.protectedplanet.net',
 terms:{licence:'WDPA terms: non-commercial use with attribution; commercial use needs permission',use:'Used best effort while non-commercial.',attribution:'UNEP-WCMC and IUCN, Protected Planet: The World Database on Protected Areas'},
 access:{auth:'none',rateLimit:'2,000 features a page (ArcGIS FeatureServer).'},updates:'Monthly.',coverage:'~300,000 protected areas worldwide.',
 operations:{areas:{means:'Protected areas by country, IUCN category, designation or size.',params:{country:{type:'string',means:'ISO3.'},iucn:{type:'string',means:'IUCN category.'},designation:{type:'string',means:'English designation.',example:'National Park'},minAreaKm2:{type:'integer',means:'Minimum area.'},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'site_id',means:'WDPA id',type:'id'},{name:'name_eng',means:'Name',type:'string'},{name:'desig_eng',means:'Designation',type:'string'},{name:'iucn_cat',means:'IUCN category',type:'string'},{name:'rep_area',means:'Reported area',unit:'km²',type:'number'},{name:'gis_area',means:'Area computed from the boundary',unit:'km²',type:'number'},{name:'status_yr',means:'Year of status',type:'number'},{name:'iso3',means:'Country (several separated by ;)',type:'string'}]},
  examples:[{args:{designation:'National Park',count:200},finds:'The 200 largest national parks.'}],pitfalls:['Areas are km² (not hectares).','Marine and terrestrial parts are both counted (rep_m_area marine).']}},
 check:{operation:'areas',args:{iucn:'II',count:10},expect:{minRows:10,fields:['site_id','name_eng','gis_area']}},
};
export const productDataSpec:SourceSpec={
 id:'product_data',name:'Product databases (published data files)',publisher:'The Knife Index, Flashlight Hero, MultiToolDB (each publishes its own data file)',firstHand:true,homepage:'https://theknifeindex.com',
 terms:{...noTerms,attribution:'The Knife Index; Flashlight Hero; MultiToolDB'},access:{auth:'none',rateLimit:'One file each, read once a day.'},updates:'Daily to weekly.',coverage:'Knives (~25,000 listings), flashlights (~600), multitools (~500).',
 operations:{items:{means:'Products of one database, filtered and sorted.',params:{database:{type:'string',means:'Database.',values:['knives','flashlights','multitools'],required:true},brand:{type:'string',means:'Brand.'},query:{type:'string',means:'Words.'},sort:{type:'string',means:'Numeric column.',example:'max_lumens'},count:{type:'integer',means:'How many.'}},
  returns:{shape:'records',fields:[{name:'brand',means:'Brand',type:'string'},{name:'(columns)',means:'Database columns with units in their names (blade_cm, weight_g, max_lumens, throw_m, msrp_usd)',type:'object'}]},
  examples:[{args:{database:'flashlights',sort:'max_lumens'},finds:'Brightest flashlights.'}],pitfalls:['Knife prices are per shop and market (currency column): one knife appears in several rows.']}},
 check:{operation:'items',args:{database:'multitools',count:20},expect:{minRows:20,fields:['brand','name']}},
};
