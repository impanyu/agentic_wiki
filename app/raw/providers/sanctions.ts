import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Sanctions lists. Specs: app/raw/sources/sanctions.ts.

const snTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// OFAC Specially Designated Nationals list (studied 2026-12-03): sanctionslistservice.ofac.treas.gov/api/
// PublicationPreview/exports/SDN.CSV (entries, about 19,600) and ADD.CSV (addresses); US Treasury, public domain.
// Read at most daily. Personal identifiers in the remarks (dates of birth, passport and ID numbers) are not returned.
export const ofacSdn:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/';
type E={id:string;name:string;type:string;programs:string[];countries:string[];nationality:string|null;vesselFlag:string|null;vesselType:string|null};
let memo:{at:number;rows:E[]}|null=null;
const v=(s:string)=>{const t=String(s||'').trim();return t===''||t==='-0-'?null:t;};
const load=async():Promise<E[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const {csvRows}=await import('@/app/raw/formats');
 const rd=async(f:string)=>{const p=await d.dumpFile(B+f,{maxAgeHours:24,maxMB:100,key:'ofac-'+f.toLowerCase()});return csvRows('h0,h1,h2,h3,h4,h5,h6,h7,h8,h9,h10,h11\n'+(await readFile(p,'latin1')));};
 const [sdn,add]=await Promise.all([rd('SDN.CSV'),rd('ADD.CSV')]);const cs=new Map<string,Set<string>>();for(const a of add){const c=v(a.h4);if(!c)continue;const s=cs.get(a.h0.trim())||new Set<string>();s.add(c);cs.set(a.h0.trim(),s);}
 const rows=sdn.filter(x=>v(x.h1)).map(x=>({id:x.h0.trim(),name:v(x.h1)!,type:v(x.h2)||'entity',programs:String(x.h3||'').replace(/^\s*\[|\]\s*$/g,'').split(/\]\s*\[/).map(p=>p.trim()).filter(Boolean),countries:[...(cs.get(x.h0.trim())||[])],nationality:(/nationality ([^;.]+)/.exec(x.h11||'')||[])[1]?.trim()||null,vesselFlag:v(x.h9),vesselType:v(x.h6)}));
 if(rows.length<10000)throw Error('OFAC SDN list parsed to only '+rows.length+' entries.');memo={at:Date.now(),rows};return rows;};
const TYPES=['entity','individual','vessel','aircraft'];
return {id:'ofac_sdn',name:'OFAC sanctions list (SDN)',description:'The US Treasury Office of Foreign Assets Control\'s Specially Designated Nationals and Blocked Persons list: about 19,600 sanctioned companies, individuals, vessels and aircraft, with sanctions programs (Russia, Iran, counter-terrorism, narcotics, cyber...), address countries, nationality and vessel flag.',tools:[
 snTool('programs','Sanctions programs ranked by listed entries, split by type.',{},
  async()=>{const m=new Map<string,Record<string,number>>();for(const e of await load())for(const p of e.programs){const o=m.get(p)||{entries:0,entity:0,individual:0,vessel:0,aircraft:0};o.entries++;o[e.type]=(o[e.type]||0)+1;m.set(p,o);}
   return {source:'OFAC SDN list',rows:[...m.entries()].sort((p,q)=>q[1].entries-p[1].entries).map(([p,o],i)=>({rank:i+1,program:p,...o}))};}),
 snTool('countries','Countries ranked by listed entries with an address there (or by nationality for individuals).',{type:opt(oneOf(TYPES,'Only one type.')),program:opt(str('Program code (e.g. RUSSIA-EO14024, SDGT, IRAN-EO13902).',40)),basis:opt(oneOf(['address','nationality','flag'],'Count by address country (default), individuals\' nationality or vessels\' flag.')),count:opt(int('How many (default 50).',1,300))},
  async(a)=>{let r=await load();if(a.type)r=r.filter(e=>e.type===a.type);if(a.program){const p=a.program.toUpperCase();r=r.filter(e=>e.programs.includes(p));}const m=new Map<string,number>();
   for(const e of r){const ks=a.basis==='nationality'?(e.nationality?[e.nationality]:[]):a.basis==='flag'?(e.vesselFlag?[e.vesselFlag]:[]):e.countries;for(const k of ks)m.set(k,(m.get(k)||0)+1);}
   return {source:'OFAC SDN list',rows:[...m.entries()].sort((p,q)=>q[1]-p[1]).slice(0,a.count||50).map(([k,n],i)=>({rank:i+1,country:k,entries:n}))};}),
 snTool('search','Entries matching a name, program, country or type.',{query:opt(str('Name text.',80)),program:opt(str('Program code.',40)),country:opt(str('Address country.',40)),type:opt(oneOf(TYPES,'Type.')),count:opt(int('How many (default 50).',1,2000))},
  async(a)=>{let r=await load();if(a.query){const t=a.query.toLowerCase();r=r.filter(e=>e.name.toLowerCase().includes(t));}if(a.program){const p=a.program.toUpperCase();r=r.filter(e=>e.programs.includes(p));}if(a.country){const c=a.country.toLowerCase();r=r.filter(e=>e.countries.some(k=>k.toLowerCase()===c));}if(a.type)r=r.filter(e=>e.type===a.type);
   return {source:'OFAC SDN list',rows:r.slice(0,a.count||50).map(e=>({name:e.name,type:e.type,programs:e.programs.join(', '),countries:e.countries.join(', ')||null,nationality:e.nationality,vesselFlag:e.vesselFlag,vesselType:e.vesselType,entryId:e.id,url:'https://sanctionssearch.ofac.treas.gov/Details.aspx?id='+e.id}))};}),
]};
})();

