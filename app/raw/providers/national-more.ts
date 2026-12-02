import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// More national statistics and central-bank APIs, studied 2026-12-02 (open, no key; live calls). Helpers are scoped
// inside each source (source files are also bundled together, where top-level names must not clash).

// Argentina's time series API (datos.gob.ar): 30,000+ series of INDEC, the central bank and ministries.
export const datosAr:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://apis.datos.gob.ar/series/api';
return {id:'datos_ar',name:'Argentina time series (datos.gob.ar)',description:'Official time series of Argentina (INDEC, BCRA, ministries): activity, prices, labour, trade, public finance, by province.',tools:[
 tool('search','Series whose title or description matches words (Spanish).',{query:str('Words in Spanish, e.g. "inflacion", "desocupacion".',120),count:opt(int('How many (default 20, up to 100).',1,100))},
  async(a,{http})=>{const r=await http.json(API+'/search/?'+new URLSearchParams({q:a.query,limit:String(a.count||20)}),{cacheMs:7*24*3600_000}) as any;
   return {total:r.count,rows:(r.data||[]).map((x:any)=>({id:x.field?.id,title:x.field?.description,units:x.field?.units,frequency:x.field?.frequency,from:x.field?.time_index_start,to:x.field?.time_index_end,dataset:x.dataset?.title,source:x.dataset?.source||x.dataset?.publisher?.name}))};}),
 tool('series','Values of up to 40 series (one row per series and date).',{ids:str('Series ids, comma-separated.',2000,/^[A-Za-z0-9_.,-]+$/),last:opt(int('Only the latest N values (default 120).',1,5000)),from:opt(str('From date (YYYY-MM-DD).',10,/^\d{4}-\d{2}-\d{2}$/))},
  async(a,{http})=>{const p=new URLSearchParams({ids:a.ids,format:'json'});if(a.from){p.set('start_date',a.from);p.set('limit','5000');}else p.set('last',String(a.last||120));
   const r=await http.json(API+'/series/?'+p,{cacheMs:12*3600_000,timeoutMs:60_000}) as any;const ids=a.ids.split(',');const meta=(r.meta||[]).slice(1);
   const rows:Record<string,unknown>[]=[];for(const d of r.data||[])ids.forEach((id:string,i:number)=>{const v=d[i+1];if(v!=null)rows.push({series:id,title:meta[i]?.field?.description||null,units:meta[i]?.field?.units||null,date:d[0],value:v});});
   return {source:'datos.gob.ar series API',rows};}),
]};
})();

// Banco Central do Brasil's time series system (SGS): series by code.
export const bcb:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const iso=(d:string)=>{const m=d.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);return m?m[3]+'-'+m[2]+'-'+m[1]:d;};
const br=(d:string)=>{const m=d.match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?m[3]+'/'+m[2]+'/'+m[1]:d;};
return {id:'bcb',name:'Banco Central do Brasil (SGS)',description:'Brazil\'s central bank time series: Selic and interest rates, exchange rates, IPCA and other price indices, credit, money, external accounts.',tools:[
 tool('series','Values of one SGS series: the latest N, or a date range (daily series: at most 10 years per call).',{code:int('SGS series code (433 IPCA monthly %, 432 Selic target, 1 USD/BRL sell rate, 4380 GDP monthly).',1,99999999),last:opt(int('Latest N values (default 20, up to 20).',1,20)),from:opt(str('From date (YYYY-MM-DD).',10,/^\d{4}-\d{2}-\d{2}$/)),to:opt(str('To date (YYYY-MM-DD).',10,/^\d{4}-\d{2}-\d{2}$/))},
  async(a,{http})=>{const base='https://api.bcb.gov.br/dados/serie/bcdata.sgs.'+a.code+'/dados';
   const url=a.from?base+'?'+new URLSearchParams({formato:'json',dataInicial:br(a.from),...(a.to?{dataFinal:br(a.to)}:{})}):base+'/ultimos/'+(a.last||20)+'?formato=json';
   const r=await http.json(url,{cacheMs:12*3600_000,timeoutMs:60_000}) as {data:string;valor:string;datafim?:string}[];
   return {source:'Banco Central do Brasil SGS '+a.code,rows:(r||[]).map(x=>({series:a.code,date:iso(x.data),...(x.datafim?{endDate:iso(x.datafim)}:{}),value:Number(x.valor)}))};}),
]};
})();

