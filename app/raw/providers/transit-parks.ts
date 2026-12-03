import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-02 (live calls): FTA National Transit Database monthly ridership (Socrata 8bui-9xvu, grouped on the
// server), Queue-Times.com live ride waiting times (free with a visible "Powered by Queue-Times.com" link).

const tpTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const ntdRidership:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://data.transportation.gov/resource/8bui-9xvu.json';
const MODE:Record<string,string>={CB:'Commuter bus',DR:'Demand response',MB:'Bus',PB:'Publico',RB:'Bus rapid transit',TB:'Trolleybus',VP:'Vanpool',FB:'Ferry',OR:'Other',AR:'Alaska railroad',CC:'Cable car',CR:'Commuter rail',HR:'Heavy rail (subway/metro)',IP:'Inclined plane',LR:'Light rail',MG:'Monorail/automated guideway',SR:'Streetcar',TR:'Aerial tramway',YR:'Hybrid rail'};
const GROUP:Record<string,string>={bus:'Bus',rail:'Rail',ferry:'Ferry'};
const soql=(http:any,o:Record<string,string>)=>http.json(B+'?'+Object.entries(o).map(([k,v])=>'$'+k+'='+encodeURIComponent(v)).join('&'),{cacheMs:12*3600_000,timeoutMs:120_000}) as Promise<any[]>;
const latest=async(http:any)=>String((await soql(http,{select:'max(date) as d'}))[0].d).slice(0,10);
const span=async(http:any,year?:number)=>{if(year)return {from:year+'-01-01',to:year+'-12-01',label:String(year)};const l=await latest(http);const d=new Date(l);d.setUTCMonth(d.getUTCMonth()-11);return {from:d.toISOString().slice(0,10),to:l,label:'12 months to '+l.slice(0,7)};};
const where=(a:any,s:{from:string;to:string})=>{const w=["date between '"+s.from+"' and '"+s.to+"'"];if(a.state)w.push("state='"+a.state+"'");if(a.mode)w.push(GROUP[a.mode]?"_3_mode='"+GROUP[a.mode]+"'":"mode='"+a.mode+"'");return w.join(' and ');};
const MODES=['bus','rail','ferry',...Object.keys(MODE)];
const N=(v:any)=>v==null?null:Number(v);
return {id:'ntd_ridership',name:'National Transit Database monthly ridership',description:'The US Federal Transit Administration\'s National Transit Database: monthly passenger trips, vehicle miles and hours, and peak vehicles for every transit agency and mode (bus, subway, light rail, commuter rail, ferry…) since 2002.',tools:[
 tpTool('agencies','US transit agencies ranked by passenger trips over a year (or the latest 12 months).',{year:opt(int('Calendar year (default the latest 12 months).',2002,2100)),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),mode:opt(oneOf(MODES,'bus, rail, ferry or a mode code (HR subway, LR light rail, CR commuter rail, MB bus…).')),count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async(a,{http})=>{const s=await span(http,a.year);const r=await soql(http,{select:'ntd_id,agency,state,uza_name,sum(upt) as trips,sum(vrm) as miles,sum(vrh) as hours',where:where(a,s),group:'ntd_id,agency,state,uza_name',order:'trips DESC',limit:String(a.count||100)});
   return {source:'FTA National Transit Database, '+s.label,rows:r.map((x,i)=>({rank:i+1,agency:String(x.agency).trim(),state:x.state||null,urbanArea:x.uza_name||null,passengerTrips:N(x.trips),vehicleRevenueMiles:N(x.miles),vehicleRevenueHours:N(x.hours),tripsPerRevenueHour:x.hours>0?Math.round(Number(x.trips)/Number(x.hours)*10)/10:null,ntdId:x.ntd_id}))};}),
 tpTool('cities','US urban areas ranked by transit passenger trips.',{year:opt(int('Calendar year (default the latest 12 months).',2002,2100)),mode:opt(oneOf(MODES,'Mode group or code.')),count:opt(int('How many (default 100, up to 600).',1,600))},
  async(a,{http})=>{const s=await span(http,a.year);const r=await soql(http,{select:'uza_name,sum(upt) as trips,count(distinct ntd_id) as agencies',where:where(a,s)+" and uza_name is not null",group:'uza_name',order:'trips DESC',limit:String(a.count||100)});
   return {source:'FTA National Transit Database, '+s.label,rows:r.map((x,i)=>({rank:i+1,urbanArea:x.uza_name,passengerTrips:N(x.trips),agencies:N(x.agencies)}))};}),
 tpTool('modes','Passenger trips by mode (bus, subway, light rail…) nationally or for one state.',{year:opt(int('Calendar year (default the latest 12 months).',2002,2100)),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/))},
  async(a,{http})=>{const s=await span(http,a.year);const r=await soql(http,{select:'mode,sum(upt) as trips',where:where(a,s),group:'mode',order:'trips DESC'});const tot=r.reduce((t,x)=>t+Number(x.trips||0),0);
   return {source:'FTA National Transit Database, '+s.label,rows:r.map((x,i)=>({rank:i+1,mode:MODE[x.mode]||x.mode,modeCode:x.mode,passengerTrips:N(x.trips),share:tot?Math.round(Number(x.trips)/tot*1000)/10:null}))};}),
 tpTool('history','Passenger trips per year (or month) since 2002, nationally, for one state, agency or mode.',{agency:opt(str('Agency name or NTD id (e.g. 20008).',120)),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),mode:opt(oneOf(MODES,'Mode group or code.')),monthly:opt(A.bool('Monthly instead of yearly (last 10 years).'))},
  async(a,{http})=>{const w=['upt is not null'];if(a.state)w.push("state='"+a.state+"'");if(a.mode)w.push(GROUP[a.mode]?"_3_mode='"+GROUP[a.mode]+"'":"mode='"+a.mode+"'");
   if(a.agency)w.push(/^\d{5}$/.test(a.agency)?"ntd_id='"+a.agency+"'":"upper(agency) like '%"+a.agency.toUpperCase().replace(/'/g,"''")+"%'");
   if(a.monthly){w.push("date >= '"+(new Date().getUTCFullYear()-10)+"-01-01'");const r=await soql(http,{select:'date,sum(upt) as trips',where:w.join(' and '),group:'date',order:'date',limit:'5000'});return {source:'FTA National Transit Database (monthly)',rows:r.map(x=>({month:String(x.date).slice(0,7),passengerTrips:N(x.trips)}))};}
   const r=await soql(http,{select:'date_extract_y(date) as y,sum(upt) as trips,count(distinct date) as months',where:w.join(' and '),group:'y',order:'y',limit:'100'});
   return {source:'FTA National Transit Database (yearly)',rows:r.map(x=>({year:Number(x.y),passengerTrips:N(x.trips),monthsReported:N(x.months)}))};}),
]};
})();