// UN Security Council Consolidated List (studied 2026-12-03): scsanctions.un.org/resources/xml/en/consolidated.xml
// (about 2.2 MB; about 730 individuals and 275 entities under 14 sanctions regimes). Read at most daily.
// Dates of birth, places of birth and identity documents are not returned.
export const unSanctions:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://scsanctions.un.org/resources/xml/en/consolidated.xml';
const REG:Record<string,string>={'Al-Qaida':'ISIL (Da\'esh) and Al-Qaida (resolution 1267)','Taliban':'Taliban (resolution 1988)',DRC:'Democratic Republic of the Congo (1533)',DPRK:'North Korea (1718)',Iraq:'Iraq (1518)',Libya:'Libya (1970)',Somalia:'Al-Shabaab (2713)','Al-Shabaab':'Al-Shabaab (2713)',Sudan:'Sudan (1591)','South Sudan':'South Sudan (2206)',CAR:'Central African Republic (2127)',Yemen:'Yemen (2140)',Mali:'Mali (2374)',Haiti:'Haiti (2653)',GB:'Guinea-Bissau (2048)'};
type E={id:string;ref:string;name:string;type:'individual'|'entity';list:string;listedOn:string|null;updated:string|null;nationality:string[];countries:string[];aliases:number;interpol:boolean;designation:string|null};
let memo:{at:number;rows:E[]}|null=null;
const tag=(b:string,t:string)=>{const m=new RegExp('<'+t+'>([\\s\\S]*?)</'+t+'>').exec(b);return m?m[1].trim():'';};
const all=(b:string,t:string)=>[...b.matchAll(new RegExp('<'+t+'>([\\s\\S]*?)</'+t+'>','g'))].map(m=>m[1].trim()).filter(Boolean);
const dec=(s:string)=>s.replace(/&amp;/g,'&').replace(/&apos;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
const load=async(http:any):Promise<E[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;
 const x:string=await http.text(URL,{cacheMs:24*3600_000,timeoutMs:120_000});const rows:E[]=[];
 for(const [type,re] of [['individual',/<INDIVIDUAL>([\s\S]*?)<\/INDIVIDUAL>/g],['entity',/<ENTITY>([\s\S]*?)<\/ENTITY>/g]] as const)for(const m of x.matchAll(re)){const b=m[1];
  const name=dec(['FIRST_NAME','SECOND_NAME','THIRD_NAME','FOURTH_NAME'].map(t=>tag(b,t)).filter(Boolean).join(' '));if(!name)continue;
  const nat=/<NATIONALITY>([\s\S]*?)<\/NATIONALITY>/.exec(b);const addr=[...b.matchAll(/<(?:INDIVIDUAL|ENTITY)_ADDRESS>([\s\S]*?)<\/(?:INDIVIDUAL|ENTITY)_ADDRESS>/g)].map(a=>tag(a[1],'COUNTRY')).filter(Boolean);
  const des=/<DESIGNATION>([\s\S]*?)<\/DESIGNATION>/.exec(b);
  rows.push({id:tag(b,'DATAID'),ref:tag(b,'REFERENCE_NUMBER'),name,type,list:tag(b,'UN_LIST_TYPE'),listedOn:tag(b,'LISTED_ON')||null,updated:all(/<LAST_DAY_UPDATED>([\s\S]*?)<\/LAST_DAY_UPDATED>/.exec(b)?.[1]||'','VALUE').sort().pop()||null,nationality:nat?all(nat[1],'VALUE').map(dec):[],countries:[...new Set(addr.map(dec))],aliases:all(b,'ALIAS_NAME').length,interpol:tag(b,'HAS_INTERPOL_LINK')==='YES',designation:des?all(des[1],'VALUE').map(dec).join('; ')||null:null});}
 if(rows.length<700)throw Error('UN consolidated list parsed to only '+rows.length+' entries.');memo={at:Date.now(),rows};return rows;};
const reg=(l:string)=>REG[l]||l;
return {id:'un_sanctions',name:'UN Security Council sanctions list',description:'The UN Security Council Consolidated List: about 1,000 individuals and entities under the Council\'s sanctions regimes (ISIL and Al-Qaida, Taliban, North Korea, Libya, Somalia, Yemen, Haiti…), with date listed, nationality, address countries, number of aliases and INTERPOL special notices.',tools:[
 snTool('regimes','Sanctions regimes ranked by listed individuals and entities.',{},
  async(a,{http})=>{const m=new Map<string,{individuals:number;entities:number;since:string|null;latest:string|null}>();for(const e of await load(http)){const o=m.get(e.list)||{individuals:0,entities:0,since:null,latest:null};if(e.type==='individual')o.individuals++;else o.entities++;if(e.listedOn){if(!o.since||e.listedOn<o.since)o.since=e.listedOn;if(!o.latest||e.listedOn>o.latest)o.latest=e.listedOn;}m.set(e.list,o);}
   return {source:'UN Security Council Consolidated List',rows:[...m.entries()].sort((p,q)=>q[1].individuals+q[1].entities-p[1].individuals-p[1].entities).map(([l,o],i)=>({rank:i+1,regime:reg(l),code:l,entries:o.individuals+o.entities,individuals:o.individuals,entities:o.entities,firstListing:o.since,latestListing:o.latest}))};}),
 snTool('countries','Countries ranked by listed entries, by nationality (individuals) or address country.',{basis:opt(oneOf(['nationality','address'],'Nationality (default) or address country.')),regime:opt(str('Regime code (e.g. Al-Qaida, Taliban, DPRK, Libya).',30)),count:opt(int('How many (default 50).',1,250))},
  async(a,{http})=>{let r=await load(http);if(a.regime){const t=a.regime.toLowerCase();r=r.filter(e=>e.list.toLowerCase()===t);}const m=new Map<string,number>();for(const e of r)for(const k of a.basis==='address'?e.countries:e.nationality)m.set(k,(m.get(k)||0)+1);
   return {source:'UN Security Council Consolidated List',rows:[...m.entries()].sort((p,q)=>q[1]-p[1]).slice(0,a.count||50).map(([k,n],i)=>({rank:i+1,country:k,entries:n}))};}),
 snTool('by_year','Listings per year (by date first listed).',{regime:opt(str('Regime code.',30))},
  async(a,{http})=>{let r=await load(http);if(a.regime){const t=a.regime.toLowerCase();r=r.filter(e=>e.list.toLowerCase()===t);}const m=new Map<number,{i:number;e:number}>();for(const e of r){if(!e.listedOn)continue;const y=+e.listedOn.slice(0,4);const o=m.get(y)||{i:0,e:0};if(e.type==='individual')o.i++;else o.e++;m.set(y,o);}
   return {source:'UN Security Council Consolidated List (current entries only)',rows:[...m.entries()].sort((p,q)=>p[0]-q[0]).map(([y,o])=>({year:y,listed:o.i+o.e,individuals:o.i,entities:o.e}))};}),
 snTool('search','Entries matching a name, regime, country or type.',{query:opt(str('Name text.',80)),regime:opt(str('Regime code.',30)),country:opt(str('Nationality or address country.',60)),type:opt(oneOf(['individual','entity'],'Type.')),order:opt(oneOf(['newest','oldest','name'],'Order (default newest listing).')),count:opt(int('How many (default 50).',1,1100))},
  async(a,{http})=>{let r=await load(http);if(a.query){const t=a.query.toLowerCase();r=r.filter(e=>e.name.toLowerCase().includes(t));}if(a.regime){const t=a.regime.toLowerCase();r=r.filter(e=>e.list.toLowerCase()===t);}if(a.country){const c=a.country.toLowerCase();r=r.filter(e=>[...e.nationality,...e.countries].some(k=>k.toLowerCase()===c));}if(a.type)r=r.filter(e=>e.type===a.type);
   const o=a.order||'newest';r=[...r].sort((p,q)=>o==='name'?p.name.localeCompare(q.name):o==='oldest'?(p.listedOn||'9').localeCompare(q.listedOn||'9'):(q.listedOn||'').localeCompare(p.listedOn||''));
   return {source:'UN Security Council Consolidated List',rows:r.slice(0,a.count||50).map(e=>({name:e.name,type:e.type,regime:reg(e.list),reference:e.ref,listedOn:e.listedOn,lastUpdated:e.updated,nationality:e.nationality.join(', ')||null,addressCountries:e.countries.join(', ')||null,designation:e.designation,aliases:e.aliases,interpolNotice:e.interpol?'yes':'no',url:'https://main.un.org/securitycouncil/en/content/un-sc-consolidated-list'}))};}),
]};
})();