// Singapore Department of Statistics' Table Builder API.
export const singstat:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://tablebuilder.singstat.gov.sg/api/table';
return {id:'singstat',name:'SingStat Table Builder (Singapore)',description:'Singapore Department of Statistics: population, national accounts, prices, trade, labour, households — 2,000+ tables.',tools:[
 tool('search','Tables whose title or topic matches words.',{query:str('Words.',120)},
  async(a,{http})=>{const r=await http.json(API+'/resourceid?'+new URLSearchParams({keyword:a.query,searchOption:'all'}),{cacheMs:7*24*3600_000}) as any;
   return {total:r.Data?.total,rows:(r.Data?.records||[]).slice(0,100).map((x:any)=>({id:x.id,title:x.title,theme:x.theme,subject:x.subject,topic:x.topic,type:x.tableType}))};}),
 tool('table','A table\'s series and values: one row per series and period.',{table:str('Table id (M810001).',20,/^[A-Z0-9]+$/),last:opt(int('Latest N periods per series (default all).',1,500))},
  async(a,{http})=>{const r=await http.json(API+'/tabledata/'+a.table+'?limit=3000',{cacheMs:24*3600_000,timeoutMs:60_000}) as any;const d=r.Data||{};const rows:Record<string,unknown>[]=[];
   for(const s of d.row||[]){const cols=(s.columns||[]) as {key:string;value:string}[];for(const c of a.last?cols.slice(-a.last):cols)rows.push({series:s.rowText,unit:s.uoM,period:c.key,value:c.value===''||c.value==='na'?null:Number(c.value)});}
   return {title:d.title,source:'SingStat Table Builder '+a.table+' ('+(d.datasource||'')+')',rows};}),
]};
})();

// Bank of Japan's time-series data search API (2025): rates, money, prices, Tankan, balance of payments, flow of funds.
export const boj:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://www.stat-search.boj.or.jp/api/v1';
const DBS=['IR01','IR02','IR04','FM01','FM02','FM08','FM09','MD01','MD02','MD10','PR01','PR02','PR03','CO','BP01','FF','BS01','BS02','PS01','LA01','DER','OB01'];
return {id:'boj',name:'Bank of Japan time-series data',description:'Bank of Japan statistics: interest and call rates, foreign exchange, monetary base and money stock, corporate and services price indices, the Tankan survey, balance of payments, flow of funds.',tools:[
 tool('series','The series of a database whose name matches words (codes for data).',{db:oneOf(DBS,'Database: IR01/IR02/IR04 interest rates, FM01 call rates, FM02 money market, FM08 FX rates, FM09 effective FX, MD01 monetary base, MD02 money stock, MD10 deposits and loans, PR01 corporate goods prices, PR02 services prices, PR03 input-output prices, CO Tankan, BP01 balance of payments, FF flow of funds, BS01/BS02 BOJ and bank accounts, PS01 payments, LA01 loans, DER derivatives, OB01 others.'),query:opt(str('Words in the series name.',120))},
  async(a,{http})=>{const r=await http.json(API+'/getMetadata?db='+a.db+'&lang=EN',{cacheMs:7*24*3600_000,timeoutMs:90_000}) as any;const w=(a.query||'').toLowerCase().split(/\s+/).filter(Boolean);
   return {rows:(r.RESULTSET||[]).filter((x:any)=>x.SERIES_CODE&&w.every((t:string)=>String(x.NAME_OF_TIME_SERIES).toLowerCase().includes(t))).slice(0,200).map((x:any)=>({code:x.SERIES_CODE,name:x.NAME_OF_TIME_SERIES,unit:x.UNIT,frequency:x.FREQUENCY,category:x.CATEGORY,from:x.START_OF_THE_TIME_SERIES,to:x.END_OF_THE_TIME_SERIES,updated:x.LAST_UPDATE}))};}),
 tool('data','Values of up to 250 series of one database (one row per series and date).',{db:oneOf(DBS,'Database.'),codes:str('Series codes, comma-separated.',3000,/^[A-Za-z0-9_@.,$#-]+$/),from:opt(str('From period in the series\' frequency: YYYYMM for daily and monthly, YYYYQQ quarterly, YYYY yearly (default the whole series).',6,/^\d{4,6}$/))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];let pos='';
   for(let i=0;i<20;i++){const p=new URLSearchParams({db:a.db,code:a.codes,lang:'EN'});if(a.from)p.set('startDate',a.from);if(pos)p.set('startPosition',pos);
    const r=await http.json(API+'/getDataCode?'+p,{cacheMs:12*3600_000,timeoutMs:90_000}) as any;
    if(r.STATUS!==200)throw Error('BOJ: '+r.MESSAGE);
    for(const s of r.RESULTSET||[]){const d=s.VALUES?.SURVEY_DATES||[],v=s.VALUES?.VALUES||[];d.forEach((x:number,k:number)=>{if(v[k]!=null)rows.push({series:s.SERIES_CODE,name:s.NAME_OF_TIME_SERIES,unit:s.UNIT,date:String(x),value:v[k]});});}
    if(!r.NEXTPOSITION)break;pos=String(r.NEXTPOSITION);}
   return {source:'Bank of Japan '+a.db,rows};}),
]};
})();

