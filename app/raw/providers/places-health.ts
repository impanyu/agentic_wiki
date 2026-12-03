import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Places and practitioners, studied 2026-12-02 (open APIs; live calls): the UK Food Hygiene Rating Scheme (FSA),
// OpenStreetMap taginfo (tag and brand counts), the US NPI registry (NPPES). Helpers are scoped inside each source.

export const fsaHygiene:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://api.ratings.food.gov.uk/';const H={headers:{'x-api-version':'2'}};
const authority=async(http:any,name?:string)=>{if(!name)return undefined;const r=await http.json(API+'Authorities/basic',{...H,cacheMs:30*24*3600_000}) as any;
 const n=name.toLowerCase();const a=(r.authorities||[]).find((x:any)=>x.Name.toLowerCase()===n)||(r.authorities||[]).find((x:any)=>x.Name.toLowerCase().includes(n));
 if(!a)throw Error('No local authority named "'+name+'" (see the authorities tool).');return a;};
const businessType=async(http:any,name?:string)=>{if(!name)return undefined;const r=await http.json(API+'BusinessTypes/basic',{...H,cacheMs:30*24*3600_000}) as any;
 const t=(r.businessTypes||[]).find((x:any)=>x.BusinessTypeName.toLowerCase().includes(name.toLowerCase()));if(!t)throw Error('No business type like "'+name+'".');return t;};
const row=(e:any)=>({name:e.BusinessName,type:e.BusinessType,rating:e.RatingValue,ratingDate:String(e.RatingDate||'').slice(0,10)||null,scheme:e.SchemeType,authority:e.LocalAuthorityName,address:[e.AddressLine1,e.AddressLine2,e.AddressLine3,e.AddressLine4].filter(Boolean).join(', '),postcode:e.PostCode||null,hygieneScore:e.scores?.Hygiene??null,structuralScore:e.scores?.Structural??null,managementScore:e.scores?.ConfidenceInManagement??null,lat:Number(e.geocode?.latitude)||null,lon:Number(e.geocode?.longitude)||null,fhrsId:e.FHRSID});
const fetchAll=async(http:any,a:any,max:number)=>{const auth=await authority(http,a.authority);const bt=await businessType(http,a.type);const out:any[]=[];
 for(let page=1;out.length<max&&page<=20;page++){const p=new URLSearchParams({pageSize:'2500',pageNumber:String(page)});if(a.name)p.set('name',a.name);if(auth)p.set('localAuthorityId',String(auth.LocalAuthorityId));if(bt)p.set('businessTypeId',String(bt.BusinessTypeId));if(a.rating!=null)p.set('ratingKey',String(a.rating));
  const r=await http.json(API+'Establishments?'+p,{...H,cacheMs:7*24*3600_000,timeoutMs:90_000}) as any;out.push(...(r.establishments||[]));if(page>=(r.meta?.totalPages||1))break;}
 return {rows:out,auth};};