// UK Sanctions List (studied 2026-12-03): sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.csv (about 50 MB, one row per
// name or address variant; about 6,500 designations). FCDO, Open Government Licence v3.0. Downloaded at most daily.
// Dates of birth, passport and identity numbers, phone and email are not returned.
export const ukSanctions:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.csv';
type E={id:string;name:string;type:string;regime:string;source:string;measures:string[];designated:string|null;updated:string|null;nationality:string[];countries:string[];flag:string|null;shipType:string|null;imo:string|null;aliases:number;fallback?:string};
let memo:{at:number;rows:E[]}|null=null;
const iso=(d:string)=>{const m=/^(\d\d)\/(\d\d)\/(\d{4})$/.exec(String(d||'').trim());return m?m[3]+'-'+m[2]+'-'+m[1]:null;};
const split=(s:string)=>String(s||'').split('|').map(x=>x.trim()).filter(Boolean);
const load=async():Promise<E[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const {csvRows}=await import('@/app/raw/formats');
 const p=await d.dumpFile(URL,{maxAgeHours:24,maxMB:150,key:'uk-sanctions'});let t=await readFile(p,'utf8');t=t.replace(/^﻿/,'');if(t.startsWith('Report Date'))t=t.slice(t.indexOf('\n')+1);
 const m=new Map<string,E>();for(const x of csvRows(t)){const id=String(x['Unique ID']||'').trim();if(!id)continue;let e=m.get(id);
  if(!e){e={id,name:'',type:x['Designation Type']||'',regime:String(x['Regime Name']||'').replace(/^The /,'').replace(/ Regulations \d{4}$/,'').replace(/ \((Sanctions|EU Exit)\)/g,''),source:x['Designation source']||'',measures:split(x['Sanctions Imposed']).map(s=>s.replace(/:.*$/,'').trim()),designated:iso(x['Date Designated']),updated:iso(x['Last Updated']),nationality:[],countries:[],flag:null,shipType:null,imo:null,aliases:0};m.set(id,e);}
  const nm=[x['Name 1'],x['Name 2'],x['Name 3'],x['Name 4'],x['Name 5'],x['Name 6']].map(s=>String(s||'').trim()).filter(Boolean).join(' ');
  const nt=String(x['Name type']||'').trim().toLowerCase();if(nt==='primary name'){if(!e.name)e.name=nm;}else if(nm){e.aliases++;if(!e.fallback)e.fallback=nm;}
  for(const c of split(x['Nationality(/ies)']))if(!e.nationality.includes(c))e.nationality.push(c);for(const c of split(x['Address Country']))if(!e.countries.includes(c))e.countries.push(c);
  e.flag=e.flag||String(x['Current believed flag of ship']||'').trim()||null;e.shipType=e.shipType||String(x['Type of ship']||'').trim()||null;e.imo=e.imo||String(x['IMO number']||'').trim()||null;}
 for(const e of m.values()){if(e.fallback&&(!e.name||(e.type==='Ship'&&/^IMO\s*\d/i.test(e.name)))){e.name=e.fallback;e.aliases--;}delete e.fallback;}const rows=[...m.values()].filter(e=>e.name);for(const e of rows)e.measures=[...new Set(e.measures)];
 if(rows.length<5000)throw Error('UK Sanctions List parsed to only '+rows.length+' designations.');memo={at:Date.now(),rows};return rows;};
