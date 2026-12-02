import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// National company registries, studied 2026-12-02 (open APIs; live calls): Norway (Brønnøysund), France (Recherche
// d'entreprises: SIRENE + RNE + published accounts), Finland (PRH/YTJ), Czech Republic (ARES), Estonia (e-Business
// Register open data with annual-report revenue). Helpers scoped inside each.

export const brreg:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'brreg',name:'Brønnøysund Register (Norway)',description:'Norway\'s Central Coordinating Register for Legal Entities: every company and organisation with organisation number, form, industry (NACE), employees, address, founding date.',tools:[
 tool('entities','Entities by name, legal form, industry, municipality or size, largest (employees) first when no name is given.',{name:opt(str('Name words.',100)),form:opt(str('Legal form code: AS, ASA, ENK, NUF, SA, STI…',5,/^[A-Z]+$/)),industry:opt(str('NACE code prefix, e.g. "06" (oil and gas), "64.19".',8,/^[0-9.]+$/)),minEmployees:opt(int('At least this many employees.',0,1000000)),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];const want=a.count||100;
   for(let page=0;rows.length<want&&page<10;page++){const p=new URLSearchParams({size:'100',page:String(page)});if(a.name)p.set('navn',a.name);if(a.form)p.set('organisasjonsform',a.form);if(a.industry)p.set('naeringskode',a.industry);
    if(a.minEmployees!=null)p.set('fraAntallAnsatte',String(a.minEmployees));if(!a.name)p.set('sort','antallAnsatte,DESC');
    const r=await http.json('https://data.brreg.no/enhetsregisteret/api/enheter?'+p,{cacheMs:7*24*3600_000}) as any;const list=r._embedded?.enheter||[];
    for(const e of list)rows.push({orgNumber:e.organisasjonsnummer,name:e.navn,form:e.organisasjonsform?.kode,industry:e.naeringskode1?.kode||null,industryName:e.naeringskode1?.beskrivelse||null,employees:e.antallAnsatte??null,municipality:e.forretningsadresse?.kommune||null,founded:e.stiftelsesdato||null,registered:e.registreringsdatoEnhetsregisteret||null,inGroup:!!e.erIKonsern,sector:e.institusjonellSektorkode?.beskrivelse||null,website:e.hjemmeside||null,bankrupt:!!e.konkurs});
    if(page+1>=Number(r.page?.totalPages||0))break;}
   return {source:'Brønnøysund Register Centre',rows:rows.slice(0,want)};}),
]};
})();

export const frEntreprises:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'fr_entreprises',name:'Annuaire des entreprises (France)',description:'Every French company and establishment (INSEE SIRENE, the national company register RNE and published accounts): SIREN, name, activity (NAF), size category, headcount band, creation date, revenue and net income when published.',tools:[
 tool('companies','Companies by name or by size category and activity section; with a size or section and no name, sorted by latest published revenue.',{query:opt(str('Name, SIREN or words.',100)),size:opt(oneOf(['GE','ETI','PME'],'Category: GE large, ETI intermediate, PME small and medium.')),section:opt(str('NAF section letter (C manufacturing, G trade, K finance…).',1,/^[A-U]$/)),department:opt(str('Département code, e.g. "75".',3,/^[0-9AB]{2,3}$/)),count:opt(int('How many (default 100, up to 500).',1,500))},
  async(a,{http})=>{const rows:Record<string,unknown>[]=[];const want=a.count||100;// No sort by revenue at the source: a size/section listing is read whole (up to 2,500 companies) and sorted here.
   const pages=a.query?Math.ceil(want/25):100;
   for(let page=1;page<=pages;page++){const p=new URLSearchParams({per_page:'25',page:String(page)});if(a.query)p.set('q',a.query);if(a.size)p.set('categorie_entreprise',a.size);if(a.section)p.set('section_activite_principale',a.section);if(a.department)p.set('departement',a.department);
    const r=await http.json('https://recherche-entreprises.api.gouv.fr/search?'+p,{cacheMs:7*24*3600_000,timeoutMs:60_000}) as any;
    for(const x of r.results||[]){const years=Object.keys(x.finances||{}).sort();const y=years[years.length-1];const f=y?x.finances[y]:null;
     rows.push({siren:x.siren,name:x.nom_complet,activity:x.activite_principale,section:x.section_activite_principale,size:x.categorie_entreprise,headcountBand:x.tranche_effectif_salarie,created:x.date_creation,active:x.etat_administratif==='A',city:x.siege?.libelle_commune||null,department:x.siege?.departement||null,revenueEur:f?.ca??null,netIncomeEur:f?.resultat_net??null,accountsYear:y?Number(y):null});}
    if(page>=Number(r.total_pages||1))break;}
   if(!a.query)rows.sort((p,q)=>Number(q.revenueEur??-1)-Number(p.revenueEur??-1));
   return {source:'Recherche d\'entreprises (INSEE SIRENE, RNE)',rows:rows.slice(0,want)};}),
]};
})();

