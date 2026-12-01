import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// National statistics offices with their own APIs, studied 2026-12-01 (live calls). PxWeb (Sweden, Norway, Finland,
// Switzerland: tables in a folder tree, queried by POST with a selection per variable, answered as JSON-stat), Ireland
// (PxStat, GET JSON-stat), Brazil (IBGE SIDRA aggregates), France (INSEE Melodi), the Netherlands (CBS OData), the
// United Kingdom (ONS time series), Canada (Statistics Canada WDS, POST by vector) and the UN SDG database.

export const pxweb:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const OFF:Record<string,{base:string;name:string}>={
 SE:{base:'https://api.scb.se/OV0104/v1/doris/en/ssd',name:'Statistics Sweden (SCB)'},
 NO:{base:'https://data.ssb.no/api/v0/en/table',name:'Statistics Norway (SSB)'},
 FI:{base:'https://pxdata.stat.fi/PxWeb/api/v1/en/StatFin',name:'Statistics Finland'},
 CH:{base:'https://www.pxweb.bfs.admin.ch/api/v1/en',name:'Swiss Federal Statistical Office (BFS)'},
};
const C=Object.keys(OFF);
return {id:'pxweb',name:'Nordic and Swiss statistics (PxWeb)',description:'Official statistics of '+C.map(c=>OFF[c].name).join(', ')+': population, economy, labour, education, housing, down to municipalities.',tools:[
 tool('browse','List a folder of the office\'s table tree ("" = top), or a table\'s variables and their values when the path is a table.',{country:oneOf(C,'Office.'),path:opt(str('Folder or table path, e.g. "BE/BE0101/BE0101A/BefolkningNy" (SE) or "07459" (NO).',200,/^[A-Za-z0-9_\/.-]*$/))},
  async(a,{http})=>{
   const r=await http.json(OFF[a.country].base+'/'+(a.path||''),{cacheMs:7*24*3600_000}) as any;
   if(Array.isArray(r))return {rows:r.map((x:any)=>({id:x.id||x.dbid,type:x.type==='t'?'table':x.type==='l'?'folder':x.type||null,text:x.text,updated:x.updated||null}))};
   return {title:r.title,variables:(r.variables||[]).map((v:any)=>({code:v.code,text:v.text,time:!!v.time,count:v.values.length,values:v.values.slice(0,400).map((c:string,i:number)=>({code:c,text:v.valueTexts?.[i]}))}))};
  }),
 tool('data','Values of a table for chosen values of each variable (others: all for small variables). selection: {"Region":["00"],"Tid":["top:5"]} — "top:N" takes the latest N periods, "*" all values.',
  {country:oneOf(C,'Office.'),table:str('Table path.',200,/^[A-Za-z0-9_\/.-]+$/),selection:str('JSON object: variable code → list of value codes, "*" or "top:N".',3000)},
  async a=>{
   let sel:Record<string,string[]|string>;try{sel=JSON.parse(a.selection);}catch{throw Error('selection must be a JSON object.');}
   const query=Object.entries(sel).map(([code,v])=>{const vals=Array.isArray(v)?v:[v];const top=vals.length===1&&/^top:\d+$/.test(vals[0]);
    return {code,selection:vals[0]==='*'?{filter:'all',values:['*']}:top?{filter:'top',values:[vals[0].slice(4)]}:{filter:'item',values:vals}};});
   const d=await import('@/app/raw/dump');const f=await import('@/app/raw/formats');
   const j=await d.postJson(OFF[a.country].base+'/'+a.table,{query,response:{format:'json-stat2'}});
   return {title:j.label,source:OFF[a.country].name+' table '+a.table,rows:f.jsonStatRows(j)};
  }),
]};
})();

export const cso:ProviderDef=(()=>{
const {str,tool}={str:A.str,tool:(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run})};
return {id:'cso',name:'Central Statistics Office Ireland',description:'Official statistics of Ireland (PxStat): population, labour, prices, housing, by county.',tools:[
 tool('table','A whole CSO table by code (e.g. "PEA01" population estimates), one row per value.',{table:str('Table code.',20,/^[A-Z0-9]+$/)},
  async(a,{http})=>{const f=await import('@/app/raw/formats');
   const j=await http.json('https://ws.cso.ie/public/api.restful/PxStat.Data.Cube_API.ReadDataset/'+a.table+'/JSON-stat/2.0/en',{cacheMs:24*3600_000,timeoutMs:60_000});
   return {title:j.label,source:'CSO Ireland '+a.table,rows:f.jsonStatRows(j)};}),
]};
})();

