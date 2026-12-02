import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// National company registries, studied 2026-12-02 (open APIs; live calls): Norway (Brønnøysund), France (Recherche
// d'entreprises: SIRENE + RNE + published accounts), Finland (PRH/YTJ), Czech Republic (ARES). Helpers scoped inside each.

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
