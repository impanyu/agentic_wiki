import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Domain databases, studied 2026-12-02 (open, no key; live calls): legal entities (GLEIF), drugs (openFDA), clinical
// trials, chemistry (PubChem), Nobel prizes, space launches, satellites (CelesTrak), power plants (WRI), volcanoes
// (Smithsonian GVP). Helpers are scoped inside each source.

export const gleif:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://api.gleif.org/api/v1/lei-records';
const row=(d:any)=>{const e=d.attributes?.entity||{};return {lei:d.attributes?.lei,name:e.legalName?.name,country:e.legalAddress?.country,jurisdiction:e.jurisdiction,city:e.legalAddress?.city,hqCountry:e.headquartersAddress?.country,
 legalForm:e.legalForm?.id,category:e.category,status:e.status,created:e.creationDate?.slice(0,10)||null,registeredAs:e.registeredAs,registrationStatus:d.attributes?.registration?.status||null};};
return {id:'gleif',name:'GLEIF (Legal Entity Identifiers)',description:'The global LEI index: 2.9M+ legal entities (companies, funds, banks, governments) with legal name, address, legal form, registration and status, and their parent relationships.',tools:[
 tool('search','Entities by legal name (fuzzy) and optionally country.',{name:str('Legal name or part of it.',200),country:opt(str('Country of the legal address (ISO2).',2,/^[A-Z]{2}$/)),count:opt(int('How many (default 20, up to 200).',1,200))},
  async(a,{http})=>{const p=new URLSearchParams({'filter[fulltext]':a.name,'page[size]':String(a.count||20)});if(a.country)p.set('filter[entity.legalAddress.country]',a.country);
   const r=await http.json(API+'?'+p,{cacheMs:7*24*3600_000}) as any;return {total:r.meta?.pagination?.total,rows:(r.data||[]).map(row)};}),
 tool('entity','One entity by LEI, with its direct and ultimate parents.',{lei:str('LEI (20 characters).',20,/^[A-Z0-9]{20}$/)},
  async(a,{http})=>{const r=await http.json(API+'/'+a.lei,{cacheMs:7*24*3600_000}) as any;
   const parent=async(kind:string)=>{try{const p=await http.json(API+'/'+a.lei+'/'+kind,{cacheMs:7*24*3600_000}) as any;return p.data?row(p.data):null;}catch{return null;}};
   return {...row(r.data),directParent:await parent('direct-parent'),ultimateParent:await parent('ultimate-parent')};}),
]};
})();

