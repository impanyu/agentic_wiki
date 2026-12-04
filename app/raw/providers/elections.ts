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

// UK general election results, House of Commons Library (studied 2026-12-03): electionresults.parliament.uk
// general-elections.csv (elections since 2005, some notional on later boundaries), general-elections/<id>/
// political-parties.csv and general-elections/<id>/candidacies.csv (about 3.5 MB, one row per candidate with
// constituency, electorate, votes, share, change and majority). Open Parliament Licence. robots.txt allows all.
export const ukElectionResults:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://electionresults.parliament.uk/';
const n=(s:any)=>{const t=String(s??'').trim();if(!t)return null;const x=Number(t);return Number.isFinite(x)?x:null;};
const list=async(http:any)=>{const {csvRows}=await import('@/app/raw/formats');const t:string=await http.text(B+'general-elections.csv',{cacheMs:24*3600_000});
 return csvRows(t.replace(/^﻿/,'')).map(x=>({date:x['Polling date'],notional:x['Is notional']==='true',electorate:n(x['Total electorate']),valid:n(x['Total valid vote count']),invalid:n(x['Total invalid vote count']),id:(/general-elections\/(\d+)/.exec(x['General election URL'])||[])[1],parliament:n(x['Parliament number'])})).filter(e=>e.id);};
const pickElection=async(http:any,year?:number)=>{const l=(await list(http)).filter(e=>!e.notional).sort((p,q)=>q.date.localeCompare(p.date));const e=year?l.find(x=>+x.date.slice(0,4)===year):l[0];if(!e)throw Error('No general election in '+year+'. Elections: '+l.map(x=>x.date.slice(0,4)).join(', '));return e;};
const cands=async(http:any,id:string)=>{const {csvRows}=await import('@/app/raw/formats');const t:string=await http.text(B+'general-elections/'+id+'/candidacies.csv',{cacheMs:24*3600_000,timeoutMs:90_000});return csvRows(t.replace(/^﻿/,''));};
const party=(x:any)=>x['Candidate is standing as Commons Speaker']==='true'?'Speaker':x['Candidate is standing as independent']==='true'?'Independent':x['Main party name']||'Other';
const SRC='House of Commons Library election results';
return {id:'uk_election_results',name:'UK general election results',description:'Official UK general election results compiled by the House of Commons Library: every general election since 2010 (2005 on notional boundaries) with turnout, party votes, vote shares and seats, and constituency results with winner, majority, turnout and runner-up, for ranking safest and most marginal seats.',tools:[
 elTool('general_elections','General elections with electorate, votes cast and turnout.',{},
  async(a,{http})=>{const l=(await list(http)).sort((p,q)=>q.date.localeCompare(p.date));
   return {source:SRC,rows:l.map(e=>({date:e.date,notional:e.notional?'yes':'no',parliament:e.parliament,electorate:e.electorate,validVotes:e.valid,invalidVotes:e.invalid,turnout:e.electorate&&e.valid?Math.round(1000*((e.valid||0)+(e.invalid||0))/e.electorate)/10:null,electionId:e.id,url:B+'general-elections/'+e.id}))};}),
 elTool('parties','Parties in a general election ranked by votes, with vote share, seats won and seats contested.',{year:opt(int('Election year (default latest: 2024).',2005,2100))},
  async(a,{http})=>{const e=await pickElection(http,a.year);const {csvRows}=await import('@/app/raw/formats');const t:string=await http.text!(B+'general-elections/'+e.id+'/political-parties.csv',{cacheMs:24*3600_000});
   const r=csvRows(t.replace(/^﻿/,'')).map(x=>({party:x['Party name'],short:x['Party abbreviation']||null,votes:n(x.Votes)||0,voteShare:n(x['Vote share'])!=null?Math.round(100*n(x['Vote share'])!)/100:null,seats:n(x['Constituencies won'])||0,contested:n(x['Constituencies contested'])}));
   const seats=r.reduce((s,x)=>s+x.seats,0);
   return {source:SRC+', general election '+e.date,rows:r.sort((p,q)=>q.votes-p.votes).map((x,i)=>({rank:i+1,date:e.date,...x,seatShare:seats?Math.round(1000*x.seats/seats)/10:null}))};}),
 elTool('constituencies','Constituency results of a general election: winner, majority, turnout and runner-up, ranked or filtered.',{year:opt(int('Election year (default latest).',2005,2100)),party:opt(str('Winning party text (e.g. Labour, Reform UK).',40)),nation:opt(oneOf(['England','Scotland','Wales','Northern Ireland'],'Only one nation.')),query:opt(str('Constituency name text.',60)),order:opt(oneOf(['marginal','safest','turnout','lowest_turnout','electorate','name'],'Order (default most marginal by majority share).')),count:opt(int('How many (default 50).',1,650))},
  async(a,{http})=>{const e=await pickElection(http,a.year);const m=new Map<string,any[]>();for(const x of await cands(http,e.id)){if(x['Election is by-election']==='true')continue;const k=x['Constituency geographic code']||x['Constituency name'];const l=m.get(k)||[];l.push(x);m.set(k,l);}
   let rows=[...m.values()].map(l=>{l.sort((p,q)=>(n(p['Candidate result position'])||99)-(n(q['Candidate result position'])||99));const w=l[0],r=l[1];const valid=n(w['Election valid vote count'])||0,inv=n(w['Election invalid vote count'])||0,el=n(w.Electorate)||0;const maj=n(w.Majority);
    return {constituency:w['Constituency name'],nation:w['Country name'],region:w['English region name']||null,winner:[w['Candidate given name'],w['Candidate family name']].filter(Boolean).join(' '),winnerParty:party(w),result:w['Election result summary']||null,winnerShare:n(w['Candidate vote share'])!=null?Math.round(1000*n(w['Candidate vote share'])!)/10:null,runnerUpParty:r?party(r):null,majority:maj,majorityShare:maj!=null&&valid?Math.round(10000*maj/valid)/100:null,electorate:el||null,turnout:el?Math.round(1000*(valid+inv)/el)/10:null,candidates:l.length,code:w['Constituency geographic code'],url:w['Election URL']||null};});
   if(a.party){const t=a.party.toLowerCase();rows=rows.filter(x=>x.winnerParty.toLowerCase().includes(t));}if(a.nation)rows=rows.filter(x=>x.nation===a.nation);if(a.query){const t=a.query.toLowerCase();rows=rows.filter(x=>x.constituency.toLowerCase().includes(t));}
   const o=a.order||'marginal';rows.sort((p,q)=>o==='name'?p.constituency.localeCompare(q.constituency):o==='safest'?(q.majorityShare??0)-(p.majorityShare??0):o==='turnout'?(q.turnout??0)-(p.turnout??0):o==='lowest_turnout'?(p.turnout??999)-(q.turnout??999):o==='electorate'?(q.electorate??0)-(p.electorate??0):(p.majorityShare??999)-(q.majorityShare??999));
   return {source:SRC+', general election '+e.date,rows:rows.slice(0,a.count||50).map((x,i)=>({rank:i+1,date:e.date,...x}))};}),
]};
})();

