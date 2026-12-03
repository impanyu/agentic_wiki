import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): CDC National Center for Health Statistics open data on data.cdc.gov (leading causes
// bi63-dtpu, provisional overdose deaths xkb8-kh2a, state life tables 2018-2021, US life expectancy 1900-2018 w9j2-ggv5)
// and BTS Border Crossing Entry Data on data.bts.gov (keg4-3bc2; data.transportation.gov redirects there).

const hbTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const hbSoql=(http:any,base:string,id:string,o:Record<string,string>)=>http.json(base+id+'.json?'+Object.entries(o).map(([k,v])=>'$'+k+'='+encodeURIComponent(v)).join('&'),{cacheMs:12*3600_000,timeoutMs:120_000}) as Promise<any[]>;
const hbNum=(v:any)=>v==null||v===''?null:Number(v);
const hbQ=(s:string)=>s.replace(/'/g,"''");

export const cdcNchs:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const C='https://data.cdc.gov/resource/';
const q=(http:any,id:string,o:Record<string,string>)=>hbSoql(http,C,id,o);
const CAUSES=['All causes','Heart disease','Cancer','Unintentional injuries','CLRD','Stroke',"Alzheimer's disease",'Diabetes','Influenza and pneumonia','Kidney disease','Suicide'];
const DRUGS:Record<string,string>={all:'Number of Drug Overdose Deaths',opioids:'Opioids (T40.0-T40.4,T40.6)',synthetic_opioids:'Synthetic opioids, excl. methadone (T40.4)',heroin:'Heroin (T40.1)',methadone:'Methadone (T40.3)',prescription_opioids:'Natural & semi-synthetic opioids (T40.2)',cocaine:'Cocaine (T40.5)',stimulants:'Psychostimulants with abuse potential (T43.6)'};
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const LE:Record<number,string>={2018:'a5a8-jsrq',2019:'ncvk-7amm',2020:'ss2j-8ajj',2021:'it4f-frdc'};
const latestOd=async(http:any)=>{const r=await q(http,'xkb8-kh2a',{select:'year,month',where:"state='US' and indicator='Number of Drug Overdose Deaths'",group:'year,month',order:'year DESC',limit:'24'});
 const y=Math.max(...r.map(x=>Number(x.year)));const m=Math.max(...r.filter(x=>Number(x.year)===y).map(x=>MONTHS.indexOf(x.month)));return {year:y,month:MONTHS[m]};};
return {id:'cdc_nchs',name:'CDC National Center for Health Statistics (causes of death, overdoses, life expectancy)',description:'US vital statistics from the CDC National Center for Health Statistics: deaths and age-adjusted death rates for the ten leading causes by state (1999-2017), provisional monthly drug overdose deaths by state and drug, life expectancy at birth by state (2018-2021) and national life expectancy since 1900.',tools:[
 hbTool('leading_causes','States (or causes) ranked by deaths or age-adjusted death rate for the leading causes of death.',{cause:opt(oneOf(CAUSES,'Cause (default All causes).')),state:opt(str('Only this state (full name) — returns its causes ranked instead.',40)),year:opt(int('Year 1999-2017 (default 2017).',1999,2017)),by:opt(oneOf(['rate','deaths'],'Order: age-adjusted rate (default) or deaths.'))},
  async(a,{http})=>{const y=a.year||2017;const by=a.by==='deaths'?'deaths':'aadr';
   if(a.state){const r=await q(http,'bi63-dtpu',{select:'cause_name,deaths,aadr',where:"year='"+y+"' and state='"+hbQ(a.state)+"'",limit:'50'});
    const s=r.filter(x=>x.cause_name!=='All causes').sort((x,z)=>Number(z[by])-Number(x[by]));
    return {source:'CDC NCHS Leading Causes of Death, '+a.state+' '+y,rows:s.map((x,i)=>({rank:i+1,cause:x.cause_name,deaths:hbNum(x.deaths),ageAdjustedRate:hbNum(x.aadr)}))};}
   const c=a.cause||'All causes';const r=await q(http,'bi63-dtpu',{select:'state,deaths,aadr',where:"year='"+y+"' and cause_name='"+hbQ(c)+"' and state!='United States'",limit:'60'});
   const s=r.sort((x,z)=>Number(z[by])-Number(x[by]));
   return {source:'CDC NCHS Leading Causes of Death, '+c+' '+y,rows:s.map((x,i)=>({rank:i+1,state:x.state,cause:c,deaths:hbNum(x.deaths),ageAdjustedRate:hbNum(x.aadr)}))};}),
 hbTool('overdoses','States ranked by drug overdose deaths in the 12 months ending in a given month (provisional).',{drug:opt(oneOf(Object.keys(DRUGS),'Drug (default all overdoses).')),year:opt(int('Year of the ending month (default latest).',2015,2100)),month:opt(int('Ending month 1-12 (default latest).',1,12))},
  async(a,{http})=>{let y=a.year,m=a.month?MONTHS[a.month-1]:undefined;if(!y||!m){const l=await latestOd(http);y=y||l.year;m=m||l.month;}
   const ind=DRUGS[a.drug||'all'];const r=await q(http,'xkb8-kh2a',{select:'state,state_name,data_value,predicted_value,footnote',where:"year='"+y+"' and month='"+m+"' and indicator='"+hbQ(ind)+"'",limit:'60'});
   const us=r.find(x=>x.state==='US');const s=r.filter(x=>x.data_value!=null&&x.state!=='US').sort((x,z)=>Number(z.data_value)-Number(x.data_value));
   return {source:'CDC NCHS Provisional Drug Overdose Death Counts, 12 months ending '+m+' '+y+(us?' (United States '+us.data_value+')':''),rows:s.map((x,i)=>({rank:i+1,state:x.state_name,stateCode:x.state,drug:ind,deaths:hbNum(x.data_value),predictedDeaths:hbNum(x.predicted_value),note:x.footnote||null}))};}),
 hbTool('overdose_history','Monthly 12-month-ending overdose deaths for the US or one state.',{state:opt(str('State two-letter code (default US).',2)),drug:opt(oneOf(Object.keys(DRUGS),'Drug (default all overdoses).'))},
  async(a,{http})=>{const st=(a.state||'US').toUpperCase();const ind=DRUGS[a.drug||'all'];
   const r=await q(http,'xkb8-kh2a',{select:'year,month,data_value,predicted_value',where:"state='"+hbQ(st)+"' and indicator='"+hbQ(ind)+"'",limit:'1000'});
   const s=r.map(x=>({month:x.year+'-'+String(MONTHS.indexOf(x.month)+1).padStart(2,'0'),deaths:hbNum(x.data_value),predictedDeaths:hbNum(x.predicted_value)})).sort((x,z)=>x.month.localeCompare(z.month));
   return {source:'CDC NCHS Provisional Drug Overdose Death Counts, '+st+', '+ind,rows:s};}),
 hbTool('life_expectancy','States ranked by life expectancy at birth (2018-2021), or US life expectancy by year since 1900.',{year:opt(int('Year 2018-2021 for states (default 2021).',2018,2021)),sex:opt(oneOf(['Total','Male','Female'],'Sex (default Total).')),national:opt(A.bool('US history 1900-2018 instead of states.'))},
  async(a,{http})=>{const sex=a.sex||'Total';
   if(a.national){const r=await q(http,'w9j2-ggv5',{select:'year,race,sex,average_life_expectancy,mortality',where:"race='All Races' and sex='"+(sex==='Total'?'Both Sexes':sex)+"'",order:'year',limit:'200'});
    return {source:'CDC NCHS Death rates and life expectancy at birth',rows:r.map(x=>({year:Number(x.year),lifeExpectancy:hbNum(x.average_life_expectancy),ageAdjustedDeathRate:hbNum(x.mortality)}))};}
   const y=a.year||2021;const r=await q(http,LE[y],{where:"sex='"+sex+"'",limit:'60'});
   const s=r.map(x=>({state:x.state||x.area,le:hbNum(x.leb??x.le),se:hbNum(x.se)})).filter(x=>x.state&&x.le!=null);const us=s.find(x=>x.state==='United States');
   const st=s.filter(x=>x.state!=='United States').sort((x,z)=>(z.le||0)-(x.le||0));
   return {source:'CDC NCHS U.S. State Life Tables '+y+(us?' (United States '+us.le+')':''),rows:st.map((x,i)=>({rank:i+1,state:x.state,sex,lifeExpectancy:x.le,standardError:x.se}))};}),
]};
})();

