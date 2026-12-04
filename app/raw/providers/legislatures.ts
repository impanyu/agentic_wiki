import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// National parliaments' own open data (members, parties, votes, questions). Specs: app/raw/sources/legislatures.ts.

const lsTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// Sveriges riksdag open data (studied 2026-12-03): data.riksdagen.se/personlista (current members, JSON) and
// data.riksdagen.se/voteringlista with gruppering=namn|parti (vote counts per member or party for one riksmöte session).
// Free to reuse. Birth years are not returned.
export const riksdag:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://data.riksdagen.se/';
const PARTY:Record<string,string>={S:'Social Democrats',M:'Moderates',SD:'Sweden Democrats',V:'Left Party',C:'Centre Party',KD:'Christian Democrats',MP:'Green Party',L:'Liberals','-':'Independent'};
const session=(s?:string)=>{if(s){const m=/^(\d{4})\D*(\d{2,4})?$/.exec(s.trim());if(!m)throw Error('Session like 2025/26.');const y=+m[1];return y+'/'+String((y+1)%100).padStart(2,'0');}const d=new Date();const y=d.getUTCMonth()>=8?d.getUTCFullYear():d.getUTCFullYear()-1;return y+'/'+String((y+1)%100).padStart(2,'0');};
const members=async(http:any)=>{const j=await http.json(B+'personlista/?utformat=json',{cacheMs:12*3600_000,timeoutMs:90_000});const p=j?.personlista?.person;return (Array.isArray(p)?p:p?[p]:[]) as any[];};
const votes=async(http:any,rm:string,by:'namn'|'parti')=>{const j=await http.json(B+'voteringlista/?rm='+encodeURIComponent(rm)+'&utformat=json&gruppering='+by+'&sz=1000',{cacheMs:6*3600_000,timeoutMs:90_000});const v=j?.voteringlista?.votering;return (Array.isArray(v)?v:v?[v]:[]) as any[];};
const c=(v:any)=>Number(v)||0;
const SRC='Sveriges riksdag open data';
return {id:'riksdag',name:'Swedish Riksdag (parliament)',description:'Sweden\'s parliament, the Riksdag, from its own open data: the 349 serving members by party, constituency and gender, and recorded votes per member and per party for a parliamentary session (yes, no, abstain, absent), giving attendance and voting-behaviour rankings.',tools:[
 lsTool('parties','Parties ranked by serving members, with women\'s share.',{},
  async(a,{http})=>{const m=new Map<string,{n:number;w:number}>();for(const p of await members(http)){const o=m.get(p.parti)||{n:0,w:0};o.n++;if(p.kon==='kvinna')o.w++;m.set(p.parti,o);}
   return {source:SRC,rows:[...m.entries()].sort((p,q)=>q[1].n-p[1].n).map(([k,o],i)=>({rank:i+1,party:PARTY[k]||k,code:k,members:o.n,women:o.w,womenShare:Math.round(1000*o.w/o.n)/10}))};}),
 lsTool('members','Serving members, filtered by party or constituency.',{party:opt(str('Party code (S, M, SD, V, C, KD, MP, L).',4)),constituency:opt(str('Constituency text (e.g. Stockholms kommun, Skåne).',60)),count:opt(int('How many (default 400).',1,400))},
  async(a,{http})=>{let r=await members(http);if(a.party)r=r.filter(p=>p.parti.toLowerCase()===a.party.toLowerCase());if(a.constituency){const t=a.constituency.toLowerCase();r=r.filter(p=>String(p.valkrets||'').toLowerCase().includes(t));}
   return {source:SRC,rows:r.slice(0,a.count||400).map(p=>({name:(p.tilltalsnamn+' '+p.efternamn).trim(),party:PARTY[p.parti]||p.parti,code:p.parti,constituency:p.valkrets||null,gender:p.kon==='kvinna'?'female':p.kon==='man'?'male':null,status:p.status,personId:p.intressent_id,url:'https://www.riksdagen.se/sv/ledamoter-och-partier/ledamot/_'+p.intressent_id}))};}),
 lsTool('attendance','Members ranked by share of votes missed in a session (or by votes cast), with yes, no and abstain counts.',{session:opt(str('Riksmöte session, e.g. 2025/26 (default current; sessions start in September).',9)),party:opt(str('Party code.',4)),order:opt(oneOf(['most_absent','least_absent','most_no','most_abstain'],'Order (default most absent).')),minVotes:opt(int('Only members with at least this many recorded votes (default 50, or half the votes held so far early in a session).',0,5000)),count:opt(int('How many (default 50).',1,500))},
  async(a,{http})=>{const rm=session(a.session);let r=(await votes(http,rm,'namn')).map(v=>{const m=/^(.*?)\s*\(([^)]*)\)\s*$/.exec(String(v.namn||''));const nm=(m?m[1]:String(v.namn)).trim();const [last,first]=nm.split(/,\s*/);const pc=m?m[2]:'';
    const y=c(v.Ja),n=c(v['Nej']),ab=c(v['Avstår']),out=c(v['Frånvarande']);const t=y+n+ab+out;return {name:first?first+' '+last:nm,party:PARTY[pc]||pc,code:pc,votes:t,yes:y,no:n,abstain:ab,absent:out,absentShare:t?Math.round(1000*out/t)/10:null};});
   if(a.party)r=r.filter(x=>x.code.toLowerCase()===a.party.toLowerCase());const mx=Math.max(0,...r.map(x=>x.votes));const mv=a.minVotes??Math.min(50,Math.floor(mx/2));r=r.filter(x=>x.votes>=mv);const o=a.order||'most_absent';
   r.sort((p,q)=>o==='least_absent'?(p.absentShare??0)-(q.absentShare??0)||q.votes-p.votes:o==='most_no'?q.no-p.no:o==='most_abstain'?q.abstain-p.abstain:(q.absentShare??0)-(p.absentShare??0));
   return {source:SRC+', votes in session '+rm,rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,session:rm,...x}))};}),
 lsTool('party_votes','Parties\' recorded votes in a session: share yes, no, abstain and absent.',{session:opt(str('Riksmöte session, e.g. 2025/26 (default current).',9))},
  async(a,{http})=>{const rm=session(a.session);const r=(await votes(http,rm,'parti')).map(v=>{const y=c(v.Ja),n=c(v['Nej']),ab=c(v['Avstår']),out=c(v['Frånvarande']);const t=y+n+ab+out||1;
    return {party:PARTY[v.parti]||v.parti,code:v.parti,memberVotes:y+n+ab+out,yesShare:Math.round(1000*y/t)/10,noShare:Math.round(1000*n/t)/10,abstainShare:Math.round(1000*ab/t)/10,absentShare:Math.round(1000*out/t)/10};}).sort((p,q)=>q.memberVotes-p.memberVotes);
   return {source:SRC+', votes in session '+rm,rows:r.map((x,i)=>({rank:i+1,session:rm,...x}))};}),
]};
})();