// German federal election 2025, Die Bundeswahlleiterin open data (studied 2026-12-03): www.bundeswahlleiterin.de/
// bundestagswahlen/2025/ergebnisse/opendata/btw25/csv/kerg2.csv (about 1.8 MB, semicolon CSV, 9 header lines, long format:
// one row per area, party and vote, with the 2021 comparison). Datenlizenz Deutschland – Namensnennung 2.0. Read at most daily.
export const bundeswahl:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://www.bundeswahlleiterin.de/bundestagswahlen/2025/ergebnisse/opendata/btw25/csv/kerg2.csv';
type Area={kind:'Bund'|'Land'|'Wahlkreis';no:string;name:string;land:string|null;electorate:number|null;voters:number|null;turnout:number|null;turnoutPrev:number|null;elected:string|null;
 parties:Map<string,{v1:number|null;p1:number|null;v2:number|null;p2:number|null;prev2:number|null;d2:number|null}>};
let memo:{at:number;areas:Area[]}|null=null;
const de=(s:any)=>{const t=String(s??'').trim();if(!t||t==='–')return null;const x=Number(t.replace(/\./g,'').replace(',','.'));return Number.isFinite(x)?x:null;};
const load=async(http:any)=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo;const {csvRows}=await import('@/app/raw/formats');
 const t:string=(await http.text(URL,{cacheMs:24*3600_000,timeoutMs:90_000})).replace(/^﻿/,'');const lines=t.split(/\r?\n/);const h=lines.findIndex(l=>l.startsWith('Wahlart;'));if(h<0)throw Error('Unexpected Bundeswahlleiterin file layout.');
 const m=new Map<string,Area>();const lands=new Map<string,string>();
 for(const x of csvRows(lines.slice(h).join('\n'),';')){const k=x.Gebietsart+'|'+x.Gebietsnummer;let a=m.get(k);if(!a){a={kind:x.Gebietsart as Area['kind'],no:x.Gebietsnummer,name:x.Gebietsname,land:x.UegGebietsart==='LAND'?x.UegGebietsnummer:null,electorate:null,voters:null,turnout:null,turnoutPrev:null,elected:null,parties:new Map()};m.set(k,a);}
  if(x.Gebietsart==='Land')lands.set(x.Gebietsnummer,x.Gebietsname);if(x.Gebietsart==='Wahlkreis'&&x['Gewählt']!==undefined)a.elected=x['Gewählt']==='–'?'none seated':x['Gewählt']||a.elected;
  if(x.Gruppenart==='System-Gruppe'){if(x.Gruppenname==='Wahlberechtigte')a.electorate=de(x.Anzahl);if(x.Gruppenname==='Wählende'){a.voters=de(x.Anzahl);a.turnout=de(x.Prozent);a.turnoutPrev=de(x.VorpProzent);}continue;}
  const p=a.parties.get(x.Gruppenname)||{v1:null,p1:null,v2:null,p2:null,prev2:null,d2:null};if(x.Stimme==='1'){p.v1=de(x.Anzahl);p.p1=de(x.Prozent);}else if(x.Stimme==='2'){p.v2=de(x.Anzahl);p.p2=de(x.Prozent);p.prev2=de(x.VorpProzent);p.d2=de(x.DiffProzentPkt);}a.parties.set(x.Gruppenname,p);}
 const areas=[...m.values()];for(const a of areas)if(a.kind==='Wahlkreis'&&a.land)a.land=lands.get(a.land)||a.land;
 if(areas.filter(a=>a.kind==='Wahlkreis').length<290)throw Error('Bundeswahlleiterin file parsed to too few constituencies.');memo={at:Date.now(),areas};return memo;};