export const openfda:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const EP=['drug/event','drug/label','drug/enforcement','drug/ndc','drug/drugsfda','device/event','device/recall','device/510k','food/enforcement','food/event'];
return {id:'openfda',name:'openFDA',description:'US Food and Drug Administration data: drug adverse events, labels, approvals (Drugs@FDA), NDC directory, recalls; device events, recalls and 510(k) clearances; food recalls and adverse events.',tools:[
 tool('search','Records of an endpoint matching an openFDA query.',{endpoint:oneOf(EP,'Dataset.'),query:opt(str('openFDA search, e.g. openfda.brand_name:"ozempic" or recalling_firm:"pfizer".',500)),count:opt(int('How many (default 20, up to 100).',1,100))},
  async(a,{http})=>{const p=new URLSearchParams({limit:String(a.count||20)});if(a.query)p.set('search',a.query);
   const r=await http.json('https://api.fda.gov/'+a.endpoint+'.json?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;return {total:r.meta?.results?.total,rows:r.results||[]};}),
 tool('count','How many records per value of a field (top values), optionally within a query — e.g. the drugs with the most adverse event reports.',{endpoint:oneOf(EP,'Dataset.'),field:str('Field to count (".exact" for whole values), e.g. patient.drug.medicinalproduct.exact.',200,/^[A-Za-z0-9_.]+$/),query:opt(str('openFDA search to count within.',500)),count:opt(int('How many values (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const p=new URLSearchParams({count:a.field,limit:String(a.count||100)});if(a.query)p.set('search',a.query);
   const r=await http.json('https://api.fda.gov/'+a.endpoint+'.json?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;return {rows:(r.results||[]).map((x:any)=>({value:x.term??x.time,count:x.count}))};}),
]};
})();

export const clinicaltrials:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'clinicaltrials',name:'ClinicalTrials.gov',description:'The US National Library of Medicine\'s registry of 500,000+ clinical studies worldwide: condition, intervention, sponsor, phase, status, enrolment, locations.',tools:[
 tool('studies','Studies matching a condition, intervention, sponsor or words, with their key facts.',{condition:opt(str('Condition, e.g. "obesity".',200)),intervention:opt(str('Drug or intervention, e.g. "semaglutide".',200)),sponsor:opt(str('Sponsor, e.g. "Novo Nordisk".',200)),query:opt(str('Other words.',200)),status:opt(str('Overall status(es), comma-separated: RECRUITING, COMPLETED, ACTIVE_NOT_RECRUITING…',200,/^[A-Z_,]+$/)),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];let token='';const want=a.count||100;
   for(let i=0;i<10&&rows.length<want;i++){const p=new URLSearchParams({pageSize:String(Math.min(1000,want-rows.length)),countTotal:'true'});
    if(a.condition)p.set('query.cond',a.condition);if(a.intervention)p.set('query.intr',a.intervention);if(a.sponsor)p.set('query.spons',a.sponsor);if(a.query)p.set('query.term',a.query);if(a.status)p.set('filter.overallStatus',a.status);if(token)p.set('pageToken',token);
    const r=await http.json('https://clinicaltrials.gov/api/v2/studies?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;
    for(const s of r.studies||[]){const ps=s.protocolSection||{};rows.push({nct:ps.identificationModule?.nctId,title:ps.identificationModule?.briefTitle,status:ps.statusModule?.overallStatus,start:ps.statusModule?.startDateStruct?.date||null,completion:ps.statusModule?.completionDateStruct?.date||null,
     sponsor:ps.sponsorCollaboratorsModule?.leadSponsor?.name,sponsorClass:ps.sponsorCollaboratorsModule?.leadSponsor?.class,phases:(ps.designModule?.phases||[]).join(','),type:ps.designModule?.studyType,enrolment:ps.designModule?.enrollmentInfo?.count??null,
     conditions:(ps.conditionsModule?.conditions||[]).join('; '),interventions:(ps.armsInterventionsModule?.interventions||[]).map((x:any)=>x.name).join('; '),countries:[...new Set((ps.contactsLocationsModule?.locations||[]).map((l:any)=>l.country))].join('; ')});}
    token=r.nextPageToken||'';if(!token)break;}
   return {source:'ClinicalTrials.gov',rows};}),
]};
})();

export const pubchem:ProviderDef=(()=>{
const {str}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const PROPS='MolecularFormula,MolecularWeight,ExactMass,IUPACName,CanonicalSMILES,InChIKey,XLogP,TPSA,HBondDonorCount,HBondAcceptorCount,RotatableBondCount,HeavyAtomCount,Complexity,Charge';
return {id:'pubchem',name:'PubChem',description:'NIH\'s open chemistry database (119M compounds): identifiers, formulas, molecular weight and computed properties by name, CID or InChIKey.',tools:[
 tool('compounds','Computed properties of compounds by name(s), CID(s) or InChIKey(s).',{by:A.oneOf(['name','cid','inchikey'],'Identifier type.'),ids:str('Identifiers, comma-separated (names: one per call is safest).',2000)},
  async(a,{http})=>{const r=await http.json('https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/'+a.by+'/'+encodeURIComponent(a.ids)+'/property/'+PROPS+'/JSON',{cacheMs:30*24*3600_000}) as any;
   return {source:'PubChem',rows:(r.PropertyTable?.Properties||[]).map((x:any)=>({cid:x.CID,formula:x.MolecularFormula,molecularWeight:Number(x.MolecularWeight),exactMass:Number(x.ExactMass),iupacName:x.IUPACName,smiles:x.CanonicalSMILES||x.ConnectivitySMILES,inchiKey:x.InChIKey,xlogp:x.XLogP??null,tpsa:x.TPSA??null,hBondDonors:x.HBondDonorCount,hBondAcceptors:x.HBondAcceptorCount,rotatableBonds:x.RotatableBondCount,heavyAtoms:x.HeavyAtomCount,complexity:x.Complexity,charge:x.Charge}))};}),
 tool('elements','The 118 chemical elements with their properties.',{},
  async(_a,{http})=>{const r=await http.json('https://pubchem.ncbi.nlm.nih.gov/rest/pug/periodictable/JSON',{cacheMs:30*24*3600_000}) as any;const cols:string[]=r.Table?.Columns?.Column||[];
   const num=(v:string)=>v===''||v==null?null:Number.isFinite(Number(v))?Number(v):null;
   return {source:'PubChem periodic table',rows:(r.Table?.Row||[]).map((x:any)=>{const o=Object.fromEntries(cols.map((c,i)=>[c,x.Cell[i]]));
    return {number:num(o.AtomicNumber),symbol:o.Symbol,name:o.Name,atomicWeight:num(o.AtomicWeight),electronConfiguration:o.ElectronConfiguration,electronegativity:num(o.Electronegativity),atomicRadiusPm:num(o.AtomicRadius),ionizationEnergyEv:num(o.IonizationEnergy),electronAffinityEv:num(o.ElectronAffinity),oxidationStates:o.OxidationStates,state:o.StandardState,meltingPointK:num(o.MeltingPoint),boilingPointK:num(o.BoilingPoint),densityGcm3:num(o.Density),block:o.GroupBlock,discovered:o.YearDiscovered};})};}),
]};
})();

export const nobel:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const CAT:Record<string,string>={physics:'phy',chemistry:'che',medicine:'med',literature:'lit',peace:'pea',economics:'eco'};
const EN:Record<string,string>={physics:'Physics',chemistry:'Chemistry',medicine:'Physiology or Medicine',literature:'Literature',peace:'Peace',economics:'Economic Sciences'};
return {id:'nobel',name:'Nobel Prize',description:'Every Nobel Prize and laureate since 1901 (Nobel Prize Outreach): category, year, motivation, share, birth date and place, affiliation, Wikidata id.',tools:[
 tool('laureates','Laureates with each of their prizes, optionally by category and years.',{category:opt(oneOf(Object.keys(CAT),'Category.')),fromYear:opt(int('From year.',1901,2100)),toYear:opt(int('To year.',1901,2100))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];
   for(let off=0;off<5000;off+=100){const p=new URLSearchParams({limit:'100',offset:String(off)});if(a.category)p.set('nobelPrizeCategory',CAT[a.category]);if(a.fromYear||a.toYear){p.set('nobelPrizeYear',String(a.fromYear||1901));p.set('yearTo',String(a.toYear||new Date().getFullYear()));}
    const r=await http.json('https://api.nobelprize.org/2.1/laureates?'+p,{cacheMs:7*24*3600_000}) as any;
    for(const l of r.laureates||[])for(const pr of l.nobelPrizes||[]){if(a.category&&pr.category?.en!==EN[a.category])continue;const y=Number(pr.awardYear);if(a.fromYear&&y<a.fromYear||a.toYear&&y>a.toYear)continue;
     rows.push({id:l.id,name:l.knownName?.en||l.orgName?.en,kind:l.orgName?'organization':'person',gender:l.gender||null,born:l.birth?.date||l.founded?.date||null,birthCountry:l.birth?.place?.countryNow?.en||l.founded?.place?.countryNow?.en||null,
      year:Number(pr.awardYear),category:pr.category?.en,share:pr.portion,motivation:pr.motivation?.en,affiliation:(pr.affiliations||[]).map((x:any)=>x.name?.en).join('; ')||null,wikidata:l.wikidata?.id||null});}
    if(!r.links?.next)break;}
   return {source:'Nobel Prize Outreach (api.nobelprize.org)',rows};}),
]};
})();

