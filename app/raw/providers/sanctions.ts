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