// Statistics Portugal (INE) indicators API.
export const inePt:ProviderDef=(()=>{
const {str,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'ine_pt',name:'Statistics Portugal (INE)',description:'Statistics Portugal indicators: population, economy, labour, health, justice, tourism, by NUTS region and municipality.',tools:[
 tool('updated','Indicators updated recently (INE\'s catalogue of the latest releases), filtered by words.',{query:opt(str('Words (English).',120))},
  async(a,{http})=>{if(!http.text)throw Error('text transport unavailable');const x=await http.text('https://www.ine.pt/ine/xml_indic.jsp?opc=3&lang=EN',{cacheMs:24*3600_000,timeoutMs:90_000});
   const c=(b:string,t:string)=>(b.match(new RegExp('<'+t+'><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></'+t+'>'))?.[1]||'').trim();
   const w=(a.query||'').toLowerCase().split(/\s+/).filter(Boolean);
   const rows=x.split('<indicator ').slice(1).map(b=>({code:c(b,'varcd'),title:c(b,'title'),description:c(b,'description'),theme:c(b,'theme'),subtheme:c(b,'subtheme'),lastPeriod:c(b,'last_period_available'),lowestGeo:c(b,'geo_lastlevel'),periodicity:c(b,'periodicity')}));
   return {rows:rows.filter(r=>w.every((t:string)=>(r.title+' '+r.description+' '+r.theme+' '+r.subtheme).toLowerCase().includes(t)))};}),
 tool('indicator','Values of an indicator: every geography and breakdown, for the latest period or given periods.',{code:str('Indicator code (7 digits, e.g. "0008074").',7,/^\d{7}$/),period:opt(str('Period code, e.g. "S7A2024" (year 2024); default the latest.',20,/^[A-Z0-9]+$/))},
  async(a,{http})=>{const r=await http.json('https://www.ine.pt/ine/json_indicador/pindica.jsp?'+new URLSearchParams({op:'2',varcd:a.code,lang:'EN',...(a.period?{Dim1:a.period}:{})}),{cacheMs:24*3600_000,timeoutMs:90_000}) as any[];
   const d=r?.[0];if(!d?.Dados)throw Error('INE: '+JSON.stringify(d?.Sucesso||d).slice(0,200));
   const rows:Record<string,unknown>[]=[];for(const [period,list] of Object.entries(d.Dados as Record<string,any[]>))for(const x of list){const o:Record<string,unknown>={period,geoCode:x.geocod,geo:x.geodsg};
    for(const k of Object.keys(x))if(/^dim_\d+_t$/.test(k))o[k.replace(/_t$/,'')]=x[k];o.value=x.valor==null||x.valor===''?null:Number(String(x.valor).replace(',','.'));if(x.sinal_conv)o.flag=x.sinal_conv;rows.push(o);}
   return {title:d.IndicadorDsg,source:'Statistics Portugal indicator '+a.code,rows};}),
]};
})();

// Israel Central Bureau of Statistics series API: a subject tree whose leaves hold series.
export const cbsIl:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://apis.cbs.gov.il/series';
return {id:'cbs_il',name:'Israel Central Bureau of Statistics',description:'Israel\'s official time series: population, prices, labour, industry, trade, tourism, construction.',tools:[
 tool('catalog','Walk the subject tree: "" lists the subjects; a path ("2" or "2,1,1") lists what is below it.',{path:opt(str('Path of subject ids, comma-separated.',60,/^[0-9,]*$/))},
  async(a,{http})=>{const p=a.path||'';const depth=p?p.split(',').length:0;
   const url=depth===0?API+'/catalog/level?id=1&format=json&lang=en&PageSize=500':depth===1?API+'/catalog/level?id=2&subject='+p+'&format=json&lang=en&PageSize=500':API+'/catalog/path?id='+p+'&format=json&lang=en&PageSize=500';
   const r=await http.json(url,{cacheMs:7*24*3600_000}) as any;
   return {rows:(r.catalogs?.catalog||[]).map((c:any)=>({path:(c.path||[]).join(','),name:c.name}))};}),
 tool('data','The series under a subject path (or by series id), with their latest observations: one row per series and period.',{path:opt(str('Subject path (e.g. "2,1,1,1").',60,/^[0-9,]+$/)),series:opt(str('Series ids, comma-separated.',400,/^[0-9,]+$/)),last:opt(int('Latest N observations (default 12).',1,500))},
  async(a,{http})=>{if(!a.path&&!a.series)throw Error('Give a path or series ids.');const rows:Record<string,unknown>[]=[];
   for(let page=1;page<=20;page++){const url=API+(a.series?'/data/list?id='+a.series:'/data/path?id='+a.path)+'&last='+(a.last||12)+'&format=json&lang=en&PageSize=100&Page='+page;
    const r=await http.json(url,{cacheMs:12*3600_000,timeoutMs:60_000}) as any;const ds=r.DataSet||{};
    for(const s of ds.Series||[]){const name=Object.values(s.path||{}).map((l:any)=>l?.name).filter(Boolean).join(' › ');
     for(const o of s.obs||[])rows.push({series:s.id,name,unit:[s.unit?.name,s.calc?.name].filter(Boolean).join(', ')||null,data:s.data?.name||null,frequency:s.time?.name||null,period:o.TimePeriod,value:o.Value});}
    if(!ds.paging||ds.paging.current_page>=ds.paging.last_page)break;}
   return {source:'Israel CBS series API',rows};}),
]};
})();

