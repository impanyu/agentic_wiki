import type {Queryable} from '@/app/entity-db/client';
import {specProblems,type SourceSpec} from './spec';
import {openRouterSpec,soSurveySpec,lmArenaSpec,sweBenchSpec,aiderBenchSpec} from './sources/ai-dev';
import {dotAviationSpec} from './sources/air-meteorites';
import {hkEnergyLabelSpec} from './sources/appliance-labels';
import {appstoreSpec} from './sources/appstore';
import {arcgisSpec} from './sources/arcgis';
import {deezerSpec,radioBrowserSpec} from './sources/audio';
import {blenderBenchmarkSpec} from './sources/benchmarks';
import {blsSpec} from './sources/bls';
import {nagerDateSpec} from './sources/calendars';
import {unhcrSpec,anilistSpec,hygStarsSpec,epochAiSpec,openbrewerydbSpec} from './sources/catalogs';
import {googleFontsSpec,ygoprodeckSpec} from './sources/catalogs-more';
import {censusSpec} from './sources/census';
import {kworbSpec,forbesSpec,numbeoSpec,tiobeSpec,skyscrapersSpec,wdpaSpec,productDataSpec} from './sources/charts';
import {noaaGhgSpec,gistempSpec,noaaOniSpec} from './sources/climate-indicators';
import {pslIndicesSpec} from './sources/climate-oscillations';
import {azurePricesSpec} from './sources/cloud';
import {cmsSpec} from './sources/cms';
import {noaaTidesSpec} from './sources/coast';
import {coingeckoSpec} from './sources/coingecko';
import {collegescorecardSpec} from './sources/collegescorecard';
import {opendotaSpec,codeforcesSpec} from './sources/competitions';
import {cfpbComplaintsSpec} from './sources/consumer';
import {cfpbCardTermsSpec,hmdaSpec,fdicNationalRatesSpec,treasuryYieldsSpec,ldaLobbyingSpec,federalRegisterSpec,usdaFoodPricesSpec} from './sources/consumer-finance';
import {countriesSpec} from './sources/countries';
import {fjcJudgesSpec} from './sources/courts';
import {cremonaSpec} from './sources/cremona';
import {wgmsGlaciersSpec,rutgersSnowSpec} from './sources/cryosphere';
import {europeanaSpec} from './sources/culture';
import {dataciteSpec,zenodoSpec,dataverseSpec} from './sources/datasets';
import {noaaBillionsSpec} from './sources/disasters';
import {ecdcErvissSpec} from './sources/disease-surveillance';
import {gleifSpec,openfdaSpec,clinicaltrialsSpec,pubchemSpec,nobelSpec,launchesSpec,celestrakSpec,powerplantsSpec,volcanoesSpec} from './sources/domains';
import {droughtMonitorSpec} from './sources/drought';
import {chemblSpec,orangeBookSpec,emaMedicinesSpec,canadaDpdSpec} from './sources/drugs';
import {parlgovSpec,ukElectionResultsSpec,bundeswahlSpec} from './sources/elections';
import {emberSpec,usdaPsdSpec,faostatSpec,epaGhgrpSpec,noaaFisheriesSpec} from './sources/energy-agri';
import {ukCarbonIntensitySpec,energiDataServiceSpec} from './sources/energy-grid';
import {usgsMineralsSpec,jodiOilSpec,uswtdbSpec,euEtsSpec,mshaMinesSpec,eiaBulkSpec} from './sources/energy-minerals';
import {euOilBulletinSpec,energyChartsSpec,pinkSheetSpec,faoFoodPriceIndexSpec,freddiePmmsSpec} from './sources/energy-prices';
import {energystarSpec} from './sources/energystar';
import {openmeteoEnvSpec,nceiHazardsSpec} from './sources/environment-hazards';
import {waEvSpec,nyVehiclesSpec,bnetzaChargingSpec} from './sources/ev';
import {nasaEonetSpec,locSpec,internetArchiveSpec} from './sources/events-collections';
import {fdicSpec} from './sources/fdic';
import {defillamaSpec,nvdSpec,cisaKevSpec,sipriSpec,bankOfCanadaSpec,irsSoiSpec} from './sources/finance-security';
import {gbifSpec} from './sources/gbif';
import {githubSpec} from './sources/github';
import {owidSpec,comtradeSpec,imfDatamapperSpec} from './sources/global';
import {hackernewsSpec} from './sources/hackernews';
import {specCpuSpec,steamHwsurveySpec,top500Spec,specPowerSpec} from './sources/hardware';
import {ibtracsSpec,spcTornadoesSpec,ncuaSpec,worldbankProjectsSpec,gutendexSpec,eadaSpec} from './sources/hazards-institutions';
import {cdcNchsSpec,btsBorderSpec,cdcBrfssSpec,btsDataSpec} from './sources/health-borders';
import {zillowSpec,ukhpiSpec,openskyAircraftSpec} from './sources/housing-aviation';
import {fhfaHpiSpec} from './sources/housing-more';
import {huggingfaceSpec} from './sources/huggingface';
import {imdbSpec} from './sources/imdb';
import {undpHdrSpec,tiCpiSpec,rsfIndexSpec,happinessSpec,bigMacSpec,sdgIndexSpec,ghiSpec,ndGainSpec,fsiSpec} from './sources/indices';
import {freedomHouseSpec} from './sources/indices-more';
import {caidaAsrankSpec,ecosystemsSpec,arxivSpec,nihReporterSpec,nsfAwardsSpec} from './sources/internet-research';
import {griisSpec} from './sources/invasive-species';
import {f1Spec,nhlSpec,mlbSpec,openligadbSpec,footballDataSpec,nflverseSpec} from './sources/leagues';
import {riksdagSpec,stortingetSpec} from './sources/legislatures';
import {imlsLibrariesSpec} from './sources/libraries';
import {nasdaqSymbolsSpec,meteostatSpec,fideSpec,lichessSpec} from './sources/listings';
import {euTransparencyRegisterSpec,ukPartyDonationsSpec} from './sources/lobbying';
import {metMuseumSpec,articSpec,clevelandArtSpec,vamSpec,smkSpec} from './sources/museums';
import {musicbrainzSpec} from './sources/musicbrainz';
import {pxwebSpec,csoSpec,ibgeSpec,inseeSpec,cbsSpec,onsSpec,statcanSpec,unsdgSpec,mospiSpec,statbankSpec,bdlSpec,ineEsSpec} from './sources/national';
import {datosArSpec,bcbSpec,singstatSpec,bojSpec,inePtSpec,cbsIlSpec,jpDashboardSpec,datagovmySpec,cbrSpec} from './sources/national-more';
import {irsEoSpec,propublicaNonprofitsSpec,ukCharitiesSpec} from './sources/nonprofits';
import {obisSpec,psmslSpec,coralReefWatchSpec} from './sources/ocean';
import {openalexSpec} from './sources/openalex';
import {openlibrarySpec} from './sources/openlibrary';
import {openstreetmapSpec} from './sources/openstreetmap';
import {ourairportsSpec} from './sources/ourairports';
import {packagesSpec} from './sources/packages';
import {rubygemsSpec,packagistSpec,nugetSpec,cranSpec,inaturalistSpec,terraformRegistrySpec} from './sources/packages-more';
import {pantheonSpec} from './sources/pantheon';
import {fsaHygieneSpec,osmTaginfoSpec,npiSpec,npsVisitsSpec,blsQcewSpec,countyHealthSpec,opportunityInsightsSpec,dsldSpec,censusPopestSpec,climateAtAGlanceSpec,medicareDrugsSpec,cmsDataSpec,medicaidDrugsSpec,openPaymentsSpec} from './sources/places-health';
import {voteviewSpec,congressLegislatorsSpec} from './sources/politics';
import {ckanSpec,socrataSpec,opendatasoftSpec,udataSpec,arcgisHubSpec,europaSpec,datagovsgSpec,danegovplSpec} from './sources/portals';
import {healthCanadaRecallsSpec,ukProductSafetySpec,euSafetyGateSpec,fsaFoodAlertsSpec} from './sources/product-safety';
import {fueleconomySpec,nhtsaSpec,openproductfactsSpec,cpscSpec,ukVehiclesSpec,rdwSpec,kbaNewCarsSpec,dgtSpainSpec} from './sources/products';
import {brregSpec,frEntreprisesSpec,prhFiSpec,aresCzSpec,ariregisterSpec,companiesHouseSpec,h1bEmployersSpec} from './sources/registries';
import {rorSpec,crossrefSpec,climatetraceSpec,tedSpec,policeUkSpec} from './sources/research-env';
import {pubmedSpec,wikiTopViewsSpec} from './sources/research-more';
import {onsPriceQuotesSpec} from './sources/retail-prices';
import {ofacSdnSpec,unSanctionsSpec,ukSanctionsSpec,euSanctionsSpec,canadaSanctionsSpec,swissSanctionsSpec} from './sources/sanctions';
import {retractionWatchSpec,doajSpec} from './sources/scholarly';
import {exoplanetsSpec,jplSbdbSpec,earthquakesSpec,openmeteoSpec,fooddataSpec,openfecSpec,openfoodfactsSpec,geonamesSpec} from './sources/science';
import {scryfallSpec} from './sources/scryfall';
import {sdmxSpec} from './sources/sdmx';
import {secSpec} from './sources/sec';
import {imfPortwatchSpec} from './sources/shipping';
import {openSkiMapSpec} from './sources/ski';
import {jplSsdSpec,nifcWildfiresSpec,gbfsSpec} from './sources/sky-fire-bikes';
import {blueskySpec,fedidbSpec} from './sources/social';
import {fdroidSpec,caniuseSpec} from './sources/software-more';
import {cecSolarSpec} from './sources/solar-equipment';
import {astronautsSpec} from './sources/spaceflight';
import {transfermarktSpec,premierleagueSpec,mlsSpec,uefaSpec,tennisSpec,sportsReferenceSpec} from './sources/sports';
import {chessComSpec,speedrunSpec,cricsheetSpec,pokeapiSpec} from './sources/sports-more';
import {stackexchangeSpec} from './sources/stackexchange';
import {steamSpec} from './sources/steam';
import {openVsxSpec,flathubSpec,jetbrainsPluginsSpec} from './sources/stores';
import {trancoSpec} from './sources/tranco';
import {ntdRidershipSpec,queueTimesSpec} from './sources/transit-parks';
import {tsaVolumesSpec} from './sources/travel';
import {tvmazeSpec} from './sources/tvmaze';
import {ukParliamentSpec,euParliamentSpec} from './sources/uk-parliament';
import {orrStationUsageSpec,caaAirportsSpec,ukRoadSafetySpec} from './sources/uk-transport';
import {unescoSpec} from './sources/unesco';
import {uniprotSpec} from './sources/uniprot';
import {urbanEducationSpec} from './sources/urban_education';
import {femaDisastersSpec,stormEventsSpec,nidDamsSpec,epaTriSpec,farsSpec,nbiBridgesSpec,epaAirSpec} from './sources/us-hazards-env';
import {fiscaldataSpec,usaspendingSpec,peeringdbSpec} from './sources/usfiscal';
import {usgsWaterSpec} from './sources/usgs_water';
import {nrcanFuelConsumptionSpec,tcVehicleRecallsSpec} from './sources/vehicles-canada';
import {nwsAlertsSpec,swpcSpec,snotelSpec} from './sources/weather-live';
import {wordpressSpec,amoSpec,homebrewSpec,dockerhubSpec,listenbrainzSpec} from './sources/web-ecosystem';
import {whoSpec} from './sources/who';
import {wikidataSpec} from './sources/wikidata';
import {wikipediaSpec} from './sources/wikipedia';
import {worldbankSpec} from './sources/worldbank';
import {youtubeSpec} from './sources/youtube';
// The Raw data layer's source database (raw_sources): every studied source's spec, mirrored from code, with the state
// of its live check and the keeper's notes. Collectors read it (raw_spec) to pinpoint where data is and how to get it;
// the keeper writes notes (raw_note) when a source changes; the scheduled check runs each source's own call.
import {portalSpecs} from './portal-specs';
import {privateSpecs} from './private-platforms';
// Studied sources: each written spec, plus one per probed open data portal.
export const SPECS:SourceSpec[]=[...privateSpecs(),...portalSpecs(),openRouterSpec,soSurveySpec,lmArenaSpec,sweBenchSpec,aiderBenchSpec,dotAviationSpec,hkEnergyLabelSpec,appstoreSpec,arcgisSpec,deezerSpec,radioBrowserSpec,blenderBenchmarkSpec,blsSpec,nagerDateSpec,unhcrSpec,anilistSpec,hygStarsSpec,epochAiSpec,openbrewerydbSpec,googleFontsSpec,ygoprodeckSpec,censusSpec,kworbSpec,forbesSpec,numbeoSpec,tiobeSpec,skyscrapersSpec,wdpaSpec,productDataSpec,noaaGhgSpec,gistempSpec,noaaOniSpec,pslIndicesSpec,azurePricesSpec,cmsSpec,noaaTidesSpec,coingeckoSpec,collegescorecardSpec,opendotaSpec,codeforcesSpec,cfpbComplaintsSpec,cfpbCardTermsSpec,hmdaSpec,fdicNationalRatesSpec,treasuryYieldsSpec,ldaLobbyingSpec,federalRegisterSpec,usdaFoodPricesSpec,countriesSpec,fjcJudgesSpec,cremonaSpec,wgmsGlaciersSpec,rutgersSnowSpec,europeanaSpec,dataciteSpec,zenodoSpec,dataverseSpec,noaaBillionsSpec,ecdcErvissSpec,gleifSpec,openfdaSpec,clinicaltrialsSpec,pubchemSpec,nobelSpec,launchesSpec,celestrakSpec,powerplantsSpec,volcanoesSpec,droughtMonitorSpec,chemblSpec,orangeBookSpec,emaMedicinesSpec,canadaDpdSpec,parlgovSpec,ukElectionResultsSpec,bundeswahlSpec,emberSpec,usdaPsdSpec,faostatSpec,epaGhgrpSpec,noaaFisheriesSpec,ukCarbonIntensitySpec,energiDataServiceSpec,usgsMineralsSpec,jodiOilSpec,uswtdbSpec,euEtsSpec,mshaMinesSpec,eiaBulkSpec,euOilBulletinSpec,energyChartsSpec,pinkSheetSpec,faoFoodPriceIndexSpec,freddiePmmsSpec,energystarSpec,openmeteoEnvSpec,nceiHazardsSpec,waEvSpec,nyVehiclesSpec,bnetzaChargingSpec,nasaEonetSpec,locSpec,internetArchiveSpec,fdicSpec,defillamaSpec,nvdSpec,cisaKevSpec,sipriSpec,bankOfCanadaSpec,irsSoiSpec,gbifSpec,githubSpec,owidSpec,comtradeSpec,imfDatamapperSpec,hackernewsSpec,specCpuSpec,steamHwsurveySpec,top500Spec,specPowerSpec,ibtracsSpec,spcTornadoesSpec,ncuaSpec,worldbankProjectsSpec,gutendexSpec,eadaSpec,cdcNchsSpec,btsBorderSpec,cdcBrfssSpec,btsDataSpec,zillowSpec,ukhpiSpec,openskyAircraftSpec,fhfaHpiSpec,huggingfaceSpec,imdbSpec,undpHdrSpec,tiCpiSpec,rsfIndexSpec,happinessSpec,bigMacSpec,sdgIndexSpec,ghiSpec,ndGainSpec,fsiSpec,freedomHouseSpec,caidaAsrankSpec,ecosystemsSpec,arxivSpec,nihReporterSpec,nsfAwardsSpec,griisSpec,f1Spec,nhlSpec,mlbSpec,openligadbSpec,footballDataSpec,nflverseSpec,riksdagSpec,stortingetSpec,imlsLibrariesSpec,nasdaqSymbolsSpec,meteostatSpec,fideSpec,lichessSpec,euTransparencyRegisterSpec,ukPartyDonationsSpec,metMuseumSpec,articSpec,clevelandArtSpec,vamSpec,smkSpec,musicbrainzSpec,pxwebSpec,csoSpec,ibgeSpec,inseeSpec,cbsSpec,onsSpec,statcanSpec,unsdgSpec,mospiSpec,statbankSpec,bdlSpec,ineEsSpec,datosArSpec,bcbSpec,singstatSpec,bojSpec,inePtSpec,cbsIlSpec,jpDashboardSpec,datagovmySpec,cbrSpec,irsEoSpec,propublicaNonprofitsSpec,ukCharitiesSpec,obisSpec,psmslSpec,coralReefWatchSpec,openalexSpec,openlibrarySpec,openstreetmapSpec,ourairportsSpec,packagesSpec,rubygemsSpec,packagistSpec,nugetSpec,cranSpec,inaturalistSpec,terraformRegistrySpec,pantheonSpec,fsaHygieneSpec,osmTaginfoSpec,npiSpec,npsVisitsSpec,blsQcewSpec,countyHealthSpec,opportunityInsightsSpec,dsldSpec,censusPopestSpec,climateAtAGlanceSpec,medicareDrugsSpec,cmsDataSpec,medicaidDrugsSpec,openPaymentsSpec,voteviewSpec,congressLegislatorsSpec,ckanSpec,socrataSpec,opendatasoftSpec,udataSpec,arcgisHubSpec,europaSpec,datagovsgSpec,danegovplSpec,healthCanadaRecallsSpec,ukProductSafetySpec,euSafetyGateSpec,fsaFoodAlertsSpec,fueleconomySpec,nhtsaSpec,openproductfactsSpec,cpscSpec,ukVehiclesSpec,rdwSpec,kbaNewCarsSpec,dgtSpainSpec,brregSpec,frEntreprisesSpec,prhFiSpec,aresCzSpec,ariregisterSpec,companiesHouseSpec,h1bEmployersSpec,rorSpec,crossrefSpec,climatetraceSpec,tedSpec,policeUkSpec,pubmedSpec,wikiTopViewsSpec,onsPriceQuotesSpec,ofacSdnSpec,unSanctionsSpec,ukSanctionsSpec,euSanctionsSpec,canadaSanctionsSpec,swissSanctionsSpec,retractionWatchSpec,doajSpec,exoplanetsSpec,jplSbdbSpec,earthquakesSpec,openmeteoSpec,fooddataSpec,openfecSpec,openfoodfactsSpec,geonamesSpec,scryfallSpec,sdmxSpec,secSpec,imfPortwatchSpec,openSkiMapSpec,jplSsdSpec,nifcWildfiresSpec,gbfsSpec,blueskySpec,fedidbSpec,fdroidSpec,caniuseSpec,cecSolarSpec,astronautsSpec,transfermarktSpec,premierleagueSpec,mlsSpec,uefaSpec,tennisSpec,sportsReferenceSpec,chessComSpec,speedrunSpec,cricsheetSpec,pokeapiSpec,stackexchangeSpec,steamSpec,openVsxSpec,flathubSpec,jetbrainsPluginsSpec,trancoSpec,ntdRidershipSpec,queueTimesSpec,tsaVolumesSpec,tvmazeSpec,ukParliamentSpec,euParliamentSpec,orrStationUsageSpec,caaAirportsSpec,ukRoadSafetySpec,unescoSpec,uniprotSpec,urbanEducationSpec,femaDisastersSpec,stormEventsSpec,nidDamsSpec,epaTriSpec,farsSpec,nbiBridgesSpec,epaAirSpec,fiscaldataSpec,usaspendingSpec,peeringdbSpec,usgsWaterSpec,nrcanFuelConsumptionSpec,tcVehicleRecallsSpec,nwsAlertsSpec,swpcSpec,snotelSpec,wordpressSpec,amoSpec,homebrewSpec,dockerhubSpec,listenbrainzSpec,whoSpec,wikidataSpec,wikipediaSpec,worldbankSpec,youtubeSpec];

