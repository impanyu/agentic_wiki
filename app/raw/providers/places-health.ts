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

export const censusPopest:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const B='https://www2.census.gov/programs-surveys/popest/datasets/';
let vint:{at:number;v:string;last:number}|null=null;
const vintage=async(http:any)=>{if(vint&&Date.now()-vint.at<24*3600_000)return vint;const h=await http.text(B,{cacheMs:24*3600_000}) as string;
 const l=[...h.matchAll(/href="2020-(20\d\d)\/"/g)].map(m=>Number(m[1])).sort((p,q)=>q-p);if(!l.length)throw Error('Census population estimates: no 2020-YYYY vintage folder found.');vint={at:Date.now(),v:'2020-'+l[0],last:l[0]};return vint;};
const FILES:Record<string,(y:number)=>string>={state:y=>'state/totals/NST-EST'+y+'-ALLDATA.csv',county:y=>'counties/totals/co-est'+y+'-alldata.csv',metro:y=>'metro/totals/cbsa-est'+y+'-alldata.csv',city:y=>'cities/totals/sub-est'+y+'.csv'};
const cache=new Map<string,{at:number;rows:any[]}>();
const load=async(http:any,kind:string)=>{const v=await vintage(http);const k=kind+v.last;const c=cache.get(k);if(c&&Date.now()-c.at<12*3600_000)return {rows:c.rows,last:v.last};const d=await import('@/app/raw/dump');
 const path=await d.dumpFile(B+v.v+'/'+FILES[kind](v.last),{maxAgeHours:30*24,maxMB:60,key:'popest-'+k+'.csv'});const rows:any[]=[];
 for await(const r of d.records(path)){const pop:Record<number,number>={};for(let y=2020;y<=v.last;y++)pop[y]=Number(r['POPESTIMATE'+y])||0;const L=(x:string)=>d.num(r[x+v.last]!)??null;
  let name:string,state:string|null=null,code:string,level:string;
  if(kind==='state'){if(r.SUMLEV!=='040')continue;name=r.NAME!;code=r.STATE!;level='state';}
  else if(kind==='county'){if(r.SUMLEV!=='050')continue;name=r.CTYNAME!;state=r.STNAME!;code=r.STATE!+r.COUNTY!;level='county';}
  else if(kind==='metro'){if(r.LSAD!=='Metropolitan Statistical Area'&&r.LSAD!=='Micropolitan Statistical Area')continue;name=r.NAME!;code=r.CBSA!;level=r.LSAD!.startsWith('Metro')?'metropolitan':'micropolitan';}
  else{if(r.SUMLEV!=='162'&&r.SUMLEV!=='170')continue;if(r.SUMLEV==='170'&&r.FUNCSTAT!=='A')continue;name=r.NAME!;state=r.STNAME!;code=r.STATE!+r.PLACE!;level=r.SUMLEV==='170'?'consolidated city':'incorporated place';}
  rows.push({name,state,code,level,pop,births:L('BIRTHS'),deaths:L('DEATHS'),internationalMigration:L('INTERNATIONALMIG'),domesticMigration:L('DOMESTICMIG')});}
 cache.set(k,{at:Date.now(),rows});return {rows,last:v.last};};
const BY=['population','change','growthPct','births','deaths','internationalMigration','domesticMigration'];
const F={by:opt(oneOf(BY,'Rank by: population (default), change or growth % between from and year, or the latest year\'s births, deaths, international or domestic migration.')),year:opt(int('Estimate year (default the latest).',2020,2100)),from:opt(int('Start year for change and growth (default 2020).',2020,2100)),order:opt(oneOf(['high','low'],'Highest (default) or lowest first.')),minPopulation:opt(int('Only places with at least this population (default 0; 10,000 for growth among cities).',0,1e9)),count:opt(int('How many (default 100, up to 20000).',1,20000))};
const rank=(rows:any[],a:any,last:number)=>{const y=Math.min(a.year||last,last),f=a.from||2020;const by=a.by||'population';
 const out=rows.map(r=>({...r,population:r.pop[y]??null,populationFrom:r.pop[f]??null})).map(r=>({name:r.name,state:r.state,code:r.code,level:r.level,year:y,population:r.population,from:f,populationFrom:r.populationFrom,change:r.population!=null&&r.populationFrom!=null?r.population-r.populationFrom:null,growthPct:r.populationFrom?Math.round((r.population/r.populationFrom-1)*10000)/100:null,births:r.births,deaths:r.deaths,internationalMigration:r.internationalMigration,domesticMigration:r.domesticMigration}))
  .filter(r=>(r as any)[by]!=null&&(r.population??0)>=(a.minPopulation??(by==='growthPct'&&r.level!=='state'?10000:0)));
 return out.sort((p:any,q:any)=>a.order==='low'?p[by]-q[by]:q[by]-p[by]).slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}));};