const TYPES=['Individual','Entity','Ship'];
return {id:'uk_sanctions',name:'UK Sanctions List',description:'The UK Foreign, Commonwealth and Development Office\'s Sanctions List: about 6,500 individuals, entities and ships designated under UK sanctions regimes (Russia, Afghanistan, global human rights, Iran, cyber, Myanmar, counter-terrorism…), with measures imposed (asset freeze, travel ban, trust services, director disqualification, shipping), date designated, nationality, address countries and ship flag.',tools:[
 snTool('regimes','Sanctions regimes ranked by designations, split by type.',{},
  async()=>{const m=new Map<string,Record<string,any>>();for(const e of await load()){const o=m.get(e.regime)||{designations:0,Individual:0,Entity:0,Ship:0,latest:null};o.designations++;o[e.type]=(o[e.type]||0)+1;if(e.designated&&(!o.latest||e.designated>o.latest))o.latest=e.designated;m.set(e.regime,o);}
   return {source:'UK Sanctions List (FCDO)',rows:[...m.entries()].sort((p,q)=>q[1].designations-p[1].designations).map(([r,o],i)=>({rank:i+1,regime:r,designations:o.designations,individuals:o.Individual,entities:o.Entity,ships:o.Ship,latestDesignation:o.latest}))};}),
 snTool('countries','Countries ranked by designations: address country, individuals\' nationality or ships\' flag.',{basis:opt(oneOf(['address','nationality','flag'],'Count by address country (default), nationality or ship flag.')),regime:opt(str('Regime name text (e.g. Russia, Iran, Cyber).',60)),type:opt(oneOf(TYPES,'Only one type.')),count:opt(int('How many (default 50).',1,250))},
  async(a)=>{let r=await load();if(a.regime){const t=a.regime.toLowerCase();r=r.filter(e=>e.regime.toLowerCase().includes(t));}if(a.type)r=r.filter(e=>e.type===a.type);const m=new Map<string,number>();
   for(const e of r)for(const k of a.basis==='nationality'?e.nationality:a.basis==='flag'?(e.flag?[e.flag]:[]):e.countries)m.set(k,(m.get(k)||0)+1);
   return {source:'UK Sanctions List (FCDO)',rows:[...m.entries()].sort((p,q)=>q[1]-p[1]).slice(0,a.count||50).map(([k,n],i)=>({rank:i+1,country:k,designations:n}))};}),
 snTool('by_year','Designations per year (current list only).',{regime:opt(str('Regime name text.',60))},
  async(a)=>{let r=await load();if(a.regime){const t=a.regime.toLowerCase();r=r.filter(e=>e.regime.toLowerCase().includes(t));}const m=new Map<number,Record<string,number>>();for(const e of r){if(!e.designated)continue;const y=+e.designated.slice(0,4);const o=m.get(y)||{designations:0,Individual:0,Entity:0,Ship:0};o.designations++;o[e.type]=(o[e.type]||0)+1;m.set(y,o);}
   return {source:'UK Sanctions List (FCDO), current designations',rows:[...m.entries()].sort((p,q)=>p[0]-q[0]).map(([y,o])=>({year:y,designations:o.designations,individuals:o.Individual,entities:o.Entity,ships:o.Ship}))};}),
 snTool('search','Designations matching a name, regime, country or type.',{query:opt(str('Name text.',80)),regime:opt(str('Regime name text.',60)),country:opt(str('Nationality, address country or ship flag.',60)),type:opt(oneOf(TYPES,'Type.')),source:opt(oneOf(['UK','UN'],'Designated by the UK itself or carried over from the UN.')),order:opt(oneOf(['newest','oldest','name'],'Order (default newest designation).')),count:opt(int('How many (default 50).',1,7000))},
  async(a)=>{let r=await load();if(a.query){const t=a.query.toLowerCase();r=r.filter(e=>e.name.toLowerCase().includes(t));}if(a.regime){const t=a.regime.toLowerCase();r=r.filter(e=>e.regime.toLowerCase().includes(t));}if(a.country){const c=a.country.toLowerCase();r=r.filter(e=>[...e.nationality,...e.countries,e.flag||''].some(k=>k.toLowerCase()===c));}if(a.type)r=r.filter(e=>e.type===a.type);if(a.source)r=r.filter(e=>e.source.split('|').includes(a.source));
   const o=a.order||'newest';r=[...r].sort((p,q)=>o==='name'?p.name.localeCompare(q.name):o==='oldest'?(p.designated||'9').localeCompare(q.designated||'9'):(q.designated||'').localeCompare(p.designated||''));
   return {source:'UK Sanctions List (FCDO)',rows:r.slice(0,a.count||50).map(e=>({name:e.name,type:e.type,regime:e.regime,designatedBy:e.source,measures:e.measures.join(', ')||null,designated:e.designated,lastUpdated:e.updated,nationality:e.nationality.join(', ')||null,addressCountries:e.countries.join(', ')||null,shipFlag:e.flag,shipType:e.shipType,imo:e.imo,aliases:e.aliases,uniqueId:e.id}))};}),
]};
})();

