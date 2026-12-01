import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// WHO Global Health Observatory, studied 2026-12-01: ghoapi.azureedge.net/api (OData). /api/<IndicatorCode> with
// $filter on SpatialDim (ISO3), TimeDim (year), Dim1 (sex: SEX_BTSX both, SEX_MLE, SEX_FMLE); /api/Indicator lists codes.
export const who:ProviderDef=(()=>{
const {str,int,list,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://ghoapi.azureedge.net/api/';
return {id:'who',name:'WHO Global Health Observatory',description:'World Health Organization statistics for every country: life expectancy, mortality, disease, risk factors, health systems (~2,000 indicators), by year and sex.',tools:[
 tool('indicator','One WHO indicator for every country (or some), each country\'s latest year or a given year; both sexes by default.',
  {indicator:str('GHO indicator code, e.g. "WHOSIS_000001" (life expectancy at birth).',60,/^[A-Za-z0-9_]+$/),countries:opt(list('ISO3 codes.',250,3)),year:opt(int('One year.',1950,2100)),
   sex:opt(oneOf(['both','male','female','any'],'Default both (rows without a sex dimension are kept).')),latestOnly:opt(oneOf(['yes','no'],'Keep each country\'s latest year only (default yes when no year).'))},
  async(a,{http})=>{
   const f=["SpatialDimType eq 'COUNTRY'"];if(a.year)f.push('TimeDim eq '+a.year);
   const sex={both:'SEX_BTSX',male:'SEX_MLE',female:'SEX_FMLE'}[(a.sex||'both') as 'both'];
   const r=await http.json(API+encodeURIComponent(a.indicator)+'?$filter='+encodeURIComponent(f.join(' and ')),{cacheMs:24*3600_000}) as {value:any[]};
   const iso=a.countries?new Set(a.countries.map((c:string)=>c.toUpperCase())):null;
   let rows=(r.value||[]).filter(v=>(!iso||iso.has(v.SpatialDim))&&(a.sex==='any'||!v.Dim1||v.Dim1Type!=='SEX'||v.Dim1===sex)&&v.NumericValue!=null)
    .map(v=>({iso3:v.SpatialDim,year:v.TimeDim,value:v.NumericValue,low:v.Low,high:v.High,sex:v.Dim1Type==='SEX'?v.Dim1:null,dim1:v.Dim1Type!=='SEX'?v.Dim1:null,dim2:v.Dim2,region:v.ParentLocation}));
   if(!a.year&&a.latestOnly!=='no'){const best=new Map<string,any>();for(const x of rows){const k=x.iso3+'|'+x.sex+'|'+x.dim1+'|'+x.dim2;const b=best.get(k);if(!b||x.year>b.year)best.set(k,x);}rows=[...best.values()];}
   rows.sort((x,y)=>y.value-x.value);
   return {title:'WHO '+a.indicator,source:'WHO GHO OData API '+a.indicator,rows};
  }),
 tool('search_indicators','Find GHO indicator codes by words in their name.',{query:str('Words, e.g. "life expectancy".',100)},
  async(a,{http})=>{
   const all=await http.json(API+'Indicator',{cacheMs:7*24*3600_000}) as {value:{IndicatorCode:string;IndicatorName:string}[]};
   const words=a.query.toLowerCase().split(/\s+/).filter(Boolean);
   return {rows:(all.value||[]).filter(i=>words.every((w:string)=>i.IndicatorName.toLowerCase().includes(w))).slice(0,50).map(i=>({code:i.IndicatorCode,name:i.IndicatorName}))};
  }),
]};
})();