// Stortinget open data (studied 2026-12-03): data.stortinget.no/eksport/ (robots.txt allows all). representanter by
// stortingsperiode (members, 1945 on), stortingsperioder, and skriftligesporsmal by session (written questions to
// ministers, about 3,200 a session, 6 MB). Norwegian Licence for Open Government Data (NLOD). Birth dates are not returned.
export const stortinget:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://data.stortinget.no/eksport/';
const msDate=(s:any)=>{const m=/\/Date\((-?\d+)/.exec(String(s||''));return m?new Date(+m[1]).toISOString().slice(0,10):null;};
const period=async(http:any,p?:string)=>{if(p)return p;const j=await http.json(B+'stortingsperioder?format=json',{cacheMs:24*3600_000});return j.innevaerende_stortingsperiode.id as string;};
const reps=async(http:any,p:string)=>{const j=await http.json(B+'representanter?stortingsperiodeid='+encodeURIComponent(p)+'&format=json',{cacheMs:24*3600_000,timeoutMs:90_000});return (j.representanter_liste||[]) as any[];};
const qmemo=new Map<string,{at:number;rows:any[]}>();
const questions=async(s:string)=>{const h=qmemo.get(s);if(h&&Date.now()-h.at<12*3600_000)return h.rows;const d=await import('@/app/raw/dump');const {readFile}=await import('fs/promises');
 const p=await d.dumpFile(B+'skriftligesporsmal?sesjonid='+encodeURIComponent(s)+'&format=json',{maxAgeHours:24,maxMB:60,key:'stortinget-q-'+s});const j=JSON.parse(await readFile(p,'utf8'));
 const rows=(j.sporsmal_liste||[]).map((q:any)=>({from:q.sporsmal_fra?{name:(q.sporsmal_fra.fornavn+' '+q.sporsmal_fra.etternavn).trim(),id:q.sporsmal_fra.id,party:q.sporsmal_fra.parti?.navn||null,county:q.sporsmal_fra.fylke?.navn||null}:null,to:q.sporsmal_til_minister_tittel||null,sent:msDate(q.sendt_dato),answered:msDate(q.besvart_dato),title:String(q.tittel||'').replace(/\s+/g,' ').trim()}));
 qmemo.set(s,{at:Date.now(),rows});return rows;};
const sess=(s?:string)=>{if(s){const m=/^(\d{4})/.exec(s.trim());if(!m)throw Error('Session like 2025-2026.');return m[1]+'-'+(+m[1]+1);}const d=new Date();const y=d.getUTCMonth()>=9?d.getUTCFullYear():d.getUTCFullYear()-1;return y+'-'+(y+1);};
const gender=(k:any)=>k===1?'female':k===2?'male':null;
const SRC='Stortinget open data';
return {id:'stortinget',name:'Norwegian Storting (parliament)',description:'Norway\'s parliament, the Storting, from its own open data: members and party seats for every four-year period since 1945 (with county and gender), and written questions to ministers per session, ranking the most active questioners, parties and the ministers asked most.',tools:[
 lsTool('parties','Parties ranked by seats in a Storting period, with women\'s share.',{period:opt(str('Period id, e.g. 2025-2029, 2021-2025, 1993-97 (default current).',12))},
  async(a,{http})=>{const p=await period(http,a.period);const m=new Map<string,{n:number;w:number}>();for(const r of await reps(http,p)){const k=r.parti?.navn||'Independent';const o=m.get(k)||{n:0,w:0};o.n++;if(r.kjoenn===1)o.w++;m.set(k,o);}
   return {source:SRC+', period '+p,rows:[...m.entries()].sort((x,y)=>y[1].n-x[1].n).map(([k,o],i)=>({rank:i+1,period:p,party:k,seats:o.n,women:o.w,womenShare:Math.round(1000*o.w/o.n)/10}))};}),
 lsTool('members','Members elected for a Storting period, filtered by party or county.',{period:opt(str('Period id (default current).',12)),party:opt(str('Party name text (e.g. Høyre, Arbeiderpartiet).',40)),county:opt(str('County (fylke) text.',40)),count:opt(int('How many (default 200).',1,200))},
  async(a,{http})=>{const p=await period(http,a.period);let r=await reps(http,p);if(a.party){const t=a.party.toLowerCase();r=r.filter(x=>String(x.parti?.navn||'').toLowerCase().includes(t)||String(x.parti?.id||'').toLowerCase()===t);}if(a.county){const t=a.county.toLowerCase();r=r.filter(x=>String(x.fylke?.navn||'').toLowerCase().includes(t));}
   return {source:SRC+', period '+p,rows:r.slice(0,a.count||200).map(x=>({name:(x.fornavn+' '+x.etternavn).trim(),party:x.parti?.navn||null,partyCode:x.parti?.id||null,county:x.fylke?.navn||null,gender:gender(x.kjoenn),deceased:x.doedsdato?'yes':'no',period:p,memberId:x.id,url:'https://www.stortinget.no/no/Representanter-og-komiteer/Representantene/Representant/?perid='+encodeURIComponent(x.id)}))};}),
 lsTool('periods','Party seat history: seats per party in every period since 1945.',{party:opt(str('Party name text to follow (default all parties).',40))},
  async(a,{http})=>{const j=await http.json(B+'stortingsperioder?format=json',{cacheMs:24*3600_000});const ps:string[]=(j.stortingsperioder_liste||[]).map((x:any)=>x.id);const out:any[]=[];
   for(const p of ps){const m=new Map<string,number>();for(const r of await reps(http,p)){const k=r.parti?.navn||'Independent';m.set(k,(m.get(k)||0)+1);}const tot=[...m.values()].reduce((x,y)=>x+y,0);
    for(const [k,n] of m)if(!a.party||k.toLowerCase().includes(a.party.toLowerCase()))out.push({period:p,party:k,seats:n,seatsTotal:tot,seatShare:Math.round(1000*n/tot)/10});}
   return {source:SRC,rows:out.sort((x,y)=>y.period.localeCompare(x.period)||y.seats-x.seats)};}),
 lsTool('questions','Written questions to ministers in a session, ranked by asker, party or minister asked.',{session:opt(str('Session, e.g. 2024-2025 (default current; sessions start in October).',9)),by:opt(oneOf(['member','party','minister'],'Rank members (default), parties or ministers asked.')),count:opt(int('How many (default 50).',1,300))},
  async(a,{http})=>{const s=sess(a.session);const q=await questions(s);const by=a.by||'member';const m=new Map<string,{n:number;ans:number;party:string|null;county:string|null;days:number}>();
   for(const x of q){const k=by==='minister'?x.to||'unknown':by==='party'?x.from?.party||'unknown':x.from?x.from.name:'unknown';const o=m.get(k)||{n:0,ans:0,party:x.from?.party||null,county:x.from?.county||null,days:0};o.n++;if(x.answered&&x.sent){o.ans++;o.days+=(Date.parse(x.answered)-Date.parse(x.sent))/864e5;}m.set(k,o);}
   return {source:SRC+', written questions in session '+s+' ('+q.length+')',rows:[...m.entries()].sort((x,y)=>y[1].n-x[1].n).slice(0,a.count||50).map(([k,o],i)=>({rank:i+1,session:s,[by]:k,...(by==='member'?{party:o.party,county:o.county}:{}),questions:o.n,answered:o.ans,avgDaysToAnswer:o.ans?Math.round(10*o.days/o.ans)/10:null}))};}),
]};
})();
