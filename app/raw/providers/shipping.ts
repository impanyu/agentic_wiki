import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Shipping and ports. Specs: app/raw/sources/shipping.ts.

const shTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// IMF PortWatch (studied 2026-12-03): ArcGIS feature services under services9.arcgis.com/weJ1QsnbMYJlCHdG —
// Daily_Ports_Data (daily port calls and estimated import/export tonnes for about 2,070 ports, from 2019) and
// Daily_Chokepoints_Data (daily transits and capacity for 28 maritime chokepoints), plus PortWatch_ports_database and
// PortWatch_chokepoints_database (static attributes). Estimates from satellite AIS vessel positions (UN Global Platform).
// Ranking queries use the server's outStatistics with groupByFieldsForStatistics, so only the ranked rows travel.
export const imfPortwatch:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://services9.arcgis.com/weJ1QsnbMYJlCHdG/ArcGIS/rest/services/';
const H={cacheMs:6*3600_000,timeoutMs:90_000};
const TYPES=['all','container','dry_bulk','general_cargo','roro','tanker'];
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const q=(svc:string,p:Record<string,string>)=>B+svc+'/FeatureServer/0/query?'+new URLSearchParams({f:'json',...p});
const get=async(http:any,u:string)=>{const r=await http.json(u,H);if(r.error)throw Error('PortWatch: '+(r.error.message||'query failed')+' '+(r.error.details||[]).join(' '));return (r.features||[]).map((f:any)=>f.attributes);};
const latest=async(http:any,svc:string):Promise<string>=>{const r=await get(http,q(svc,{where:'1=1',outStatistics:JSON.stringify([{statisticType:'max',onStatisticField:'date',outStatisticFieldName:'d'}])}));return String(r[0]?.d||'').slice(0,10);};
const shift=(d:string,days:number)=>new Date(Date.parse(d+'T00:00:00Z')+days*86400_000).toISOString().slice(0,10);
const window=async(http:any,svc:string,a:any)=>{const to=a.to||await latest(http,svc);const from=a.from||shift(to,-29);if(!DATE.test(from)||!DATE.test(to))throw Error('Dates must be YYYY-MM-DD.');if(from>to)throw Error('from is after to.');return {from,to};};
const esc=(s:string)=>s.replace(/'/g,"''");
const portField=(metric:string,type:string)=>(metric==='port_calls'?'portcalls':metric)+(type&&type!=='all'?'_'+type:'');
const chokeField=(metric:string,type:string)=>(metric==='transits'?(type&&type!=='all'?'n_'+type:'n_total'):(type&&type!=='all'?'capacity_'+type:'capacity'));
const sum=(f:string,as:string)=>({statisticType:'sum',onStatisticField:f,outStatisticFieldName:as});
const r0=(n:any)=>n==null?null:Math.round(Number(n));
return {id:'imf_portwatch',name:'IMF PortWatch (port calls and chokepoint transits)',description:'The IMF\'s PortWatch: daily port calls and estimated import and export volumes (metric tonnes) for about 2,070 ports worldwide, and daily vessel transits and carried capacity through 28 maritime chokepoints (Suez Canal, Panama Canal, Strait of Hormuz, Bab el-Mandeb, Malacca…), by vessel type, since 2019, estimated from satellite AIS ship positions.',tools:[
 shTool('ports','Ports ranked by port calls, import or export tonnes over a date window (default the latest 30 days), optionally one country or vessel type.',{metric:opt(oneOf(['port_calls','import','export'],'What to rank by (default port_calls).')),vesselType:opt(oneOf(TYPES,'Vessel type (default all).')),country:opt(str('Country as PortWatch writes it (e.g. China, United States, The Netherlands) or ISO3 code.',60)),from:opt(str('First day, YYYY-MM-DD (default 29 days before to).',10)),to:opt(str('Last day, YYYY-MM-DD (default the latest day published).',10)),count:opt(int('How many (default 50).',1,2000))},
  async(a,{http})=>{const {from,to}=await window(http,'Daily_Ports_Data',a);const m=a.metric||'port_calls',t=a.vesselType||'all';let where=`date >= DATE '${from}' AND date <= DATE '${to}'`;
   if(a.country)where+=/^[A-Za-z]{3}$/.test(a.country)?` AND ISO3 = '${a.country.toUpperCase()}'`:` AND country = '${esc(a.country)}'`;
   const rows=await get(http,q('Daily_Ports_Data',{where,outStatistics:JSON.stringify([sum(portField(m,t),'v'),sum('portcalls','calls'),sum('import','imp'),sum('export','exp')]),groupByFieldsForStatistics:'portid,portname,country,ISO3',orderByFields:'v DESC',resultRecordCount:String(a.count||50)}));
   return {source:'IMF PortWatch daily port data, '+from+' to '+to+(t!=='all'?' ('+t+' vessels)':''),rows:rows.map((r:any,i:number)=>({rank:i+1,port:r.portname,country:r.country,iso3:r.ISO3,value:r0(r.v),metric:m+(t!=='all'?' ('+t+')':''),portCalls:r0(r.calls),importTonnes:r0(r.imp),exportTonnes:r0(r.exp),portId:r.portid,from,to}))};}),
 shTool('chokepoints','Maritime chokepoints ranked by vessel transits or carried capacity over a date window (default the latest 30 days), with the same window a year earlier.',{metric:opt(oneOf(['transits','capacity'],'What to rank by (default transits).')),vesselType:opt(oneOf(TYPES,'Vessel type (default all).')),from:opt(str('First day, YYYY-MM-DD.',10)),to:opt(str('Last day, YYYY-MM-DD (default the latest day published).',10))},
  async(a,{http})=>{const {from,to}=await window(http,'Daily_Chokepoints_Data',a);const m=a.metric||'transits',t=a.vesselType||'all';const f=chokeField(m,t);
   const st=(fr:string,tt:string)=>get(http,q('Daily_Chokepoints_Data',{where:`date >= DATE '${fr}' AND date <= DATE '${tt}'`,outStatistics:JSON.stringify([sum(f,'v'),sum('n_total','n'),sum('capacity','c')]),groupByFieldsForStatistics:'portid,portname',orderByFields:'v DESC'}));
   const [now,prev]=await Promise.all([st(from,to),st(shift(from,-364),shift(to,-364))]);const pv=new Map(prev.map((r:any)=>[r.portid,r.v]));
   return {source:'IMF PortWatch daily chokepoint data, '+from+' to '+to+(t!=='all'?' ('+t+' vessels)':''),rows:now.map((r:any,i:number)=>{const p=pv.get(r.portid) as number|undefined;return {rank:i+1,chokepoint:r.portname,value:r0(r.v),metric:m+(t!=='all'?' ('+t+')':'')+(m==='capacity'?' (deadweight tonnes)':''),transits:r0(r.n),capacityTonnes:r0(r.c),yearEarlier:r0(p),changePct:p?Math.round((r.v/p-1)*1000)/10:null,chokepointId:r.portid,from,to};})};}),
 shTool('port_series','Daily or monthly port calls and import/export tonnes for one port.',{port:str('Port name (e.g. Rotterdam, Singapore, Los Angeles-Long Beach) or PortWatch id (e.g. port1114).',80),period:opt(oneOf(['daily','monthly'],'Daily or monthly totals (default monthly).')),from:opt(str('First day, YYYY-MM-DD (default 2019-01-01 monthly, 60 days back daily).',10)),to:opt(str('Last day, YYYY-MM-DD.',10))},
  async(a,{http})=>{const daily=a.period==='daily';const to=a.to||await latest(http,'Daily_Ports_Data');const from=a.from||(daily?shift(to,-59):'2019-01-01');if(!DATE.test(from)||!DATE.test(to))throw Error('Dates must be YYYY-MM-DD.');
   const id=/^port\d+$/i.test(a.port)?`portid = '${a.port.toLowerCase()}'`:`portname = '${esc(a.port)}'`;const where=`${id} AND date >= DATE '${from}' AND date <= DATE '${to}'`;
   const F=['portcalls','portcalls_container','portcalls_tanker','portcalls_dry_bulk','import','export'];
   const rows=daily?await get(http,q('Daily_Ports_Data',{where,outFields:'date,portname,country,'+F.join(','),orderByFields:'date ASC',resultRecordCount:'1000'})):
    await get(http,q('Daily_Ports_Data',{where,outStatistics:JSON.stringify(F.map(f=>sum(f,f))),groupByFieldsForStatistics:'year,month,portname,country',orderByFields:'year ASC,month ASC'}));
   if(!rows.length)throw Error('No PortWatch port named '+a.port+' (names are as PortWatch writes them; try the ports tool to find it).');
   return {source:'IMF PortWatch daily port data',rows:rows.map((r:any)=>({period:daily?String(r.date).slice(0,10):r.year+'-'+String(r.month).padStart(2,'0'),port:r.portname,country:r.country,portCalls:r0(r.portcalls),containerCalls:r0(r.portcalls_container),tankerCalls:r0(r.portcalls_tanker),dryBulkCalls:r0(r.portcalls_dry_bulk),importTonnes:r0(r.import),exportTonnes:r0(r.export)}))};}),
 shTool('chokepoint_series','Daily or monthly transits and capacity for one chokepoint.',{chokepoint:str('Chokepoint name (e.g. Suez Canal, Panama Canal, Strait of Hormuz, Bab el-Mandeb Strait, Cape of Good Hope).',80),period:opt(oneOf(['daily','monthly'],'Daily or monthly totals (default monthly).')),from:opt(str('First day, YYYY-MM-DD.',10)),to:opt(str('Last day, YYYY-MM-DD.',10))},
  async(a,{http})=>{const daily=a.period==='daily';const to=a.to||await latest(http,'Daily_Chokepoints_Data');const from=a.from||(daily?shift(to,-59):'2019-01-01');if(!DATE.test(from)||!DATE.test(to))throw Error('Dates must be YYYY-MM-DD.');
   const where=`UPPER(portname) LIKE '%${esc(a.chokepoint.toUpperCase())}%' AND date >= DATE '${from}' AND date <= DATE '${to}'`;const F=['n_total','n_container','n_tanker','n_dry_bulk','capacity'];
   const rows=daily?await get(http,q('Daily_Chokepoints_Data',{where,outFields:'date,portname,'+F.join(','),orderByFields:'portname ASC,date ASC',resultRecordCount:'2000'})):
    await get(http,q('Daily_Chokepoints_Data',{where,outStatistics:JSON.stringify(F.map(f=>sum(f,f))),groupByFieldsForStatistics:'year,month,portname',orderByFields:'portname ASC,year ASC,month ASC'}));
   if(!rows.length)throw Error('No PortWatch chokepoint like '+a.chokepoint+' (see the chokepoints tool for names).');
   return {source:'IMF PortWatch daily chokepoint data',rows:rows.map((r:any)=>({period:daily?String(r.date).slice(0,10):r.year+'-'+String(r.month).padStart(2,'0'),chokepoint:r.portname,transits:r0(r.n_total),container:r0(r.n_container),tanker:r0(r.n_tanker),dryBulk:r0(r.n_dry_bulk),capacityTonnes:r0(r.capacity)}))};}),
]};
})();