return {id:'fsa_hygiene',name:'UK Food Hygiene Rating Scheme (FSA)',description:'Food hygiene ratings (0–5 in England, Wales and Northern Ireland; Pass / Improvement Required in Scotland) of 600,000+ UK restaurants, takeaways, shops, schools and caterers from every local authority\'s inspections.',tools:[
 tool('establishments','Rated businesses by name, local authority, business type or rating.',{name:opt(str('Business name words (e.g. "Greggs").',100)),authority:opt(str('Local authority (e.g. "Leeds", "Westminster").',80)),type:opt(str('Business type contains (e.g. "Restaurant", "Takeaway", "Pub", "School", "Supermarket").',80)),rating:opt(oneOf(['0','1','2','3','4','5','Pass','Improvement Required','Exempt','AwaitingInspection'],'Only this rating.')),count:opt(int('How many (default 500, up to 20000).',1,20000))},
  async(a,{http})=>{if(!a.name&&!a.authority)throw Error('Give a business name or a local authority.');const {rows}=await fetchAll(http,a,a.count||500);
   return {source:'FSA Food Hygiene Rating Scheme',rows:rows.slice(0,a.count||500).map(row)};}),
 tool('rating_mix','How the ratings of a chain (business name) or a local authority are spread: counts and shares of each rating.',{name:opt(str('Business name words (a chain).',100)),authority:opt(str('Local authority.',80)),type:opt(str('Business type contains.',80))},
  async(a,{http})=>{if(!a.name&&!a.authority)throw Error('Give a business name or a local authority.');const {rows}=await fetchAll(http,a,50000);
   const n=new Map<string,number>();for(const e of rows)n.set(e.RatingValue,(n.get(e.RatingValue)||0)+1);const total=rows.length;
   const rated=rows.filter(e=>/^[0-5]$/.test(e.RatingValue));const mean=rated.length?Math.round(rated.reduce((s,e)=>s+Number(e.RatingValue),0)/rated.length*100)/100:null;
   return {source:'FSA Food Hygiene Rating Scheme',total,meanRating:mean,rows:[...n].sort((p,q)=>q[1]-p[1]).map(([rating,c])=>({rating,establishments:c,sharePct:Math.round(c/total*1000)/10}))};}),
 tool('authorities','Every local authority with its number of rated establishments.',{},
  async(_a,{http})=>{const r=await http.json(API+'Authorities/basic',{...H,cacheMs:7*24*3600_000}) as any;
   return {source:'FSA',rows:(r.authorities||[]).map((x:any)=>({authority:x.Name,id:x.LocalAuthorityId,establishments:x.EstablishmentCount,scheme:x.SchemeType===2?'FHIS (Scotland)':'FHRS'})).sort((p:any,q:any)=>q.establishments-p.establishments)};}),
]};
})();

export const osmTaginfo:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://taginfo.openstreetmap.org/api/4/';
return {id:'osm_taginfo',name:'OpenStreetMap taginfo',description:'Statistics of every tag in the worldwide OpenStreetMap database, updated daily: how many mapped objects carry each value of a key — e.g. locations per brand (brand=Starbucks), per operator, cuisine, shop or amenity type.',tools:[
 tool('values','Values of a key ranked by how many OSM objects carry them (e.g. key "brand" ranks chains by mapped locations).',{key:str('Key (brand, operator, cuisine, shop, amenity, network, denomination…).',60,/^[A-Za-z0-9_:.-]+$/),query:opt(str('Only values containing this text.',60)),count:opt(int('How many (default 200, up to 5000).',1,5000))},
  async(a,{http})=>{const rows:any[]=[];const want=a.count||200;
   for(let page=1;rows.length<want&&page<=10;page++){const p=new URLSearchParams({key:a.key,sortname:'count',sortorder:'desc',page:String(page),rp:'500'});if(a.query)p.set('query',a.query);
    const r=await http.json(API+'key/values?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;const d=r.data||[];rows.push(...d.map((x:any)=>({value:x.value,objects:x.count,sharePct:Math.round(x.fraction*10000)/100})));if(d.length<500)break;}
   return {source:'OpenStreetMap taginfo, key '+a.key,rows:rows.slice(0,want).map((r,i)=>({rank:i+1,key:a.key,...r}))};}),
 tool('tag','How many OSM objects carry one tag (key=value), split into nodes, ways and relations.',{key:str('Key.',60,/^[A-Za-z0-9_:.-]+$/),value:str('Value (e.g. "Starbucks").',120)},
  async(a,{http})=>{const r=await http.json(API+'tag/stats?'+new URLSearchParams({key:a.key,value:a.value}),{cacheMs:24*3600_000}) as any;
   const by=Object.fromEntries((r.data||[]).map((x:any)=>[x.type,x.count]));return {source:'OpenStreetMap taginfo',rows:[{key:a.key,value:a.value,objects:by.all??0,nodes:by.nodes??0,ways:by.ways??0,relations:by.relations??0,dataUntil:r.data_until}]};}),
]};
})();