// EU consolidated list of persons, groups and entities subject to financial sanctions (studied 2026-12-03):
// webgate.ec.europa.eu/fsd/fsf/public/files/csvFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw (the token is the
// public one printed on the EU's own download page). About 25 MB, semicolon CSV, one row per name, address, birth date,
// identity document or citizenship variant; about 6,300 entries grouped by Entity_LogicalId. Read at most daily.
// Birth dates, places of birth and identity documents are not returned.
export const euSanctions:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://webgate.ec.europa.eu/fsd/fsf/public/files/csvFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw';
const PROG:Record<string,string>={UKR:'Russia: Ukraine territorial integrity',RUSDA:'Russia: destabilising activities',RUS:'Russia: internal repression',BLR:'Belarus',IRN:'Iran',SYR:'Syria',PRK:'North Korea',TAQA:'ISIL (Da\'esh) and Al-Qaida (UN)',EUAQ:'ISIL (Da\'esh) and Al-Qaida (EU)',TERR:'Terrorist list',HAM:'Hamas and Palestinian Islamic Jihad',HR:'Global human rights',CYB:'Cyber-attacks',CHEM:'Chemical weapons',AFG:'Afghanistan (Taliban)',MMR:'Myanmar',COD:'DR Congo',IRQ:'Iraq',VEN:'Venezuela',LBY:'Libya',MDA:'Moldova',TUN:'Tunisia',SDN:'Sudan (UN)',SDNZ:'Sudan (EU)',SSD:'South Sudan',SOM:'Somalia',NIC:'Nicaragua',CAF:'Central African Republic',HTI:'Haiti',YEM:'Yemen',GTM:'Guatemala',GIN:'Guinea',MLI:'Mali',UNLI:'UN listings'};
type E={id:string;ref:string;name:string;type:'person'|'entity';programme:string;designated:string|null;regulation:string|null;un:boolean;countries:string[];role:string|null;aliases:number};
let memo:{at:number;rows:E[];generated:string|null}|null=null;
const cc=(s:string)=>s.toLowerCase().replace(/(^|[\s(-])([a-z])/g,(m,p,c)=>p+c.toUpperCase()).replace(/\b(Of|And|The)\b/g,w=>w.toLowerCase());
const load=async()=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');const {csvRows}=await import('@/app/raw/formats');
 const p=await d.dumpFile(URL,{maxAgeHours:24,maxMB:120,key:'eu-sanctions'});const t=(await readFile(p,'utf8')).replace(/^﻿/,'');
 const m=new Map<string,E&{names:Set<string>;en:string|null}>();let generated:string|null=null;
 for(const x of csvRows(t,';')){const id=String(x.Entity_LogicalId||'').trim();if(!id)continue;if(!generated&&x.fileGenerationDate){const g=/^(\d\d)\/(\d\d)\/(\d{4})$/.exec(x.fileGenerationDate.trim());generated=g?g[3]+'-'+g[2]+'-'+g[1]:null;}
  let e=m.get(id);if(!e){e={id,ref:x.Entity_EU_ReferenceNumber||'',name:'',type:x.Entity_SubjectType==='P'?'person':'entity',programme:String(x.Entity_Regulation_Programme||'').trim(),designated:(x.Entity_DesignationDate||x.Entity_Regulation_PublicationDate||'').trim()||null,regulation:String(x.Entity_Regulation_NumberTitle||'').trim()||null,un:!!String(x.Entity_UnitedNationId||'').trim(),countries:[],role:null,aliases:0,names:new Set(),en:null};m.set(id,e);}
  const nm=String(x.NameAlias_WholeName||'').trim();if(nm){if(!e.name)e.name=nm;if(!e.en&&(x.NameAlias_NameLanguage==='EN'||!x.NameAlias_NameLanguage)&&!/[Ѐ-ӿ؀-ۿ]/.test(nm))e.en=nm;e.names.add(nm);}
  const f=String(x.NameAlias_Function||'').trim();if(f&&!e.role&&e.type==='person')e.role=f.length>200?f.slice(0,197)+'...':f;
  const c=String(x.Address_CountryDescription||'').trim();if(c&&c!=='UNKNOWN'){const k=cc(c);if(!e.countries.includes(k))e.countries.push(k);}}
 const rows:E[]=[];for(const e of m.values()){if(!e.name)continue;const {names,en,...r}=e;r.name=en||e.name;r.aliases=Math.max(0,names.size-1);rows.push(r);}
 if(rows.length<4000)throw Error('EU sanctions list parsed to only '+rows.length+' entries.');memo={at:Date.now(),rows,generated};return memo;};
const prog=(c:string)=>PROG[c]||c;
const pick=(r:E[],a:any)=>{if(a.programme){const t=a.programme.toLowerCase();r=r.filter(e=>e.programme.toLowerCase()===t||prog(e.programme).toLowerCase().includes(t));}if(a.type)r=r.filter(e=>e.type===a.type);return r;};
const SRC='EU consolidated financial sanctions list';
return {id:'eu_sanctions',name:'EU sanctions list',description:'The European Union\'s consolidated list of persons, groups and entities subject to financial sanctions (asset freezes): about 6,300 entries under some 35 EU regimes (Russia/Ukraine, Iran, Syria, Belarus, North Korea, ISIL and Al-Qaida, global human rights, cyber…), with date designated, legal act, UN origin, address countries and role.',tools:[
 snTool('regimes','Sanctions regimes (EU programmes) ranked by listed entries, split into persons and entities.',{},
  async()=>{const {rows,generated}=await load();const m=new Map<string,{p:number;e:number;un:number;first:string|null;latest:string|null}>();for(const e of rows){const o=m.get(e.programme)||{p:0,e:0,un:0,first:null,latest:null};if(e.type==='person')o.p++;else o.e++;if(e.un)o.un++;if(e.designated){if(!o.first||e.designated<o.first)o.first=e.designated;if(!o.latest||e.designated>o.latest)o.latest=e.designated;}m.set(e.programme,o);}
   return {source:SRC+(generated?' (generated '+generated+')':''),rows:[...m.entries()].sort((p,q)=>q[1].p+q[1].e-p[1].p-p[1].e).map(([c,o],i)=>({rank:i+1,regime:prog(c),code:c,entries:o.p+o.e,persons:o.p,entities:o.e,fromUnList:o.un,firstDesignation:o.first,latestDesignation:o.latest}))};}),
 snTool('countries','Countries ranked by listed entries with an address there.',{programme:opt(str('Programme code or name text (e.g. UKR, IRN, Belarus).',60)),type:opt(oneOf(['person','entity'],'Only persons or only entities.')),count:opt(int('How many (default 50).',1,250))},
  async(a)=>{const r=pick((await load()).rows,a);const m=new Map<string,number>();for(const e of r)for(const k of e.countries)m.set(k,(m.get(k)||0)+1);
   return {source:SRC,rows:[...m.entries()].sort((p,q)=>q[1]-p[1]).slice(0,a.count||50).map(([k,n],i)=>({rank:i+1,country:k,entries:n}))};}),
 snTool('by_year','Designations per year (current entries only).',{programme:opt(str('Programme code or name text.',60)),type:opt(oneOf(['person','entity'],'Only persons or only entities.'))},
  async(a)=>{const r=pick((await load()).rows,a);const m=new Map<number,{p:number;e:number}>();for(const e of r){if(!e.designated)continue;const y=+e.designated.slice(0,4);const o=m.get(y)||{p:0,e:0};if(e.type==='person')o.p++;else o.e++;m.set(y,o);}
   return {source:SRC+', current entries',rows:[...m.entries()].sort((p,q)=>p[0]-q[0]).map(([y,o])=>({year:y,designations:o.p+o.e,persons:o.p,entities:o.e}))};}),
 snTool('search','Entries matching a name, programme, country or type.',{query:opt(str('Name text.',80)),programme:opt(str('Programme code or name text.',60)),country:opt(str('Address country.',60)),type:opt(oneOf(['person','entity'],'Type.')),order:opt(oneOf(['newest','oldest','name'],'Order (default newest designation).')),count:opt(int('How many (default 50).',1,7000))},
  async(a)=>{let r=pick((await load()).rows,a);if(a.query){const t=a.query.toLowerCase();r=r.filter(e=>e.name.toLowerCase().includes(t));}if(a.country){const c=a.country.toLowerCase();r=r.filter(e=>e.countries.some(k=>k.toLowerCase()===c));}
   const o=a.order||'newest';r=[...r].sort((p,q)=>o==='name'?p.name.localeCompare(q.name):o==='oldest'?(p.designated||'9').localeCompare(q.designated||'9'):(q.designated||'').localeCompare(p.designated||''));
   return {source:SRC,rows:r.slice(0,a.count||50).map(e=>({name:e.name,type:e.type,regime:prog(e.programme),code:e.programme,designated:e.designated,legalAct:e.regulation,fromUnList:e.un?'yes':'no',addressCountries:e.countries.join(', ')||null,role:e.role,aliases:e.aliases,euReference:e.ref,logicalId:e.id}))};}),
]};
})();