export const launches:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'launches',name:'Launch Library 2 (space launches)',description:'Every orbital launch attempt since 1957 and upcoming launches (The Space Devs): rocket, provider, pad, mission, outcome.',tools:[
 tool('launches','Past or upcoming launches, optionally by provider, rocket or year.',{when:oneOf(['previous','upcoming'],'Past or upcoming.'),provider:opt(str('Launch provider name, e.g. "SpaceX".',100)),rocket:opt(str('Rocket name, e.g. "Falcon 9".',100)),year:opt(int('Year (past launches).',1957,2100)),count:opt(int('How many (default 100, up to 100).',1,100))},
  async(a,{http})=>{const p=new URLSearchParams({limit:String(a.count||100),mode:'normal'});if(a.provider)p.set('lsp__name',a.provider);if(a.rocket)p.set('rocket__configuration__name__icontains',a.rocket);if(a.year){p.set('net__gte',a.year+'-01-01');p.set('net__lt',(a.year+1)+'-01-01');}
   const r=await http.json('https://ll.thespacedevs.com/2.3.0/launches/'+a.when+'/?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;
   return {total:r.count,rows:(r.results||[]).map((x:any)=>({id:x.id,name:x.name,date:x.net,status:x.status?.abbrev,provider:x.launch_service_provider?.name,rocket:x.rocket?.configuration?.full_name||x.rocket?.configuration?.name,mission:x.mission?.name||null,orbit:x.mission?.orbit?.abbrev||null,pad:x.pad?.name,country:x.pad?.country?.alpha_3_code||x.pad?.location?.country_code||null}))};}),
]};
})();

