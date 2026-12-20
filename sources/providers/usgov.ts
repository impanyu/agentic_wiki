import type {ProviderDef,ToolDef,Arg} from '../base';
import {A} from '../base';
// US federal statistics, studied 2026-12-01 (live calls). Each is its own provider: BLS (api.bls.gov v1/v2 timeseries,
// GET per series), SEC EDGAR XBRL frames (one concept for every filer in a period), Census (api.census.gov, key
// required since 2026), USGS water (waterservices.usgs.gov instantaneous values).

export const bls:ProviderDef=(()=>{
const {str,int,list,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'bls',name:'US Bureau of Labor Statistics',description:'US labour statistics as time series by series id: unemployment by state and metro (LAUS), employment and wages by occupation (OEWS), consumer prices (CPI), payrolls (CES).',tools:[
 tool('series','Monthly or annual values of up to 50 BLS series (ids such as LASST310000000000003 = Nebraska unemployment rate), latest first.',
  {ids:list('BLS series ids.',50,30),latestOnly:opt(oneOf(['yes','no'],'Only each series\' latest value (default yes).'))},
  async(a,{http,env})=>{
   const key=env('BLS_API_KEY');const rows:Record<string,unknown>[]=[];
   for(const id of a.ids as string[]){
    const r=await http.json('https://api.bls.gov/publicAPI/'+(key?'v2':'v1')+'/timeseries/data/'+encodeURIComponent(id)+(key?'?registrationkey='+key:''),{cacheMs:12*3600_000}) as {status:string;message:string[];Results?:{series:{seriesID:string;data:{year:string;period:string;periodName:string;value:string;footnotes:{text?:string}[]}[]}[]}};
    if(r.status!=='REQUEST_SUCCEEDED')throw Error('BLS: '+(r.message||[]).join(' '));
    for(const s of r.Results?.series||[]){const data=a.latestOnly==='no'?s.data:s.data.slice(0,1);
     for(const d of data)rows.push({series:s.seriesID,year:Number(d.year),period:d.period,periodName:d.periodName,value:Number(d.value),preliminary:d.footnotes.some(f=>/preliminary/i.test(f.text||''))});}
   }
   return {title:'BLS series',source:'US Bureau of Labor Statistics API',rows};
  }),
]};
})();

export const sec:ProviderDef=(()=>{
const {str,int,list,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'sec',name:'SEC EDGAR financial data',description:'Financial statement values that US-listed companies report to the SEC (XBRL): revenue, net income, assets, employees… for every filer in a year or quarter, or one company\'s full history.',tools:[
 tool('frame','One reported concept for every filer in a period: e.g. us-gaap Revenues for calendar 2023 (CY2023), Assets at the end of 2024 (CY2024Q4I).',
  {concept:str('XBRL concept, e.g. "Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "NetIncomeLoss", "Assets".',120,/^[A-Za-z0-9]+$/),
   taxonomy:opt(oneOf(['us-gaap','ifrs-full','dei'],'Taxonomy (default us-gaap).')),unit:opt(str('Unit, default "USD" (shares: "shares", employees: "pure").',20,/^[A-Za-z0-9/-]+$/)),
   period:str('CY2023 (calendar year), CY2023Q4 (quarter), CY2023Q4I (instant at quarter end).',12,/^CY\d{4}(Q[1-4]I?)?$/),count:opt(int('How many, largest first (default 1,000).',1,20000))},
  async(a,{http,env})=>{
   const ua=env('SEC_USER_AGENT');
   const r=await http.json('https://data.sec.gov/api/xbrl/frames/'+(a.taxonomy||'us-gaap')+'/'+a.concept+'/'+(a.unit||'USD')+'/'+a.period+'.json',{cacheMs:24*3600_000,headers:ua?{'User-Agent':ua}:undefined}) as {label:string;data:{cik:number;entityName:string;loc:string;start?:string;end:string;val:number;accn:string}[]};
   const rows=(r.data||[]).map(d=>({cik:d.cik,company:d.entityName,location:d.loc,start:d.start||null,end:d.end,value:d.val,filing:d.accn})).sort((x,y)=>y.value-x.value);
   return {title:'SEC '+a.concept+' '+a.period,source:'SEC EDGAR XBRL frames ('+(a.taxonomy||'us-gaap')+':'+a.concept+')',label:r.label,rows:rows.slice(0,a.count||1000)};
  }),
 tool('company','Every value of one concept a company has reported, by CIK.',{cik:int('SEC CIK number, e.g. 320193 (Apple).',1,9999999999),concept:str('XBRL concept.',120,/^[A-Za-z0-9]+$/),taxonomy:opt(oneOf(['us-gaap','ifrs-full','dei'],'Default us-gaap.'))},
  async(a,{http,env})=>{
   const ua=env('SEC_USER_AGENT');const cik=String(a.cik).padStart(10,'0');
   const r=await http.json('https://data.sec.gov/api/xbrl/companyconcept/CIK'+cik+'/'+(a.taxonomy||'us-gaap')+'/'+a.concept+'.json',{cacheMs:24*3600_000,headers:ua?{'User-Agent':ua}:undefined}) as {entityName:string;units:Record<string,{start?:string;end:string;val:number;fy:number;fp:string;form:string;frame?:string}[]>};
   const rows=Object.entries(r.units||{}).flatMap(([unit,v])=>v.filter(x=>x.frame).map(x=>({unit,period:x.frame,start:x.start||null,end:x.end,value:x.val,form:x.form})));
   return {title:r.entityName+' '+a.concept,source:'SEC EDGAR companyconcept',rows};
  }),
]};
})();