export const ibge:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://servicodados.ibge.gov.br/api/v3/agregados';
return {id:'ibge',name:'IBGE (Brazil)',description:'Brazilian Institute of Geography and Statistics (SIDRA): population, GDP, agriculture, census, by country, region, state and municipality.',tools:[
 tool('search','Find SIDRA aggregate tables by words (Portuguese names, e.g. "população", "PIB").',{query:str('Words.',80)},
  async(a,{http})=>{const r=await http.json(API,{cacheMs:7*24*3600_000}) as {id:string;nome:string;agregados:{id:string;nome:string}[]}[];
   const w=a.query.toLowerCase();return {rows:r.flatMap(s=>s.agregados.filter(x=>(x.nome+' '+s.nome).toLowerCase().includes(w)).map(x=>({id:Number(x.id),name:x.nome,survey:s.nome}))).slice(0,60)};}),
 tool('metadata','An aggregate\'s variables (with units), classifications, periods and territorial levels.',{aggregate:int('Aggregate id.',1,99999)},
  async(a,{http})=>{const r=await http.json(API+'/'+a.aggregate+'/metadados',{cacheMs:7*24*3600_000}) as any;
   return {name:r.nome,periodicity:r.periodicidade,levels:r.nivelTerritorial,variables:(r.variaveis||[]).map((v:any)=>({id:v.id,name:v.nome,unit:v.unidade})),classifications:(r.classificacoes||[]).map((c:any)=>({id:c.id,name:c.nome,categories:(c.categorias||[]).slice(0,60).map((x:any)=>({id:x.id,name:x.nome}))}))};}),
 tool('data','Values of an aggregate\'s variable for every unit of a territorial level: N1 Brazil, N2 regions, N3 states, N6 municipalities.',
  {aggregate:int('Aggregate id.',1,99999),variable:int('Variable id.',1,9999999),periods:opt(str('Periods: "2024", "2020|2024", "-1" (latest), default -1.',40,/^-?[0-9|-]+$/)),
   level:oneOf(['N1','N2','N3','N6','N7'],'Territorial level.'),classification:opt(str('Classification filter, e.g. "2[6794]".',100,/^[0-9\[\],|]+$/))},
  async(a,{http})=>{
   const r=await http.json(API+'/'+a.aggregate+'/periodos/'+(a.periods||'-1')+'/variaveis/'+a.variable+'?localidades='+a.level+'[all]'+(a.classification?'&classificacao='+a.classification:''),{cacheMs:24*3600_000,timeoutMs:60_000}) as any[];
   const rows:Record<string,unknown>[]=[];
   for(const v of r||[])for(const res of v.resultados||[])for(const s of res.series||[])for(const [period,val] of Object.entries(s.serie||{}))
    rows.push({id:s.localidade.id,name:s.localidade.nome,level:s.localidade.nivel?.nome,period,value:/^-?\d+(\.\d+)?$/.test(String(val))?Number(val):null,raw:val,variable:v.variavel,unit:v.unidade,
     categories:(res.classificacoes||[]).map((c:any)=>Object.values(c.categoria||{}).join('/')).join('; ')||undefined});
   return {title:'IBGE '+a.aggregate,source:'IBGE SIDRA aggregate '+a.aggregate+' variable '+a.variable,rows};
  }),
]};
})();