export const celestrak:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'celestrak',name:'CelesTrak satellite catalog (SATCAT)',description:'Every catalogued object in Earth orbit and its history (~65,000): name, owner country, launch date and site, type (payload, rocket body, debris), status, orbit (period, inclination, apogee, perigee).',tools:[
 tool('objects','Catalogued objects filtered by owner, type, status or name.',{owner:opt(str('Owner code (US, PRC, CIS, ESA, ISS…).',10,/^[A-Z0-9]+$/)),type:opt(oneOf(['PAY','R/B','DEB','UNK'],'Object type: payload, rocket body, debris, unknown.')),active:opt(A.bool('Only objects in orbit (no decay date).')),name:opt(str('Words in the name, e.g. "STARLINK".',60)),count:opt(int('How many (default 1000, up to 20000).',1,20000))},
  async(a)=>{const d=await import('@/app/raw/dump');const path=await d.dumpFile('https://celestrak.org/pub/satcat.csv',{maxAgeHours:24,maxMB:50});const rows:Record<string,unknown>[]=[];const want=a.count||1000;
   for await(const r of d.records(path)){if(a.owner&&r.OWNER!==a.owner)continue;if(a.type&&r.OBJECT_TYPE!==a.type)continue;if(a.active&&r.DECAY_DATE)continue;if(a.name&&!String(r.OBJECT_NAME).includes(a.name.toUpperCase()))continue;
    rows.push({name:r.OBJECT_NAME,intlId:r.OBJECT_ID,norad:d.num(r.NORAD_CAT_ID),type:r.OBJECT_TYPE,status:r.OPS_STATUS_CODE,owner:r.OWNER,launched:r.LAUNCH_DATE,site:r.LAUNCH_SITE,decayed:r.DECAY_DATE,periodMin:d.num(r.PERIOD),inclination:d.num(r.INCLINATION),apogeeKm:d.num(r.APOGEE),perigeeKm:d.num(r.PERIGEE),orbitType:r.ORBIT_TYPE});if(rows.length>=want)break;}
   return {source:'CelesTrak SATCAT',rows};}),
]};
})();