export async function syncRawSources(db:Queryable):Promise<{synced:number;incomplete:string[]}>{
 const incomplete:string[]=[];
 for(const s of SPECS){const p=specProblems(s);if(p.length)incomplete.push(s.id+': '+p.join('; '));
  await db.query(`insert into raw_sources(id, spec, problems, updated_at) values ($1::text, $2::jsonb, $3::text[], now())
   on conflict (id) do update set spec=excluded.spec, problems=excluded.problems, origin='code', updated_at=now()`,[s.id,JSON.stringify(s),p]);}
 // A source taken out of the code leaves the registry too (its rows are rebuilt from the code on every sync).
 // (A source the layer's agent declared stays: it is not in the code.)
 await db.query(`delete from raw_sources where origin='code' and not (id = any($1::text[]))`,[SPECS.map(s=>s.id)]);
 return {synced:SPECS.length,incomplete};
}

// Each source's live check: its own small call, which must return at least minRows rows carrying the named fields.
// A failure (or fields gone) is recorded and handed to the source keeper.
export async function checkRawSources(db:Queryable,{only}:{only?:string[]}={}):Promise<{checked:number;failed:{id:string;error:string}[]}>{
 const {callPublicSource}=await import('@/app/public-data/service');
 const failed:{id:string;error:string}[]=[];let checked=0;
 for(const s of SPECS.filter(x=>!only?.length||only.includes(x.id))){
  // A private platform is read only through a user's own connection: nothing to check on the platform's behalf.
  if(s.via?.provider==='connector'){await db.query(`update raw_sources set status='needs_connection', checked_at=now(), error='' where id=$1::text`,[s.id]);continue;}
  checked++;let error='';let rows=0;
  try{
   const r=await callPublicSource(s.via?.provider||s.id,s.check.operation,{...s.check.args,...(s.via?.args||{})},{userId:'system'}) as {rows?:Record<string,unknown>[]}|Record<string,unknown>[];
   // Big results come back saved as a dataset: its preview carries the fields, rowCount the size.
   const o=r as {rows?:Record<string,unknown>[];items?:Record<string,unknown>[];rowCount?:number;dataset?:{preview?:Record<string,unknown>[]}};
   const list=Array.isArray(r)?r:Array.isArray(o?.rows)?o.rows:Array.isArray(o?.items)?o.items:Array.isArray(o?.dataset?.preview)?o.dataset!.preview!:[];
   rows=typeof o?.rowCount==='number'?o.rowCount:list.length;
   if(rows<s.check.expect.minRows)error=`returned ${rows} rows (at least ${s.check.expect.minRows} expected)`;
   else{const missing=s.check.expect.fields.filter(f=>!list.some(x=>x&&x[f]!=null&&x[f]!==''));if(missing.length)error='fields missing from the rows: '+missing.join(', ');}
  }catch(e){error=(e as Error).message.slice(0,500);}
  // A source whose key is not set yet is waiting for the operator, not broken: no keeper task.
  if(error&&s.access.keyEnv&&!process.env[s.access.keyEnv]&&/Unknown public source|missing_key|api_key|registration/i.test(error)){
   await db.query(`update raw_sources set checked_at=now(), status='needs_key', error=$2::text where id=$1::text`,[s.id,'set '+s.access.keyEnv]);continue;}
  await db.query(`update raw_sources set checked_at=now(), status=$2::text, error=$3::text, rows_seen=$4::int, ok_at=case when $2::text='ok' then now() else ok_at end where id=$1::text`,[s.id,error?'failing':'ok',error,rows]);
  if(error){failed.push({id:s.id,error});
   const {enqueue}=await import('@/app/work/queue');
   await enqueue(db,{kind:'source_upkeep',pool:'keeper',target:'source:'+s.id,priority:7,requestedBy:'raw-check',payload:{check:s.check,error}}).catch(()=>{});}
 }
 // The declared sources: the same check, through their declared calls.
 const d=await import('./declared');
 for(const [id,x] of await d.declared(db)){if(only?.length&&!only.includes(id))continue;checked++;
  const error=await d.checkDeclared(db,x.spec);
  if(error){failed.push({id,error});const {enqueue}=await import('@/app/work/queue');
   await enqueue(db,{kind:'source_upkeep',pool:'keeper',target:'source:'+id,priority:7,requestedBy:'raw-check',payload:{check:x.spec.check,error}}).catch(()=>{});}}
 return {checked,failed};
}

