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
   const [gPath,rPath,cPath]=await Promise.all([d.dumpFile(files.general,{maxAgeHours:30*24,maxMB:100,key:'ariregister-general.zip'}),d.dumpFile(files.revenue,{maxAgeHours:30*24,maxMB:100,key:'ariregister-revenue.zip'}),d.dumpFile(COMPANIES,{maxAgeHours:7*24,maxMB:100})]);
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

export const companiesHouse:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
// The whole register as one daily zip whose name carries the date: read the link from the download page and keep
// one cached copy (refreshed weekly) under a fixed name.
const file=async()=>{const d=await import('@/app/raw/dump');
 const page=await fetch('https://download.companieshouse.gov.uk/en_output.html',{headers:{'User-Agent':'rankwiki-bot/1.0 (+https://rankwiki.aisoup.net)'},signal:AbortSignal.timeout(60_000)}).then(r=>r.ok?r.text():'').catch(()=>'');
 const name=page.match(/BasicCompanyDataAsOneFile-\d{4}-\d{2}-\d{2}\.zip/)?.[0]||'BasicCompanyDataAsOneFile-'+new Date(Date.now()-864e5).toISOString().slice(0,10)+'.zip';
 return {d,path:await d.dumpFile('https://download.companieshouse.gov.uk/'+name,{maxAgeHours:7*24,maxMB:700,key:'companies-house-basic.zip'})};};
const iso=(dmy:string|null)=>{if(!dmy)return null;const [dd,mm,yy]=dmy.split('/');return yy&&mm&&dd?yy+'-'+mm+'-'+dd:dmy;};
const sics=(r:Record<string,string|null>)=>[r['SICCode.SicText_1'],r['SICCode.SicText_2'],r['SICCode.SicText_3'],r['SICCode.SicText_4']].filter(Boolean) as string[];
type F={name?:string;sic?:string;postcode?:string;town?:string;status?:string;category?:string;from?:number;to?:number};
const keep=(r:Record<string,string|null>,a:F)=>{
 if(a.status&&(r.CompanyStatus||'').toLowerCase()!==a.status.toLowerCase())return false;
 if(a.category&&!(r.CompanyCategory||'').toLowerCase().includes(a.category.toLowerCase()))return false;
 if(a.sic&&!sics(r).some(s=>s.startsWith(a.sic!)))return false;
 if(a.postcode&&!(r['RegAddress.PostCode']||'').toUpperCase().startsWith(a.postcode.toUpperCase()))return false;
 if(a.town&&(r['RegAddress.PostTown']||'').toUpperCase()!==a.town.toUpperCase())return false;
 if(a.from||a.to){const y=Number((r.IncorporationDate||'').slice(-4));if(!y||(a.from&&y<a.from)||(a.to&&y>a.to))return false;}
 if(a.name){const n=(r.CompanyName||'').toUpperCase();if(!a.name.toUpperCase().split(/\s+/).every(w=>n.includes(w)))return false;}
 return true;};