export const npi:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'npi',name:'NPI Registry (NPPES)',description:'The US National Plan and Provider Enumeration System: every HIPAA-covered healthcare provider (8M+ doctors, nurses, pharmacists, hospitals, clinics, pharmacies) with NPI number, specialty taxonomy, practice address and status.',tools:[
 tool('providers','Providers by specialty, place, name or type (up to 1,200 per query).',{taxonomy:opt(str('Specialty words (e.g. "Cardiology", "Pharmacy", "General Acute Care Hospital").',100)),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),city:opt(str('City.',60)),postalCode:opt(str('ZIP code (5 digits or prefix with *).',10)),organization:opt(str('Organisation name (trailing * as wildcard).',100)),lastName:opt(str('Individual\'s last name.',60)),type:opt(oneOf(['individual','organization'],'Individuals (NPI-1) or organisations (NPI-2).')),count:opt(int('How many (default 200, up to 1200).',1,1200))},
  async(a,{http})=>{const want=a.count||200;const rows:any[]=[];
   if(!a.taxonomy&&!a.organization&&!a.lastName&&!a.city&&!a.postalCode)throw Error('Give a specialty, organisation, last name, city or ZIP code.');
   for(let skip=0;rows.length<want&&skip<=1000;skip+=200){const p=new URLSearchParams({version:'2.1',limit:'200',skip:String(skip)});
    if(a.taxonomy)p.set('taxonomy_description',a.taxonomy);if(a.state)p.set('state',a.state);if(a.city)p.set('city',a.city);if(a.postalCode)p.set('postal_code',a.postalCode);if(a.organization)p.set('organization_name',a.organization);if(a.lastName)p.set('last_name',a.lastName);if(a.type)p.set('enumeration_type',a.type==='individual'?'NPI-1':'NPI-2');
    const r=await http.json('https://npiregistry.cms.hhs.gov/api/?'+p,{cacheMs:7*24*3600_000,timeoutMs:60_000}) as any;if(r.Errors)throw Error('NPI registry: '+(r.Errors[0]?.description||'error'));
    for(const x of r.results||[]){const b=x.basic||{};const loc=(x.addresses||[]).find((d:any)=>d.address_purpose==='LOCATION')||x.addresses?.[0]||{};const t=(x.taxonomies||[]).find((y:any)=>y.primary)||x.taxonomies?.[0]||{};
     rows.push({npi:x.number,type:x.enumeration_type==='NPI-2'?'organization':'individual',name:b.organization_name||[b.first_name,b.middle_name,b.last_name].filter(Boolean).join(' '),credential:b.credential||null,specialty:t.desc||null,taxonomyCode:t.code||null,city:loc.city||null,state:loc.state||null,postalCode:String(loc.postal_code||'').slice(0,5)||null,phone:loc.telephone_number||null,enumerated:b.enumeration_date||null,status:b.status||null});}
    if((r.results||[]).length<200)break;}
   return {source:'NPPES NPI Registry',rows:rows.slice(0,want)};}),
]};
})();

export const npsVisits:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://irmaservices.nps.gov/v3/rest/stats/visitation?';const H={headers:{Accept:'application/json'}};
return {id:'nps_visits',name:'US National Park Service visitor use statistics',description:'Official monthly recreation visits to every unit of the US National Park System (~400 parks, monuments, historic sites, seashores, parkways) since 1979.',tools:[
 tool('ranking','Park units ranked by recreation visits in a year (optionally only names containing a word, e.g. "NP" for national parks).',{year:int('Year.',1979,2100),type:opt(str('Words in the unit name (e.g. "NP", "NM", "NHP", "Seashore").',40)),count:opt(int('How many (default 100, up to 500).',1,500))},
  async(a,{http})=>{const r=await http.json(API+new URLSearchParams({startMonth:'1',startYear:String(a.year),endMonth:'12',endYear:String(a.year)}),{...H,cacheMs:7*24*3600_000,timeoutMs:120_000}) as any[];
   const m=new Map<string,{name:string;rec:number;non:number;months:number}>();for(const x of r||[]){const e=m.get(x.UnitCode)||{name:x.UnitName,rec:0,non:0,months:0};e.rec+=x.RecreationVisitors||0;e.non+=x.NonRecreationVisitors||0;e.months++;m.set(x.UnitCode,e);}
   const w=a.type?new RegExp('\\b'+a.type.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','i'):null;
   const rows=[...m].filter(([,e])=>!w||w.test(e.name)).map(([code,e])=>({unit:e.name,code,year:a.year,recreationVisits:e.rec,nonRecreationVisits:e.non,monthsReported:e.months})).sort((p,q)=>q.recreationVisits-p.recreationVisits);
   return {source:'NPS Visitor Use Statistics '+a.year,rows:rows.slice(0,a.count||100).map((x,i)=>({rank:i+1,...x}))};}),
 tool('series','Monthly recreation visits of given units over years.',{units:A.list('Unit codes (e.g. YELL, GRSM, GRCA).',20,4),from:int('From year.',1979,2100),to:int('To year.',1979,2100)},
  async(a,{http})=>{const r=await http.json(API+new URLSearchParams({unitCodes:a.units.join(','),startMonth:'1',startYear:String(a.from),endMonth:'12',endYear:String(a.to)}),{...H,cacheMs:7*24*3600_000,timeoutMs:120_000}) as any[];
   return {source:'NPS Visitor Use Statistics',rows:(r||[]).map(x=>({unit:x.UnitName,code:x.UnitCode,year:x.Year,month:x.Month,recreationVisits:x.RecreationVisitors,nonRecreationVisits:x.NonRecreationVisitors}))};}),
]};
})();

