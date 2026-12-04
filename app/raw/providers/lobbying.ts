import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Lobbying registers and political donations. Specs: app/raw/sources/lobbying.ts. (US federal lobbying disclosures are in consumer-finance.ts.)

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

// UK Electoral Commission donations (studied 2026-12-03): search.electoralcommission.org.uk/api/csv/Donations, the CSV
// export behind the Commission's public register search (no key; Open Government Licence). Reported donations and
// loans-as-donations to political parties in Great Britain and Northern Ireland above the reporting thresholds.
export const ukPartyDonations:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const load=async(http:any,from:number,to:number)=>{const q=new URLSearchParams({start:'0',rows:'100000',query:'',sort:'AcceptedDate',order:'desc',et:'pp',date:'Received',from:from+'-01-01',to:to+'-12-31',prePoll:'false',postPoll:'true',isIrishSourceYes:'true',isIrishSourceNo:'true'});q.append('register','gb');q.append('register','ni');
 const {csvRows}=await import('@/app/raw/formats');const t=String(await http.text('https://search.electoralcommission.org.uk/api/csv/Donations?'+q,{cacheMs:24*3600_000,timeoutMs:120_000}));
 return csvRows(t).map(x=>({party:x.RegulatedEntityName,donor:String(x.DonorName||'').trim(),donorType:x.DonorStatus,value:Number(String(x.Value).replace(/[£,]/g,''))||0,received:(()=>{const m=/^(\d{2})\/(\d{2})\/(\d{4})/.exec(x.ReceivedDate||x.AcceptedDate||'');return m?m[3]+'-'+m[2]+'-'+m[1]:null;})(),type:x.DonationType,unit:x.AccountingUnitName,period:x.ReportingPeriodName,ref:x.ECRef,company:x.CompanyRegistrationNumber||null}));};
const yrs=(a:any)=>{const y=new Date().getUTCFullYear();const f=a.from||y-1,t=a.to||f;if(t<f||t-f>10)throw Error('Use a range of up to ten years.');return [f,t];};
const range={from:opt(int('First year received (default last year).',2001,2100)),to:opt(int('Last year (default the first).',2001,2100))};
return {id:'uk_party_donations',name:'UK political party donations',description:'The UK Electoral Commission\'s register of donations to political parties: every reported donation (cash, non-cash, visits, sponsorship, public funds) since 2001 with party, donor, donor type (individual, company, trade union...), value and date, ranked by party or donor.',tools:[
 lgTool('parties','Parties ranked by donations received in a range of years.',{...range},
  async(a,{http})=>{const [f,t]=yrs(a);const m=new Map<string,{v:number;n:number;pub:number;ind:number;co:number;tu:number}>();for(const d of await load(http,f,t)){const o=m.get(d.party)||{v:0,n:0,pub:0,ind:0,co:0,tu:0};o.v+=d.value;o.n++;if(d.donorType==='Public Fund')o.pub+=d.value;if(d.donorType==='Individual')o.ind+=d.value;if(d.donorType==='Company')o.co+=d.value;if(d.donorType==='Trade Union')o.tu+=d.value;m.set(d.party,o);}
   const r=(x:number)=>Math.round(x);return {source:'UK Electoral Commission donations register, '+f+(t>f?'-'+t:''),rows:[...m.entries()].sort((p,q)=>q[1].v-p[1].v).map(([p,o],i)=>({rank:i+1,party:p,totalGBP:r(o.v),donations:o.n,fromIndividualsGBP:r(o.ind),fromCompaniesGBP:r(o.co),fromTradeUnionsGBP:r(o.tu),publicFundsGBP:r(o.pub)}))};}),
 lgTool('donors','Donors ranked by total given in a range of years.',{...range,party:opt(str('Party name text (e.g. Labour, Conservative, Reform).',60)),donorType:opt(oneOf(['Individual','Company','Trade Union','Unincorporated Association','Limited Liability Partnership','Friendly Society','Trust','Public Fund'],'Donor type.')),count:opt(int('How many (default 50).',1,1000))},
  async(a,{http})=>{const [f,t]=yrs(a);let r=await load(http,f,t);if(a.party){const p=a.party.toLowerCase();r=r.filter(d=>d.party.toLowerCase().includes(p));}if(a.donorType)r=r.filter(d=>d.donorType===a.donorType);
   const m=new Map<string,{v:number;n:number;type:string;parties:Set<string>}>();for(const d of r){const k=d.donor.replace(/^(Mr|Mrs|Ms|Miss|Dr|Sir|Lord|Lady|Dame)\.?\s+/i,'');const o=m.get(k)||{v:0,n:0,type:d.donorType,parties:new Set<string>()};o.v+=d.value;o.n++;o.parties.add(d.party);m.set(k,o);}
   return {source:'UK Electoral Commission donations register, '+f+(t>f?'-'+t:''),rows:[...m.entries()].sort((p,q)=>q[1].v-p[1].v).slice(0,a.count||50).map(([k,o],i)=>({rank:i+1,donor:k,donorType:o.type,totalGBP:Math.round(o.v),donations:o.n,parties:[...o.parties].join(', ')}))};}),
 lgTool('donations','Individual donations, largest or newest first.',{...range,party:opt(str('Party name text.',60)),order:opt(oneOf(['largest','newest'],'Order (default largest).')),count:opt(int('How many (default 50).',1,2000))},
  async(a,{http})=>{const [f,t]=yrs(a);let r=await load(http,f,t);if(a.party){const p=a.party.toLowerCase();r=r.filter(d=>d.party.toLowerCase().includes(p));}r=[...r].sort((x,z)=>a.order==='newest'?String(z.received).localeCompare(String(x.received)):z.value-x.value);
   return {source:'UK Electoral Commission donations register, '+f+(t>f?'-'+t:''),rows:r.slice(0,a.count||50).map(d=>({received:d.received,party:d.party,donor:d.donor,donorType:d.donorType,valueGBP:d.value,type:d.type,accountingUnit:d.unit,reportingPeriod:d.period,ecRef:d.ref}))};}),
]};
})();