// The collectors' and the keeper's view of a source: its spec, its check state, the keeper's notes.
export async function rawSpec(db:Queryable,id:string):Promise<Record<string,unknown>|null>{
 const r=(await db.query<Record<string,unknown>>(`select id, spec, status, error, checked_at, ok_at, rows_seen, problems, notes from raw_sources where id=$1::text`,[id])).rows[0];
 // What the database holds from it: values under each stored name, first-hand or through a copy.
 if(r){r.stored=(await db.query(`select source, copy, observations from raw_source_aliases where raw_id=$1::text order by observations desc limit 30`,[id])).rows;return r;}
 const list=(await db.query<{id:string;name:string}>(`select id, spec->>'name' name from raw_sources order by id`)).rows;
 return {error:'No studied source "'+id+'".',studied:list};
}
// A keeper's finding about a source, kept with it (newest first; the spec in code is updated from them).
export async function rawNote(db:Queryable,id:string,note:{saw:string;call?:string;specShouldSay?:string},by:string):Promise<{ok:boolean}>{
 const r=await db.query(`update raw_sources set notes=jsonb_build_array(jsonb_build_object('at',now(),'by',$3::text,'saw',$2::jsonb->>'saw','call',$2::jsonb->>'call','specShouldSay',$2::jsonb->>'specShouldSay'))||notes
  where id=$1::text returning 1`,[id,JSON.stringify(note),by]);
 return {ok:r.rows.length>0};
}