export const blsQcew:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://data.bls.gov/cew/data/api/';const DOC='https://data.bls.gov/cew/doc/titles/';
const OWN:Record<string,string>={total:'0',federal:'1',state:'2',local:'3',private:'5'};
const OWNN:Record<string,string>={'0':'Total covered','1':'Federal government','2':'State government','3':'Local government','5':'Private'};
const titles=async(http:any,kind:'area'|'industry')=>{const f=await import('@/app/raw/formats');const t=await http.text!(DOC+kind+'/'+kind+'_titles.csv',{cacheMs:30*24*3600_000});return new Map(f.csvRows(t).map((r:any)=>[r[kind+'_fips']??r[kind+'_code'],r[kind+'_title']]));};
const slice=async(http:any,year:number,kind:'area'|'industry',code:string)=>{const f=await import('@/app/raw/formats');let t:string;try{t=await http.text!(API+year+'/a/'+kind+'/'+code.replace(/-/g,'_')+'.csv',{cacheMs:7*24*3600_000,timeoutMs:120_000});}
 catch(e){throw Error('QCEW has no '+year+' annual file for '+kind+' '+code+' (not published yet, or the code does not exist that year: NAICS 2022 codes apply from 2022, e.g. software publishers 5112 became 513210). '+String((e as Error).message).slice(0,80));}return f.csvRows(t);};
