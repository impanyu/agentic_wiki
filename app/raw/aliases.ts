import type {Queryable} from '@/app/entity-db/client';
// Stored values name their source in free text ("OpenAlex authors API sorted by …", "AIDb Famous People Dataset").
// These rules map each name to the studied source it came from — first-hand, or a third-party copy of it — so the
// Raw data layer knows how much of the database each source holds and which values still rest on copies.
// Order matters: copies are matched before the source they copy.
export const ALIAS_RULES:{id:string;re:RegExp;copy?:boolean}[]=[
 {id:'companies_house',re:/companies ?house/i},
 {id:'sipri',re:/\bsipri\b|stockholm international peace/i},
 {id:'rubygems',re:/rubygems/i},
 {id:'packagist',re:/packagist/i},
 {id:'nuget',re:/\bnuget\b/i},
 {id:'cran',re:/cranlogs|\bcran\b.*download/i},
 {id:'inaturalist',re:/inaturalist/i},
 {id:'wordpress',re:/wordpress\.org|wordpress plugin/i},
 {id:'amo',re:/addons\.mozilla|firefox add-?ons?/i},
 {id:'homebrew',re:/homebrew|formulae\.brew/i},
 {id:'dockerhub',re:/docker ?hub/i},
 {id:'listenbrainz',re:/listenbrainz/i},
 {id:'epa_ghgrp',re:/ghgrp|greenhouse gas reporting program|envirofacts/i},
 {id:'ariregister',re:/ariregister|e-business register|estonian (business|company) regist/i},
 {id:'football_data',re:/football-data\.co\.uk/i},
 {id:'irs_eo',re:/business master file|exempt organi[sz]ations? (bmf|business)|irs-soi\/eo/i},
 {id:'propublica_nonprofits',re:/nonprofit explorer|propublica.*nonprofit/i},
 {id:'uk_charities',re:/charity commission|register of charities/i},
 {id:'faostat',re:/faostat|fao production statistic/i},
 {id:'usda_psd',re:/\bpsd\b.*usda|usda.*(psd|production, supply|foreign agricultural service)|psd ?online/i},
 {id:'defillama',re:/defi ?llama/i},
 {id:'nvd',re:/national vulnerability database|\bnvd\b/i},
 {id:'cisa_kev',re:/known exploited vulnerabilit|\bkev\b/i},
 {id:'ember',re:/\bember\b.*(electricity|energy)|ember-energy|ember climate/i},
 {id:'pantheon',re:/aidb|famous people dataset|pantheon[^/]*(huggingface|kaggle|github)/i,copy:true},
 {id:'pantheon',re:/pantheon/i},
 {id:'openalex',re:/openalex/i},
 {id:'geonames',re:/geonames/i},
 {id:'europeana',re:/europeana/i},
 {id:'fueleconomy',re:/fueleconomy|fuel economy/i},
 {id:'nhtsa',re:/\bnhtsa\b/i},
 {id:'openproductfacts',re:/open ?(beauty|pet ?food|products) ?facts/i},
 {id:'europa',re:/data\.europa\.eu/i},
 {id:'exoplanets',re:/exoplanet archive/i},
 {id:'jpl_sbdb',re:/\bjpl\b|small-body/i},
 {id:'earthquakes',re:/usgs.*(earthquake|comcat)|comcat/i},
 {id:'openmeteo',re:/open-meteo|era5/i},
 {id:'fooddata',re:/fooddata central|\bfdc\b/i},
 {id:'openfec',re:/\bfec\b|openfec/i},
 {id:'openfoodfacts',re:/open ?food ?facts/i},
 {id:'transfermarkt',re:/nkmwicz|transfermarkt-derived|data-for-students/i,copy:true},
 {id:'transfermarkt',re:/transfermarkt/i},
 {id:'kworb',re:/kworb/i},
 {id:'tennis',re:/sackmann/i},
 {id:'premierleague',re:/premier league/i},
 {id:'mls',re:/\bmls\b/i},
 {id:'uefa',re:/\buefa\b/i},
 {id:'forbes',re:/forbes/i},
 {id:'numbeo',re:/numbeo/i},
 {id:'tiobe',re:/tiobe/i},
 {id:'skyscrapers',re:/ctbuh|skyscraper ?center/i},
 {id:'wdpa',re:/wdpa|protected planet|wdpca|unep-wcmc/i},
 {id:'product_data',re:/knife ?index|flashlight ?hero|multitooldb/i},
 {id:'sports_reference',re:/basketball-reference|olympedia/i},
 {id:'sdmx',re:/eurostat|\boecd\b|\bimf\b|world economic outlook|ilostat|\bilo\b|unicef|\becb\b|european central bank|bank for international settlements|australian bureau of statistics|\babs\b|\bistat\b|bundesbank|norges bank|pacific community|\bspc\b|faostat|food and agriculture organization|\bfao\b/i},
 {id:'unsdg',re:/\bsdg\b|unstats/i},
 {id:'ibge',re:/\bibge\b|sidra/i},
 {id:'insee',re:/\binsee\b/i},
 {id:'mospi',re:/\bmospi\b|ministry of statistics and programme/i},
 {id:'cbs',re:/\bcbs\b|statline|statistics netherlands/i},
 {id:'ons',re:/\bons\b|office for national statistics/i},
 {id:'statcan',re:/statistics canada|statcan/i},
 {id:'jp_dashboard',re:/statistics bureau of japan|e-stat|statistics dashboard|総務省統計局/i},
 {id:'f1',re:/jolpi|ergast/i,copy:true},
 {id:'nhl',re:/\bnhl\.com\b|api-web\.nhle/i},
 {id:'mlb',re:/mlb\.com|statsapi\.mlb/i},
 {id:'openligadb',re:/openligadb/i,copy:true},
 {id:'datagovmy',re:/data\.gov\.my|opendosm|department of statistics malaysia/i},
 {id:'cbr',re:/bank of russia|cbr\.ru|central bank of (the )?russia/i},
 {id:'cpsc',re:/\bcpsc\b|consumer product safety commission|saferproducts\.gov/i},
 {id:'fiscaldata',re:/fiscal ?data|fiscal service|treasury statement|debt to the penny/i},
 {id:'usaspending',re:/usaspending/i},
 {id:'peeringdb',re:/peeringdb/i},
 {id:'brreg',re:/br[øo]nn[øo]ysund|brreg/i},
 {id:'fr_entreprises',re:/\bsirene\b|annuaire des entreprises|recherche-entreprises/i},
 {id:'prh_fi',re:/\bprh\b|\bytj\b|finnish patent and registration/i},
 {id:'ares_cz',re:/\bares\b.*(cz|czech)|ares\.gov\.cz/i},
 {id:'ror',re:/\bror\b|research organization registry/i},
 {id:'crossref',re:/crossref/i},
 {id:'climatetrace',re:/climate ?trace/i},
 {id:'ted',re:/\bted\b.*tender|tenders electronic daily|ted\.europa\.eu/i},
 {id:'police_uk',re:/police\.uk/i},
 {id:'zillow',re:/zillow|\bzhvi\b/i},
 {id:'ukhpi',re:/uk house price index|land registry/i},
 {id:'opensky_aircraft',re:/opensky/i,copy:true},
 {id:'deezer',re:/deezer/i},
 {id:'radio_browser',re:/radio-?browser/i},
 {id:'unhcr',re:/\bunhcr\b|un refugee agency/i},
 {id:'anilist',re:/anilist/i},
 {id:'hyg_stars',re:/\bhyg\b|astronexus/i,copy:true},
 {id:'epoch_ai',re:/epoch ai|epochai|epoch\.ai/i},
 {id:'openbrewerydb',re:/open ?brewery ?db/i},
 {id:'nasdaq_symbols',re:/nasdaqtrader|nasdaq symbol director/i},
 {id:'meteostat',re:/meteostat/i,copy:true},
 {id:'fide',re:/\bfide\b|ratings\.fide\.com/i},
 {id:'lichess',re:/lichess/i},
 {id:'gleif',re:/\bgleif\b|legal entity identifier/i},
 {id:'openfda',re:/openfda|\bfda\b|food and drug administration/i},
 {id:'clinicaltrials',re:/clinicaltrials\.gov/i},
 {id:'pubchem',re:/pubchem/i},
 {id:'nobel',re:/nobelprize\.org|nobel prize outreach|nobel foundation/i},
 {id:'launches',re:/thespacedevs|launch library/i,copy:true},
 {id:'celestrak',re:/celestrak|space-track/i,copy:true},
 {id:'powerplants',re:/global power plant database|\bwri\b.*power|gppd/i,copy:true},
 {id:'volcanoes',re:/global volcanism program|smithsonian.*volcan|volcano\.si\.edu/i},
 {id:'owid',re:/our ?world ?in ?data|\bowid\b/i,copy:true},
 {id:'comtrade',re:/comtrade/i},
 {id:'imf_datamapper',re:/imf datamapper|datamapper/i},
 {id:'zenodo',re:/zenodo/i,copy:true},
 {id:'dataverse',re:/dataverse/i,copy:true},
 {id:'datacite',re:/datacite/i,copy:true},
 {id:'datos_ar',re:/datos\.gob\.ar|\bindec\b|instituto nacional de estad[íi]stica y censos/i},
 {id:'bcb',re:/banco central do brasil|\bbcb\b|\bsgs\b.*bcb/i},
 {id:'singstat',re:/singstat|department of statistics,? singapore|singapore department of statistics/i},
 {id:'boj',re:/bank of japan|\bboj\b|日本銀行/i},
 {id:'ine_pt',re:/\bine\.pt\b|statistics portugal|instituto nacional de estat[íi]stica.*portugal/i},
 {id:'cbs_il',re:/israel.*central bureau of statistics|central bureau of statistics.*israel|cbs\.gov\.il/i},
 {id:'statbank',re:/statistics denmark|danmarks statistik|statbank\.dk|\bdst\.dk/i},
 {id:'bdl',re:/statistics poland|\bgus\b|g[łl][óo]wny urz[ąa]d statystyczny|bdl\.stat\.gov\.pl/i},
 {id:'ine_es',re:/\bine\.es\b|instituto nacional de estad[íi]stica|\bINE\b.*spain|spain.*\bINE\b/i},
 {id:'pxweb',re:/\birena\b|international renewable energy agency|\bunece\b|statistics (sweden|norway|finland|estonia|iceland)|central statistical bureau of latvia|statistical office of (the republic of )?slovenia|sistat|hagstofa|\bscb\b|\bssb\b|statfin|federal statistical office/i},
 {id:'cso',re:/\bcso\b.*ireland|central statistics office/i},
 {id:'worldbank',re:/world bank|\bwdi\b/i},
 {id:'wikidata',re:/wikidata/i},
 {id:'wikipedia',re:/wikipedia|wikimedia|meta-wiki/i},
 {id:'collegescorecard',re:/college scorecard/i},
 {id:'urban_education',re:/urban institute|education data portal/i},
 {id:'imdb',re:/\bimdb\b/i},
 {id:'cremona',re:/cremona|lmfdb/i},
 {id:'tranco',re:/tranco/i},
 {id:'ourairports',re:/ourairports/i},
 {id:'unesco',re:/unesco|\buis\b|world heritage/i},
 {id:'openlibrary',re:/open ?library/i},
 {id:'tvmaze',re:/tvmaze/i},
 {id:'uniprot',re:/uniprot/i},
 {id:'youtube',re:/youtube data api/i},
 {id:'who',re:/\bwho\b.*(gho|global health)|world health organization/i},
 {id:'fdic',re:/fdic/i},
 {id:'scryfall',re:/scryfall/i},
 {id:'energystar',re:/energy ?star/i},
 {id:'cms',re:/\bcms\b|medicare/i},
 {id:'usgs_water',re:/usgs nwis|waterservices/i},
 {id:'bls',re:/\bbls\b|bureau of labor/i},
 {id:'census',re:/census bureau|\bacs\b|american community survey/i},
 {id:'sec',re:/\bsec\b.*edgar|edgar xbrl/i},
 {id:'huggingface',re:/hugging ?face hub/i},
 {id:'openstreetmap',re:/openstreetmap|overpass|\bosm\b/i},
 {id:'gbif',re:/\bgbif\b/i},
 {id:'musicbrainz',re:/musicbrainz/i},
 {id:'github',re:/github (api|search)/i},
 {id:'steam',re:/steam(spy)?\b/i},
 {id:'coingecko',re:/coingecko/i},
 {id:'appstore',re:/app store|itunes/i},
 {id:'stackexchange',re:/stack ?(overflow|exchange)/i},
 {id:'hackernews',re:/hacker ?news/i},
];
export function aliasOf(source:string):{id:string;copy:boolean}|null{
 if(!source||source.startsWith('derived:'))return null;
 for(const r of ALIAS_RULES)if(r.re.test(source))return {id:r.id,copy:!!r.copy};
 return null;
}
// Daily: every distinct source name with its value count, mapped by the rules (unmapped names stay with raw_id null:
// sources not studied yet, worked through one by one).
export async function mapSourceAliases(db:Queryable):Promise<{names:number;mapped:number;mappedValues:number;unmappedValues:number}>{
 const r=await db.query<{source:string;n:string}>(`select source, count(*) n from observations where source not like 'derived:%' group by source`);
 let mapped=0,mv=0,uv=0;
 for(let i=0;i<r.rows.length;i+=500){
  const part=r.rows.slice(i,i+500).map(x=>{const a=aliasOf(x.source);const n=Number(x.n);if(a){mapped++;mv+=n;}else uv+=n;return {source:x.source,raw_id:a?.id??null,copy:a?.copy??false,n};});
  await db.query(`insert into raw_source_aliases(source, raw_id, copy, observations, updated_at)
   select x.source, x.raw_id, x.copy, x.n, now() from jsonb_to_recordset($1::jsonb) x(source text, raw_id text, copy boolean, n bigint)
   on conflict (source) do update set raw_id=excluded.raw_id, copy=excluded.copy, observations=excluded.observations, updated_at=now()`,[JSON.stringify(part)]);
 }
 await db.query(`delete from raw_source_aliases where updated_at<now()-interval '2 days'`);
 return {names:r.rows.length,mapped,mappedValues:mv,unmappedValues:uv};
}

