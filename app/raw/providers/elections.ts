import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Elections, parties and governments. Specs: app/raw/sources/elections.ts.

const elTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// ParlGov (studied 2026-12-03): parlgov.org/data/parlgov-development_csv-utf-8/view_election.csv (about 9,000 party
// results in about 1,030 national and European Parliament elections, 37 EU and OECD democracies, 1900 to mid-2023),
// view_cabinet.csv (about 1,600 cabinets with party seats) and view_party.csv (parties, families, left-right). Holger
// Döring and Philip Manow, CC BY-SA 4.0. Small files, read at most daily.
export const parlgov:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://parlgov.org/data/parlgov-development_csv-utf-8/';
type R={country:string;code:string;type:string;date:string;share:number|null;seats:number|null;seatsTotal:number|null;party:string;partyShort:string;leftRight:number|null};
type C={id:string;country:string;start:string;name:string;caretaker:boolean;election:string;seatsTotal:number|null;parties:{short:string;name:string;seats:number;pm:boolean;lr:number|null}[];opposition:number};
let memo:{at:number;el:R[];cab:C[];fam:Map<string,string>}|null=null;
const n=(s:string)=>{const v=String(s??'').trim();if(v==='')return null;const x=Number(v);return Number.isFinite(x)?x:null;};
const load=async(http:any)=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo;const {csvRows}=await import('@/app/raw/formats');
 const [e,c,p]=await Promise.all(['view_election','view_cabinet','view_party'].map(f=>http.text(B+f+'.csv',{cacheMs:24*3600_000,timeoutMs:90_000}) as Promise<string>));
 const el:R[]=csvRows(e).map(x=>({country:x.country_name,code:x.country_name_short,type:x.election_type==='ep'?'european':'parliament',date:x.election_date,share:n(x.vote_share),seats:n(x.seats),seatsTotal:n(x.seats_total),party:x.party_name_english||x.party_name,partyShort:x.party_name_short,leftRight:n(x.left_right)}));
 const cm=new Map<string,C>();for(const x of csvRows(c)){let o=cm.get(x.cabinet_id);if(!o){o={id:x.cabinet_id,country:x.country_name,start:x.start_date,name:x.cabinet_name,caretaker:x.caretaker==='1',election:x.election_date,seatsTotal:n(x.election_seats_total),parties:[],opposition:0};cm.set(x.cabinet_id,o);}
  if(x.cabinet_party==='1')o.parties.push({short:x.party_name_short,name:x.party_name_english||x.party_name,seats:n(x.seats)||0,pm:x.prime_minister==='1',lr:n(x.left_right)});else o.opposition+=n(x.seats)||0;}
 const fam=new Map<string,string>();for(const x of csvRows(p))fam.set(x.country_name_short+'|'+x.party_name_short,x.family_name);
 if(el.length<5000||cm.size<1000)throw Error('ParlGov files parsed to too few rows.');memo={at:Date.now(),el,cab:[...cm.values()].sort((p,q)=>p.start.localeCompare(q.start)),fam};return memo;};