const level=(fips:string)=>fips==='US000'?'nation':/^C\d{4}$/.test(fips)?'metro':/^CS\d{3}$/.test(fips)?'csa':/^\d\d000$/.test(fips)?'state':/^\d{5}$/.test(fips)&&!/999$/.test(fips)?'county':'other';
const n=(v:any)=>v==null||v===''?null:Number(v);
const row=(r:any,at:Map<string,string>,it:Map<string,string>)=>({area:String(at.get(r.area_fips)||r.area_fips).replace(/ -- Statewide$/,''),areaFips:r.area_fips,ownership:OWNN[r.own_code]||r.own_code,industry:String(it.get(r.industry_code)||r.industry_code).replace(/^(NAICS\s+)?[\d-]+\s+/,''),industryCode:r.industry_code,establishments:n(r.annual_avg_estabs),employment:n(r.annual_avg_emplvl),totalWages:n(r.total_annual_wages),avgWeeklyWage:n(r.annual_avg_wkly_wage),avgAnnualPay:n(r.avg_annual_pay),locationQuotient:n(r.lq_annual_avg_emplvl),employmentChangePct:n(r.oty_annual_avg_emplvl_pct_chg),suppressed:r.disclosure_code==='N',year:n(r.year)});
const BY:Record<string,string>={employment:'employment',wages:'totalWages',pay:'avgAnnualPay',establishments:'establishments',growth:'employmentChangePct',concentration:'locationQuotient'};
return {id:'bls_qcew',name:'BLS QCEW (employment and wages by county and industry)',description:'The Bureau of Labor Statistics\' Quarterly Census of Employment and Wages: establishments, jobs and wages of 95% of US jobs, from unemployment-insurance records, for the nation, states, metro areas and every county, by industry (NAICS) and ownership.',tools:[
 tool('areas','States, metro areas or counties ranked by jobs, total wages, average pay, establishments, job growth or concentration (location quotient) in one industry.',{year:int('Year (annual averages; published about 9 months after the year).',2001,2100),industry:opt(str('NAICS code as QCEW writes it (default 10 = all industries; e.g. "31-33" manufacturing, "5112" software publishers, "622" hospitals).',8,/^[0-9-]+$/)),level:oneOf(['state','metro','county'],'Areas.'),ownership:opt(oneOf(Object.keys(OWN),'Ownership (default total for all industries, private otherwise).')),state:opt(str('Only counties of this state (two-digit FIPS, e.g. "31" Nebraska).',2,/^\d\d$/)),by:oneOf(Object.keys(BY),'Rank by.'),count:opt(int('How many (default 100, up to 4000).',1,4000))},
  async(a,{http})=>{const ind=a.industry||'10';const own=OWN[a.ownership||(ind==='10'?'total':'private')];const [rows,at,it]=await Promise.all([slice(http,a.year,'industry',ind),titles(http,'area'),titles(http,'industry')]);
   const k=BY[a.by];const out=rows.filter((r:any)=>r.own_code===own&&level(r.area_fips)===a.level&&(!a.state||r.area_fips.startsWith(a.state))).map((r:any)=>row(r,at,it)).filter((r:any)=>!r.suppressed&&r[k]!=null&&(a.by!=='concentration'||r.employment>0)).sort((p:any,q:any)=>q[k]-p[k]);
   return {source:'BLS QCEW '+a.year+' annual averages',rows:out.slice(0,a.count||100).map((r:any,i:number)=>({rank:i+1,...r}))};}),
 tool('industries','Industries of one area (the nation, a state, metro or county) ranked by jobs, wages, pay, establishments, growth or concentration.',{year:int('Year.',2001,2100),area:str('QCEW area code: "US000" nation, state FIPS + "000" (e.g. "31000"), county FIPS (e.g. "31109"), metro "C" + first four CBSA digits (e.g. "C3070" Lincoln NE).',6,/^[A-Z0-9]{5,6}$/),digits:opt(oneOf(['sector','3','4','5','6'],'NAICS level (default sector).')),ownership:opt(oneOf(Object.keys(OWN),'Ownership (default private).')),by:oneOf(Object.keys(BY),'Rank by.'),count:opt(int('How many (default 100).',1,2000))},
  async(a,{http})=>{const own=OWN[a.ownership||'private'];const [rows,at,it]=await Promise.all([slice(http,a.year,'area',a.area),titles(http,'area'),titles(http,'industry')]);
   const lv=a.digits||'sector';const ok=(c:string)=>lv==='sector'?/^\d\d(-\d\d)?$/.test(c)&&c!=='10':c.length===Number(lv)&&/^\d+$/.test(c)&&!c.startsWith('10');
   const k=BY[a.by];const out=rows.filter((r:any)=>r.own_code===own&&ok(r.industry_code)).map((r:any)=>row(r,at,it)).filter((r:any)=>!r.suppressed&&r[k]!=null).sort((p:any,q:any)=>q[k]-p[k]);
   return {source:'BLS QCEW '+a.year+', '+(at.get(a.area)||a.area),rows:out.slice(0,a.count||100).map((r:any,i:number)=>({rank:i+1,...r}))};}),
]};
})();