const run=(kind:string,label:string)=>async(a:any,{http}:any)=>{const {rows,last}=await load(http,kind);return {source:'US Census Bureau population estimates (vintage '+last+'), '+label,rows:rank(rows.filter(r=>!a.state||(r.state||'').toLowerCase()===a.state.toLowerCase()||(kind==='metro'&&r.name.endsWith(', '+a.state))),a,last)};};
return {id:'census_popest',name:'US Census population estimates',description:'The Census Bureau\'s official yearly population estimates since the 2020 census for every state, county, metro area and city or town, with births, deaths and international and domestic migration — the numbers used for federal funding and the standard city-size rankings.',tools:[
 tool('states','States ranked by population, growth or its components.',F,run('state','states')),
 tool('counties','Counties ranked by population, growth or its components.',{...F,state:opt(str('Only this state (full name).',40))},run('county','counties')),
 tool('metros','Metro and micro areas ranked by population, growth or its components.',{...F,state:opt(str('Only areas whose name ends with this state code (e.g. TX).',2))},run('metro','metro and micropolitan areas')),
 tool('cities','Cities and towns (incorporated places) ranked by population or growth.',{...F,state:opt(str('Only this state (full name).',40))},run('city','incorporated places')),
]};
})();

export const climateAtAGlance:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const C='https://www.ncei.noaa.gov/access/monitoring/climate-at-a-glance/';
const PARAMS=['tavg','tmax','tmin','pcp'];const MEANS:Record<string,string>={tavg:'average temperature (°F)',tmax:'average daily high (°F)',tmin:'average daily low (°F)',pcp:'precipitation (inches)',cdd:'cooling degree days',hdd:'heating degree days',pdsi:'Palmer drought severity index'};
const STATES=['AL','AZ','AR','CA','CO','CT','DE','FL','GA','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'];
const last=()=>{const d=new Date(Date.now()-40*86400_000);return {y:d.getUTCFullYear(),m:d.getUTCMonth()+1};};
const P={param:oneOf(PARAMS,'Measure: tavg average temperature, tmax daily highs, tmin daily lows, pcp precipitation.'),year:opt(int('Year the period ends in (default the latest).',1895,2100)),month:opt(int('Month the period ends in (default December, or the latest month this year).',1,12)),months:opt(int('Period length in months (1-12, 18, 24, 36, 48, 60; default 12).',1,60))};
const map=async(http:any,level:string,a:any)=>{const l=last();let y=a.year||l.y,m=a.month||(y===l.y?l.m:12);if(y===l.y&&m>l.m)m=l.m;const n=a.months||12;
 const r=await http.json(C+level+'/mapping/110-'+a.param+'-'+y+String(m).padStart(2,'0')+'-'+n+'.json',{cacheMs:24*3600_000,timeoutMs:60_000}) as any;
 return {title:r.description?.title,years:Number(String(r.description?.['period of record']||'').split(' ')[0])||null,data:Object.entries(r.data||{}) as [string,any][]};};