// Canada, Consolidated Autonomous Sanctions List (Special Economic Measures Act and Justice for Victims of Corrupt Foreign
// Officials Act), studied 2026-12-03: www.international.gc.ca/.../sanctions/sema-lmes.xml (about 3 MB, about 5,800
// <record>s; the Country-Pays field holds the regime, bilingual). Global Affairs Canada, Open Government Licence - Canada.
// Read at most daily. Dates of birth are not returned.
export const canadaSanctions:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://www.international.gc.ca/world-monde/assets/office_docs/international_relations-relations_internationales/sanctions/sema-lmes.xml';
type E={regime:string;type:'individual'|'entity'|'ship';name:string;title:string|null;shipType:string|null;imo:string|null;aliases:string|null;schedule:string|null;item:string;listed:string|null};
let memo:{at:number;rows:E[]}|null=null;
const tag=(b:string,t:string)=>{const m=new RegExp('<'+t+'>([\\s\\S]*?)</'+t+'>').exec(b);return m?m[1].replace(/&amp;/g,'&').replace(/&apos;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim():'';};
const load=async(http:any):Promise<E[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;
 const x:string=await http.text(URL,{cacheMs:24*3600_000,timeoutMs:120_000});const rows:E[]=[];
 for(const m of x.matchAll(/<record>([\s\S]*?)<\/record>/g)){const b=m[1];let reg=tag(b,'Country-Pays');if(/JVCFOR/.test(reg))reg='Corrupt foreign officials (JVCFOR)';else reg=reg.split(' / ')[0].replace(/\s*\(Burma\)/,'').trim();
  const last=tag(b,'LastName-NomDeFamille'),given=tag(b,'GivenName-Prenom'),ent=tag(b,'EntityOrShip-EntiteOuNavire'),imo=tag(b,'ShipIMONumber-NumeroOMIDuNavire'),ts=tag(b,'TitleOrShipType-TitreOuTypeDeNavire').split(' | ')[0].trim();
  const type:E['type']=imo?'ship':(last||given)&&!ent?'individual':'entity';const name=type==='individual'?[given,last].filter(Boolean).join(' '):ent||[given,last].filter(Boolean).join(' ');if(!name)continue;
  const ld=tag(b,'DateOfListing-DateDinscription');
  rows.push({regime:reg,type,name,title:type==='ship'?null:ts||null,shipType:type==='ship'?ts||null:null,imo:imo||null,aliases:tag(b,'Aliases-Alias')||null,schedule:tag(b,'Schedule-Annexe')||null,item:tag(b,'Item-NumeroDarticle'),listed:/^\d{4}-\d\d-\d\d/.test(ld)?ld.slice(0,10):null});}
 if(rows.length<4000)throw Error('Canadian sanctions list parsed to only '+rows.length+' records.');memo={at:Date.now(),rows};return rows;};
const TYPES=['individual','entity','ship'];
const pick=(r:E[],a:any)=>{if(a.regime){const t=a.regime.toLowerCase();r=r.filter(e=>e.regime.toLowerCase().includes(t));}if(a.type)r=r.filter(e=>e.type===a.type);return r;};
const SRC='Canada Consolidated Autonomous Sanctions List (Global Affairs Canada)';
return {id:'canada_sanctions',name:'Canada sanctions list',description:'Canada\'s Consolidated Autonomous Sanctions List under the Special Economic Measures Act and the Justice for Victims of Corrupt Foreign Officials Act: about 5,800 listed individuals, entities and ships by regime (Russia, Ukraine, Iran, Belarus, Syria, Myanmar, Venezuela, Haiti, Hamas, extremist settler violence…), with date of listing, title and ship IMO number.',tools:[
 snTool('regimes','Regimes ranked by listings, split by type.',{},
  async(a,{http})=>{const m=new Map<string,{i:number;e:number;s:number;first:string|null;latest:string|null}>();for(const e of await load(http)){const o=m.get(e.regime)||{i:0,e:0,s:0,first:null,latest:null};if(e.type==='individual')o.i++;else if(e.type==='ship')o.s++;else o.e++;if(e.listed){if(!o.first||e.listed<o.first)o.first=e.listed;if(!o.latest||e.listed>o.latest)o.latest=e.listed;}m.set(e.regime,o);}
   return {source:SRC,rows:[...m.entries()].sort((p,q)=>q[1].i+q[1].e+q[1].s-p[1].i-p[1].e-p[1].s).map(([r,o],i)=>({rank:i+1,regime:r,listings:o.i+o.e+o.s,individuals:o.i,entities:o.e,ships:o.s,firstListing:o.first,latestListing:o.latest}))};}),
 snTool('by_year','Listings per year (current list only).',{regime:opt(str('Regime text (e.g. Russia, Iran).',60)),type:opt(oneOf(TYPES,'Only one type.'))},
  async(a,{http})=>{const r=pick(await load(http),a);const m=new Map<number,{i:number;e:number;s:number}>();for(const e of r){if(!e.listed)continue;const y=+e.listed.slice(0,4);const o=m.get(y)||{i:0,e:0,s:0};if(e.type==='individual')o.i++;else if(e.type==='ship')o.s++;else o.e++;m.set(y,o);}
   return {source:SRC+', current listings',rows:[...m.entries()].sort((p,q)=>p[0]-q[0]).map(([y,o])=>({year:y,listings:o.i+o.e+o.s,individuals:o.i,entities:o.e,ships:o.s}))};}),
 snTool('search','Listings matching a name, regime or type.',{query:opt(str('Name or alias text.',80)),regime:opt(str('Regime text.',60)),type:opt(oneOf(TYPES,'Type.')),order:opt(oneOf(['newest','oldest','name'],'Order (default newest listing).')),count:opt(int('How many (default 50).',1,6000))},
  async(a,{http})=>{let r=pick(await load(http),a);if(a.query){const t=a.query.toLowerCase();r=r.filter(e=>e.name.toLowerCase().includes(t)||(e.aliases||'').toLowerCase().includes(t));}
   const o=a.order||'newest';r=[...r].sort((p,q)=>o==='name'?p.name.localeCompare(q.name):o==='oldest'?(p.listed||'9').localeCompare(q.listed||'9'):(q.listed||'').localeCompare(p.listed||''));
   return {source:SRC,rows:r.slice(0,a.count||50).map(e=>({name:e.name,type:e.type,regime:e.regime,listed:e.listed,title:e.title,shipType:e.shipType,imo:e.imo,aliases:e.aliases,schedule:e.schedule,item:e.item}))};}),
]};
})();

