import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// US Congress members and their voting, studied 2026-12-02 (open files; live calls): Voteview (UCLA) DW-NOMINATE
// member file, the @unitedstates congress-legislators dataset. Helpers are scoped inside each source.

export const voteview:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const PARTY:Record<string,string>={'100':'Democrat','200':'Republican','328':'Independent','112':'Conservative','370':'Progressive','29':'Whig','13':'Democratic-Republican','1':'Federalist','37':'Constitutional Unionist','46':'Know-Nothing','108':'Anti-Lecompton Democrat','340':'Populist','347':'Prohibitionist','356':'Union Labor','380':'Socialist','402':'Liberal','522':'American Labor','537':'Farmer-Labor','555':'Jackson','1275':'Anti-Jacksonian','1346':'Jackson Republican','3333':'Opposition','4000':'Anti-Administration','5000':'Pro-Administration','6000':'Crawford Federalist','7000':'Jackson Federalist','8000':'Adams-Clay Federalist'};
type R={congress:number;chamber:string;member:string;party:string;state:string;district:number|null;born:number|null;died:number|null;dim1:number|null;dim2:number|null;votes:number|null;bioguideId:string|null};
let cache:{at:number;rows:R[]}|null=null;
const load=async()=>{if(cache&&Date.now()-cache.at<12*3600_000)return cache.rows;const d=await import('@/app/raw/dump');
 const path=await d.dumpFile('https://voteview.com/static/data/out/members/HSall_members.csv',{maxAgeHours:7*24,maxMB:60,key:'voteview-members.csv'});const rows:R[]=[];
 for await(const r of d.records(path))rows.push({congress:Number(r.congress),chamber:r.chamber!,member:r.bioname!,party:PARTY[String(Number(r.party_code))]||'party '+Number(r.party_code),state:r.state_abbrev!,district:r.chamber==='House'?Number(r.district_code)||null:null,
  born:d.num(r.born!)??null,died:d.num(r.died!)??null,dim1:d.num(r.nominate_dim1!)??null,dim2:d.num(r.nominate_dim2!)??null,votes:d.num(r.nominate_number_of_votes!)??null,bioguideId:r.bioguide_id||null});
 cache={at:Date.now(),rows};return rows;};
const years=(c:number)=>(1787+2*c)+'-'+(1789+2*c);
return {id:'voteview',name:'Voteview (Congress roll-call ideology)',description:'Voteview (UCLA): every member of the US House and Senate since 1789 placed on a liberal-conservative scale (DW-NOMINATE) from all their recorded roll-call votes, with the party averages that show polarization over time.',tools:[
 tool('members','Members of a Congress ranked from most liberal or most conservative by their voting record.',{congress:opt(int('Congress number (119 = 2025-2027; default the latest).',1,200)),chamber:opt(oneOf(['House','Senate'],'Chamber (default both).')),party:opt(str('Party name (Democrat, Republican, Independent…).',40)),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),order:opt(oneOf(['liberal','conservative'],'Most liberal (default) or most conservative first.')),count:opt(int('How many (default 100, up to 600).',1,600))},
  async a=>{const all=await load();const c=a.congress||Math.max(...all.map(r=>r.congress));
   const rows=all.filter(r=>r.congress===c&&r.chamber!=='President'&&r.dim1!=null&&(!a.chamber||r.chamber===a.chamber)&&(!a.party||r.party.toLowerCase()===a.party.toLowerCase())&&(!a.state||r.state===a.state))
    .sort((p,q)=>a.order==='conservative'?q.dim1!-p.dim1!:p.dim1!-q.dim1!).slice(0,a.count||100);
   return {source:'Voteview member ideal points, '+c+'th Congress ('+years(c)+')',rows:rows.map((r,i)=>({rank:i+1,member:r.member,chamber:r.chamber,party:r.party,state:r.state,district:r.district,born:r.born,ideology:r.dim1,secondDimension:r.dim2,votesScaled:r.votes,bioguideId:r.bioguideId}))};}),
 tool('parties','Party averages on the liberal-conservative scale for each Congress, and the gap between the two main parties (polarization).',{chamber:oneOf(['House','Senate'],'Chamber.'),since:opt(int('From this Congress (default 1).',1,200))},
  async a=>{const all=await load();const g=new Map<number,Map<string,number[]>>();
   for(const r of all){if(r.chamber!==a.chamber||r.dim1==null||r.congress<(a.since||1))continue;let m=g.get(r.congress);if(!m){m=new Map();g.set(r.congress,m);}const l=m.get(r.party)||[];l.push(r.dim1);m.set(r.party,l);}
   const avg=(l?:number[])=>l?.length?Math.round(l.reduce((s,x)=>s+x,0)/l.length*1000)/1000:null;
   const rows=[...g.entries()].sort((p,q)=>p[0]-q[0]).map(([c,m])=>{const top=[...m.entries()].sort((p,q)=>q[1].length-p[1].length);const dem=avg(m.get('Democrat')),rep=avg(m.get('Republican'));
    return {congress:c,years:years(c),largestParty:top[0]?.[0]||null,largestPartySeats:top[0]?.[1].length||0,secondParty:top[1]?.[0]||null,secondPartySeats:top[1]?.[1].length||0,largestPartyMean:avg(top[0]?.[1]),secondPartyMean:avg(top[1]?.[1]),democratMean:dem,republicanMean:rep,partyGap:dem!=null&&rep!=null?Math.round((rep-dem)*1000)/1000:null};});
   return {source:'Voteview DW-NOMINATE, '+a.chamber,rows};}),
]};
})();