export const insee:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://api.insee.fr/melodi';
return {id:'insee',name:'INSEE (France)',description:'French national statistics (Melodi): population, economy, employment, housing, down to communes and départements.',tools:[
 tool('search','Find Melodi datasets by words in their title (English or French).',{query:str('Words.',80)},
  async(a,{http})=>{const r=await http.json(API+'/catalog/all',{cacheMs:7*24*3600_000}) as any[];const w=a.query.toLowerCase().split(/\s+/);
   return {rows:r.filter(d=>{const t=JSON.stringify(d.title||'').toLowerCase();return w.every((x:string)=>t.includes(x));}).slice(0,50).map(d=>({id:d.identifier,title:(d.title||[]).find((t:any)=>t.lang==='en')?.content||(d.title||[])[0]?.content,modified:d.modified}))};}),
 tool('dimensions','A dataset\'s dimensions and their codes.',{dataset:str('Dataset id, e.g. "DS_ESTIMATION_POPULATION".',80,/^[A-Z0-9_]+$/),dimension:opt(str('Only this dimension.',40))},
  async(a,{http})=>{const r=await http.json(API+'/range/'+a.dataset,{cacheMs:7*24*3600_000}) as any;
   return {rows:(r.range||[]).filter((x:any)=>!a.dimension||x.concept.code===a.dimension).map((x:any)=>({dimension:x.concept.code,label:x.concept.label?.en,count:x.values.length,values:x.values.slice(0,a.dimension?5000:60).map((v:any)=>({code:v.code,label:v.label?.en||v.label?.fr}))}))};}),
 tool('data','Observations of a dataset filtered by dimension codes, e.g. {"GEO":"FRANCE-F","SEX":"_T","AGE":"_T"}.',
  {dataset:str('Dataset id.',80,/^[A-Z0-9_]+$/),filters:opt(str('JSON object: dimension → code or list of codes.',2000)),count:opt(int('Max observations (default 10,000).',1,100000))},
  async(a,{http})=>{
   const p=new URLSearchParams({maxResult:String(Math.min(a.count||10000,10000))});
   if(a.filters){let f:Record<string,string|string[]>;try{f=JSON.parse(a.filters);}catch{throw Error('filters must be a JSON object.');}for(const [k,v] of Object.entries(f))for(const x of Array.isArray(v)?v:[v])p.append(k,x);}
   let url:string|null=API+'/data/'+a.dataset+'?'+p;const rows:Record<string,unknown>[]=[];const want=a.count||10000;
   while(url&&rows.length<want){const r=await http.json(url,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;
    for(const o of r.observations||[]){const m=Object.entries(o.measures||{})[0] as [string,{value:number}]|undefined;rows.push({...o.dimensions,measure:m?.[0],value:m?.[1]?.value??null,status:o.attributes?.OBS_STATUS});}
    url=r.paging?.next&&r.paging.next!==url?r.paging.next:null;}
   return {title:'INSEE '+a.dataset,source:'INSEE Melodi '+a.dataset,rows:rows.slice(0,want)};
  }),
]};
})();

export const cbs:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'cbs',name:'CBS (Netherlands)',description:'Statistics Netherlands open data (StatLine, OData): population, economy, regions down to municipalities; English tables end in "eng".',tools:[
 tool('search','Find StatLine tables by words in the title (English tables).',{query:str('Words.',80)},
  async(a,{http})=>{const r=await http.json("https://opendata.cbs.nl/ODataCatalog/Tables?$format=json&$filter=Language eq 'en'&$select=Identifier,Title,Modified,Period".replace(/ /g,'%20'),{cacheMs:7*24*3600_000}) as {value:any[]};
   const w=a.query.toLowerCase().split(/\s+/);return {rows:r.value.filter(t=>w.every((x:string)=>t.Title.toLowerCase().includes(x))).slice(0,50).map(t=>({id:t.Identifier,title:t.Title,period:t.Period,modified:t.Modified}))};}),
 tool('properties','A table\'s columns (measures with units, dimensions).',{table:str('Table id, e.g. "37296eng".',20,/^[A-Za-z0-9]+$/)},
  async(a,{http})=>{const r=await http.json('https://opendata.cbs.nl/ODataApi/odata/'+a.table+'/DataProperties?$format=json',{cacheMs:7*24*3600_000}) as {value:any[]};
   return {rows:r.value.map(p=>({key:p.Key,title:p.Title,type:p.Type,unit:p.Unit||null}))};}),
 tool('data','Rows of a table, optionally filtered with an OData $filter and limited columns.',{table:str('Table id.',20,/^[A-Za-z0-9]+$/),filter:opt(str('OData filter, e.g. "Periods eq \'2024JJ00\'".',400)),select:opt(str('Columns, comma-separated.',600)),count:opt(int('Max rows (default 10,000).',1,100000))},
  async(a,{http})=>{
   const p=['$format=json','$top='+(a.count||10000)];if(a.filter)p.push('$filter='+encodeURIComponent(a.filter));if(a.select)p.push('$select='+encodeURIComponent(a.select));
   const r=await http.json('https://opendata.cbs.nl/ODataApi/odata/'+a.table+'/TypedDataSet?'+p.join('&'),{cacheMs:24*3600_000,timeoutMs:60_000}) as {value:Record<string,unknown>[]};
   return {title:'CBS '+a.table,source:'CBS StatLine '+a.table,rows:r.value};}),
]};
})();