export const prhFi:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const en=(list:any[])=>(list||[]).find((d:any)=>d.languageCode==='3')?.description||(list||[])[0]?.description||null;
return {id:'prh_fi',name:'Finnish Trade Register (PRH / YTJ)',description:'Finland\'s business information system: every company with business ID, names, legal form, main business line, registration date, address and status.',tools:[
 tool('companies','Companies by name (and optionally location or business line code).',{name:str('Name words.',100),location:opt(str('Town.',60)),businessLine:opt(str('TOL 2008 code, e.g. "62010".',6,/^[0-9]+$/)),count:opt(int('How many (default 50, up to 100).',1,100))},
  async(a,{http})=>{const p=new URLSearchParams({name:a.name});if(a.location)p.set('location',a.location);if(a.businessLine)p.set('mainBusinessLine',a.businessLine);
   const r=await http.json('https://avoindata.prh.fi/opendata-ytj-api/v3/companies?'+p,{cacheMs:7*24*3600_000,timeoutMs:60_000}) as any;
   return {total:r.totalResults,rows:(r.companies||[]).slice(0,a.count||50).map((c:any)=>({businessId:c.businessId?.value,name:(c.names||[]).find((n:any)=>!n.endDate)?.name||c.names?.[0]?.name,form:en(c.companyForms?.[0]?.descriptions),businessLine:c.mainBusinessLine?.type||null,businessLineName:en(c.mainBusinessLine?.descriptions),registered:c.registrationDate||c.businessId?.registrationDate||null,town:c.addresses?.[0]?.postOffices?.[0]?.city||null,website:c.website?.url||null,active:c.status==='2'||c.tradeRegisterStatus==='1'}))};}),
]};
})();

export const aresCz:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'ares_cz',name:'ARES (Czech Republic)',description:'The Czech Administrative Register of Economic Subjects: every business with IČO, name, legal form, address, region, founding date and NACE activities.',tools:[
 tool('subjects','Businesses by name (or IČO).',{name:opt(str('Name words.',100)),ico:opt(str('IČO (8 digits).',8,/^\d{8}$/)),count:opt(int('How many (default 50, up to 100).',1,100))},
  async(a)=>{if(!a.name&&!a.ico)throw Error('Give a name or an IČO.');const d=await import('@/app/raw/dump');
   const r=await d.postJson('https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/vyhledat',{...(a.name?{obchodniJmeno:a.name}:{}),...(a.ico?{ico:[a.ico]}:{}),pocet:a.count||50}) as any;
   return {total:r.pocetCelkem,rows:(r.ekonomickeSubjekty||[]).map((x:any)=>({ico:x.ico,name:x.obchodniJmeno,legalForm:x.pravniForma,founded:x.datumVzniku||null,dissolved:x.datumZaniku||null,region:x.sidlo?.nazevKraje||null,town:x.sidlo?.nazevObce||null,address:x.sidlo?.textovaAdresa||null,nace:(x.czNace||[]).slice(0,5).join(',')}))};}),
]};
})();