const order=(rows:any[],a:any)=>rows.sort((p,q)=>a.by==='anomaly'?(a.order==='low'?p.anomaly-q.anomaly:q.anomaly-p.anomaly):(a.order==='low'?p.value-q.value:q.value-p.value)).slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}));
const R={by:opt(oneOf(['value','anomaly'],'Rank by the value or its departure from the 1901-2000 average (default value).')),order:opt(oneOf(['high','low'],'Highest (default) or lowest first.')),count:opt(int('How many (default 100, up to 3200).',1,3200))};
return {id:'climate_at_a_glance',name:'NOAA Climate at a Glance',description:'NOAA NCEI\'s Climate at a Glance: temperature and precipitation for every contiguous US state and county for any month or multi-month period since 1895, with the departure from the 20th-century average and the period\'s rank in the record.',tools:[
 tool('states','Contiguous US states ranked by temperature or precipitation for a period.',{...P,...R},
  async(a,{http})=>{const r=await map(http,'statewide',a);return {source:'NOAA NCEI Climate at a Glance: '+r.title,rows:order(r.data.map(([,v])=>({state:v.state,stateCode:v.stateAbbr,value:v.value,anomaly:v.anomaly,normal:v.mean,recordRank:v.rank,yearsOfRecord:r.years,percentOfNormal:v.pctavg??null})),a)};}),
 tool('counties','Contiguous US counties ranked by temperature or precipitation for a period.',{...P,...R,state:opt(str('Only this state (two letters).',2,/^[A-Z]{2}$/))},
  async(a,{http})=>{const r=await map(http,'county',a);return {source:'NOAA NCEI Climate at a Glance: '+r.title,rows:order(r.data.filter(([,v])=>!a.state||v.stateAbbr===a.state).map(([k,v])=>({county:v.name,state:v.stateAbbr,code:k,value:v.value,anomaly:v.anomaly,normal:v.mean,recordRank:v.rank,yearsOfRecord:r.years})),a)};}),
 tool('history','One state\'s (or the contiguous US\'s) yearly or monthly series since 1895.',{state:str('State (two letters) or US.',2,/^[A-Z]{2}$/),param:oneOf(Object.keys(MEANS),'Measure: tavg, tmax, tmin, pcp, cdd, hdd, pdsi.'),month:opt(int('Month the period ends in (default 12).',1,12)),months:opt(int('Period length in months (default 12 = calendar year).',1,60)),from:opt(int('From year (default 1895).',1895,2100))},
  async(a,{http})=>{const i=STATES.indexOf(a.state);const code=a.state==='US'?null:i<0?null:i+1;if(a.state!=='US'&&!code)throw Error('Climate at a Glance covers the 48 contiguous states (not AK, HI) and US.');
   const l=last();const url=a.state==='US'?C+'national/time-series/110/'+a.param+'/'+(a.months||12)+'/'+(a.month||12)+'/'+(a.from||1895)+'-'+l.y+'.json':C+'statewide/time-series/'+code+'/'+a.param+'/'+(a.months||12)+'/'+(a.month||12)+'/'+(a.from||1895)+'-'+l.y+'.json';
   const r=await http.json(url,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;const rows=Object.entries(r.data||{}).map(([k,v]:any)=>({year:Number(k.slice(0,4)),month:Number(k.slice(4)),value:v.value,anomaly:v.anomaly??null}));
   return {source:'NOAA NCEI Climate at a Glance: '+(r.description?.title||''),units:r.description?.units||MEANS[a.param],rows};}),
]};
})();

// The data.cms.gov catalog: each dataset family (title before " : ") with its newest release that has a data API.
type CmsFamily={title:string;id:string;version:string;description:string;versions:number};
let cmsCat:{at:number;f:Map<string,CmsFamily>}|null=null;
const cmsFamilies=async()=>{if(cmsCat&&Date.now()-cmsCat.at<24*3600_000)return cmsCat.f;const d=await import('@/app/raw/dump');const path=await d.dumpFile('https://data.cms.gov/data.json',{maxAgeHours:7*24,maxMB:80,key:'cms-data-catalog.json'});
 const j=JSON.parse(await (await import('fs/promises')).readFile(path,'utf8'));const f=new Map<string,CmsFamily>();
 for(const x of j.dataset||[]){const [title,version='']=String(x.title).split(' : ');const u=(x.distribution||[]).map((y:any)=>y.accessURL).find((y:string)=>/data-api\/v1\/dataset\/[^/]+\/data$/.test(y||''));if(!u)continue;
  const id=u.match(/dataset\/([^/]+)\/data/)![1];const o=f.get(title);if(!o||version>o.version)f.set(title,{title,id,version,description:String(x.description||'').slice(0,400),versions:(o?.versions||0)+1});else o.versions++;}
 cmsCat={at:Date.now(),f};return f;};

