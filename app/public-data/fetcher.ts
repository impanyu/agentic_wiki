// HTTP layer shared by the built-in public data sources: a per-host rate limiter, a small
// in-memory LRU cache of GET responses and retries with backoff on 429/5xx. The network
// transport is injected (transport.ts on the server, a stub in tests), so this file stays pure.
export const USER_AGENT='rankwiki-bot/1.0 (+https://rankwiki.aisoup.net)';
export type TransportResponse={status:number;headers:Record<string,string|string[]|undefined>;text:string;bytes?:Uint8Array;url?:string};
export type Transport=(url:string,init:{headers:Record<string,string>;signal?:AbortSignal;timeoutMs:number})=>Promise<TransportResponse>;
export type JsonOptions={headers?:Record<string,string>;timeoutMs?:number;cacheMs?:number;noCache?:boolean;retries?:number};
export type RawResponse={status:number;headers:TransportResponse['headers'];bytes:Uint8Array;url:string};
// json: parsed JSON; text: the body as text (HTML, NDJSON); raw: status, headers and bytes (Range requests, gzip records).
export type Http={json(url:string,options?:JsonOptions):Promise<any>;text?(url:string,options?:JsonOptions):Promise<string>;raw?(url:string,options?:JsonOptions):Promise<RawResponse>};
export class PublicHttpError extends Error{
 constructor(public status:number,public host:string,detail=''){super('HTTP '+status+' from '+host+(detail?': '+detail:''));this.name='PublicHttpError';}
}
export const sleepFor=(ms:number,signal?:AbortSignal)=>new Promise<void>((resolve,reject)=>{
 if(signal?.aborted){reject(signal.reason);return;}
 const t=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);
 const stop=()=>{clearTimeout(t);reject(signal!.reason);};signal?.addEventListener('abort',stop,{once:true});
});
// Spaces requests to the same host at least `interval(host)` ms apart. Slots are reserved in
// call order, so concurrent callers queue instead of bursting.
export class HostLimiter{
 private next=new Map<string,number>();
 constructor(private interval:(host:string)=>number,private now:()=>number=()=>Date.now(),private sleep:(ms:number,signal?:AbortSignal)=>Promise<void>=sleepFor,private maxWaitMs=60_000){}
 async wait(host:string,signal?:AbortSignal){
  const now=this.now(),at=Math.max(now,this.next.get(host)||0);
  if(at-now>this.maxWaitMs)throw Error(host+' is busy (too many queued requests); try again in a minute.');
  this.next.set(host,at+this.interval(host));
  if(this.next.size>500)for(const [h,t] of this.next)if(t<now)this.next.delete(h);
  if(at>now)await this.sleep(at-now,signal);
 }
}
// Least-recently-used cache with a time-to-live per entry and caps on entries and total size.
export class TtlLru<V>{
 private map=new Map<string,{at:number;ttl:number;size:number;value:V}>();private total=0;
 constructor(private maxEntries=200,private maxBytes=40*1024*1024,private now:()=>number=()=>Date.now()){}
 get(key:string):V|undefined{
  const e=this.map.get(key);if(!e)return undefined;
  if(this.now()-e.at>e.ttl){this.delete(key);return undefined;}
  this.map.delete(key);this.map.set(key,e);return e.value;
 }
 set(key:string,value:V,size:number,ttl:number){
  if(size>this.maxBytes/4)return;
  this.delete(key);this.map.set(key,{at:this.now(),ttl,size,value});this.total+=size;
  while(this.map.size>this.maxEntries||this.total>this.maxBytes){const oldest=this.map.keys().next().value as string;this.delete(oldest);}
 }
 delete(key:string){const e=this.map.get(key);if(e){this.total-=e.size;this.map.delete(key);}}
 get size(){return this.map.size;}
}
// Minimum spacing per host, from the providers' published usage policies.
export const HOST_INTERVALS:Record<string,number>={
 'bdl.stat.gov.pl':300,'api.llama.fi':500,'rubygems.org':300,'www.fema.gov':500,'www.emsd.gov.hk':1000,'www.bundesnetzagentur.de':1000,'data.bundesnetzagentur.de':2000,'open.canada.ca':20000,'opendatatc.tc.canada.ca':2000,'ec.europa.eu':1000,'recalls-rappels.canada.ca':2000,'data.food.gov.uk':1000,'psl.noaa.gov':300,'climate.rutgers.edu':500,'api.obis.org':200,'psmsl.org':500,'coralreefwatch.noaa.gov':500,'www.bundeswahlleiterin.de':1000,'electionresults.parliament.uk':1000,'www.fjc.gov':30000,'parlgov.org':1000,'data.riksdagen.se':500,'data.stortinget.no':500,'webgate.ec.europa.eu':2000,'www.international.gc.ca':2000,'www.sesam.search.admin.ch':2000,'api.fedidb.org':700,'api.smk.dk':300,'dataportal.orr.gov.uk':1000,'www.caa.co.uk':1000,'data.dft.gov.uk':1000,'services1.arcgis.com':300,'api.opendota.com':1100,'codeforces.com':2100,'services9.arcgis.com':300,'scsanctions.un.org':2000,'sanctionslist.fcdo.gov.uk':2000,'search.electoralcommission.org.uk':1000,'fonts.google.com':1000,'api.energidataservice.dk':15000,'www.ngdc.noaa.gov':60000,'opendata.blender.org':1000,'data.europarl.europa.eu':2000,'members-api.parliament.uk':200,'commonsvotes-api.parliament.uk':300,'lordsvotes-api.parliament.uk':300,'air-quality-api.open-meteo.com':300,'flood-api.open-meteo.com':300,'marine-api.open-meteo.com':300,'public.api.bsky.app':200,'api.carbonintensity.org.uk':300,'api.vam.ac.uk':500,'date.nager.at':200,'registry.terraform.io':300,'gml.noaa.gov':500,'data.giss.nasa.gov':500,'www.cpc.ncep.noaa.gov':500,'eonet.gsfc.nasa.gov':500,'www.loc.gov':5000,'openaccess-api.clevelandart.org':300,'api.artic.edu':300,'collectionapi.metmuseum.org':100,'www.ers.usda.gov':500,'www.federalregister.gov':500,'lda.gov':4100,'home.treasury.gov':1000,'ffiec.cfpb.gov':300,'freedomhouse.org':2000,'prices.azure.com':6000,'www.fhfa.gov':1000,'www.fao.org':1000,'www.freddiemac.com':1000,'api.energy-charts.info':2500,'eutils.ncbi.nlm.nih.gov':400,'wikimedia.org':200,'datasets-server.huggingface.co':500,'openrouter.ai':500,'www.ema.europa.eu':5000,'www.ebi.ac.uk':10000,'f-droid.org':1000,'open-vsx.org':300,'flathub.org':300,'plugins.jetbrains.com':300,'www.tsa.gov':1000,'top500.org':500,'www.spec.org':5000,'usdmdataservices.unl.edu':300,'api.weather.gov':300,'services.swpc.noaa.gov':200,'wcc.sc.egov.usda.gov':300,'data.cdc.gov':300,'data.bts.gov':300,'api.tidesandcurrents.noaa.gov':300,'data.ny.gov':300,'data.wa.gov':300,'www.imls.gov':1000,'data.transportation.gov':300,'queue-times.com':200,'ssd-api.jpl.nasa.gov':500,'services3.arcgis.com':200,'api.chess.com':300,'www.speedrun.com':700,'cricsheet.org':1000,'aqs.epa.gov':500,'www2.census.gov':500,'www.gov.uk':500,'opendata.rdw.nl':300,'www.kba.de':1000,'www.dgt.es':1000,'assets.publishing.service.gov.uk':500,'voteview.com':500,'unitedstates.github.io':300,'www.irs.gov':1000,'fragilestatesindex.org':1000,'api.ods.od.nih.gov':500,'opportunityinsights.org':1000,'www.uscis.gov':1000,'www.countyhealthrankings.org':1000,'data.bls.gov':500,'www.bankofcanada.ca':300,'www.eia.gov':500,'ope.ed.gov':1000,'arlweb.msha.gov':1000,'static.nhtsa.gov':1000,'www.fhwa.dot.gov':1000,'api.reporter.nih.gov':1000,'api.nsf.gov':500,'irmaservices.nps.gov':1000,'www.consumerfinance.gov':1000,'climate.ec.europa.eu':1000,'packages.ecosyste.ms':500,'export.arxiv.org':3100,'www.sciencebase.gov':500,'www.jodidata.org':1000,'energy.usgs.gov':500,'rsf.org':1000,'www.ncei.noaa.gov':1000,'www.spc.noaa.gov':1000,'ncua.gov':1000,'search.worldbank.org':500,'gutendex.com':500,'api.ratings.food.gov.uk':500,'taginfo.openstreetmap.org':1000,'npiregistry.cms.hhs.gov':500,'download.companieshouse.gov.uk':2000,'www.sipri.org':2000,'packagist.org':300,'azuresearch-usnc.nuget.org':300,'cranlogs.r-pkg.org':500,'api.inaturalist.org':1000,'projects.propublica.org':1000,'www.football-data.co.uk':500,'avaandmed.ariregister.rik.ee':1000,'api.wordpress.org':300,'addons.mozilla.org':300,'formulae.brew.sh':300,'hub.docker.com':500,'api.listenbrainz.org':500,'data.epa.gov':500,'stablecoins.llama.fi':500,'services.nvd.nist.gov':6500,'www.cisa.gov':500,'api.deezer.com':150,'de1.api.radio-browser.info':200,'api.ror.org':200,'api.crossref.org':100,'api.climatetrace.org':300,'data.police.uk':100,'recherche-entreprises.api.gouv.fr':350,'data.brreg.no':200,'avoindata.prh.fi':500,'ares.gov.cz':500,'api.fiscaldata.treasury.gov':300,'www.peeringdb.com':3100,'www.saferproducts.gov':500,'api.data.gov.my':15000,'www.cbr.ru':500,'api.jolpi.ca':300,'api-web.nhle.com':300,'statsapi.mlb.com':300,'api.openligadb.de':300,'api.unhcr.org':300,'graphql.anilist.co':1000,'api.openbrewerydb.org':300,'lichess.org':1000,'api.gleif.org':1000,'api.fda.gov':300,'clinicaltrials.gov':1200,'pubchem.ncbi.nlm.nih.gov':250,'api.nobelprize.org':300,'ll.thespacedevs.com':4000,'webservices.volcano.si.edu':500,'comtradeapi.un.org':1100,'ourworldindata.org':300,'www.imf.org':300,'pxweb.irena.org':500,'w3.unece.org':500,'zenodo.org':1100,'api.datacite.org':300,'dataverse.harvard.edu':500,'apis.datos.gob.ar':500,'api.bcb.gov.br':300,'tablebuilder.singstat.gov.sg':300,'www.stat-search.boj.or.jp':1000,'www.ine.pt':500,'apis.cbs.gov.il':300,'openstat.psa.gov.ph':500,'px.hagstofa.is':1000,'api.statbank.dk':200,'servicios.ine.es':300,'andmed.stat.ee':300,'data.stat.gov.lv':300,'pxweb.stat.si':300,
 'nominatim.openstreetmap.org':1100,'overpass.private.coffee':1000,'maps.mail.ru':1000,'musicbrainz.org':1100,'overpass-api.de':1000,'api.coingecko.com':2500,
 'query.wikidata.org':250,'steamspy.com':1100,'store.steampowered.com':400,'api.github.com':250,'api.stackexchange.com':150,
 'crates.io':1000,'tranco-list.eu':1100,'api.tvmaze.com':500,'api.scryfall.com':120,'rest.uniprot.org':200,'api.data.gov':400,'api.uis.unesco.org':300,'data.unesco.org':300,'api.fdic.gov':300,'ghoapi.azureedge.net':300,'data.sec.gov':150,'api.bls.gov':500,'educationdata.urban.org':300,'data.cms.gov':300,'data.medicaid.gov':300,'apps-st.fisheries.noaa.gov':500,'openpaymentsdata.cms.gov':300,'data.energystar.gov':200,'huggingface.co':200,'sdmx.oecd.org':1000,'api.imf.org':500,'sdmx.ilo.org':500,'servicodados.ibge.gov.br':300,'api.insee.fr':250,'opendata.cbs.nl':300,'www.ons.gov.uk':300,'api.beta.ons.gov.uk':300,'unstats.un.org':500,'ws.cso.ie':300,'api.scb.se':1000,'data.ssb.no':300,'pypistats.org':500,'openlibrary.org':300,'api.openalex.org':120,
 // Archives: the Internet Archive asks for about one request per second; Common Crawl's index
 // server is a single shared instance.
 'web.archive.org':1000,'archive.org':1000,'index.commoncrawl.org':1000,'data.commoncrawl.org':500,
};
const errorDetail=(text:string)=>{
 let detail=text;
 try{const j=JSON.parse(text);const m=j?.error?.message||j?.message||j?.error_message||j?.errors?.[0]?.message||j?.error||j?.status?.error_message;if(m)detail=typeof m==='string'?m:JSON.stringify(m);}catch{
  const line=text.split('\n').find(l=>/Exception|Error|Encountered|Lexical|Parse/i.test(l));if(line)detail=line;
 }
 return detail.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().slice(0,400);
};
const retryAfter=(headers:TransportResponse['headers'])=>{const v=Number(String(headers['retry-after']||''));return Number.isFinite(v)&&v>0?Math.min(v*1000,10_000):0;};
export function createFetcher(options:{transport:Transport;intervals?:Record<string,number>;defaultIntervalMs?:number;cacheMs?:number;retries?:number;now?:()=>number;sleep?:(ms:number,signal?:AbortSignal)=>Promise<void>;cache?:TtlLru<unknown>;limiter?:HostLimiter}){
 const now=options.now||(()=>Date.now()),sleep=options.sleep||sleepFor,retries=options.retries??2,intervals={...HOST_INTERVALS,...options.intervals};
 const limiter=options.limiter||new HostLimiter(h=>intervals[h]??options.defaultIntervalMs??100,now,sleep);
 const cache=options.cache||new TtlLru<unknown>(200,40*1024*1024,now);
 const defaultCache=options.cacheMs??600_000;
 async function json(url:string,o:JsonOptions={},signal?:AbortSignal):Promise<any>{return request(url,o,signal,'json');}
 async function request(url:string,o:JsonOptions,signal:AbortSignal|undefined,mode:'json'|'text'|'raw'):Promise<any>{
  const host=new URL(url).hostname,key=mode==='json'?url:mode+' '+url+' '+(o.headers?.Range||'');
  if(!o.noCache){const hit=cache.get(key);if(hit!==undefined)return hit;}
  let last:unknown;
  const tries=o.retries??retries;
  for(let attempt=0;attempt<=tries;attempt++){
   signal?.throwIfAborted();
   if(attempt)await sleep(Math.max(1000*3**(attempt-1),last instanceof RetryLater?last.after:0),signal);
   await limiter.wait(host,signal);
   let res:TransportResponse;
   try{res=await options.transport(url,{headers:{'User-Agent':USER_AGENT,Accept:mode==='json'?'application/json':'*/*',...o.headers},signal,timeoutMs:o.timeoutMs||30_000});}
   catch(e){if(signal?.aborted)throw e;last=e;continue;}
   if(res.status===429||res.status>=500){last=new RetryLater(res.status,host,errorDetail(res.text),retryAfter(res.headers));continue;}
   if(res.status<200||res.status>=300)throw new PublicHttpError(res.status,host,errorDetail(res.text));
   let data:unknown,size=res.text.length;
   if(mode==='text')data=res.text;
   else if(mode==='raw'){const bytes=res.bytes||new TextEncoder().encode(res.text);data={status:res.status,headers:res.headers,bytes,url:res.url||url};size=bytes.length;}
   else{try{data=res.text.trim()?JSON.parse(res.text):null;}catch{throw Error('Invalid JSON from '+host+'.');}}
   if(!o.noCache)cache.set(key,data,size,o.cacheMs??defaultCache);
   return data;
  }
  if(last instanceof RetryLater)throw new PublicHttpError(last.status,host,(last.status===429?'rate limited; try again later':'service unavailable')+(last.detail?' ('+last.detail+')':''));
  throw Error('Request to '+host+' failed: '+(last instanceof Error?last.message:String(last)));
 }
 return {json,cache,limiter,text:(url:string,o:JsonOptions={},signal?:AbortSignal):Promise<string>=>request(url,o,signal,'text'),raw:(url:string,o:JsonOptions={},signal?:AbortSignal):Promise<RawResponse>=>request(url,o,signal,'raw'),
  bind:(signal?:AbortSignal):Http=>({json:(url,o)=>json(url,o,signal),text:(url,o)=>request(url,o||{},signal,'text'),raw:(url,o)=>request(url,o||{},signal,'raw')})};
}
class RetryLater extends PublicHttpError{constructor(status:number,host:string,public detail:string,public after:number){super(status,host,detail);}}
