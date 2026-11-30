// Raw data layer, base tools by protocol: one tool serves every site that speaks the protocol (the site is a parameter).
// Each returns rows saved as a dataset on our servers (paging done here), or a listing of what the site offers.
//  - SDMX (UN, OECD, Eurostat, IMF, ECB, ILO, many statistics offices): list the dataflows; get one with a key.
//  - CKAN (most national open-data portals): search datasets and their files/APIs.
//  - Socrata (US city and state portals): query a dataset with conditions, all pages.
type Row=Record<string,unknown>;
const tail=(u:string)=>u.replace(/\/+$/,'');
async function get(url:string,signal:AbortSignal,accept:string){
 const {fetchText}=await import('@/app/data-tools/net');
 return fetchText(url,signal,{accept,anyType:true,maxBytes:40*1024*1024,timeoutMs:120_000});
}
const attr=(tag:string,name:string)=>new RegExp('\\b'+name+'="([^"]*)"').exec(tag)?.[1]||'';

// SDMX 2.1 REST: the dataflows a statistics agency publishes (id, agency, version, English name).
export async function sdmxFlows(endpoint:string,signal:AbortSignal,q=''):Promise<{id:string;agency:string;version:string;name:string}[]>{
 const r=await get(tail(endpoint)+'/dataflow/all/all/latest',signal,'application/vnd.sdmx.structure+xml;version=2.1,application/xml;q=0.9');
 const out:{id:string;agency:string;version:string;name:string}[]=[];
 for(const m of r.text.matchAll(/<(?:\w+:)?Dataflow\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?Dataflow>/g)){
  const names=[...m[2].matchAll(/<(?:\w+:)?Name\b([^>]*)>([^<]*)</g)];const en=names.find(n=>/xml:lang="en"/.test(n[1]))||names[0];
  out.push({id:attr(m[1],'id'),agency:attr(m[1],'agencyID'),version:attr(m[1],'version'),name:(en?.[2]||'').trim()});
 }
 const words=q.toLowerCase().split(/\s+/).filter(Boolean);
 return words.length?out.filter(f=>words.every(w=>(f.id+' '+f.name).toLowerCase().includes(w))):out;
}
// SDMX data of one dataflow as rows (SDMX-CSV: one row per observation with every dimension as a column).
export async function sdmxData(a:{endpoint:string;flow:string;key?:string;start?:string;end?:string},signal:AbortSignal):Promise<Row[]>{
 const qs=new URLSearchParams();if(a.start)qs.set('startPeriod',a.start);if(a.end)qs.set('endPeriod',a.end);
 const url=tail(a.endpoint)+'/data/'+encodeURIComponent(a.flow)+'/'+(a.key||'all')+(qs.toString()?'?'+qs:'');
 const r=await get(url,signal,'application/vnd.sdmx.data+csv;version=1.0.0,text/csv;q=0.9');
 if(!/csv|text\/plain/i.test(r.type||'')&&/^\s*</.test(r.text))throw Error('The agency answered in XML, not SDMX-CSV; this endpoint may not support CSV (try its own data API).');
 const {parseDelimited}=await import('@/app/data-tools/parse');return parseDelimited(r.text) as Row[];
}
// The Raw data layer's tidy-up of SDMX data: standard columns get standard names (place, period, unit, status), the bare
// value column is named after what the dataflow measures, values are numbers, constant bookkeeping columns go.
const flowNames=new Map<string,{at:number;names:Map<string,string>}>();
export async function sdmxFlowName(endpoint:string,flow:string,signal:AbortSignal):Promise<string>{
 let c=flowNames.get(endpoint);
 if(!c||Date.now()-c.at>864e5){const f=await sdmxFlows(endpoint,signal,'').catch(()=>[]);c={at:Date.now(),names:new Map(f.map(x=>[x.id,x.name]))};if(f.length)flowNames.set(endpoint,c);}
 return c.names.get(flow)||c.names.get(flow.split(',').slice(-2,-1)[0]||'')||'';
}
const SDMX_STD:Record<string,string>={REF_AREA:'place',GEO:'place',LOCATION:'place',COUNTRY:'place',AREA:'place',TIME_PERIOD:'period',TIME:'period',UNIT_MEASURE:'unit',UNIT:'unit',OBS_STATUS:'status'};
export const snake=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'_').replace(/^_+|_+$/g,'').slice(0,60);
export function tidySdmx(rows:Row[],flow:string,flowName:string):{rows:Row[];columns:{name:string;meaning:string;unit?:string}[]}{
 if(!rows.length)return {rows,columns:[]};
 const keys=Object.keys(rows[0]);const valueName=snake(flowName||flow)||'value';
 const constant=new Set(keys.filter(k=>/^(DATAFLOW|STRUCTURE|STRUCTURE_ID|ACTION|STRUCTURE_NAME)$/i.test(k)));
 const rename=(k:string)=>/^OBS_VALUE$/i.test(k)?valueName:SDMX_STD[k.toUpperCase()]||k.toLowerCase();
 const out=rows.map(r=>{const o:Row={};for(const k of keys){if(constant.has(k))continue;let v=r[k];
  if(/^OBS_VALUE$/i.test(k)){const n=Number(String(v??'').replace(/,/g,''));v=String(v??'').trim()===''||!Number.isFinite(n)?null:n;}else if(typeof v==='string'){v=v.trim();if(v==='')v=null;}
  o[rename(k)]=v;}return o;});
 const units=[...new Set(out.map(r=>r.unit).filter(Boolean))];
 const columns=keys.filter(k=>!constant.has(k)).map(k=>{const n=rename(k);
  return {name:n,meaning:n===valueName?(flowName||flow)+' (the value; the other columns say which series, place and period)':n==='place'?'area code (country or region)':n==='period'?'time period':n==='unit'?'unit of measure (code)':n==='status'?'observation status':'dimension '+k,
   ...(n===valueName&&units.length===1?{unit:String(units[0])}:{})};});
 return {rows:out,columns};
}
// CKAN: datasets matching a query on an open-data portal, with their resources (files, APIs).
export async function ckanSearch(a:{portal:string;q:string;rows?:number},signal:AbortSignal):Promise<Row[]>{
 const base=tail(a.portal).replace(/\/api\/3\/action.*$/,'');
 const r=await get(base+'/api/3/action/package_search?'+new URLSearchParams({q:a.q||'',rows:String(Math.min(100,a.rows||20))}),signal,'application/json');
 const j=JSON.parse(r.text) as {result?:{results?:Row[]}};
 return (j.result?.results||[]).map(d=>({name:d.name,title:d.title,organization:(d.organization as Row|null)?.title||'',notes:String(d.notes||'').slice(0,400),modified:d.metadata_modified,
  page:base+'/dataset/'+d.name,resources:((d.resources||[]) as Row[]).slice(0,20).map(x=>({name:x.name,format:x.format,url:x.url}))}));
}
// Socrata SODA: every row of a dataset matching the conditions (paged here, up to max rows).
export async function socrataQuery(a:{domain:string;dataset:string;where?:string;select?:string;order?:string;max?:number},signal:AbortSignal):Promise<Row[]>{
 const host=a.domain.replace(/^https?:\/\//,'').replace(/\/.*$/,'');const page=50_000,max=Math.min(a.max||500_000,1_000_000);const rows:Row[]=[];
 for(let offset=0;offset<max;offset+=page){
  const qs=new URLSearchParams({$limit:String(page),$offset:String(offset)});if(a.where)qs.set('$where',a.where);if(a.select)qs.set('$select',a.select);qs.set('$order',a.order||':id');
  const r=await get('https://'+host+'/resource/'+encodeURIComponent(a.dataset)+'.json?'+qs,signal,'application/json');
  const part=JSON.parse(r.text) as Row[];rows.push(...part);if(part.length<page)break;
 }
 return rows;
}
// Where the major statistics agencies serve SDMX (their sites' own addresses rarely reveal it). Each checked to list its dataflows.
export const SDMX_ENDPOINTS:Record<string,string>={
 'oecd.org':'https://sdmx.oecd.org/public/rest','ec.europa.eu':'https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1',
 'ecb.europa.eu':'https://data-api.ecb.europa.eu/service','imf.org':'https://api.imf.org/external/sdmx/2.1',
 'ilo.org':'https://sdmx.ilo.org/rest','bis.org':'https://stats.bis.org/api/v1','unicef.org':'https://sdmx.data.unicef.org/ws/public/sdmxapi/rest','pacificdata.org':'https://stats-sdmx-disseminate.pacificdata.org/rest',
 'insee.fr':'https://bdm.insee.fr/series/sdmx','stats.govt.nz':'https://api.data.stats.govt.nz/rest','fao.org':'https://nsi-release-ro-statsuite.fao.org/rest',
};
export function knownSdmx(url:string):string{let h='';try{h=new URL(url).hostname;}catch{return '';}
 for(const [d,e] of Object.entries(SDMX_ENDPOINTS))if(e&&(h===d||h.endsWith('.'+d)))return e;return '';}
// Which protocol a site speaks (for onboarding): SDMX, CKAN or Socrata, tried in that order on the address given.
export async function detectProtocol(url:string,signal:AbortSignal):Promise<{protocol:'sdmx'|'ckan'|'socrata';endpoint:string;offers:number}|null>{
 const u=new URL(url);const known=knownSdmx(url);
 if(known){try{const f=await sdmxFlows(known,signal);if(f.length)return {protocol:'sdmx',endpoint:known,offers:f.length};}catch{}}
 const cands=[tail(url),u.origin+'/rest',u.origin+'/sdmx/rest',u.origin+'/ws/rest',u.origin+'/api/v1/sdmx'];
 if(/sdmx|\/rest\b|dataflow/i.test(url))for(const c of [...new Set(cands)]){try{const f=await sdmxFlows(c.replace(/\/dataflow.*$/,''),signal);if(f.length)return {protocol:'sdmx',endpoint:c.replace(/\/dataflow.*$/,''),offers:f.length};}catch{}}
 try{const r=await get(u.origin+'/api/3/action/package_search?rows=0',signal,'application/json');const j=JSON.parse(r.text) as {success?:boolean;result?:{count?:number}};
  if(j.success)return {protocol:'ckan',endpoint:u.origin,offers:Number(j.result?.count||0)};}catch{}
 try{const r=await get(u.origin+'/api/views/metadata/v1?limit=1',signal,'application/json');if(/^\s*\[/.test(r.text))return {protocol:'socrata',endpoint:u.origin,offers:0};}catch{}
 return null;
}