export const powerplants:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'powerplants',name:'Global Power Plant Database (WRI)',description:'~35,000 power plants in 167 countries (WRI, final release 1.3, 2021): capacity, fuel, location, commissioning year, owner, generation estimates.',tools:[
 tool('plants','Power plants filtered by country and fuel, largest first.',{country:opt(str('ISO3 country code.',3,/^[A-Z]{3}$/)),fuel:opt(str('Primary fuel: Coal, Gas, Oil, Hydro, Nuclear, Solar, Wind, Biomass, Geothermal…',30)),minMW:opt(int('Minimum capacity (MW).',0,100000)),count:opt(int('How many (default 500, up to 35000).',1,35000))},
  async(a)=>{const d=await import('@/app/raw/dump');const path=await d.dumpFile('https://raw.githubusercontent.com/wri/global-power-plant-database/master/output_database/global_power_plant_database.csv',{maxAgeHours:30*24,maxMB:60});const rows:Record<string,unknown>[]=[];
   for await(const r of d.records(path)){if(a.country&&r.country!==a.country)continue;if(a.fuel&&String(r.primary_fuel).toLowerCase()!==a.fuel.toLowerCase())continue;const mw=d.num(r.capacity_mw);if(a.minMW&&(mw??0)<a.minMW)continue;
    rows.push({id:r.gppd_idnr,name:r.name,country:r.country,countryName:r.country_long,capacityMW:mw,fuel:r.primary_fuel,otherFuel:r.other_fuel1,commissioned:d.num(r.commissioning_year),owner:r.owner,lat:d.num(r.latitude),lon:d.num(r.longitude),generationGWh2019:d.num(r.generation_gwh_2019)??d.num(r.estimated_generation_gwh_2017),source:r.source});}
   rows.sort((x,y)=>Number(y.capacityMW||0)-Number(x.capacityMW||0));return {source:'WRI Global Power Plant Database 1.3',rows:rows.slice(0,a.count||500)};}),
]};
})();

export const volcanoes:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'volcanoes',name:'Smithsonian Global Volcanism Program',description:'The ~1,300 volcanoes with eruptions in the last 12,000 years (Holocene): type, elevation, last eruption year, country, tectonic setting, location.',tools:[
 tool('volcanoes','Holocene volcanoes, optionally of one country, highest first.',{country:opt(str('Country name as GVP writes it, e.g. "Japan", "United States".',60)),count:opt(int('How many (default 1500).',1,1500))},
  async(a,{http})=>{const p=new URLSearchParams({service:'WFS',version:'2.0.0',request:'GetFeature',typeName:'GVP-VOTW:Smithsonian_VOTW_Holocene_Volcanoes',outputFormat:'application/json',count:'2000'});
   if(a.country)p.set('CQL_FILTER',"Country='"+a.country.replace(/'/g,"''")+"'");
   const r=await http.json('https://webservices.volcano.si.edu/geoserver/GVP-VOTW/ows?'+p,{cacheMs:7*24*3600_000,timeoutMs:90_000}) as any;
   const rows=(r.features||[]).map((f:any)=>{const x=f.properties;return {number:x.Volcano_Number,name:x.Volcano_Name,country:x.Country,region:x.Region,type:x.Primary_Volcano_Type,elevationM:x.Elevation,lastEruptionYear:x.Last_Eruption_Year,evidence:x.Evidence_Category,tectonicSetting:x.Tectonic_Setting,rock:x.Major_Rock_Type,lat:x.Latitude,lon:x.Longitude};});
   rows.sort((p:any,q:any)=>(q.elevationM??-1e9)-(p.elevationM??-1e9));return {source:'Smithsonian GVP, Volcanoes of the World',rows:rows.slice(0,a.count||1500)};}),
]};
})();