export const ons:ProviderDef=(()=>{
const {str,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'ons',name:'ONS (United Kingdom)',description:'UK Office for National Statistics time series (~60,000: GDP, prices, labour market, population) by four-letter series id (CDID) and dataset.',tools:[
 tool('search','Find ONS time series by words.',{query:str('Words.',100)},
  async(a,{http})=>{const r=await http.json('https://api.beta.ons.gov.uk/v1/search?content_type=timeseries&limit=40&q='+encodeURIComponent(a.query),{cacheMs:24*3600_000}) as {items?:any[]};
   return {rows:(r.items||[]).map(i=>({cdid:i.cdid,dataset:i.dataset_id,title:i.title,uri:i.uri,releaseDate:i.release_date?.slice(0,10)}))};}),
 tool('timeseries','One series\' values (years, quarters or months) by its URI from search.',{uri:str('Series URI, e.g. "/economy/grossdomesticproductgdp/timeseries/abmi/pn2".',200,/^\/[a-z0-9\/]+$/),frequency:opt(oneOf(['years','quarters','months'],'Default years.'))},
  async(a,{http})=>{const r=await http.json('https://www.ons.gov.uk'+a.uri+'/data',{cacheMs:24*3600_000}) as any;
   const list=r[a.frequency||'years']||[];return {title:r.description?.title,unit:r.description?.unit,source:'ONS '+a.uri,rows:list.map((x:any)=>({period:x.date,value:Number(x.value),updated:x.updateDate?.slice(0,10)}))};}),
]};
})();

export const statcan:ProviderDef=(()=>{
const {int,list,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'statcan',name:'Statistics Canada',description:'Canadian official statistics (Web Data Service): every table\'s series (vectors) — population, GDP, labour, prices, by province.',tools:[
 tool('vectors','Latest N values of up to 100 vectors (series ids from a table, e.g. 1 = Canada population).',{vectors:list('Vector ids (numbers).',100,12),latestN:opt(int('Periods (default 1).',1,500))},
  async a=>{const d=await import('@/app/raw/dump');
   const r=await d.postJson('https://www150.statcan.gc.ca/t1/wds/rest/getDataFromVectorsAndLatestNPeriods',(a.vectors as string[]).map(v=>({vectorId:Number(v),latestN:a.latestN||1}))) as any[];
   return {source:'Statistics Canada WDS',rows:r.flatMap(x=>(x.object?.vectorDataPoint||[]).map((p:any)=>({vector:x.object.vectorId,table:x.object.productId,coordinate:x.object.coordinate,period:p.refPer,value:p.value,scalarFactor:p.scalarFactorCode})))};}),
 tool('table','A table\'s title, dimensions and members (to find coordinates and vectors).',{table:int('Product id, e.g. 17100009.',10000000,99999999)},
  async a=>{const d=await import('@/app/raw/dump');const r=await d.postJson('https://www150.statcan.gc.ca/t1/wds/rest/getCubeMetadata',[{productId:a.table}]) as any[];const o=r[0]?.object||{};
   return {title:o.cubeTitleEn,frequency:o.frequencyCode,start:o.cubeStartDate,end:o.cubeEndDate,dimensions:(o.dimension||[]).map((dm:any)=>({position:dm.dimensionPositionId,name:dm.dimensionNameEn,members:(dm.member||[]).slice(0,200).map((m:any)=>({id:m.memberId,name:m.memberNameEn,unit:m.memberUomCode}))}))};}),
]};
})();