export const btsBorder:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://data.bts.gov/resource/';const ID='keg4-3bc2';
const q=(http:any,o:Record<string,string>)=>hbSoql(http,B,ID,o);
const MEAS:Record<string,string>={vehiclePassengers:'Personal Vehicle Passengers',vehicles:'Personal Vehicles',pedestrians:'Pedestrians',trucks:'Trucks',buses:'Buses',busPassengers:'Bus Passengers',trains:'Trains',trainPassengers:'Train Passengers',truckContainersLoaded:'Truck Containers Loaded',railContainersLoaded:'Rail Containers Loaded'};
const span=async(http:any,year?:number)=>{if(year)return {w:"date between '"+year+"-01-01' and '"+year+"-12-31'",label:String(year)};
 const l=String((await q(http,{select:'max(date) as d'}))[0].d).slice(0,10);const d=new Date(l);d.setUTCMonth(d.getUTCMonth()-11);return {w:"date between '"+d.toISOString().slice(0,10)+"' and '"+l+"'",label:'12 months to '+l.slice(0,7)};};
const border=(b?:string)=>b==='canada'?"border='US-Canada Border'":b==='mexico'?"border='US-Mexico Border'":null;
return {id:'bts_border',name:'BTS Border Crossing Entry Data',description:'Inbound crossings into the US at every land port of entry on the Canadian and Mexican borders, by month since 1996: personal vehicles and their passengers, pedestrians, trucks, buses, trains and containers (from US Customs and Border Protection, published by the Bureau of Transportation Statistics).',tools:[
 hbTool('ports','Land ports of entry ranked by inbound crossings.',{measure:opt(oneOf(Object.keys(MEAS),'What is counted (default vehiclePassengers).')),border:opt(oneOf(['canada','mexico'],'Only one border.')),state:opt(str('Only this state (full name, e.g. Texas).',40)),year:opt(int('Calendar year (default latest 12 months).',1996,2100)),count:opt(int('How many (default 50, up to 200).',1,200))},
  async(a,{http})=>{const s=await span(http,a.year);const m=MEAS[a.measure||'vehiclePassengers'];const w=[s.w,"measure='"+m+"'"];const b=border(a.border);if(b)w.push(b);if(a.state)w.push("state='"+hbQ(a.state)+"'");
   const r=await q(http,{select:'port_name,port_code,state,border,sum(value) as v,avg(latitude) as lat,avg(longitude) as lon',where:w.join(' and '),group:'port_name,port_code,state,border',order:'v DESC',limit:String(a.count||50)});
   return {source:'BTS Border Crossing Entry Data, '+m+', '+s.label,rows:r.map((x,i)=>({rank:i+1,port:x.port_name,portCode:x.port_code,state:x.state,border:x.border,crossings:hbNum(x.v),lat:x.lat?Math.round(Number(x.lat)*1e4)/1e4:null,lon:x.lon?Math.round(Number(x.lon)*1e4)/1e4:null}))};}),
 hbTool('totals','Inbound crossings by measure and border.',{year:opt(int('Calendar year (default latest 12 months).',1996,2100))},
  async(a,{http})=>{const s=await span(http,a.year);const r=await q(http,{select:'border,measure,sum(value) as v',where:s.w,group:'border,measure',order:'v DESC',limit:'100'});
   return {source:'BTS Border Crossing Entry Data, '+s.label,rows:r.map(x=>({border:x.border,measure:x.measure,crossings:hbNum(x.v)}))};}),
 hbTool('history','Inbound crossings per year (or month) for the whole border, one border, state or port.',{measure:opt(oneOf(Object.keys(MEAS),'What is counted (default vehiclePassengers).')),border:opt(oneOf(['canada','mexico'],'Only one border.')),port:opt(str('Port name or code.',60)),monthly:opt(A.bool('Monthly (last 10 years) instead of yearly.'))},
  async(a,{http})=>{const m=MEAS[a.measure||'vehiclePassengers'];const w=["measure='"+m+"'"];const b=border(a.border);if(b)w.push(b);
   if(a.port){const p=hbQ(a.port.trim());w.push(/^\d+$/.test(p)?"port_code='"+p+"'":"upper(port_name)='"+p.toUpperCase()+"'");}
   if(a.monthly){const y=new Date().getUTCFullYear()-10;w.push("date>='"+y+"-01-01'");const r=await q(http,{select:'date,sum(value) as v',where:w.join(' and '),group:'date',order:'date',limit:'200'});
    return {source:'BTS Border Crossing Entry Data, '+m,rows:r.map(x=>({month:String(x.date).slice(0,7),crossings:hbNum(x.v)}))};}
   const r=await q(http,{select:'date_extract_y(date) as y,sum(value) as v,count(distinct date) as n',where:w.join(' and '),group:'y',order:'y',limit:'100'});
   return {source:'BTS Border Crossing Entry Data, '+m,rows:r.map(x=>({year:Number(x.y),crossings:hbNum(x.v),monthsReported:hbNum(x.n)}))};}),
]};
})();
