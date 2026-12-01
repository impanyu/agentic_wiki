import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// UNESCO, studied 2026-12-01. Institute for Statistics: api.uis.unesco.org/api/public (no key) — data/indicators by
// indicator id, geoUnit (ISO3, repeatable) and start/end years; definitions/indicators lists ~5,300 codes; national
// and regional units come mixed (regions have names with ":"). World Heritage: data.unesco.org opendatasoft dataset
// whc001 (1,273 properties), records filterable with ODSQL where=. Both CC BY-SA.
export const unesco:ProviderDef=(()=>{
const {str,int,list,oneOf,bool,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const UIS='https://api.uis.unesco.org/api/public/';
const WHC='https://data.unesco.org/api/explore/v2.1/catalog/datasets/whc001/records';
const arr=(v:unknown)=>{if(Array.isArray(v))return v;try{return JSON.parse(String(v).replace(/'/g,'"'));}catch{return v?[v]:[];}};
return {id:'unesco',name:'UNESCO',description:'UNESCO Institute for Statistics (education, science, culture indicators for every country, ~5,300 series) and the World Heritage List (1,273 properties with category, criteria, dates, area, danger status, coordinates).',tools:[
 tool('uis_indicator','One UIS indicator for every country (or some): latest year per country, one year, or a range.',
  {indicator:str('UIS indicator id, e.g. "25053" (tertiary enrolment).',40,/^[A-Za-z0-9._-]+$/),countries:opt(list('ISO3 codes.',250,3)),year:opt(int('One year.',1950,2100)),
   years:opt(str('Range "2000:2023".',9,/^\d{4}:\d{4}$/)),includeRegions:opt(bool('Keep regional aggregates (default no).'))},
  async(a,{http})=>{
   const p=new URLSearchParams({indicator:a.indicator});for(const c of a.countries||[])p.append('geoUnit',c.toUpperCase());
   if(a.year){p.set('start',String(a.year));p.set('end',String(a.year));}else if(a.years){const [s,e]=a.years.split(':');p.set('start',s);p.set('end',e);}
   const r=await http.json(UIS+'data/indicators?'+p,{cacheMs:24*3600_000}) as {records:{geoUnit:string;year:number;value:number;qualifier:string|null;magnitude:string|null}[]};
   let rows=(r.records||[]).filter(x=>x.value!=null&&(a.includeRegions||/^[A-Z]{3}$/.test(x.geoUnit))).map(x=>({iso3:x.geoUnit,year:x.year,value:x.value,qualifier:x.qualifier,magnitude:x.magnitude}));
   if(!a.year&&!a.years){const best=new Map<string,typeof rows[0]>();for(const x of rows){const b=best.get(x.iso3);if(!b||x.year>b.year)best.set(x.iso3,x);}rows=[...best.values()];}
   rows.sort((x,y)=>y.value-x.value);
   return {title:'UIS '+a.indicator,source:'UNESCO UIS API indicator '+a.indicator,rows};
  }),
 tool('uis_search','Find UIS indicator ids by words in their name (the name states the unit, e.g. "(number)", "(%)").',{query:str('Words.',120),theme:opt(oneOf(['EDUCATION','SCIENCE_TECHNOLOGY_INNOVATION','CULTURE','DEMOGRAPHIC_SOCIOECONOMIC'],'Theme.'))},
  async(a,{http})=>{
   const all=await http.json(UIS+'definitions/indicators?disaggregations=false&glossaryTerms=false',{cacheMs:7*24*3600_000}) as {indicatorCode:string;name:string;theme:string;dataAvailability?:{totalRecordCount:number;timeLine?:{min:number;max:number}}}[];
   const w=a.query.toLowerCase().split(/\s+/).filter(Boolean);
   return {rows:all.filter(i=>(!a.theme||i.theme===a.theme)&&w.every((x:string)=>i.name.toLowerCase().includes(x))).slice(0,50).map(i=>({id:i.indicatorCode,name:i.name,theme:i.theme,records:i.dataAvailability?.totalRecordCount,years:i.dataAvailability?.timeLine?i.dataAvailability.timeLine.min+'–'+i.dataAvailability.timeLine.max:null}))};
  }),
 tool('heritage_sites','World Heritage properties, filtered by country, category, danger status or region; largest area or earliest inscription first.',
  {country:opt(str('ISO2 code, e.g. "IT".',2,/^[A-Za-z]{2}$/)),category:opt(oneOf(['Cultural','Natural','Mixed'],'Category.')),inDanger:opt(bool('Only properties on the List in Danger.')),
   region:opt(str('e.g. "Europe and North America".',60)),sort:opt(oneOf(['area_hectares','date_inscribed'],'Order: area (largest first) or inscription year (earliest first).')),count:opt(int('How many (default 1,300 = all).',1,1300))},
  async(a,{http})=>{
   const w:string[]=[];if(a.category)w.push(`category="${a.category}"`);if(a.inDanger)w.push('danger="true"');if(a.region)w.push(`region="${a.region.replace(/"/g,'')}"`);if(a.country)w.push(`search(iso_codes,"${a.country.toUpperCase()}")`);
   const order=a.sort==='date_inscribed'?'date_inscribed asc':a.sort==='area_hectares'?'area_hectares desc':'id_no asc';
   const rows:Record<string,unknown>[]=[];const want=a.count||1300;
   for(let off=0;rows.length<want;off+=100){
    const p=new URLSearchParams({limit:'100',offset:String(off),order_by:order,select:'id_no,name_en,category,date_inscribed,danger,danger_list,date_end,area_hectares,criteria_txt,states_names,iso_codes,region,transboundary,geo_point_2d,main_image_url,components_count'});
    if(w.length)p.set('where',w.join(' and '));
    const r=await http.json(WHC+'?'+p,{cacheMs:24*3600_000}) as {total_count:number;results:any[]};
    for(const s of r.results||[])rows.push({id:Number(s.id_no),name:s.name_en,category:s.category,inscribed:Number(s.date_inscribed)||null,inDanger:String(s.danger)==='true',dangerList:s.danger_list,
     delisted:s.date_end&&s.date_end!=='None'?s.date_end:null,areaHectares:s.area_hectares==null?null:Number(s.area_hectares),criteria:s.criteria_txt,countries:arr(s.states_names),iso2:arr(s.iso_codes),
     region:s.region,transboundary:String(s.transboundary)==='true',lat:s.geo_point_2d?.lat??null,lon:s.geo_point_2d?.lon??null,image:s.main_image_url,components:Number(s.components_count)||null,url:'https://whc.unesco.org/en/list/'+s.id_no});
    if(!r.results?.length||off+100>=r.total_count)break;
   }
   return {title:'World Heritage List',source:'UNESCO World Heritage List (data.unesco.org whc001)',rows:rows.slice(0,want)};
  }),
]};
})();