export const unsdg:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://unstats.un.org/sdgapi/v1/sdg';
return {id:'unsdg',name:'UN SDG Global Database',description:'United Nations Statistics Division: ~700 Sustainable Development Goal series (poverty, health, education, water, energy, environment) for every country.',tools:[
 tool('series','Find SDG series codes by words.',{query:str('Words.',100)},
  async(a,{http})=>{const r=await http.json(API+'/Series/List?allreleases=false',{cacheMs:7*24*3600_000}) as any[];const w=a.query.toLowerCase().split(/\s+/);
   return {rows:r.filter(s=>w.every((x:string)=>s.description.toLowerCase().includes(x))).slice(0,50).map(s=>({code:s.code,description:s.description,indicator:(s.indicator||[]).join(',')}))};}),
 tool('data','One series for every country (or one, by M49 code), each with its year and dimensions.',{series:str('Series code, e.g. "SI_POV_DAY1".',40,/^[A-Z0-9_]+$/),area:opt(int('M49 area code (156 China, 356 India).',1,999)),year:opt(int('One year.',1990,2100))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];
   for(let page=1;page<=50;page++){
    const r=await http.json(API+'/Series/Data?seriesCode='+a.series+(a.area?'&areaCode='+a.area:'')+(a.year?'&timePeriod='+a.year:'')+'&pageSize=2000&page='+page,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;
    for(const d of r.data||[])rows.push({m49:Number(d.geoAreaCode),area:d.geoAreaName,year:d.timePeriodStart,value:Number(d.value),valueType:d.valueType,unit:d.attributes?.Units,nature:d.attributes?.Nature,...d.dimensions});
    if(page>=(r.totalPages||1))break;}
   return {title:'SDG '+a.series,source:'UN SDG Global Database '+a.series,rows};}),
]};
})();

export const mospi:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
// Studied 2026-12-01: api.mospi.gov.in serves each product at /api/<product>/<method> with Format=JSON, page, limit and
// product-specific filters (year, state, sector…); verified: nas/getNASData, cpi/getCPIIndex, iip/getIIPAnnual,
// iip/getIIPMonthly, wpi/getWpiRecords. Other products (asi, plfs, energy) need their own required parameters.
const EP=['nas/getNASData','cpi/getCPIIndex','iip/getIIPAnnual','iip/getIIPMonthly','wpi/getWpiRecords','asi/getASIData','plfs/getData','energy/getEnergyRecords'];
return {id:'mospi',name:'MOSPI (India)',description:'India\'s Ministry of Statistics and Programme Implementation: national accounts (GDP, GVA by industry), consumer prices by state, industrial production, wholesale prices, labour force.',tools:[
 tool('data','Records of one MOSPI product, filtered by its own parameters (e.g. nas/getNASData with base_year "2011-12", series "Current", frequency_code "Annually", indicator_code "1").',
  {endpoint:oneOf(EP,'Product and method.'),params:opt(str('JSON object of filters (year, state, sector, base_year, indicator_code…).',1000)),count:opt(int('Max records (default 1,000).',1,50000))},
  async(a,{http})=>{
   let f:Record<string,string|number>={};if(a.params){try{f=JSON.parse(a.params);}catch{throw Error('params must be a JSON object.');}}
   const want=a.count||1000;const rows:Record<string,unknown>[]=[];
   for(let page=1;rows.length<want;page++){
    const p=new URLSearchParams({...Object.fromEntries(Object.entries(f).map(([k,v])=>[k,String(v)])),Format:'JSON',page:String(page),limit:String(Math.min(1000,want-rows.length))});
    const r=await http.json('https://api.mospi.gov.in/api/'+a.endpoint+'?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as {data?:Record<string,unknown>[];meta_data?:{totalPages:number}};
    rows.push(...(r.data||[]).map(x=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,typeof v==='string'&&/^-?\d+(\.\d+)?$/.test(v.trim())&&!/year|code/.test(k)?Number(v):v]))));
    if(!r.data?.length||page>=(r.meta_data?.totalPages||1))break;}
   return {title:'MOSPI '+a.endpoint,source:'MOSPI API '+a.endpoint,rows:rows.slice(0,want)};
  }),
]};
})();