const r1=(x:number|null)=>x==null?null:Math.round(x*100)/100;
const top=(a:Area,s:1|2)=>[...a.parties.entries()].filter(([,p])=>(s===1?p.v1:p.v2)!=null).sort((x,y)=>((s===1?y[1].v1:y[1].v2)||0)-((s===1?x[1].v1:x[1].v2)||0));
const SRC='Die Bundeswahlleiterin, Bundestag election 2025 (final result)';
return {id:'bundeswahl',name:'German federal election 2025 (Bundeswahlleiterin)',description:'Official final result of the German Bundestag election of 23 February 2025 from the Federal Returning Officer: party votes and shares (first and second vote) with change from 2021, for Germany, the 16 states and all 299 constituencies, turnout, and the constituency winners, including those left without a seat under the new electoral law.',tools:[
 elTool('parties','Party results for Germany or one state: votes and shares on the first (constituency) and second (party list) vote, with change from 2021.',{state:opt(str('State (Land) name, e.g. Bayern, Sachsen (default all Germany).',40)),constituency:opt(str('Constituency name or number instead.',60))},
  async(a,{http})=>{const {areas}=await load(http);let ar:Area|undefined;if(a.constituency){const t=a.constituency.toLowerCase();ar=areas.find(x=>x.kind==='Wahlkreis'&&(x.no===a.constituency.replace(/^0+/,'')||x.name.toLowerCase().includes(t)));}else if(a.state){const t=a.state.toLowerCase();ar=areas.find(x=>x.kind==='Land'&&x.name.toLowerCase()===t)||areas.find(x=>x.kind==='Land'&&x.name.toLowerCase().includes(t));}else ar=areas.find(x=>x.kind==='Bund');
   if(!ar)throw Error('No such area. States: '+areas.filter(x=>x.kind==='Land').map(x=>x.name).join(', '));
   return {source:SRC+', '+ar.name,rows:top(ar,2).concat(top(ar,1).filter(([k,p])=>p.v2==null)).map(([k,p],i)=>({rank:i+1,area:ar!.name,party:k,secondVotes:p.v2,secondVoteShare:r1(p.p2),share2021:r1(p.prev2),changePoints:r1(p.d2),firstVotes:p.v1,firstVoteShare:r1(p.p1)}))};}),
 elTool('areas','States or constituencies ranked by turnout or by one party\'s second-vote share, with the leading party and constituency winner.',{level:opt(oneOf(['constituency','state'],'Constituencies (default) or states.')),party:opt(str('Party to rank by second-vote share (e.g. AfD, CDU, SPD, GRÜNE, Die Linke, BSW).',30)),state:opt(str('Only constituencies in this state.',40)),order:opt(oneOf(['highest','lowest'],'Highest first (default) or lowest.')),count:opt(int('How many (default 50).',1,300))},
  async(a,{http})=>{const {areas}=await load(http);const lvl=a.level==='state'?'Land':'Wahlkreis';let ar=areas.filter(x=>x.kind===lvl);if(a.state){const t=a.state.toLowerCase();const ex=ar.some(x=>(x.land||'').toLowerCase()===t);ar=ar.filter(x=>ex?(x.land||'').toLowerCase()===t:(x.land||'').toLowerCase().includes(t));}
   const pk=a.party?(()=>{const t=a.party.toLowerCase();const names=new Set<string>();for(const x of ar)for(const k of x.parties.keys())names.add(k);return [...names].find(k=>k.toLowerCase()===t)||[...names].find(k=>k.toLowerCase().includes(t));})():null;if(a.party&&!pk)throw Error('No party like '+a.party+'.');
   const rows=ar.map(x=>{const t2=top(x,2)[0],t1=top(x,1)[0];const p=pk?x.parties.get(pk):null;
    return {area:x.name,number:+x.no,state:lvl==='Wahlkreis'?x.land:null,electorate:x.electorate,turnout:r1(x.turnout),turnout2021:r1(x.turnoutPrev),leadingParty:t2?t2[0]:null,leadingShare:t2?r1(t2[1].p2):null,firstVoteWinnerParty:lvl==='Wahlkreis'&&t1?t1[0]:null,seatedWinnerParty:lvl==='Wahlkreis'?x.elected:null,...(pk?{party:pk,partyShare:r1(p?.p2??null),partyChangePoints:r1(p?.d2??null)}:{})};});
   const key=(x:any)=>pk?x.partyShare??-1:x.turnout??-1;rows.sort((p,q)=>a.order==='lowest'?key(p)-key(q):key(q)-key(p));
   return {source:SRC,rows:rows.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
]};
})();