export const census:ProviderDef=(()=>{
const {str,int,list,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'census',name:'US Census Bureau',description:'American Community Survey and other Census datasets for states, counties, cities and metro areas: population, income, housing, education.',available:env=>!!env('CENSUS_API_KEY'),tools:[
 tool('acs','ACS variables for every geography of a kind: e.g. B01003_001E (total population) for every state.',
  {variables:list('Variable codes (B01003_001E, B19013_001E median household income…).',40,30),geography:oneOf(['state','county','place','metropolitan statistical area/micropolitan statistical area','congressional district'],'Geography.'),
   within:opt(str('Parent filter, e.g. "state:31".',40,/^[a-z ]+:[0-9*]+$/)),year:int('Survey year.',2005,2100),survey:opt(oneOf(['acs1','acs5'],'1-year (areas ≥ 65,000 people) or 5-year (all areas); default acs1.'))},
  async(a,{http,env})=>{
   if(!env('CENSUS_API_KEY'))throw Error('The Census API answers only with a key (CENSUS_API_KEY, free from api.census.gov/data/key_signup.html): without one every call is redirected to missing_key.html.');
   const p=new URLSearchParams({get:['NAME',...a.variables].join(','),for:a.geography+':*',key:env('CENSUS_API_KEY')||''});if(a.within)p.set('in',a.within);
   const r=await http.json('https://api.census.gov/data/'+a.year+'/acs/'+(a.survey||'acs1')+'?'+p,{cacheMs:7*24*3600_000}) as string[][];
   const [head,...body]=r||[];const rows=body.map(x=>Object.fromEntries(head.map((h,i)=>[h,/^-?\d+(\.\d+)?$/.test(x[i])?Number(x[i]):x[i]])));
   return {title:'ACS '+a.year,source:'US Census Bureau ACS '+(a.survey||'acs1')+' '+a.year,rows};
  }),
]};
})();

export const usgsWater:ProviderDef=(()=>{
const {str,int,list,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'usgs_water',name:'USGS Water Data',description:'US rivers and streams: current streamflow (discharge), gage height and water temperature at ~10,000 USGS gauges.',tools:[
 tool('current','Latest value of a parameter at every active gauge in a state, largest first: 00060 discharge (ft³/s), 00065 gage height (ft), 00010 water temperature (°C).',
  {state:str('Two-letter state.',2,/^[A-Za-z]{2}$/),parameter:opt(oneOf(['00060','00065','00010'],'Parameter (default 00060 discharge).'))},
  async(a,{http})=>{
   const r=await http.json('https://waterservices.usgs.gov/nwis/iv/?format=json&siteStatus=active&stateCd='+a.state.toLowerCase()+'&parameterCd='+(a.parameter||'00060'),{cacheMs:3600_000,timeoutMs:60_000}) as any;
   const rows=(r?.value?.timeSeries||[]).map((t:any)=>{const v=t.values?.[0]?.value?.[0];return {site:t.sourceInfo?.siteCode?.[0]?.value,name:t.sourceInfo?.siteName,lat:t.sourceInfo?.geoLocation?.geogLocation?.latitude,lon:t.sourceInfo?.geoLocation?.geogLocation?.longitude,
    parameter:t.variable?.variableName,unit:t.variable?.unit?.unitCode,value:v?Number(v.value):null,time:v?.dateTime||null};}).filter((x:any)=>x.value!=null&&x.value>-999990).sort((x:any,y:any)=>y.value-x.value);
   return {title:'USGS '+a.state.toUpperCase(),source:'USGS NWIS instantaneous values',rows};
  }),
]};
})();