// Values resting on a copy of a studied first-hand source are collected again from the source itself: one source
// review per class holding at least 100 such values (the review re-collects from the studied source and retracts the
// copies). Daily, after the mapping; the queue keeps one open task per class.
export async function queueResourcing(db:Queryable):Promise<{classes:number}>{
 const r=await db.query<{type:string;raw_id:string;n:string;names:string[]}>(`select e.type, a.raw_id, count(*) n, array_agg(distinct o.source) names
  from raw_source_aliases a join observations o on o.source=a.source join entities e on e.id=o.entity_id
  where a.copy and a.raw_id is not null group by e.type, a.raw_id having count(*)>=100 order by count(*) desc limit 200`);
 const {enqueue}=await import('@/app/work/queue');
 for(const x of r.rows)await enqueue(db,{kind:'source_review',pool:'collector',target:x.type,priority:6,requestedBy:'raw-aliases',
  payload:{why:`${x.n} values of this class rest on third-party copies (${x.names.slice(0,5).join('; ')}) of the studied first-hand source "${x.raw_id}". Read raw_spec("${x.raw_id}"), collect the same fields from it with a recipe recorded under that source, then retract the copied values.`,studied:x.raw_id,copies:x.names.slice(0,20)}}).catch(()=>{});
 return {classes:r.rows.length};
}