const filters={name:opt(str('Words all in the company name.',120)),sic:opt(str('SIC 2007 code or its prefix (e.g. "62" IT, "56101" restaurants).',5,/^\d{1,5}$/)),postcode:opt(str('Registered-office postcode prefix (e.g. "CB2", "EH").',8)),town:opt(str('Post town (e.g. "LEEDS").',60)),status:opt(str('Status, e.g. "Active", "Liquidation".',60)),category:opt(str('Category contains, e.g. "Private Limited", "PLC", "Limited Liability Partnership".',80)),from:opt(int('Incorporated in or after this year.',1800,2100)),to:opt(int('Incorporated in or before this year.',1800,2100))};
return {id:'companies_house',name:'Companies House (UK company register)',description:'Every live company on the UK register (~5.6 million: limited companies, PLCs, LLPs, partnerships) with number, registered office, type, status, incorporation date, SIC industry codes, accounts category and previous names — from Companies House\'s free daily snapshot.',tools:[
 tool('companies','Companies matching filters (name words, SIC code, postcode, town, status, type, incorporation years), oldest first unless newest is set.',{...filters,newest:opt(A.bool('Newest first.')),count:opt(int('How many (default 200, up to 5000).',1,5000))},
  async a=>{const {d,path}=await file();const want=a.count||200;const rows:any[]=[];
   // Keep only the best few in memory: the register has millions of rows.
   const order=(x:any[])=>x.sort((p,q)=>String(p.incorporated||'9').localeCompare(String(q.incorporated||'9'))*(a.newest?-1:1));
   for await(const r of d.records(path,{zipEntry:'BasicCompanyDataAsOneFile-*'})){if(!keep(r,a))continue;
    rows.push({company:r.CompanyName,number:r.CompanyNumber,category:r.CompanyCategory,status:r.CompanyStatus,incorporated:iso(r.IncorporationDate),town:r['RegAddress.PostTown'],postcode:r['RegAddress.PostCode'],country:r['RegAddress.Country'],sic:sics(r).join('; '),accounts:r['Accounts.AccountCategory'],lastAccounts:iso(r['Accounts.LastMadeUpDate']),charges:d.num(r['Mortgages.NumMortCharges']),previousName:r['PreviousName_1.CompanyName']||null,url:'https://find-and-update.company-information.service.gov.uk/company/'+r.CompanyNumber});
    if(rows.length>=want*4){order(rows);rows.length=want;}}
   order(rows);
   return {source:'Companies House basic company data',rows:rows.slice(0,want)};}),
 tool('counts','Companies counted by SIC code, incorporation year, post town, postcode area, category, status or accounts category, with the same filters.',{by:oneOf(['sic','year','town','postcode_area','category','status','accounts'],'Count by.'),...filters,count:opt(int('How many groups (default 200, up to 5000).',1,5000))},
  async a=>{const {d,path}=await file();const n=new Map<string,number>();
   for await(const r of d.records(path,{zipEntry:'BasicCompanyDataAsOneFile-*'})){if(!keep(r,a))continue;
    const ks=a.by==='sic'?sics(r):[a.by==='year'?(r.IncorporationDate||'').slice(-4):a.by==='town'?(r['RegAddress.PostTown']||'').toUpperCase():a.by==='postcode_area'?((r['RegAddress.PostCode']||'').toUpperCase().match(/^[A-Z]{1,2}/)?.[0]||''):a.by==='category'?r.CompanyCategory:a.by==='status'?r.CompanyStatus:r['Accounts.AccountCategory']];
    for(const k of ks)if(k)n.set(k,(n.get(k)||0)+1);}
   const rows:any[]=[...n].map(([k,v])=>({[a.by]:k,companies:v}));if(a.by==='year')rows.sort((p,q)=>String(q.year).localeCompare(String(p.year)));else rows.sort((p,q)=>q.companies-p.companies);
   return {source:'Companies House basic company data',rows:rows.slice(0,a.count||200)};}),
]};
})();

export const h1bEmployers:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const URL=(y:number)=>'https://www.uscis.gov/sites/default/files/document/data/h1b_datahubexport-'+y+'.csv';
const NAICS:Record<string,string>={'11':'Agriculture','21':'Mining','22':'Utilities','23':'Construction','31':'Manufacturing','32':'Manufacturing','33':'Manufacturing','42':'Wholesale trade','44':'Retail trade','45':'Retail trade','48':'Transportation','49':'Transportation','51':'Information','52':'Finance and insurance','53':'Real estate','54':'Professional, scientific and technical services','55':'Management of companies','56':'Administrative and support services','61':'Educational services','62':'Health care and social assistance','71':'Arts and recreation','72':'Accommodation and food','81':'Other services','92':'Public administration'};
const load=async(http:any,year:number)=>{const f=await import('@/app/raw/formats');let t:string;try{t=await http.text!(URL(year),{cacheMs:30*24*3600_000,timeoutMs:120_000});}catch{throw Error('USCIS publishes the H-1B Employer Data Hub file for fiscal years 2009–2023; later years are only in its interactive hub.');}
 const pick=(r:any,re:RegExp)=>{for(const k in r)if(re.test(k))return Number(String(r[k]||'0').replace(/,/g,''))||0;return 0;};
 return f.csvRows(t).map((r:any)=>({employer:String(r.Employer||'').trim(),state:r.State||null,city:r.City||null,naics:String(r.NAICS||'').trim(),initialApprovals:pick(r,/^Initial Approval/i),initialDenials:pick(r,/^Initial Denial/i),continuingApprovals:pick(r,/^Continuing Approval/i),continuingDenials:pick(r,/^Continuing Denial/i)})).filter((r:any)=>r.employer);};