export const medicareDrugs:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const TITLE={d:'Medicare Part D Spending by Drug',b:'Medicare Part B Spending by Drug'} as const;
const ids=async()=>{const f=await cmsFamilies();const out:Record<string,string>={};for(const [k,t] of Object.entries(TITLE)){const x=f.get(t);if(x)out[k]=x.id;}return out;};
const cache=new Map<string,{at:number;rows:any[]}>();
const load=async(http:any,part:'d'|'b')=>{const c=cache.get(part);if(c&&Date.now()-c.at<24*3600_000)return c.rows;const id=(await ids())[part];if(!id)throw Error('CMS catalog has no '+TITLE[part]+' dataset.');
 const rows:any[]=[];for(let off=0;off<100000;off+=5000){const r=await http.json('https://data.cms.gov/data-api/v1/dataset/'+id+'/data?size=5000&offset='+off,{cacheMs:7*24*3600_000,timeoutMs:120_000}) as any[];rows.push(...r);if(r.length<5000)break;}
 cache.set(part,{at:Date.now(),rows});return rows;};
const BY=['spending','claims','beneficiaries','spendingPerBeneficiary','spendingPerClaim','spendingGrowthPct'];
const F={year:opt(int('Year (default the latest in the file).',2010,2100)),by:opt(oneOf(BY,'Rank by total spending (default), claims, beneficiaries, spending per beneficiary or per claim, or growth in spending over the year.')),query:opt(str('Only drugs whose brand or generic name contains this.',60)),minBeneficiaries:opt(int('Only drugs with at least this many beneficiaries (default 0; 1,000 for per-person and growth rankings).',0,1e8)),count:opt(int('How many (default 100, up to 15000).',1,15000))};
const run=(part:'d'|'b')=>async(a:any,{http}:any)=>{const all=await load(http,part);const years=Object.keys(all[0]||{}).map(k=>k.match(/^Tot_Spndng_(\d{4})$/)?.[1]).filter(Boolean).map(Number).sort();const y=a.year||years[years.length-1];
 if(!years.includes(y))throw Error('Years in this file: '+years.join(', '));const n=(r:any,k:string,yy=y)=>{const v=Number(r[k+'_'+yy]);return isFinite(v)&&r[k+'_'+yy]!==''?v:null;};
 const by=a.by||'spending';const min=a.minBeneficiaries??(/Per|Growth/.test(by)?1000:0);
 const rows=all.filter(r=>(part==='b'||r.Mftr_Name==='Overall')&&(!a.query||(r.Brnd_Name+' '+r.Gnrc_Name).toLowerCase().includes(a.query.toLowerCase()))).map(r=>{const s=n(r,'Tot_Spndng'),p=n(r,'Tot_Spndng',y-1),b=n(r,'Tot_Benes'),c=n(r,'Tot_Clms');
  return {brand:String(r.Brnd_Name).replace(/\*$/,''),generic:String(r.Gnrc_Name).replace(/\*$/,''),...(part==='b'?{hcpcs:r.HCPCS_Cd,description:r.HCPCS_Desc}:{manufacturers:Number(r.Tot_Mftr)||null}),year:y,spending:s,claims:c,beneficiaries:b,
   spendingPerBeneficiary:s!=null&&b?Math.round(s/b):null,spendingPerClaim:s!=null&&c?Math.round(s/c*100)/100:null,spendingYearBefore:p,spendingGrowthPct:s!=null&&p?Math.round((s/p-1)*1000)/10:null};})
  .filter(r=>(r as any)[by]!=null&&(r.beneficiaries??0)>=min&&(by!=='spendingGrowthPct'||(r.spendingYearBefore??0)>=1e6)).sort((p:any,q:any)=>q[by]-p[by]).slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}));
 return {source:'CMS '+TITLE[part]+', '+y,rows};};