export const countyHealth:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const URL=(y:number)=>'https://www.countyhealthrankings.org/sites/default/files/media/document/analytic_data'+y+'.csv';
const cache=new Map<number,{at:number;names:Map<string,string>;rows:any[]}>();
const load=async(year:number)=>{const c=cache.get(year);if(c&&Date.now()-c.at<6*3600_000)return c;const d=await import('@/app/raw/dump');
 let path:string;try{path=await d.dumpFile(URL(year),{maxAgeHours:30*24,maxMB:100,key:'chr-'+year+'.csv'});}catch{throw Error('No County Health Rankings analytic file for release year '+year+'.');}
 const {createReadStream}=await import('fs');const {createInterface}=await import('readline');let first='',second='';for await(const l of createInterface({input:createReadStream(path)})){if(!first)first=l;else{second=l;break;}}
 const h1=d.splitLine(first,','),h2=d.splitLine(second,',');const names=new Map<string,string>();h2.forEach((code,i)=>{const m=code.match(/^(v\d+)_rawvalue$/);if(m)names.set(m[1],String(h1[i]).replace(/ raw value$/i,''));});
 const rows:any[]=[];for await(const r of d.records(path,{skip:1}))rows.push(r);const out={at:Date.now(),names,rows};cache.set(year,out);return out;};
const resolve=(names:Map<string,string>,m:string)=>{if(/^v\d+$/i.test(m)&&names.has(m.toLowerCase()))return m.toLowerCase();const w=m.toLowerCase();const hit=[...names].find(([,n])=>n.toLowerCase()===w)||[...names].find(([,n])=>n.toLowerCase().includes(w));if(!hit)throw Error('No measure "'+m+'"; see measures.');return hit[0];};
return {id:'county_health',name:'County Health Rankings',description:'The University of Wisconsin Population Health Institute\'s County Health Rankings & Roadmaps: ~90 health measures for every US county and state — premature death, life expectancy, obesity, smoking, uninsured, physicians per person, overdose deaths, income inequality, air pollution, broadband and more — compiled yearly from CDC, Census and other federal data.',tools:[
 tool('measures','The measures of a release year with their codes.',{year:int('Release year (data years are 1–4 years earlier).',2020,2100)},
  async a=>{const {names}=await load(a.year);return {source:'County Health Rankings '+a.year,rows:[...names].map(([code,name])=>({code,measure:name}))};}),
 tool('counties','Counties (or states) ranked by one measure, highest or lowest first, optionally within one state.',{year:int('Release year.',2020,2100),measure:str('Measure name or code (e.g. "Life Expectancy", "Adult Obesity", "v147").',80),order:oneOf(['high','low'],'Highest or lowest values first.'),level:opt(oneOf(['county','state'],'Counties (default) or states.')),state:opt(str('Only this state\'s counties (two letters).',2,/^[A-Z]{2}$/)),count:opt(int('How many (default 100, up to 3200).',1,3200))},
  async a=>{const {names,rows}=await load(a.year);const code=resolve(names,a.measure);const lv=a.level||'county';
   const out=rows.filter(r=>(lv==='state'?r.countycode==='000'&&r.statecode!=='00':r.countycode!=='000')&&(!a.state||r.state===a.state)).map(r=>({area:r.county,state:r.state,fips:r.fipscode,value:r[code+'_rawvalue']==null?null:Number(r[code+'_rawvalue']),numerator:r[code+'_numerator']==null?null:Number(r[code+'_numerator']),denominator:r[code+'_denominator']==null?null:Number(r[code+'_denominator']),ciLow:r[code+'_cilow']==null?null:Number(r[code+'_cilow']),ciHigh:r[code+'_cihigh']==null?null:Number(r[code+'_cihigh'])})).filter(r=>r.value!=null&&Number.isFinite(r.value));
   out.sort((p,q)=>a.order==='high'?q.value!-p.value!:p.value!-q.value!);
   return {source:'County Health Rankings '+a.year+': '+names.get(code),measure:names.get(code),code,rows:out.slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}))};}),
]};
})();

export const opportunityInsights:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const U='https://opportunityinsights.org/wp-content/uploads/';
const table=async(http:any,path:string)=>{const d=await import('@/app/raw/dump');const t:string=await http.text!(U+path,{cacheMs:30*24*3600_000,timeoutMs:120_000});const lines=t.split(/\r\n|\r|\n/).filter(Boolean);const h=d.splitLine(lines[0],',');
 return lines.slice(1).map(l=>{const f=d.splitLine(l,',');return Object.fromEntries(h.map((k,i)=>[k,f[i]===''||f[i]===undefined?null:f[i]]));});};