// Switzerland, SECO consolidated sanctions list (studied 2026-12-03): www.sesam.search.admin.ch/sesam-search-web/pages/
// downloadXmlGesamtliste.xhtml?lang=en&action=downloadXmlGesamtlisteAction (about 43 MB XML; 68 programmes, about 9,000
// targets including about 1,600 de-listed ones with their history). State Secretariat for Economic Affairs; free to use.
// Downloaded at most daily. Dates and places of birth and identity documents are not returned.
export const swissSanctions:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://www.sesam.search.admin.ch/sesam-search-web/pages/downloadXmlGesamtliste.xhtml?lang=en&action=downloadXmlGesamtlisteAction';
type E={id:string;name:string;type:string;programme:string;listed:string|null;delisted:string|null;current:boolean;nationality:string[];countries:string[];aliases:number;justification:string|null};
let memo:{at:number;rows:E[];date:string|null}|null=null;
const dec=(s:string)=>s.replace(/&amp;/g,'&').replace(/&apos;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
// Outer blocks of one element, nesting-aware (de-listing records repeat whole <target>s inside <modification>s).
const blocks=(s:string,t:string)=>{const out:string[]=[];const re=new RegExp('<(/?)'+t+'\\b[^>]*?(/?)>','g');let depth=0,start=-1;let m:RegExpExecArray|null;
 while((m=re.exec(s))){if(m[2]==='/'){if(depth===0)out.push(m[0]);continue;}if(m[1]!=='/'){if(depth===0)start=m.index;depth++;}else{depth--;if(depth===0&&start>=0){out.push(s.slice(start,re.lastIndex));start=-1;}}}return out;};
const attr=(b:string,a:string)=>(new RegExp('\\b'+a+'="([^"]*)"').exec(b)||[])[1]||'';
const load=async()=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');
 const p=await d.dumpFile(URL,{maxAgeHours:24,maxMB:200,key:'seco-sanctions'});const x=await readFile(p,'utf8');
 const date=attr(x.slice(0,400),'date')||null;const sets=new Map<string,string>();
 for(const pr of blocks(x,'sanctions-program')){const k=dec((/<program-key lang="eng">([\s\S]*?)<\/program-key>/.exec(pr)||[])[1]||'');for(const s of pr.matchAll(/<sanctions-set ssid="(\d+)"/g))sets.set(s[1],k);}
 const places=new Map<string,string>();for(const pl of x.matchAll(/<place ssid="(\d+)">([\s\S]*?)<\/place>/g)){const c=/<country[^>]*>([^<]*)<\/country>/.exec(pl[2]);if(c)places.set(pl[1],dec(c[1]));}
 const body=x.slice(x.indexOf('<target '));const rows:E[]=[];
 for(const tb of blocks(body,'target')){if(!tb.startsWith('<target '))continue;const mods=blocks(tb,'modification');let core=tb;for(const m of mods)core=core.replace(m,'');
  const ms=mods.map(m=>({type:attr(m,'modification-type'),date:attr(m,'effective-date')||attr(m,'publication-date')||attr(m,'enactment-date')})).filter(m=>m.date);
  const sorted=[...ms].sort((p,q)=>p.date.localeCompare(q.date));const last=sorted[sorted.length-1];const lst=ms.find(m=>m.type==='listed')||sorted[0];
  const kind=/<individual\b/.test(core)?'individual':/<object\b/.test(core)?(attr((/<object [^>]*>/.exec(core)||[''])[0],'object-type')||'object'):'entity';
  const idb=(/<identity [^>]*main="true"[^>]*>([\s\S]*?)<\/identity>/.exec(core)||[])[1]||core;const names=[...idb.matchAll(/<name ssid="\d+" name-type="([^"]*)"[^>]*>([\s\S]*?)<\/name>/g)];
  const prim=names.find(n=>n[1]==='primary-name')||names[0];if(!prim)continue;
  const parts=[...prim[2].matchAll(/<name-part order="(\d+)" name-part-type="([^"]*)">\s*<value>([\s\S]*?)<\/value>/g)].map(p=>({o:+p[1],t:p[2],v:dec(p[3])}));
  const rank=(t:string)=>({'whole-name':0,'given-name':1,'further-given-name':2,'father-name':3,'tribal-name':4,'family-name':5,'maiden-name':6} as Record<string,number>)[t]??5;
  const name=parts.sort((p,q)=>rank(p.t)-rank(q.t)||p.o-q.o).map(p=>p.v).join(' ');if(!name)continue;
  const nat=[...new Set([...core.matchAll(/<nationality[^>]*>\s*<country[^>]*>([^<]*)<\/country>/g)].map(m=>dec(m[1])))];
  const cs=[...new Set([...core.matchAll(/<address [^>]*place-id="(\d+)"/g)].map(m=>places.get(m[1])).filter((c):c is string=>!!c))];
  const j=(/<justification[^>]*>([\s\S]*?)<\/justification>/.exec(core)||[])[1];const jt=j?dec(j):null;
  const current=!last||last.type!=='de-listed';
  rows.push({id:attr(tb.slice(0,40),'ssid'),name,type:kind,programme:sets.get((/<sanctions-set-id>(\d+)<\/sanctions-set-id>/.exec(core)||[])[1]||'')||'Other',listed:lst?lst.date:null,delisted:current?null:last.date,current,nationality:nat,countries:cs,aliases:names.length-1,justification:jt&&jt.length>240?jt.slice(0,237)+'...':jt});}
 if(rows.length<6000)throw Error('SECO sanctions list parsed to only '+rows.length+' targets.');memo={at:Date.now(),rows,date};return memo;};
