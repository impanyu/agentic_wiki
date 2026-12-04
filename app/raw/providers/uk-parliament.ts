import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// UK Parliament open APIs (studied 2026-12-03; Open Parliament Licence, no key): members-api.parliament.uk Members/Search
// (20 per page), commonsvotes-api.parliament.uk divisions.json/search and lordsvotes-api.parliament.uk Divisions/search.

const upTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const ukParliament:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const H:Record<string,number>={commons:1,lords:2};
type Mem={id:number;name:string;party:string;gender:string;seat:string;since:string|null;thumb:string};
const memo=new Map<number,{at:number;rows:Mem[]}>();
const members=async(http:any,house:number):Promise<Mem[]>=>{const c=memo.get(house);if(c&&Date.now()-c.at<6*3600_000)return c.rows;const out:Mem[]=[];
 for(let skip=0;skip<2000;skip+=20){const r=await http.json('https://members-api.parliament.uk/api/Members/Search?House='+house+'&IsCurrentMember=true&skip='+skip+'&take=20',{cacheMs:24*3600_000,timeoutMs:60_000});for(const it of r.items||[]){const v=it.value;out.push({id:v.id,name:v.nameDisplayAs,party:v.latestParty?.name||'',gender:v.gender,seat:v.latestHouseMembership?.membershipFrom||'',since:v.latestHouseMembership?.membershipStartDate?String(v.latestHouseMembership.membershipStartDate).slice(0,10):null,thumb:v.thumbnailUrl});}if(skip+20>=(r.totalResults||0))break;}
 if(out.length<(house===1?600:500))throw Error('UK Parliament returned only '+out.length+' members.');memo.set(house,{at:Date.now(),rows:out});return out;};
return {id:'uk_parliament',name:'UK Parliament members and votes',description:'The UK Parliament\'s open APIs: every current MP and member of the House of Lords with party, constituency or peerage type, gender and start date; party strength in each House; and recorded divisions (votes) of the Commons and Lords with ayes, noes and margins.',tools:[
 upTool('parties','Party strength in the Commons or Lords: current members, women and share.',{house:opt(oneOf(Object.keys(H),'House (default commons).'))},
  async(a,{http})=>{const m=await members(http,H[a.house||'commons']);const g=new Map<string,{n:number;f:number}>();for(const x of m){const o=g.get(x.party)||{n:0,f:0};o.n++;if(x.gender==='F')o.f++;g.set(x.party,o);}
   return {source:'UK Parliament Members API, current members of the House of '+(a.house==='lords'?'Lords':'Commons'),rows:[...g.entries()].sort((p,q)=>q[1].n-p[1].n).map(([p,o],i)=>({rank:i+1,party:p,members:o.n,sharePercent:Math.round(1000*o.n/m.length)/10,women:o.f,womenPercent:Math.round(1000*o.f/o.n)/10}))};}),
 upTool('members','Current members, longest serving first or by name, optionally of one party.',{house:opt(oneOf(Object.keys(H),'House (default commons).')),party:opt(str('Party name text (e.g. Labour, Conservative, Reform, Crossbench).',40)),query:opt(str('Name or seat text.',60)),order:opt(oneOf(['longest','newest','name'],'Order (default longest serving).')),count:opt(int('How many (default 50, up to 900).',1,900))},
  async(a,{http})=>{let m=await members(http,H[a.house||'commons']);if(a.party){const t=a.party.toLowerCase();m=m.filter(x=>x.party.toLowerCase().includes(t));}if(a.query){const t=a.query.toLowerCase();m=m.filter(x=>(x.name+' '+x.seat).toLowerCase().includes(t));}
   const o=a.order||'longest';m=[...m].sort((x,z)=>o==='name'?x.name.localeCompare(z.name):o==='newest'?String(z.since).localeCompare(String(x.since)):String(x.since).localeCompare(String(z.since)));
   return {source:'UK Parliament Members API',rows:m.slice(0,a.count||50).map((x,i)=>({rank:i+1,member:x.name,party:x.party,seat:x.seat,gender:x.gender,memberSince:x.since,memberId:x.id,url:'https://members.parliament.uk/member/'+x.id+'/career'}))};}),
 upTool('divisions','Recorded votes (divisions), newest first, optionally matching title text.',{house:opt(oneOf(Object.keys(H),'House (default commons).')),query:opt(str('Text in the title (e.g. Assisted Dying, Budget).',80)),order:opt(oneOf(['newest','closest','largest'],'Order of the fetched votes (default newest).')),count:opt(int('How many (default 25, up to 100).',1,100))},
  async(a,{http})=>{const lords=a.house==='lords';const n=String(Math.min(100,(a.order&&a.order!=='newest')?100:(a.count||25)));let rows:any[];
   if(lords){const q=new URLSearchParams({take:n});if(a.query)q.set('SearchTerm',a.query);const r=await http.json('https://lordsvotes-api.parliament.uk/data/Divisions/search?'+q,{cacheMs:6*3600_000,timeoutMs:60_000});
    rows=(r||[]).map((d:any)=>({date:String(d.date).slice(0,10),title:d.title,ayes:d.authoritativeContentCount,noes:d.authoritativeNotContentCount,whipped:d.isWhipped?'yes':'no',divisionId:d.divisionId,url:'https://votes.parliament.uk/votes/lords/division/'+d.divisionId}));}
   else{const q=new URLSearchParams({'queryParameters.take':n});if(a.query)q.set('queryParameters.searchTerm',a.query);const r=await http.json('https://commonsvotes-api.parliament.uk/data/divisions.json/search?'+q,{cacheMs:6*3600_000,timeoutMs:60_000});
    rows=(r||[]).map((d:any)=>({date:String(d.Date).slice(0,10),title:d.Title,ayes:d.AyeCount,noes:d.NoCount,whipped:null,divisionId:d.DivisionId,url:'https://votes.parliament.uk/votes/commons/division/'+d.DivisionId}));}
   rows=rows.map(x=>({...x,result:x.ayes>x.noes?'passed (ayes)':'rejected (noes)',margin:x.ayes-x.noes}));if(a.order==='closest')rows.sort((x,z)=>Math.abs(x.margin)-Math.abs(z.margin));if(a.order==='largest')rows.sort((x,z)=>(z.ayes+z.noes)-(x.ayes+x.noes));
   return {source:'UK Parliament '+(lords?'Lords':'Commons')+' Votes API',rows:rows.slice(0,a.count||25).map((x,i)=>({rank:i+1,...x}))};}),
]};
})();