const n=(v:any)=>v==null?null:Number(v);
const COL:Record<string,string>={mobility:'mr_kq5_pq1',top1Mobility:'mr_ktop1_pq1',successRate:'kq5_cond_parq1',lowIncomeAccess:'par_q1',parentIncome:'par_median',childIncome:'k_median',richAccess:'par_top1pc'};
const CTY:Record<string,string>={income:'kfr_pooled_pooled_p25',incarceration:'jail_pooled_pooled_p25',incomeBlack:'kfr_black_pooled_p25',incomeWhite:'kfr_white_pooled_p25',incomeHispanic:'kfr_hisp_pooled_p25'};
return {id:'opportunity_insights',name:'Opportunity Insights (social mobility)',description:'Research data of Raj Chetty\'s Opportunity Insights team (Harvard/Brown) from anonymised tax records: for every US college, how many students come from poor families and how many reach the top fifth (mobility rate); for every US county, the adult income and incarceration of children who grew up there in low-income families.',tools:[
 tool('colleges','Colleges ranked by mobility rate (share of students from the bottom fifth who reach the top fifth), success rate, low-income access, median parent or child income.',{by:oneOf(Object.keys(COL),'Rank by.'),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),minStudents:opt(int('Only colleges with at least this many students per cohort (default 300).',0,100000)),count:opt(int('How many (default 100, up to 2200).',1,2200))},
  async(a,{http})=>{const rows=(await table(http,'2018/03/mrc_table1.csv')).filter((r:any)=>(!a.state||r.state===a.state)&&(n(r.count)||0)>=(a.minStudents??300)).map((r:any)=>({college:r.name,state:r.state,commutingZone:r.czname,studentsPerCohort:Math.round(n(r.count)||0),parentMedianIncome:n(r.par_median),childMedianIncome:n(r.k_median),lowIncomeAccess:n(r.par_q1),richAccess:n(r.par_top1pc),successRate:n(r.kq5_cond_parq1),mobility:n(r.mr_kq5_pq1),top1Mobility:n(r.mr_ktop1_pq1),opeid:r.super_opeid}));
   const k=a.by==='parentIncome'?'parentMedianIncome':a.by==='childIncome'?'childMedianIncome':a.by;
   return {source:'Opportunity Insights, Mobility Report Cards (Chetty et al. 2017), 1980–82 birth cohorts',rows:rows.filter((r:any)=>r[k]!=null).sort((p:any,q:any)=>q[k]-p[k]).slice(0,a.count||100).map((r:any,i:number)=>({rank:i+1,...r}))};}),
 tool('counties','Counties ranked by the adult outcomes of children who grew up there in low-income (25th percentile) families: income rank, by race, or incarceration.',{by:oneOf(Object.keys(CTY),'Measure.'),order:opt(oneOf(['high','low'],'Highest (default) or lowest first.')),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),count:opt(int('How many (default 100, up to 3200).',1,3200))},
  async(a,{http})=>{const [o,x]=await Promise.all([table(http,'2018/10/county_outcomes_simple.csv'),table(http,'2018/04/cty_cz_st_crosswalk.csv')]);const names=new Map(x.map((r:any)=>[String(r.cty),r]));
   const col=CTY[a.by];const rows=o.map((r:any)=>{const fips=String(Number(r.state)*1000+Number(r.county));const c:any=names.get(fips)||{};return {county:c.county_name||null,state:c.stateabbrv||null,fips:fips.padStart(5,'0'),commutingZone:r.czname,value:n(r[col]),standardError:n(r[col+'_se']),children:Math.round(n(r.pooled_pooled_count)||0)};})
    .filter((r:any)=>r.value!=null&&(!a.state||r.state===a.state));
   rows.sort((p:any,q:any)=>a.order==='low'?p.value-q.value:q.value-p.value);
   return {source:'Opportunity Insights, Opportunity Atlas county outcomes (children born 1978–83)',measure:a.by.startsWith('income')?'mean adult household income percentile rank (0–1) of children with parents at the 25th percentile':'share incarcerated on 1 April 2010 among children with parents at the 25th percentile',rows:rows.slice(0,a.count||100).map((r:any,i:number)=>({rank:i+1,...r}))};}),
]};
})();