export const ariregister:ProviderDef=(()=>{
const {str,int,opt,bool}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const PAGE='https://avaandmed.ariregister.rik.ee/et/avaandmete-allalaadimine';const BASE='https://avaandmed.ariregister.rik.ee';
const COMPANIES=BASE+'/sites/default/files/avaandmed/ettevotja_rekvisiidid__lihtandmed.csv.zip';
// The annual-report files are renamed every month (…_kuni_31102026.zip): their current links are read from the download page.
const reportFiles=async(http:any)=>{const html=await http.text(PAGE,{cacheMs:24*3600_000}) as string;
 const find=(re:RegExp)=>{const m=html.match(re);if(!m)throw Error('The e-Business Register download page no longer lists '+re.source);return BASE+m[1];};
 return {general:find(/href="(\/sites\/default\/files\/1\.aruannete_yldandmed_[^"]+\.zip)"/),revenue:find(/href="(\/sites\/default\/files\/2\.EMTAK_myygitulu_[^"]+\.zip)"/)};};
const entry=async(d:any,path:string)=>{const yauzl=(await import('yauzl')).default as any;return new Promise<string>((ok,fail)=>yauzl.open(path,{lazyEntries:true},(e:Error|null,z:any)=>{if(e)return fail(e);z.on('entry',(x:any)=>{z.close();ok(x.fileName);});z.on('error',fail);z.readEntry();}));};
const company=(r:any)=>({code:r.ariregistri_kood,name:r.nimi,legalForm:r.ettevotja_oiguslik_vorm,status:r.ettevotja_staatus_tekstina,registered:String(r.ettevotja_esmakande_kpv||'').split('.').reverse().join('-')||null,vat:r.kmkr_nr||null,address:r.ads_normaliseeritud_taisaadress||null,link:r.teabesysteemi_link||null});
return {id:'ariregister',name:'e-Business Register (Estonia)',description:'Estonia\'s e-Business Register open data: every company and organisation with registry code, legal form, status, address, VAT number, and the sales revenue from every annual report since 2019 by activity (EMTAK).',tools:[
 tool('companies','Companies whose name contains words (or with a registry code).',{name:opt(str('Name words.',100)),code:opt(str('Registry code (8 digits).',8,/^\d{8}$/)),count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async a=>{if(!a.name&&!a.code)throw Error('Give a name or a registry code.');const d=await import('@/app/raw/dump');const path=await d.dumpFile(COMPANIES,{maxAgeHours:7*24,maxMB:100});
   const rows:any[]=[];const want=a.name?.toLowerCase();
   for await(const r of d.records(path,{sep:';',zipEntry:'ettevotja_rekvisiidid__lihtandmed.csv'})){if(a.code?r.ariregistri_kood!==a.code:!String(r.nimi).toLowerCase().includes(want))continue;rows.push(company(r));if(rows.length>=(a.count||100))break;}
   return {source:'e-Business Register open data',rows};}),
 tool('revenue','Companies ranked by sales revenue in their annual report for a year, optionally of an activity (EMTAK prefix).',{year:int('Financial year.',2019,2100),activity:opt(str('EMTAK (NACE-based) code prefix of the main activity, e.g. "62" (IT), "4711".',5,/^\d{1,5}$/)),consolidated:opt(bool('Use consolidated group reports instead of single-company reports.')),count:opt(int('How many (default 200, up to 5000).',1,5000))},
  async(a,{http})=>{const d=await import('@/app/raw/dump');const files=await reportFiles(http);
   const [gPath,rPath,cPath]=await Promise.all([d.dumpFile(files.general,{maxAgeHours:30*24,maxMB:100}),d.dumpFile(files.revenue,{maxAgeHours:30*24,maxMB:100}),d.dumpFile(COMPANIES,{maxAgeHours:7*24,maxMB:100})]);
   const reports=new Map<string,{code:string;end:string}>();
   for await(const r of d.records(gPath,{sep:';',zipEntry:await entry(d,gPath)})){if(Number(r.aruandeaasta)!==a.year||(r['kas konsolideeritud?']==='Jah')!==!!a.consolidated)continue;
    reports.set(String(r.report_id),{code:String(r.registrikood),end:String(r.period_end||'')});}
   const byCode=new Map<string,{rev:number;main:string|null;report:string}>();
   for await(const r of d.records(rPath,{sep:';',zipEntry:await entry(d,rPath)})){const rep=reports.get(String(r.report_id));if(!rep)continue;
    const e=byCode.get(rep.code)||{rev:0,main:null,report:String(r.report_id)};if(e.report!==String(r.report_id)){if(Number(r.report_id)<Number(e.report))continue;e.rev=0;e.main=null;e.report=String(r.report_id);}
    e.rev+=Number(r['Jaotatud müügitulu']||0);if(r['põhitegevusala']==='jah')e.main=String(r.emtak);byCode.set(rep.code,e);}
   let ranked=[...byCode].filter(([,e])=>e.rev>0&&(!a.activity||(e.main||'').startsWith(a.activity))).sort((p,q)=>q[1].rev-p[1].rev).slice(0,a.count||200);
   const names=new Map<string,any>();const want=new Set(ranked.map(([c])=>c));
   for await(const r of d.records(cPath,{sep:';',zipEntry:'ettevotja_rekvisiidid__lihtandmed.csv'}))if(want.has(String(r.ariregistri_kood)))names.set(String(r.ariregistri_kood),r);
   return {source:'e-Business Register annual reports '+a.year,rows:ranked.map(([code,e],i)=>{const c=names.get(code);return {rank:i+1,code,name:c?.nimi||null,legalForm:c?.ettevotja_oiguslik_vorm||null,mainActivity:e.main,revenueEur:e.rev,year:a.year,consolidated:!!a.consolidated,reportId:e.report};})};}),
]};
})();