const elections=(rows:R[])=>{const m=new Map<string,R[]>();for(const r of rows){const k=r.country+'|'+r.type+'|'+r.date;const a=m.get(k)||[];a.push(r);m.set(k,a);}return [...m.values()];};
const cmatch=(r:{country:string;code?:string},c?:string)=>!c||r.country.toLowerCase()===c.toLowerCase()||(r.code||'').toLowerCase()===c.toLowerCase();
const SRC='ParlGov (Döring and Manow), development version';
return {id:'parlgov',name:'ParlGov elections and cabinets',description:'ParlGov: national parliament and European Parliament election results by party (vote share, seats), cabinets with their coalition parties and prime minister, and party left-right positions and families, for 37 EU and OECD democracies from about 1900 to mid-2023.',tools:[
 elTool('countries','Countries covered, ranked by elections, with latest election, cabinets and average cabinet length.',{},
  async(a,{http})=>{const {el,cab}=await load(http);const m=new Map<string,{code:string;el:Set<string>;ep:Set<string>;first:string;last:string;cabs:C[]}>();
   for(const r of el){const o=m.get(r.country)||{code:r.code,el:new Set(),ep:new Set(),first:r.date,last:r.date,cabs:[]};(r.type==='european'?o.ep:o.el).add(r.date);if(r.type==='parliament'){if(r.date<o.first)o.first=r.date;if(r.date>o.last)o.last=r.date;}m.set(r.country,o);}
   for(const c of cab)m.get(c.country)?.cabs.push(c);
   return {source:SRC,rows:[...m.entries()].map(([k,o])=>{const cs=o.cabs.filter(c=>c.start>='1945');let days=0;for(let i=0;i+1<cs.length;i++)days+=(Date.parse(cs[i+1].start)-Date.parse(cs[i].start))/864e5;
    return {country:k,code:o.code,parliamentElections:o.el.size,europeanElections:o.ep.size,firstElection:o.first,latestElection:o.last,cabinetsSince1945:cs.length,avgCabinetDays:cs.length>1?Math.round(days/(cs.length-1)):null};}).sort((p,q)=>q.parliamentElections-p.parliamentElections).map((r,i)=>({rank:i+1,...r}))};}),
 elTool('elections','Elections with winner, runner-up and fragmentation (effective number of parties by votes and seats).',{country:opt(str('Country name or ParlGov code (e.g. Germany, DEU).',40)),type:opt(oneOf(['parliament','european'],'National parliament (default) or European Parliament.')),from:opt(int('From year.',1850,2100)),to:opt(int('To year.',1850,2100)),order:opt(oneOf(['newest','oldest','fragmented','winner_share'],'Order (default newest).')),count:opt(int('How many (default 50).',1,1100))},
  async(a,{http})=>{const {el}=await load(http);const t=a.type||'parliament';let es=elections(el.filter(r=>r.type===t&&cmatch(r,a.country)&&(!a.from||+r.date.slice(0,4)>=a.from)&&(!a.to||+r.date.slice(0,4)<=a.to)));
   const rows=es.map(rs=>{const s=[...rs].sort((p,q)=>(q.share??-1)-(p.share??-1));const sh=rs.map(r=>(r.share??0)/100).filter(x=>x>0);const st=rs[0].seatsTotal||rs.reduce((x,r)=>x+(r.seats||0),0);const ss=st?rs.map(r=>(r.seats||0)/st).filter(x=>x>0):[];
    const enp=(v:number[])=>v.length?Math.round(100/v.reduce((x,y)=>x+y*y,0))/100:null;
    return {country:rs[0].country,date:rs[0].date,type:t,parties:rs.length,winner:s[0].party,winnerShare:s[0].share,winnerSeats:s[0].seats,runnerUp:s[1]?.party||null,runnerUpShare:s[1]?.share??null,seatsTotal:st||null,effectivePartiesVotes:enp(sh),effectivePartiesSeats:enp(ss)};});
   const o=a.order||'newest';rows.sort((p,q)=>o==='oldest'?p.date.localeCompare(q.date):o==='fragmented'?(q.effectivePartiesVotes||0)-(p.effectivePartiesVotes||0):o==='winner_share'?(q.winnerShare||0)-(p.winnerShare||0):q.date.localeCompare(p.date));
   return {source:SRC,rows:rows.slice(0,a.count||50)};}),
 elTool('results','Party results of one election (latest if no date): vote share, seats, left-right position and party family.',{country:str('Country name or ParlGov code.',40),date:opt(str('Election date YYYY-MM-DD or year (default latest).',10)),type:opt(oneOf(['parliament','european'],'National parliament (default) or European Parliament.'))},
  async(a,{http})=>{const {el,fam}=await load(http);const t=a.type||'parliament';const rs=el.filter(r=>r.type===t&&cmatch(r,a.country));if(!rs.length)throw Error('No ParlGov elections for '+a.country+'.');
   const dates=[...new Set(rs.map(r=>r.date))].sort();const d=a.date?dates.filter(x=>x.startsWith(a.date)).pop():dates[dates.length-1];if(!d)throw Error('No '+t+' election in '+a.date+'. Elections: '+dates.slice(-8).join(', '));
   return {source:SRC,rows:rs.filter(r=>r.date===d).sort((p,q)=>(q.share??-1)-(p.share??-1)||(q.seats??0)-(p.seats??0)).map((r,i)=>({rank:i+1,country:r.country,date:d,party:r.party,short:r.partyShort,voteShare:r.share,seats:r.seats,seatsTotal:r.seatsTotal,seatShare:r.seats!=null&&r.seatsTotal?Math.round(1000*r.seats/r.seatsTotal)/10:null,leftRight:r.leftRight,family:fam.get(r.code+'|'+r.partyShort)||null}))};}),
 elTool('cabinets','Cabinets (governments): coalition parties, prime minister\'s party, seat share and how long each lasted.',{country:opt(str('Country name.',40)),from:opt(int('From year.',1850,2100)),order:opt(oneOf(['newest','oldest','longest','largest','most_parties'],'Order (default newest).')),count:opt(int('How many (default 50).',1,1700))},
  async(a,{http})=>{const {cab}=await load(http);const next=new Map<string,string>();const last=new Map<string,C>();for(const c of cab){const p=last.get(c.country);if(p)next.set(p.id,c.start);last.set(c.country,c);}
   let r=cab.filter(c=>cmatch(c,a.country)&&(!a.from||+c.start.slice(0,4)>=a.from));
   let rows=r.map(c=>{const seats=c.parties.reduce((x,p)=>x+p.seats,0);const tot=c.seatsTotal||seats+c.opposition;const pm=c.parties.find(p=>p.pm);const end=next.get(c.id)||null;
    return {country:c.country,cabinet:c.name,start:c.start,end,days:end?Math.round((Date.parse(end)-Date.parse(c.start))/864e5):null,caretaker:c.caretaker?'yes':'no',primeMinisterParty:pm?pm.name:null,parties:c.parties.length,coalition:c.parties.map(p=>p.short).join(', ')||null,cabinetSeats:seats,seatShare:tot?Math.round(1000*seats/tot)/10:null,majority:tot?(seats*2>tot?'yes':'no'):null,leftRight:c.parties.length&&seats?Math.round(100*c.parties.reduce((x,p)=>x+(p.lr??0)*p.seats,0)/seats)/100:null,lastElection:c.election};});
   const o=a.order||'newest';rows.sort((p,q)=>o==='oldest'?p.start.localeCompare(q.start):o==='longest'?(q.days??-1)-(p.days??-1):o==='largest'?(q.seatShare??0)-(p.seatShare??0):o==='most_parties'?q.parties-p.parties:q.start.localeCompare(p.start));
   return {source:SRC,rows:rows.slice(0,a.count||50)};}),
]};
})();