// European Parliament open data (studied 2026-12-03): data.europarl.europa.eu/api/v2/meps/show-current returns all
// sitting MEPs (about 720) in one call with country and political group. Free reuse with attribution; robots.txt
// allows the API with a 2-second crawl delay.
export const euParliament:ProviderDef=(()=>{
const {str,int,opt}=A;
const G:Record<string,string>={PPE:'European People\'s Party (EPP)','S&D':'Socialists and Democrats',PfE:'Patriots for Europe',ECR:'European Conservatives and Reformists',Renew:'Renew Europe','Verts/ALE':'Greens/European Free Alliance','The Left':'The Left',NI:'Non-attached members',ESN:'Europe of Sovereign Nations'};
type Mep={id:string;name:string;country:string;group:string};
const load=async(http:any):Promise<Mep[]>=>{const r=await http.json('https://data.europarl.europa.eu/api/v2/meps/show-current?format=application%2Fld%2Bjson&offset=0&limit=1000',{cacheMs:24*3600_000,timeoutMs:60_000});const d=(r.data||[]).map((x:any)=>({id:x.identifier,name:x.label,country:x['api:country-of-representation']||'',group:x['api:political-group']||''}));if(d.length<600)throw Error('European Parliament returned only '+d.length+' MEPs.');return d;};
return {id:'eu_parliament',name:'European Parliament members',description:'The European Parliament\'s open data API: every sitting Member of the European Parliament with member state and political group, and the strength of each group overall and in each country.',tools:[
 upTool('groups','Political groups by seats, overall or within one member state.',{country:opt(str('Two-letter member state code (e.g. DE, FR, PL).',2))},
  async(a,{http})=>{let m=await load(http);if(a.country)m=m.filter(x=>x.country===a.country.toUpperCase());const c=new Map<string,number>();for(const x of m)c.set(x.group,(c.get(x.group)||0)+1);
   return {source:'European Parliament open data, sitting MEPs'+(a.country?' from '+a.country.toUpperCase():''),rows:[...c.entries()].sort((p,q)=>q[1]-p[1]).map(([g,n],i)=>({rank:i+1,group:g,groupName:G[g]||g,seats:n,sharePercent:Math.round(1000*n/m.length)/10}))};}),
 upTool('countries','Member states by seats, with the largest group in each.',{},
  async(a,{http})=>{const m=await load(http);const c=new Map<string,Map<string,number>>();for(const x of m){const g=c.get(x.country)||new Map();g.set(x.group,(g.get(x.group)||0)+1);c.set(x.country,g);}
   return {source:'European Parliament open data, sitting MEPs',rows:[...c.entries()].map(([k,g])=>{const t=[...g.entries()].sort((p,q)=>q[1]-p[1]);return {country:k,seats:t.reduce((s,x)=>s+x[1],0),largestGroup:t[0][0],largestGroupSeats:t[0][1],groups:t.map(([x,n])=>x+' '+n).join(', ')};}).sort((p,q)=>q.seats-p.seats).map((x,i)=>({rank:i+1,...x}))};}),
 upTool('meps','Sitting MEPs, filtered by country, group or name.',{country:opt(str('Member state code.',2)),group:opt(str('Group code (PPE, S&D, PfE, ECR, Renew, Verts/ALE, The Left, ESN, NI).',12)),query:opt(str('Name text.',60)),count:opt(int('How many (default 100, up to 800).',1,800))},
  async(a,{http})=>{let m=await load(http);if(a.country)m=m.filter(x=>x.country===a.country.toUpperCase());if(a.group)m=m.filter(x=>x.group.toLowerCase()===a.group.toLowerCase());if(a.query){const t=a.query.toLowerCase();m=m.filter(x=>x.name.toLowerCase().includes(t));}
   return {source:'European Parliament open data',rows:m.sort((x,z)=>x.country.localeCompare(z.country)||x.name.localeCompare(z.name)).slice(0,a.count||100).map(x=>({mep:x.name,country:x.country,group:x.group,groupName:G[x.group]||x.group,mepId:x.id,url:'https://www.europarl.europa.eu/meps/en/'+x.id}))};}),
]};
})();