return {id:'medicare_drugs',name:'Medicare drug spending (Part D and Part B)',description:'CMS\'s yearly Medicare spending by drug: for every prescription drug in Part D (pharmacy) and every drug administered by doctors in Part B, total spending, claims, beneficiaries and spending per person over five years — the official ranking of which drugs cost Medicare most.',tools:[
 tool('partD','Prescription drugs (Medicare Part D, pharmacy) ranked by spending, use or growth.',F,run('d')),
 tool('partB','Drugs given in doctors\' offices and outpatient clinics (Medicare Part B) ranked by spending, use or growth.',F,run('b')),
]};
})();

export const cmsData:ProviderDef=(()=>{
const {str,int,opt,list}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://data.cms.gov/data-api/v1/dataset/';
const resolve=async(name:string)=>{if(/^[0-9a-f-]{36}$/.test(name))return {id:name,title:name,version:''};const f=await cmsFamilies();const x=f.get(name)||[...f.values()].find(v=>v.title.toLowerCase()===name.toLowerCase())||[...f.values()].find(v=>v.title.toLowerCase().includes(name.toLowerCase()));
 if(!x)throw Error('No data.cms.gov dataset named like "'+name+'"; use datasets to search.');return x;};
const num=(v:any)=>typeof v==='string'&&/^-?(0|[1-9]\d*)(\.\d+)?$/.test(v)&&v.length<16?Number(v):v===''?null:v;// keeps codes with leading zeros (CCN, ZIP, FIPS) as text
return {id:'cms_data',name:'data.cms.gov (Medicare and Medicaid datasets)',description:'The Centers for Medicare & Medicaid Services\' data catalog: ~160 dataset families (Medicare inpatient and outpatient hospitals, physicians and practitioners, prescribers, nursing homes and their owners, durable equipment, Part D, Medicaid drug spending, enrollment…), each released yearly, with filtering and sorting at the source.',tools:[
 tool('datasets','Dataset families matching words, with their newest release.',{query:opt(str('Words in the title (default all).',80))},
  async a=>{const f=await cmsFamilies();const q=(a.query||'').toLowerCase().split(/\s+/).filter(Boolean);
   return {source:'data.cms.gov catalog',rows:[...f.values()].filter(x=>q.every((w:string)=>(x.title+' '+x.description).toLowerCase().includes(w))).sort((p,q2)=>p.title.localeCompare(q2.title)).map(x=>({dataset:x.title,latest:x.version,releases:x.versions,id:x.id,description:x.description}))};}),
 tool('columns','Column names of a dataset with an example row.',{dataset:str('Dataset family title (or its id).',200)},
  async(a,{http})=>{const x=await resolve(a.dataset);const [r]=await http.json(API+x.id+'/data?size=1',{cacheMs:7*24*3600_000}) as any[];const st=await http.json(API+x.id+'/data/stats',{cacheMs:7*24*3600_000}) as any;
   return {source:'data.cms.gov: '+x.title+' '+x.version,totalRows:st?.total_rows??null,rows:Object.entries(r||{}).map(([column,example])=>({column,example}))};}),
 tool('rows','Rows of a dataset\'s newest release, filtered by exact column values and sorted by a column at the source.',{dataset:str('Dataset family title (or its id).',200),filters:opt(list('Exact matches as "Column=value" (e.g. Rndrng_Prvdr_State_Abrvtn=NE).',10,200)),sort:opt(str('Column to sort by; prefix with - for highest first (e.g. -Tot_Dschrgs).',80)),columns:opt(list('Only these columns.',40,80)),keyword:opt(str('Full-text keyword.',80)),count:opt(int('How many (default 100, up to 5000).',1,5000)),offset:opt(int('Skip this many rows.',0,10000000))},
  async(a,{http})=>{const x=await resolve(a.dataset);const p:string[]=['size='+(a.count||100),'offset='+(a.offset||0)];
   for(const f of a.filters||[]){const i=f.indexOf('=');if(i<1)throw Error('Filter "'+f+'" must look like Column=value.');p.push('filter['+encodeURIComponent(f.slice(0,i).trim())+']='+encodeURIComponent(f.slice(i+1).trim()));}
   if(a.sort)p.push('sort='+encodeURIComponent(a.sort));if(a.columns)p.push('column='+a.columns.map(encodeURIComponent).join(','));if(a.keyword)p.push('keyword='+encodeURIComponent(a.keyword));
   const r=await http.json(API+x.id+'/data?'+p.join('&'),{cacheMs:24*3600_000,timeoutMs:120_000}) as any[];
   return {source:'data.cms.gov: '+x.title+' '+x.version,rows:r.map(o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,num(v)])))};}),
]};
})();

