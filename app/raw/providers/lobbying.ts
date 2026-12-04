import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Lobbying registers. Specs: app/raw/sources/lobbying.ts. (US federal lobbying disclosures are in consumer-finance.ts.)

const lgTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// EU Transparency Register (studied 2026-12-03): transparency-register.europa.eu/odplastorganisationxml_en, the daily
// XML export of every registered interest representative (about 18,200; 120 MB). Reuse is free under the Commission's
// reuse policy (CC BY 4.0). Read at most weekly. Declared lobbying costs are ranges (e.g. 1,000,000-1,249,999 €);
// midpoints are used for ranking and both ends are returned.
export const euTransparencyRegister:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
type L={name:string;acronym:string;id:string;category:string;country:string;city:string;fte:number;persons:number;epPasses:number;interests:string[];costMin:number|null;costMax:number|null;budget:number|null;intermediaries:number;viaIntermediaries:number;clients:number;year:string|null;registered:string|null;website:string|null};
let memo:{at:number;rows:L[]}|null=null;
const tag=(b:string,t:string)=>{const m=new RegExp('<'+t+'>([^<]*)</'+t+'>').exec(b);return m?m[1].replace(/&amp;/g,'&').replace(/&apos;/g,"'").replace(/&quot;/g,'"').trim():'';};
const range=(b:string)=>{const mi=/<min>(\d+)<\/min>/.exec(b),ma=/<max>(\d+)<\/max>/.exec(b);return {min:mi?Number(mi[1]):(ma?0:null),max:ma?Number(ma[1]):(mi?Number(mi[1]):null)};};
const parse=(b:string):L=>{const fin=(/<closedYear[\s\S]*?<\/closedYear>/.exec(b)||[''])[0];const inter=(/<intermediaries>[\s\S]*?<\/intermediaries>/.exec(fin)||[''])[0];const rest=fin.replace(inter,'').replace(/<clients>[\s\S]*?<\/clients>/,'');
 const costs=/<costs[^>]*>([\s\S]*?)<\/costs>/.exec(rest);const c=costs?range(costs[1]):{min:null,max:null};let via=0;for(const m of inter.matchAll(/<representationCosts[^>]*>([\s\S]*?)<\/representationCosts>/g)){const r=range(m[1]);if(r.max!=null)via+=((r.min??0)+r.max)/2;}
 const tb=/<totalBudget[^>]*>[\s\S]*?<absoluteCost>([\d.]+)<\/absoluteCost>/.exec(rest);const mem=(/<members>([\s\S]*?)<\/members>\s*<EPAccredited/.exec(b)||['',''])[1];
 return {name:tag(b,'originalName'),acronym:tag(b,'acronym'),id:tag(b,'identificationCode'),category:tag(b,'registrationCategory'),country:tag((/<headOffice>[\s\S]*?<\/headOffice>/.exec(b)||[''])[0],'country'),city:tag((/<headOffice>[\s\S]*?<\/headOffice>/.exec(b)||[''])[0],'city'),fte:Number(tag(mem,'membersFTE'))||0,persons:Number(tag(mem,'members'))||0,epPasses:Number(tag(b,'EPAccreditedNumber'))||0,
  interests:[...((/<interests>([\s\S]*?)<\/interests>/.exec(b)||['',''])[1]).matchAll(/<name>([^<]*)<\/name>/g)].map(m=>m[1].replace(/&amp;/g,'&')),costMin:c.min,costMax:c.max,budget:tb?Number(tb[1]):null,intermediaries:(inter.match(/<intermediary>/g)||[]).length,viaIntermediaries:Math.round(via),clients:(fin.match(/<client>/g)||[]).length,year:tag(fin,'startDate').slice(0,4)||null,registered:tag(b,'registrationDate').slice(0,10)||null,website:tag(b,'webSiteURL')||null};};