const key=(s:string)=>s.toUpperCase().replace(/[.,]/g,'').replace(/\s+(INC|LLC|LLP|LTD|CORP|CORPORATION|CO|COMPANY|LP|PC|PLLC)$/,'').replace(/\s+/g,' ').trim();
const F={year:int('USCIS fiscal year (2009–2023).',2009,2023),state:opt(str('Employer state (two letters).',2,/^[A-Z]{2}$/)),industry:opt(str('Two-digit NAICS sector (e.g. "54" professional services, "51" information, "61" education).',2,/^\d\d$/))};
const filt=(rows:any[],a:any)=>rows.filter(r=>(!a.state||r.state===a.state)&&(!a.industry||r.naics===a.industry)&&(!a.name||r.employer.toLowerCase().includes(a.name.toLowerCase())));
return {id:'h1b_employers',name:'USCIS H-1B Employer Data Hub',description:'Every employer that filed H-1B petitions with US Citizenship and Immigration Services, fiscal years 2009–2023: initial (new) and continuing approvals and denials by employer, state, city and industry.',tools:[
 tool('employers','Employers ranked by new H-1B approvals, all approvals or denials in a fiscal year, filtered by state, industry or name.',{...F,name:opt(str('Employer name contains.',100)),by:oneOf(['initial','total','denials'],'Rank by new (initial) approvals, all approvals, or all denials.'),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async(a,{http})=>{const g=new Map<string,any>();
   for(const r of filt(await load(http,a.year),a)){const k=key(r.employer);const x=g.get(k)||{employer:r.employer,state:r.state,city:r.city,industry:NAICS[r.naics]||r.naics||null,initialApprovals:0,initialDenials:0,continuingApprovals:0,continuingDenials:0,records:0};
    x.initialApprovals+=r.initialApprovals;x.initialDenials+=r.initialDenials;x.continuingApprovals+=r.continuingApprovals;x.continuingDenials+=r.continuingDenials;x.records++;g.set(k,x);}
   const rows=[...g.values()].map(x=>({...x,totalApprovals:x.initialApprovals+x.continuingApprovals,totalDenials:x.initialDenials+x.continuingDenials,denialRate:Math.round((x.initialDenials+x.continuingDenials)/Math.max(1,x.initialApprovals+x.continuingApprovals+x.initialDenials+x.continuingDenials)*1000)/10}));
   const k=a.by==='initial'?'initialApprovals':a.by==='total'?'totalApprovals':'totalDenials';
   return {source:'USCIS H-1B Employer Data Hub, FY'+a.year,rows:rows.sort((p,q)=>q[k]-p[k]).slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}))};}),
 tool('totals','Approvals and denials of a fiscal year summed by state or industry.',{...F,by:oneOf(['state','industry'],'Group by.')},
  async(a,{http})=>{const g=new Map<string,any>();
   for(const r of filt(await load(http,a.year),a)){const k=a.by==='state'?r.state||'unknown':NAICS[r.naics]||'unknown';const x=g.get(k)||{[a.by]:k,employers:new Set<string>(),initialApprovals:0,continuingApprovals:0,denials:0};x.employers.add(key(r.employer));x.initialApprovals+=r.initialApprovals;x.continuingApprovals+=r.continuingApprovals;x.denials+=r.initialDenials+r.continuingDenials;g.set(k,x);}
   return {source:'USCIS H-1B Employer Data Hub, FY'+a.year,rows:[...g.values()].map(x=>({...x,employers:x.employers.size})).sort((p,q)=>q.initialApprovals-p.initialApprovals)};}),
]};
})();