export const medicaidDrugs:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const META='https://data.medicaid.gov/api/1/metastore/schemas/dataset/items?show-reference-ids=false';
let years:{at:number;m:Map<number,string>}|null=null;
const yearIds=async(http:any)=>{if(years&&Date.now()-years.at<24*3600_000)return years.m;const l=await http.json(META,{cacheMs:24*3600_000,timeoutMs:120_000}) as any[];const m=new Map<number,string>();
 for(const x of l){const y=String(x.title).match(/^State Drug Utilization Data (\d{4})$/);if(y)m.set(Number(y[1]),x.identifier);}years={at:Date.now(),m};return m;};
const qcache=new Map<string,{at:number;rows:any[]}>();
const MEAS:Record<string,string>={spending:'total_amount_reimbursed',medicaidSpending:'medicaid_amount_reimbursed',prescriptions:'number_of_prescriptions',units:'units_reimbursed'};
const query=async(http:any,year:number|undefined,body:any)=>{const m=await yearIds(http);const y=year||Math.max(...m.keys());const id=m.get(y);if(!id)throw Error('Years available: '+[...m.keys()].sort().join(', '));
 const b={...body,count:false,schema:false,results:true};const k=id+JSON.stringify(b);const c=qcache.get(k);if(c&&Date.now()-c.at<24*3600_000)return {y,rows:c.rows};
 const d=await import('@/app/raw/dump');const r=await d.postJson('https://data.medicaid.gov/api/1/datastore/query/'+id+'/0',b,{timeoutMs:180_000,maxMB:20});const rows=(r.results||[]) as any[];
 if(qcache.size>200)qcache.clear();qcache.set(k,{at:Date.now(),rows});return {y,rows};};
const props=()=>[...Object.entries(MEAS).map(([alias,col])=>({expression:{operator:'sum',operands:[col]},alias}))];
const F={year:opt(int('Year (default the latest; the current year fills in quarter by quarter).',1991,2100)),by:opt(oneOf(Object.keys(MEAS),'Rank by total reimbursed (default), the Medicaid share of it, prescriptions or units.')),quarter:opt(int('Only this quarter.',1,4))};
const cond=(a:any,extra:any[])=>[...extra,...(a.quarter?[{property:'quarter',value:String(a.quarter),operator:'='}]:[])];
const nums=(r:any)=>Object.fromEntries(Object.keys(MEAS).map(k=>[k,r[k]!=null?Math.round(Number(r[k])):null]));
return {id:'medicaid_drugs',name:'Medicaid State Drug Utilization Data',description:'CMS\'s State Drug Utilization Data: every outpatient prescription paid by Medicaid, by state, drug (NDC) and quarter since 1991 — amounts reimbursed, prescriptions and units, aggregated at the source into drug and state rankings.',tools:[
 tool('drugs','Drugs ranked by Medicaid reimbursement or prescriptions, nationally or in one state.',{...F,state:opt(str('State (two letters; default the national total).',2,/^[A-Z]{2}$/)),query:opt(str('Only product names containing this.',40)),count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async(a,{http})=>{const by=a.by||'spending';const c=cond(a,[{property:'state',value:a.state||'XX',operator:'='},...(a.query?[{property:'product_name',value:'%'+a.query.toUpperCase()+'%',operator:'like'}]:[])]);
   const {y,rows}=await query(http,a.year,{properties:['product_name',...props()],groupings:['product_name'],conditions:c,sorts:[{property:by,order:'desc'}],limit:Math.min(5000,(a.count||100)*3)});
   const m=new Map<string,any>();for(const r of rows){const k=String(r.product_name||'').trim().toUpperCase();const x=m.get(k)||{drug:k,...Object.fromEntries(Object.keys(MEAS).map(n=>[n,0]))};for(const n of Object.keys(MEAS))x[n]+=Number(r[n])||0;m.set(k,x);}
   const out=[...m.values()].sort((p,q)=>q[by]-p[by]).slice(0,a.count||100).map((x,i)=>({rank:i+1,drug:x.drug,...nums(x),spendingPerPrescription:x.prescriptions?Math.round(x.spending/x.prescriptions*100)/100:null}));
   return {source:'CMS State Drug Utilization Data '+y+(a.quarter?' Q'+a.quarter:'')+', '+(a.state||'all states'),rows:out};}),
 tool('states','States ranked by Medicaid drug reimbursement or prescriptions, optionally for one drug.',{...F,query:opt(str('Only product names containing this.',40))},
  async(a,{http})=>{const by=a.by||'spending';const c=cond(a,a.query?[{property:'product_name',value:'%'+a.query.toUpperCase()+'%',operator:'like'}]:[]);
   const {y,rows}=await query(http,a.year,{properties:['state',...props()],groupings:['state'],conditions:c,sorts:[{property:by,order:'desc'}],limit:100});
   return {source:'CMS State Drug Utilization Data '+y+(a.quarter?' Q'+a.quarter:''),rows:rows.filter(r=>r.state!=='XX').map((r,i)=>({rank:i+1,state:r.state,...nums(r)}))};}),
]};
})();

