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