const load=async():Promise<L[]>=>{if(memo&&Date.now()-memo.at<24*3600_000)return memo.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');
 const path=await d.dumpFile('https://transparency-register.europa.eu/odplastorganisationxml_en',{maxAgeHours:168,maxMB:600,key:'eu-transparency-register.xml'});const s=await readFile(path,'utf8');const rows:L[]=[];
 let i=0;for(;;){const a=s.indexOf('<interestRepresentative>',i);if(a<0)break;const e=s.indexOf('</interestRepresentative>',a);if(e<0)break;rows.push(parse(s.slice(a,e)));i=e;}
 if(rows.length<12000)throw Error('Transparency Register parsed to only '+rows.length+' registrants.');memo={at:Date.now(),rows};return rows;};
const mid=(x:L)=>x.costMax==null?null:Math.round(((x.costMin??0)+x.costMax)/2);
const out=(x:L)=>({organisation:x.name,acronym:x.acronym||null,category:x.category,country:x.country,lobbyingCostMinEUR:x.costMin,lobbyingCostMaxEUR:x.costMax,consultantsPaidEUR:x.viaIntermediaries||null,consultants:x.intermediaries,clients:x.clients||null,totalBudgetEUR:x.budget,staffFTE:Math.round(10*x.fte)/10,epAccessPasses:x.epPasses,interests:x.interests.length,financialYear:x.year,registered:x.registered,registerId:x.id,url:'https://transparency-register.europa.eu/searchregister-or-update/organisation-detail_en?id='+x.id});
const CAT=['Companies & groups','Trade and business associations','Non-governmental organisations, platforms and networks and similar','Professional consultancies','Trade unions and professional associations','Think tanks and research institutions','Law firms','Academic institutions','Other organisations, public or mixed entities'];
return {id:'eu_transparency_register',name:'EU Transparency Register (lobbying)',description:'The EU Transparency Register of organisations lobbying the European Parliament, Commission and Council: about 18,200 companies, trade associations, NGOs, consultancies, law firms and think tanks with declared yearly EU lobbying costs, consultants hired, staff working on EU lobbying (full-time equivalents), Parliament access passes, interests and head-office country.',tools:[
 lgTool('lobbyists','Registrants ranked by declared lobbying costs, staff or Parliament passes.',{order:opt(oneOf(['costs','staff','passes'],'Order (default costs, midpoint of the declared range).')),category:opt(oneOf(CAT,'Registration category.')),country:opt(str('Head-office country (e.g. BELGIUM, GERMANY, UNITED STATES).',40)),interest:opt(str('Policy interest (e.g. Energy, Digital economy and society, Agriculture).',60)),query:opt(str('Name text.',60)),count:opt(int('How many (default 50).',1,2000))},
  async(a)=>{let r=await load();if(a.category)r=r.filter(x=>x.category.replace(/&amp;/g,'&')===a.category);if(a.country){const c=a.country.toUpperCase();r=r.filter(x=>x.country===c);}if(a.interest){const t=a.interest.toLowerCase();r=r.filter(x=>x.interests.some(i=>i.toLowerCase().includes(t)));}if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>(x.name+' '+x.acronym).toLowerCase().includes(t));}
   const o=a.order||'costs';r=[...r].sort((x,z)=>o==='staff'?z.fte-x.fte:o==='passes'?z.epPasses-x.epPasses:(mid(z)??-1)-(mid(x)??-1));
   return {source:'EU Transparency Register (latest closed financial year declared)',rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,...out(x)}))};}),
 lgTool('summary','Registrants, staff and declared costs by category, country or interest.',{by:oneOf(['category','country','interest'],'Group by.'),count:opt(int('How many (default 50).',1,300))},
  async(a)=>{const m=new Map<string,{n:number;fte:number;cost:number;pass:number}>();for(const x of await load()){const ks=a.by==='interest'?x.interests:[a.by==='country'?x.country:x.category];for(const k of ks){if(!k)continue;const o=m.get(k)||{n:0,fte:0,cost:0,pass:0};o.n++;o.fte+=x.fte;o.cost+=mid(x)??0;o.pass+=x.epPasses;m.set(k,o);}}
   return {source:'EU Transparency Register',rows:[...m.entries()].sort((p,q)=>q[1].n-p[1].n).slice(0,a.count||50).map(([k,o],i)=>({rank:i+1,[a.by]:k,registrants:o.n,staffFTE:Math.round(o.fte),declaredCostsMidEUR:Math.round(o.cost),epAccessPasses:o.pass}))};}),
]};
})();