export const openPayments:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const H='https://openpaymentsdata.cms.gov/api/1/';
// Nature-of-payment codes of the grouped tables, matched to the named state totals (program year 2024).
const NATURE:Record<string,string>={'1':'Consulting fee','2':'Compensation for services other than consulting (e.g. speaking)','3':'Honoraria','4':'Gift','5':'Entertainment','6':'Food and beverage','7':'Travel and lodging','8':'Education','9':'Charitable contribution','10':'Royalty or license','14':'Grant','15':'Space rental or facility fees','16':'Faculty or speaker for a medical education program','17':'Debt forgiveness','18':'Long-term medical supply or device loan','19':'Acquisitions'};
const NAT_KEYS:Record<string,string>={consulting:'1',speaking:'2',honoraria:'3',gift:'4',entertainment:'5',food:'6',travel:'7',education:'8',charity:'9',royalty:'10',grant:'14',spaceRental:'15',faculty:'16',debtForgiveness:'17',deviceLoan:'18',acquisitions:'19'};
let meta:{at:number;l:any[]}|null=null;
const table=async(http:any,kind:'entity'|'recipient',year?:number)=>{if(!meta||Date.now()-meta.at>24*3600_000)meta={at:Date.now(),l:await http.json(H+'metastore/schemas/dataset/items?show-reference-ids=false',{cacheMs:24*3600_000}) as any[]};
 const re=kind==='entity'?/^(\d{4}) payments grouped by reporting entities and nature of payments$/:/^(\d{4}) payments grouped by covered recipient and nature of payments$/;
 const m=new Map<number,string>();for(const x of meta.l){const y=String(x.title).match(re);if(y)m.set(Number(y[1]),x.identifier);}const y=year||Math.max(...m.keys());const id=m.get(y);if(!id)throw Error('Program years: '+[...m.keys()].sort().join(', '));return {y,id};};
const qc=new Map<string,{at:number;rows:any[]}>();
const q=async(id:string,body:any)=>{const b={...body,count:false,schema:false,results:true};const k=id+JSON.stringify(b);const c=qc.get(k);if(c&&Date.now()-c.at<24*3600_000)return c.rows;
 const d=await import('@/app/raw/dump');const r=await d.postJson(H+'datastore/query/'+id+'/0',b,{timeoutMs:180_000,maxMB:20});const rows=(r.results||[]) as any[];if(qc.size>200)qc.clear();qc.set(k,{at:Date.now(),rows});return rows;};