// Japan's Statistics Dashboard API (Statistics Bureau, open without a key): ~6,000 indicators for Japan, its 47
// prefectures and other countries.
export const jpDashboard:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://dashboard.e-stat.go.jp/api/1.0/Json';
const list=(x:any)=>x==null?[]:Array.isArray(x)?x:[x];
return {id:'jp_dashboard',name:'Japan Statistics Dashboard',description:'Japan\'s official statistics (Statistics Bureau of Japan dashboard): ~6,000 indicators — population, labour, prices, economy, housing, health — for Japan, its 47 prefectures and some other countries.',tools:[
 tool('indicators','Indicators whose name matches a word.',{query:str('A word (English), e.g. "unemployment".',80)},
  async(a,{http})=>{const r=await http.json(API+'/getIndicatorInfo?'+new URLSearchParams({Lang:'EN',SearchIndicatorWord:a.query}),{cacheMs:7*24*3600_000}) as any;
   return {rows:list(r.GET_META_INDICATOR_INF?.METADATA_INF?.CLASS_INF?.CLASS_OBJ).map((c:any)=>({code:c['@code'],name:c['@name'],unit:c['@unit']||null,cycle:c['@cycle']||null,definition:String(list(c.details?.detail).map((d:any)=>d['$']).join(' ')).replace(/"/g,'').slice(0,300)}))};}),
 tool('data','Values of an indicator for Japan (national), its prefectures or other countries.',{indicator:str('Indicator code (19 digits).',19,/^\d{19}$/),level:oneOf(['national','prefectures','countries'],'Regional level.'),fromYear:opt(int('From year.',1900,2100))},
  async(a,{http})=>{const rank=a.level==='national'?'2':a.level==='prefectures'?'3':'1';const p=new URLSearchParams({Lang:'EN',IndicatorCode:a.indicator,RegionalRank:rank});if(a.fromYear)p.set('TimeFrom',a.fromYear+'CY00');
   const [r,reg]=await Promise.all([http.json(API+'/getData?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}),http.json(API+'/getRegionInfo?Lang=EN',{cacheMs:30*24*3600_000})]) as any[];
   const names=new Map<string,string>();for(const o of list(reg.GET_META_REGION_INF?.METADATA_INF?.CLASS_INF?.CLASS_OBJ))for(const c of list(o.CLASS))names.set(c['@regionCode'],c['@name']);
   const rows=list(r.GET_STATS?.STATISTICAL_DATA?.DATA_INF?.DATA_OBJ).map((x:any)=>{const v=x.VALUE||{};return {region:names.get(v['@regionCode'])||v['@regionCode'],regionCode:v['@regionCode'],time:v['@time'],year:Number(String(v['@time']).slice(0,4)),value:v['$']===''||v['$']==null?null:Number(v['$']),provisional:v['@isProvisional']==='1',unitCode:v['@unit']};});
   return {source:'Statistics Bureau of Japan, Statistics Dashboard',rows};}),
]};
})();

// Malaysia's open data API (data.gov.my, OpenDOSM): ~370 catalogue datasets; their metadata (titles, fields with
// meanings, sources) is published in the data-gov-my/datagovmy-meta repository.
export const datagovmy:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const META='https://raw.githubusercontent.com/data-gov-my/datagovmy-meta/main/data-catalogue/';
return {id:'datagovmy',name:'data.gov.my (Malaysia)',description:'Malaysia\'s official open data (Department of Statistics Malaysia and ministries): population, prices, labour, trade, health, transport, by state and district.',tools:[
 tool('datasets','Catalogue datasets whose id contains all the words.',{query:opt(str('Words, e.g. "population", "cpi".',100))},
  async(a,{http})=>{const r=await http.json('https://api.github.com/repos/data-gov-my/datagovmy-meta/contents/data-catalogue',{cacheMs:7*24*3600_000}) as any[];const w=(a.query||'').toLowerCase().split(/\s+/).filter(Boolean);
   return {rows:(r||[]).map(f=>String(f.name).replace(/\.json$/,'')).filter(id=>w.every((t:string)=>id.includes(t))).map(id=>({id}))};}),
 tool('meta','A dataset\'s description, fields (with meanings), frequency, geography and source.',{id:str('Dataset id.',100,/^[a-z0-9_]+$/)},
  async(a,{http})=>{const m=await http.json(META+a.id+'.json',{cacheMs:7*24*3600_000}) as any;
   return {title:m.title_en,description:m.description_en,frequency:m.frequency,geography:m.geography,source:m.data_source,from:m.dataset_begin,to:m.dataset_end,lastUpdated:m.last_updated,rows:(m.fields||[]).map((f:any)=>({name:f.name,title:f.title_en,meaning:f.description_en}))};}),
 tool('data','Rows of a dataset, optionally filtered by column values and dates, newest first.',{id:str('Dataset id.',100,/^[a-z0-9_]+$/),filter:opt(str('Column=value filters joined by commas, e.g. "sex@both,age@overall" (API syntax value@column).',300)),from:opt(str('From date YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/)),count:opt(int('How many (default 1000, up to 10000).',1,10000))},
  async(a,{http})=>{const p=new URLSearchParams({id:a.id,limit:String(a.count||1000),sort:'-date'});if(a.filter)p.set('filter',a.filter);if(a.from)p.set('date_start',a.from+'@date');
   const r=await http.json('https://api.data.gov.my/data-catalogue?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any[];
   return {source:'data.gov.my '+a.id,rows:Array.isArray(r)?r:[]};}),
]};
})();

// Bank of Russia: official exchange rates of the rouble (daily, since 1992).
export const cbr:ProviderDef=(()=>{
const {str,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const ru=(d:string)=>d.split('-').reverse().join('/');const num=(v:string)=>Number(String(v).replace(',','.'));
return {id:'cbr',name:'Bank of Russia exchange rates',description:'The Bank of Russia\'s official rouble exchange rates: all currencies on a date, or one currency over a period.',tools:[
 tool('rates','Official rates of every currency on a date (default today).',{date:opt(str('Date YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/))},
  async(a,{http})=>{if(!http.text)throw Error('text transport unavailable');const x=await http.text('https://www.cbr.ru/scripts/XML_daily_eng.asp'+(a.date?'?date_req='+ru(a.date):''),{cacheMs:12*3600_000});
   const date=(x.match(/Date="([^"]+)"/)?.[1]||'').split('.').reverse().join('-');const g=(b:string,t:string)=>b.match(new RegExp('<'+t+'>([^<]*)</'+t+'>'))?.[1]||'';
   return {source:'Bank of Russia, rates of '+date,rows:x.split('<Valute ').slice(1).map(b=>({id:b.match(/ID="([^"]+)"/)?.[1],code:g(b,'CharCode'),name:g(b,'Name'),nominal:Number(g(b,'Nominal')),rubPerNominal:num(g(b,'Value')),rubPerUnit:num(g(b,'VunitRate'))||num(g(b,'Value'))/Number(g(b,'Nominal')),date}))};}),
 tool('history','One currency\'s official rate over a period.',{currency:str('Bank of Russia currency id from rates (R01235 = US dollar, R01239 = euro).',10,/^R[0-9A-Z]+$/),from:str('From date YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/),to:str('To date YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/)},
  async(a,{http})=>{if(!http.text)throw Error('text transport unavailable');const x=await http.text('https://www.cbr.ru/scripts/XML_dynamic.asp?'+new URLSearchParams({date_req1:ru(a.from),date_req2:ru(a.to),VAL_NM_RQ:a.currency}),{cacheMs:12*3600_000});
   return {source:'Bank of Russia '+a.currency,rows:x.split('<Record ').slice(1).map(b=>{const n=Number(b.match(/<Nominal>([^<]*)/)?.[1]||1);const v=num(b.match(/<Value>([^<]*)/)?.[1]||'');return {date:(b.match(/Date="([^"]+)"/)?.[1]||'').split('.').reverse().join('-'),nominal:n,rubPerUnit:v/n};})};}),
]};
})();