// The studied sources, filtered: words in name, publisher, coverage or id; a country (ISO2, or EU); a kind —
// "provider" (a source with its own implementation), "portal" (an open data portal) or "private" (a platform the user
// connects). With a summary of every studied source by kind and check state.
export async function listStudied(db:Queryable,{query='',country='',kind='',limit=300}:{query?:string;country?:string;kind?:string;limit?:number}={}):Promise<{summary:Record<string,unknown>[];sources:Record<string,unknown>[]}>{
 const K=`case when id like 'portal:%' then 'portal' when id like 'private:%' then 'private' else 'provider' end`;
 const sources=(await db.query<Record<string,unknown>>(`select id, ${K} kind, spec->>'name' name, spec->>'publisher' publisher, spec->>'country' country, spec->'languages' languages,
   (spec->>'firstHand')::boolean first_hand, left(spec->>'coverage',300) coverage, (select array_agg(k) from jsonb_object_keys(spec->'operations') k) operations, status, ok_at
  from raw_sources where ($1::text='' or lower(spec->>'name'||' '||(spec->>'publisher')||' '||(spec->>'coverage')||' '||id) like '%'||$1::text||'%')
   and ($2::text='' or spec->>'country'=$2::text) and ($3::text='' or ${K}=$3::text)
  order by (id like 'portal:%'), (id like 'private:%'), id limit $4::int`,[query.trim().toLowerCase(),country.trim().toUpperCase(),kind.trim(),Math.max(1,Math.min(1000,limit))])).rows;
 const summary=(await db.query<Record<string,unknown>>(`select ${K} kind, coalesce(status,'unchecked') status, count(*)::int n from raw_sources group by 1,2 order by 1,2`)).rows;
 return {summary,sources};
}