export const queueTimes:ProviderDef=(()=>{
const {str,int,opt}=A;
const B='https://queue-times.com/';
type P={id:number;name:string;group:string;country:string;continent:string;lat:number;lon:number;tz:string};
const parks=async(http:any):Promise<P[]>=>{const r=await http.json(B+'parks.json',{cacheMs:24*3600_000}) as any[];return r.flatMap(g=>(g.parks||[]).map((p:any)=>({id:p.id,name:p.name,group:g.name,country:p.country,continent:p.continent,lat:Number(p.latitude),lon:Number(p.longitude),tz:p.timezone})));};
const rides=async(http:any,p:P)=>{const r=await http.json(B+'parks/'+p.id+'/queue_times.json',{cacheMs:5*60_000,timeoutMs:20_000}) as any;
 return [...(r?.lands||[]).flatMap((l:any)=>(l.rides||[]).map((x:any)=>({...x,land:l.name}))),...(r?.rides||[]).map((x:any)=>({...x,land:null}))];};
const pool=async<T,R>(items:T[],k:number,f:(x:T)=>Promise<R>)=>{const out:R[]=new Array(items.length);let i=0;await Promise.all(Array.from({length:k},async()=>{while(i<items.length){const j=i++;out[j]=await f(items[j]);}}));return out;};
const pick=(all:P[],a:any)=>{const q=(a.query||'').toLowerCase();return all.filter(p=>(!a.country||p.country.toLowerCase()===a.country.toLowerCase())&&(!q||(p.name+' '+p.group).toLowerCase().includes(q)));};
const ATTR='Powered by Queue-Times.com (https://queue-times.com/)';
return {id:'queue_times',name:'Queue-Times theme park waiting times',description:'Live ride waiting times at about 130 theme parks worldwide (Disney, Universal, Six Flags, Cedar Fair, Merlin, Europa-Park…), updated every few minutes by Queue-Times.com.',tools:[
 tpTool('parks','Theme parks covered, by country or operator.',{country:opt(str('Country name (e.g. United States, Japan).',60)),query:opt(str('Text in the park or operator name.',80))},
  async(a,{http})=>{const rows=pick(await parks(http),a);return {source:ATTR,rows:rows.map(p=>({park:p.name,operator:p.group,country:p.country,continent:p.continent,parkId:p.id,timezone:p.tz,lat:p.lat,lon:p.lon}))};}),
 tpTool('busiest','Parks ranked by average waiting time right now (open rides only).',{country:opt(str('Country name.',60)),query:opt(str('Text in the park or operator name.',80))},
  async(a,{http})=>{const ps=pick(await parks(http),a);const res=await pool(ps,10,async p=>{try{const r=(await rides(http,p)).filter((x:any)=>x.is_open);if(!r.length)return null;const w=r.map((x:any)=>Number(x.wait_time)||0);
    const top=r.reduce((m:any,x:any)=>!m||x.wait_time>m.wait_time?x:m,null);return {park:p.name,operator:p.group,country:p.country,openRides:r.length,averageWait:Math.round(w.reduce((t,x)=>t+x,0)/w.length),longestWait:top.wait_time,longestRide:top.name,parkId:p.id};}catch{return null;}});
   const rows=res.filter(Boolean).sort((p:any,q:any)=>q.averageWait-p.averageWait).map((x:any,i)=>({rank:i+1,...x}));
   return {source:ATTR,asOf:new Date().toISOString(),parksRead:ps.length,openNow:rows.length,rows};}),
 tpTool('rides','Rides in one park ranked by waiting time right now.',{park:str('Park id or name (from parks).',120)},
  async(a,{http})=>{const all=await parks(http);const p=all.find(x=>String(x.id)===a.park)||all.find(x=>x.name.toLowerCase()===a.park.toLowerCase())||all.find(x=>x.name.toLowerCase().includes(a.park.toLowerCase()));if(!p)throw new Error('unknown park; use parks');
   const r=(await rides(http,p)).sort((x:any,y:any)=>(y.is_open?1:0)-(x.is_open?1:0)||y.wait_time-x.wait_time);
   return {source:ATTR,park:p.name,rows:r.map((x:any,i:number)=>({rank:i+1,ride:x.name,land:x.land,open:!!x.is_open,waitMinutes:x.is_open?x.wait_time:null,lastUpdated:x.last_updated,rideId:x.id}))};}),
 tpTool('top_waits','The longest ride waits right now across all covered parks (or one country).',{country:opt(str('Country name.',60)),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{const ps=pick(await parks(http),a);const res=await pool(ps,10,async p=>{try{return (await rides(http,p)).filter((x:any)=>x.is_open&&x.wait_time>0).map((x:any)=>({ride:x.name,park:p.name,country:p.country,waitMinutes:x.wait_time,lastUpdated:x.last_updated}));}catch{return [];}});
   const rows=res.flat().sort((p,q)=>q.waitMinutes-p.waitMinutes).slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}));return {source:ATTR,asOf:new Date().toISOString(),rows};}),
]};
})();
