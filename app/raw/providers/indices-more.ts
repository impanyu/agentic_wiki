import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live page): Freedom House country scores table freedomhouse.org/country/scores (one HTML table,
// about 210 countries and territories; td data-code fiw, fiw-pr, fiw-cl, fotn, fotn-ota, fotn-loc, fotn-vour; status
// in span.status; change in the img alt Improved / Declined / No Change; edition year in the /freedom-world/YYYY link).

const ixTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const freedomHouse:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://freedomhouse.org/country/scores';
const cellOf=(row:string,code:string)=>{const m=new RegExp('<td[^>]*data-code="'+code+'"[^>]*>([\\s\\S]*?)</td>').exec(row);return m?m[1]:'';};
const score=(c:string)=>{const m=/<span class="score">(-?\d+)<\/span>/.exec(c);return m?Number(m[1]):null;};
const status=(c:string)=>/class="status[^"]*">([^<]+)</.exec(c)?.[1].trim()??null;
const change=(c:string)=>{const a=/alt="(Improved|Declined|No Change)"/.exec(c)?.[1];return a==='Improved'?'improved':a==='Declined'?'declined':a?'no change':null;};
const load=async(http:any)=>{const h=String(await http.text(URL,{cacheMs:24*3600_000,timeoutMs:60_000}));const rows=[...h.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m=>m[1]).filter(r=>r.includes('data-code="fiw"'));
 const out=rows.map(r=>{const name=/data-code="country_name"[^>]*>(?:<a[^>]*>)?([^<]+)/.exec(r)?.[1].trim()||'';const fiw=cellOf(r,'fiw'),fotn=cellOf(r,'fotn');
  return {country:name.replace(/\*$/,''),territory:name.endsWith('*')?'yes':'no',freedomScore:score(fiw),status:status(fiw),change:change(fiw),politicalRights:score(cellOf(r,'fiw-pr')),civilLiberties:score(cellOf(r,'fiw-cl')),internetFreedomScore:score(fotn),internetStatus:status(fotn),obstaclesToAccess:score(cellOf(r,'fotn-ota')),limitsOnContent:score(cellOf(r,'fotn-loc')),violationsOfUserRights:score(cellOf(r,'fotn-vour'))};}).filter(x=>x.country);
 const year=/\/freedom-world\/(\d{4})/.exec(h)?.[1]||null;const netYear=/\/freedom-net\/(\d{4})/.exec(h)?.[1]||null;
 if(out.length<150)throw Error('Freedom House table parsed to only '+out.length+' rows.');return {rows:out,year,netYear};};
return {id:'freedom_house',name:'Freedom House scores',description:'Freedom House\'s annual ratings of political rights and civil liberties for about 210 countries and territories (Freedom in the World, 0 to 100, Free / Partly Free / Not Free) and of internet freedom for several dozen countries (Freedom on the Net, 0 to 100), with the latest change.',tools:[
 ixTool('freedom_in_the_world','Countries and territories ranked by Freedom in the World score (political rights plus civil liberties).',{status:opt(oneOf(['Free','Partly Free','Not Free'],'Only this status.')),change:opt(oneOf(['improved','declined','no change'],'Only countries whose score changed this way in the latest edition.')),includeTerritories:opt(A.bool('Include disputed and related territories (default true).')),order:opt(oneOf(['most','least'],'Order (default most free).')),count:opt(int('How many (default all).',1,300))},
  async(a,{http})=>{const d=await load(http);let r=d.rows.filter(x=>x.freedomScore!=null);if(a.status)r=r.filter(x=>x.status===a.status);if(a.change)r=r.filter(x=>x.change===a.change);if(a.includeTerritories===false)r=r.filter(x=>x.territory==='no');
   r=[...r].sort((x,z)=>(a.order==='least'?1:-1)*(x.freedomScore!-z.freedomScore!)||x.country.localeCompare(z.country));
   return {source:'Freedom House, Freedom in the World '+(d.year||''),rows:r.slice(0,a.count||300).map((x,i)=>({rank:i+1,country:x.country,territory:x.territory,freedomScore:x.freedomScore,status:x.status,change:x.change,politicalRights:x.politicalRights,civilLiberties:x.civilLiberties}))};}),
 ixTool('freedom_on_the_net','Countries ranked by internet freedom (Freedom on the Net).',{order:opt(oneOf(['most','least'],'Order (default most free).'))},
  async(a,{http})=>{const d=await load(http);const r=d.rows.filter(x=>x.internetFreedomScore!=null).sort((x,z)=>(a.order==='least'?1:-1)*(x.internetFreedomScore!-z.internetFreedomScore!)||x.country.localeCompare(z.country));
   return {source:'Freedom House, Freedom on the Net '+(d.netYear||''),rows:r.map((x,i)=>({rank:i+1,country:x.country,internetFreedomScore:x.internetFreedomScore,status:x.internetStatus,obstaclesToAccess:x.obstaclesToAccess,limitsOnContent:x.limitsOnContent,violationsOfUserRights:x.violationsOfUserRights}))};}),
 ixTool('country','Both scores for one country or territory.',{country:str('Country or territory name.',60)},
  async(a,{http})=>{const d=await load(http);const t=a.country.trim().toLowerCase();const x=d.rows.find(r=>r.country.toLowerCase()===t)||d.rows.find(r=>r.country.toLowerCase().includes(t));if(!x)throw Error('Freedom House does not rate '+a.country);
   return {source:'Freedom House '+(d.year||''),rows:[x]};}),
]};
})();
