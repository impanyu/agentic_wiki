import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-02 (live calls): US DOT aviation open data on data.transportation.gov (T-100 international segment
// passengers xgub-n9bw; Consumer Airfare Report Table 6 yj5y-b2ir). (NASA's meteorite list was tried and dropped:
// data.nasa.gov does not answer from the server's network.)

const amTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const dotAviation:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const D='https://data.transportation.gov/resource/';
const soql=(http:any,id:string,o:Record<string,string>)=>http.json(D+id+'.json?'+Object.entries(o).map(([k,v])=>'$'+k+'='+encodeURIComponent(v)).join('&'),{cacheMs:12*3600_000,timeoutMs:120_000}) as Promise<any[]>;
const INTL='xgub-n9bw',FARES='yj5y-b2ir';
const span=async(http:any,year?:number)=>{if(year)return {w:"year='"+year+"'",label:String(year)};const l=String((await soql(http,INTL,{select:'max(data_dte) as d'}))[0].d).slice(0,10);const d=new Date(l);d.setUTCMonth(d.getUTCMonth()-11);
 return {w:"data_dte between '"+d.toISOString().slice(0,10)+"' and '"+l+"'",label:'12 months to '+l.slice(0,7)};};
const code=(s:string)=>s.toUpperCase().replace(/[^A-Z0-9]/g,'');
const N=(v:any)=>v==null?null:Number(v);
return {id:'dot_aviation',name:'US DOT aviation statistics (international passengers, airfares)',description:'US Department of Transportation aviation data: every nonstop passenger flight segment between US and foreign airports reported by airlines (T-100, monthly since 1990), and the quarterly Consumer Airfare Report with average fares and passengers for every US domestic city-pair market.',tools:[
 amTool('intl_airports','US airports ranked by international passengers (arriving plus departing on nonstop flights to foreign airports).',{year:opt(int('Calendar year (default the latest 12 months).',1990,2100)),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{const s=await span(http,a.year);const r=await soql(http,INTL,{select:'usg_apt,sum(total) as p,count(distinct fg_apt) as dests,count(distinct carrier) as carriers',where:s.w,group:'usg_apt',order:'p DESC',limit:String(a.count||50)});
   return {source:'US DOT T-100 international segments, '+s.label,rows:r.map((x,i)=>({rank:i+1,airport:x.usg_apt,internationalPassengers:N(x.p),foreignAirports:N(x.dests),carriers:N(x.carriers)}))};}),
 amTool('intl_routes','Busiest international routes to and from the US (airport pairs), or the foreign airports with most US passengers.',{airport:opt(str('Only this US airport (IATA code, e.g. JFK).',4)),foreignAirport:opt(str('Only this foreign airport (IATA code, e.g. LHR).',4)),by:opt(oneOf(['route','foreign'],'route: US-foreign airport pairs (default); foreign: foreign airports ranked.')),year:opt(int('Calendar year (default latest 12 months).',1990,2100)),count:opt(int('How many (default 50, up to 1000).',1,1000))},
  async(a,{http})=>{const s=await span(http,a.year);const w=[s.w];if(a.airport)w.push("usg_apt='"+code(a.airport)+"'");if(a.foreignAirport)w.push("fg_apt='"+code(a.foreignAirport)+"'");
   const g=a.by==='foreign'?'fg_apt':'usg_apt,fg_apt';const r=await soql(http,INTL,{select:g+',sum(total) as p,count(distinct carrier) as carriers',where:w.join(' and '),group:g,order:'p DESC',limit:String(a.count||50)});
   return {source:'US DOT T-100 international segments, '+s.label,rows:r.map((x,i)=>({rank:i+1,...(a.by==='foreign'?{}:{usAirport:x.usg_apt}),foreignAirport:x.fg_apt,passengers:N(x.p),carriers:N(x.carriers)}))};}),
 amTool('intl_carriers','Airlines ranked by passengers carried on US international flights.',{airport:opt(str('Only flights at this US airport (IATA code).',4)),year:opt(int('Calendar year (default latest 12 months).',1990,2100)),count:opt(int('How many (default 50, up to 300).',1,300))},
  async(a,{http})=>{const s=await span(http,a.year);const w=[s.w];if(a.airport)w.push("usg_apt='"+code(a.airport)+"'");
   const r=await soql(http,INTL,{select:'carrier,sum(total) as p,count(distinct fg_apt) as dests',where:w.join(' and '),group:'carrier',order:'p DESC',limit:String(a.count||50)});
   return {source:'US DOT T-100 international segments, '+s.label,rows:r.map((x,i)=>({rank:i+1,carrier:x.carrier,passengers:N(x.p),foreignAirports:N(x.dests)}))};}),
 amTool('fares','US domestic city-pair markets (at least 10 passengers a day) ranked by passengers, average fare or fare per mile, for one quarter.',{city:opt(str('Only markets touching this city (text, e.g. Denver).',80)),year:opt(int('Year (default latest).',1993,2100)),quarter:opt(int('Quarter 1-4 (default latest).',1,4)),by:opt(oneOf(['passengers','fare','cheapest','farePerMile'],'Order (default passengers).')),count:opt(int('How many (default 100, up to 7000).',1,7000))},
  async(a,{http})=>{let y=a.year,q=a.quarter;if(!y||!q){const [l]=await soql(http,FARES,{select:'year,quarter',group:'year,quarter',order:'year DESC,quarter DESC',limit:'1',...(y?{where:"year='"+y+"'"}:{})});y=y||Number(l.year);q=q||Number(l.quarter);}
   const w=["year='"+y+"'","quarter='"+q+"'"];if(a.city){const c=a.city.toUpperCase().replace(/'/g,"''");w.push("(upper(city1) like '%"+c+"%' or upper(city2) like '%"+c+"%')");}
   const by=a.by||'passengers';const ord=by==='fare'?'fare DESC':by==='cheapest'?'fare ASC':by==='farePerMile'?'fare/nsmiles DESC':'passengers DESC';
   const r=await soql(http,FARES,{select:'city1,city2,nsmiles,passengers,fare,carrier_lg,large_ms,fare_lg,carrier_low,lf_ms,fare_low',where:w.join(' and '),order:ord,limit:String(a.count||100)});
   const r2=(v:any,d=2)=>v==null?null:Math.round(Number(v)*10**d)/10**d;
   return {source:'US DOT Consumer Airfare Report Table 6, '+y+' Q'+q,rows:r.map((x,i)=>({rank:i+1,city1:x.city1,city2:x.city2,miles:N(x.nsmiles),passengersPerDay:r2(x.passengers,1),averageFare:r2(x.fare),farePerMile:x.nsmiles>0?r2(Number(x.fare)/Number(x.nsmiles),3):null,largestCarrier:x.carrier_lg,largestCarrierShare:r2(x.large_ms,3),largestCarrierFare:r2(x.fare_lg),lowestFareCarrier:x.carrier_low,lowestFareCarrierShare:r2(x.lf_ms,3),lowestCarrierFare:r2(x.fare_low)}))};}),
]};
})();