const TYPES=['individual','entity','vessel'];
const pick=(r:E[],a:any)=>{if(a.programme){const t=a.programme.toLowerCase();r=r.filter(e=>e.programme.toLowerCase().includes(t));}if(a.type)r=r.filter(e=>e.type===a.type);if(a.status!=='all')r=r.filter(e=>a.status==='delisted'?!e.current:e.current);return r;};
const SRC='SECO Swiss sanctions list';
return {id:'swiss_sanctions',name:'Swiss sanctions list (SECO)',description:'Switzerland\'s consolidated sanctions list kept by the State Secretariat for Economic Affairs (SECO): about 7,500 currently listed individuals, entities and vessels under some 30 programmes (Russia/Ukraine, Belarus, Syria, Iran, North Korea, ISIL and Al-Qaida…), plus about 1,600 de-listed targets with their listing and de-listing dates; nationality, address countries and justification.',tools:[
 snTool('regimes','Programmes ranked by currently listed targets, split by type, with de-listings.',{},
  async()=>{const {rows,date}=await load();const m=new Map<string,{i:number;e:number;v:number;d:number;first:string|null;latest:string|null}>();for(const e of rows){const o=m.get(e.programme)||{i:0,e:0,v:0,d:0,first:null,latest:null};if(!e.current)o.d++;else{if(e.type==='individual')o.i++;else if(e.type==='entity')o.e++;else o.v++;if(e.listed){if(!o.first||e.listed<o.first)o.first=e.listed;if(!o.latest||e.listed>o.latest)o.latest=e.listed;}}m.set(e.programme,o);}
   return {source:SRC+(date?' ('+date+')':''),rows:[...m.entries()].map(([p,o])=>({regime:p,listed:o.i+o.e+o.v,individuals:o.i,entities:o.e,vessels:o.v,delisted:o.d,firstListing:o.first,latestListing:o.latest})).sort((p,q)=>q.listed-p.listed||q.delisted-p.delisted).map((r,i)=>({rank:i+1,...r}))};}),
 snTool('countries','Countries ranked by targets: individuals\' nationality or address country.',{basis:opt(oneOf(['nationality','address'],'Nationality (default) or address country.')),programme:opt(str('Programme text (e.g. Russia, Iran, Syria).',60)),type:opt(oneOf(TYPES,'Only one type.')),status:opt(oneOf(['current','delisted','all'],'Current listings (default), de-listed or all.')),count:opt(int('How many (default 50).',1,250))},
  async(a)=>{const r=pick((await load()).rows,a);const m=new Map<string,number>();for(const e of r)for(const k of a.basis==='address'?e.countries:e.nationality)m.set(k,(m.get(k)||0)+1);
   return {source:SRC,rows:[...m.entries()].sort((p,q)=>q[1]-p[1]).slice(0,a.count||50).map(([k,n],i)=>({rank:i+1,country:k,targets:n}))};}),
 snTool('by_year','Listings and de-listings per year.',{programme:opt(str('Programme text.',60)),type:opt(oneOf(TYPES,'Only one type.'))},
  async(a)=>{const r=pick((await load()).rows,{...a,status:'all'});const m=new Map<number,{l:number;d:number}>();for(const e of r){if(e.listed){const y=+e.listed.slice(0,4);const o=m.get(y)||{l:0,d:0};o.l++;m.set(y,o);}if(e.delisted){const y=+e.delisted.slice(0,4);const o=m.get(y)||{l:0,d:0};o.d++;m.set(y,o);}}
   return {source:SRC,rows:[...m.entries()].sort((p,q)=>p[0]-q[0]).map(([y,o])=>({year:y,listed:o.l,delisted:o.d}))};}),
 snTool('search','Targets matching a name, programme, country, type or status.',{query:opt(str('Name text.',80)),programme:opt(str('Programme text.',60)),country:opt(str('Nationality or address country.',60)),type:opt(oneOf(TYPES,'Type.')),status:opt(oneOf(['current','delisted','all'],'Current listings (default), de-listed or all.')),order:opt(oneOf(['newest','oldest','name'],'Order (default newest listing).')),count:opt(int('How many (default 50).',1,9500))},
  async(a)=>{let r=pick((await load()).rows,a);if(a.query){const t=a.query.toLowerCase();r=r.filter(e=>e.name.toLowerCase().includes(t));}if(a.country){const c=a.country.toLowerCase();r=r.filter(e=>[...e.nationality,...e.countries].some(k=>k.toLowerCase()===c));}
   const o=a.order||'newest';r=[...r].sort((p,q)=>o==='name'?p.name.localeCompare(q.name):o==='oldest'?(p.listed||'9').localeCompare(q.listed||'9'):(q.listed||'').localeCompare(p.listed||''));
   return {source:SRC,rows:r.slice(0,a.count||50).map(e=>({name:e.name,type:e.type,regime:e.programme,status:e.current?'listed':'de-listed',listed:e.listed,delisted:e.delisted,nationality:e.nationality.join(', ')||null,addressCountries:e.countries.join(', ')||null,justification:e.justification,aliases:e.aliases,secoId:e.id}))};}),
]};
})();