export const dsld:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://api.ods.od.nih.gov/dsld/v9/';
const search=async(http:any,q:string,max:number,brand?:string)=>{const out:any[]=[];let total=0;
 for(let from=0;out.length<max&&from<10000;from+=1000){const p=new URLSearchParams({q,size:String(Math.min(1000,max-out.length)),from:String(from)});if(brand)p.set('brand',brand);
  const r=await http.json(API+'search-filter?'+p,{cacheMs:7*24*3600_000,timeoutMs:90_000}) as any;total=r.stats?.count||0;const h=r.hits||[];out.push(...h);if(h.length<1000)break;}
 return {total,hits:out};};
const row=(h:any)=>{const s=h._source||{};return {id:Number(h._id),product:s.fullName,brand:s.brandName,type:s.productType?.langualCodeDescription||null,form:s.physicalState?.langualCodeDescription||null,onMarket:s.offMarket!==1,entryDate:s.entryDate||null,ingredients:(s.allIngredients||[]).filter((i:any)=>i.category!=='other'&&i.category!=='sugar').map((i:any)=>i.name).slice(0,12).join('; '),url:'https://dsld.od.nih.gov/label/'+h._id};};
return {id:'dsld',name:'NIH Dietary Supplement Label Database',description:'The NIH Office of Dietary Supplements\' database of 200,000+ US dietary supplement labels (on and off market): product, brand, form, ingredients and amounts per serving, claims and label images.',tools:[
 tool('products','Supplement products matching words (ingredient, product or brand), optionally one brand; on-market only unless asked.',{query:str('Words, e.g. "creatine", "vitamin d3 5000", "ashwagandha".',120),brand:opt(str('Brand name as on the label.',80)),offMarket:opt(A.bool('Include products no longer sold.')),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async(a,{http})=>{const {total,hits}=await search(http,a.query,a.offMarket?(a.count||100):Math.min(10000,(a.count||100)*3),a.brand);const rows=hits.map(row).filter(r=>a.offMarket||r.onMarket);
   return {source:'NIH Dietary Supplement Label Database',total,rows:rows.slice(0,a.count||100)};}),
 tool('brands','Brands ranked by how many on-market products match the words.',{query:str('Words (ingredient or product type).',120),count:opt(int('How many (default 50).',1,1000))},
  async(a,{http})=>{const {total,hits}=await search(http,a.query,10000);const g=new Map<string,{products:number;onMarket:number}>();
   for(const h of hits){const r=row(h);const x=g.get(r.brand)||{products:0,onMarket:0};x.products++;if(r.onMarket)x.onMarket++;g.set(r.brand,x);}
   return {source:'NIH Dietary Supplement Label Database',matched:total,scanned:hits.length,rows:[...g].map(([brand,x])=>({brand,...x})).sort((p,q)=>q.onMarket-p.onMarket||q.products-p.products).slice(0,a.count||50).map((r,i)=>({rank:i+1,...r}))};}),
 tool('labels','Full label of products by id: serving size and every ingredient with its amount per serving and % daily value.',{ids:A.list('Label ids from products.',20,12)},
  async(a,{http})=>{const rows:any[]=[];for(const id of a.ids){const l=await http.json(API+'label/'+encodeURIComponent(id),{cacheMs:30*24*3600_000}) as any;const ss=(l.servingSizes||[])[0];
   const walk=(list:any[],parent?:string)=>{for(const i of list||[]){const q=(i.quantity||[])[0];rows.push({id:l.id,product:l.fullName,brand:l.brandName,servingSize:ss?(ss.minQuantity??ss.quantity)+' '+(ss.unit||''):null,ingredient:i.name,partOf:parent||null,amount:q?.quantity??null,unit:q?.unit||null,dailyValuePct:q?.dailyValueTargetGroup?.[0]?.percent??null,forms:(i.forms||[]).map((f:any)=>f.name).join('; ')||null});walk(i.nestedRows,i.name);}};
   walk(l.ingredientRows);}
   return {source:'NIH Dietary Supplement Label Database',rows};}),
]};
})();