const sum=(col:string,alias:string)=>({expression:{operator:'sum',operands:[col]},alias});
const natCond=(a:any)=>a.nature?[{property:'nature_of_payment_type_code',value:NAT_KEYS[a.nature],operator:'='}]:[];
const N={year:opt(int('Program year (2019 on; default the latest).',2013,2100)),nature:opt(oneOf(Object.keys(NAT_KEYS),'Only one kind of payment (consulting, speaking, food, travel, royalty, grant…).'))};
return {id:'open_payments',name:'CMS Open Payments (industry payments to doctors and hospitals)',description:'The US Open Payments program (Physician Payments Sunshine Act): every payment or transfer of value from drug and medical device makers to US physicians, other prescribers and teaching hospitals — general payments by company, by recipient and by kind (consulting, speaking, meals, travel, royalties, grants…).',tools:[
 tool('companies','Drug and device companies ranked by general payments made in a year.',{...N,count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async(a,{http})=>{const {y,id}=await table(http,'entity',a.year);const rows=await q(id,{properties:['amgpo_id','amgpo_name',sum('total_amount','usd'),sum('number_of_transaction','n')],groupings:['amgpo_id','amgpo_name'],conditions:natCond(a),sorts:[{property:'usd',order:'desc'}],limit:a.count||100});
   return {source:'CMS Open Payments general payments, program year '+y+(a.nature?' ('+NATURE[NAT_KEYS[a.nature]]+')':''),rows:rows.map((r,i)=>({rank:i+1,company:r.amgpo_name,companyId:r.amgpo_id,paymentsUsd:Math.round(Number(r.usd)),payments:Number(r.n)}))};}),
 tool('recipients','Physicians, other prescribers or teaching hospitals ranked by general payments received in a year.',{...N,recipientType:opt(oneOf(['physician','nonPhysician','hospital'],'Physicians (default), non-physician practitioners (nurse practitioners, physician assistants…) or teaching hospitals.')),count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async(a,{http})=>{const {y,id}=await table(http,'recipient',a.year);const t={physician:'Covered Recipient Physician',nonPhysician:'Covered Recipient Non-Physician Practitioner',hospital:'Covered Recipient Teaching Hospital'}[(a.recipientType||'physician') as 'physician'];
   const rows=await q(id,{properties:['recipient_id','covered_recipient_npi','covered_recipient_profile_first_name','covered_recipient_profile_last_name','teaching_hospital_name',sum('total_amount','usd'),sum('number_of_transaction','n')],groupings:['recipient_id','covered_recipient_npi','covered_recipient_profile_first_name','covered_recipient_profile_last_name','teaching_hospital_name'],conditions:[{property:'recipient_type',value:t,operator:'='},...natCond(a)],sorts:[{property:'usd',order:'desc'}],limit:a.count||100});
   return {source:'CMS Open Payments general payments, program year '+y,rows:rows.map((r,i)=>({rank:i+1,recipient:r.teaching_hospital_name||[r.covered_recipient_profile_first_name,r.covered_recipient_profile_last_name].filter(Boolean).join(' '),type:a.recipientType||'physician',npi:r.covered_recipient_npi||null,openPaymentsId:r.recipient_id,paymentsUsd:Math.round(Number(r.usd)),payments:Number(r.n)}))};}),
 tool('natures','General payments of a year split by kind of payment.',{year:N.year},
  async(a,{http})=>{const {y,id}=await table(http,'entity',a.year);const rows=await q(id,{properties:['nature_of_payment_type_code',sum('total_amount','usd'),sum('number_of_transaction','n')],groupings:['nature_of_payment_type_code'],sorts:[{property:'usd',order:'desc'}],limit:50});
   return {source:'CMS Open Payments general payments, program year '+y,rows:rows.map(r=>({nature:NATURE[r.nature_of_payment_type_code]||'code '+r.nature_of_payment_type_code,key:Object.keys(NAT_KEYS).find(k=>NAT_KEYS[k]===r.nature_of_payment_type_code)||null,paymentsUsd:Math.round(Number(r.usd)),payments:Number(r.n)}))};}),
]};
})();