export const congressLegislators:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const B='https://unitedstates.github.io/congress-legislators/';
const PARTY:Record<string,string>={Democrat:'Democrat',Republican:'Republican',Independent:'Independent'};
const days=(t:any)=>{const e=Math.min(Date.parse(t.end),Date.now());return Math.max(0,(e-Date.parse(t.start))/86400_000);};
const row=(p:any,social?:any,serving=true)=>{const terms=p.terms||[];const last=terms[terms.length-1]||{};const house=terms.filter((t:any)=>t.type==='rep').reduce((s:number,t:any)=>s+days(t),0),senate=terms.filter((t:any)=>t.type==='sen').reduce((s:number,t:any)=>s+days(t),0);
 const bd=p.bio?.birthday;return {name:p.name.official_full||[p.name.first,p.name.middle,p.name.last,p.name.suffix].filter(Boolean).join(' '),chamber:last.type==='sen'?'Senate':'House',state:last.state,district:last.type==='rep'?last.district??null:null,party:PARTY[last.party]||last.party||null,
  birthday:bd||null,age:bd&&serving?Math.floor((Date.now()-Date.parse(bd))/(365.25*86400_000)):null,gender:p.bio?.gender||null,firstTook:terms[0]?.start||null,lastTermEnds:last.end||null,yearsHouse:Math.round(house/365.25*10)/10,yearsSenate:Math.round(senate/365.25*10)/10,yearsServed:Math.round((house+senate)/365.25*10)/10,terms:terms.length,
  twitter:social?.twitter||null,youtube:social?.youtube||social?.youtube_id||null,facebook:social?.facebook||null,website:last.url||null,bioguideId:p.id.bioguide,wikipedia:p.id.wikipedia||null};};
const mem=new Map<string,{at:number;v:any[]}>();
const get=async(_http:any,f:string)=>{const c=mem.get(f);if(c&&Date.now()-c.at<12*3600_000)return c.v;const d=await import('@/app/raw/dump');
 const path=await d.dumpFile(B+f,{maxAgeHours:24,maxMB:60,key:'congress-'+f});const v=JSON.parse(await (await import('fs/promises')).readFile(path,'utf8')) as any[];mem.set(f,{at:Date.now(),v});return v;};
return {id:'congress_legislators',name:'Congress legislators (@unitedstates)',description:'The @unitedstates project\'s public-domain record of every member of the US Congress since 1789: each term served (chamber, state, district, party, dates), birthdays, ids across government and reference sites, and current members\' official social media accounts.',tools:[
 tool('current','Current members of Congress, ranked by seniority, age or name.',{chamber:opt(oneOf(['House','Senate'],'Chamber (default both).')),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),party:opt(str('Party.',40)),by:opt(oneOf(['seniority','age','youngest','name'],'Order (default seniority: years served).')),count:opt(int('How many (default all).',1,600))},
  async(a,{http})=>{const [cur,soc]=await Promise.all([get(http,'legislators-current.json'),get(http,'legislators-social-media.json')]);const sm=new Map(soc.map((s:any)=>[s.id.bioguide,s.social]));
   let rows=cur.map(p=>row(p,sm.get(p.id.bioguide))).filter(r=>(!a.chamber||r.chamber===a.chamber)&&(!a.state||r.state===a.state)&&(!a.party||String(r.party).toLowerCase()===a.party.toLowerCase()));
   const by=a.by||'seniority';rows.sort((p,q)=>by==='name'?p.name.localeCompare(q.name):by==='age'?(q.age??0)-(p.age??0):by==='youngest'?(p.age??999)-(q.age??999):q.yearsServed-p.yearsServed);
   return {source:'@unitedstates congress-legislators (current)',rows:rows.slice(0,a.count||rows.length).map((r,i)=>({rank:i+1,...r}))};}),
 tool('alltime','Every member of Congress since 1789, ranked by total years served (House and Senate together).',{chamber:opt(oneOf(['House','Senate'],'Only years in this chamber.')),state:opt(str('Only members who represented this state (two letters).',2,/^[A-Z]{2}$/)),count:opt(int('How many (default 100, up to 13000).',1,13000))},
  async(a,{http})=>{const [cur,hist]=await Promise.all([get(http,'legislators-current.json'),get(http,'legislators-historical.json')]);const curIds=new Set(cur.map((p:any)=>p.id.bioguide));
   let rows=[...cur,...hist].filter(p=>!a.state||(p.terms||[]).some((t:any)=>t.state===a.state)).map(p=>({...row(p,undefined,curIds.has(p.id.bioguide)),serving:curIds.has(p.id.bioguide)}));
   const k=a.chamber==='House'?'yearsHouse':a.chamber==='Senate'?'yearsSenate':'yearsServed';rows=rows.filter(r=>(r as any)[k]>0).sort((p:any,q:any)=>q[k]-p[k]);
   return {source:'@unitedstates congress-legislators (current and historical)',rows:rows.slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}))};}),
]};
})();
