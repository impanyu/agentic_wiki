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
export const cdcBrfss:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const ID='dttw-5yxu';
const q=(http:any,o:Record<string,string>)=>hbSoql(http,'https://data.cdc.gov/resource/',ID,o);
const IND:Record<string,[string,string,string]>={
 obesity:['_BMI5CAT','Obese (BMI 30.0 - 99.8)','Adults with obesity (BMI 30 or more)'],smoking:['_RFSMOK3','Yes','Current cigarette smokers'],vaping:['_CURECI3','Current E-cigarette user','Current e-cigarette users'],
 diabetes:['DIABETE4','Yes','Ever told they have diabetes'],depression:['ADDEPEV3','Yes','Ever told they have a depressive disorder'],heartDisease:['_MICHD','Reported having MI or CHD','Ever had a heart attack or coronary heart disease'],
 stroke:['CVDSTRK3','Yes','Ever had a stroke'],asthma:['_CASTHM1','Yes','Currently have asthma'],copd:['CHCCOPD3','Yes','Ever told they have COPD'],arthritis:['_DRDXAR2','Yes','Ever told they have arthritis'],
 kidneyDisease:['CHCKDNY2','Yes','Ever told they have kidney disease'],skinCancer:['CHCSCNC1','Yes','Ever told they had skin cancer'],anyDrinking:['DRNKANY6','Yes','Had alcohol in the past 30 days'],bingeDrinking:['_RFBING6','Yes','Binge drinkers'],
 heavyDrinking:['_RFDRHV9','Meet criteria for heavy drinking','Heavy drinkers'],noExercise:['_TOTINDA','No','No leisure-time physical activity in the past month'],uninsured:['_HLTHPL2','Do not have some form of health insurance','No health insurance'],
 fairPoorHealth:['_RFHLTH','Fair or Poor Health','Fair or poor general health'],mentalDistress:['_MENT14D','14+ days when mental health not good','14 or more days of poor mental health in the past month'],
 physicalDistress:['_PHYS14D','14+ days when physical health not good','14 or more days of poor physical health in the past month'],costBarrier:['MEDCOST1','Yes','Could not see a doctor because of cost'],
 noPersonalDoctor:['PERSDOC3','No','No personal doctor'],checkupLastYear:['CHECKUP1','Within the past year','Routine checkup in the past year'],fluShot65:['_FLSHOT7','Yes','Adults 65+ with a flu shot in the past year'],
 allTeethLost65:['_ALTETH3','Yes','Adults 65+ with all natural teeth lost'],walkingDifficulty:['DIFFWALK','Yes','Serious difficulty walking or climbing stairs'],hivTested:['HIVTST7','Yes','Ever tested for HIV'],veterans:['VETERAN3','Yes','Veterans']};
const pick=(a:any)=>{if(a.questionId)return {qid:a.questionId,resp:a.response||'Yes',label:a.questionId+' = '+(a.response||'Yes')};const k=a.indicator||'obesity';const p=IND[k];if(!p)throw Error('Unknown indicator '+k);return {qid:p[0],resp:p[1],label:p[2]};};
const latestYear=async(http:any,qid:string)=>Number((await q(http,{select:'max(year) as y',where:"questionid='"+hbQ(qid)+"'"}))[0].y);
return {id:'cdc_brfss',name:'CDC Behavioral Risk Factor Surveillance System (BRFSS) state prevalence',description:'CDC\'s BRFSS, the largest continuous health survey in the world (about 400,000 US adults a year by telephone): state-level share of adults with obesity, diabetes, depression and heart disease, who smoke, vape, binge drink, exercise, lack insurance or skip care for cost, and more, yearly since 2011, overall and by age, sex, race, income and education.',tools:[
 hbTool('indicators','Ready-made indicators, and every survey question with its answers for a year.',{year:opt(int('Year (default latest).',2011,2100)),all:opt(A.bool('List every question id and answer instead of the ready-made indicators.'))},
  async(a,{http})=>{if(!a.all)return {source:'CDC BRFSS ready-made indicators',rows:Object.entries(IND).map(([k,v])=>({indicator:k,means:v[2],questionId:v[0],response:v[1]}))};
   const y=a.year||await latestYear(http,'_RFSMOK3');const r=await q(http,{select:'topic,questionid,question,response',where:"year='"+y+"' and locationabbr='US' and break_out='Overall'",group:'topic,questionid,question,response',order:'questionid,response',limit:'2000'});
   return {source:'CDC BRFSS questions '+y,rows:r.map(x=>({topic:x.topic,questionId:x.questionid,question:x.question,response:x.response}))};}),
 hbTool('states','States ranked by the share of adults with an indicator (crude prevalence).',{indicator:opt(oneOf(Object.keys(IND),'Indicator (default obesity).')),questionId:opt(str('Instead of an indicator: a question id from indicators all:true.',20)),response:opt(str('Answer to count with questionId (default Yes).',120)),year:opt(int('Year (default latest).',2011,2100)),breakOut:opt(str('Only one group, e.g. 65+, Female, College graduate, Hispanic (default Overall).',80)),order:opt(oneOf(['highest','lowest'],'Highest first (default) or lowest first.'))},
  async(a,{http})=>{const p=pick(a);const y=a.year||await latestYear(http,p.qid);const bo=a.breakOut||'Overall';
   const r=await q(http,{select:'locationabbr,locationdesc,data_value,confidence_limit_low,confidence_limit_high,sample_size',where:"year='"+y+"' and questionid='"+hbQ(p.qid)+"' and response='"+hbQ(p.resp)+"' and break_out='"+hbQ(bo)+"'",limit:'100'});
   const us=r.find(x=>x.locationabbr==='US'),med=r.find(x=>x.locationabbr==='UW');const s=r.filter(x=>!['US','UW'].includes(x.locationabbr)&&x.data_value!=null).sort((x,z)=>a.order==='lowest'?Number(x.data_value)-Number(z.data_value):Number(z.data_value)-Number(x.data_value));
   return {source:'CDC BRFSS '+y+', '+p.label+(bo!=='Overall'?' ('+bo+')':'')+(us?'; US '+us.data_value+'%':'')+(med?', state median '+med.data_value+'%':''),rows:s.map((x,i)=>({rank:i+1,state:x.locationdesc,stateCode:x.locationabbr,percent:hbNum(x.data_value),low95:hbNum(x.confidence_limit_low),high95:hbNum(x.confidence_limit_high),sampleSize:hbNum(x.sample_size)}))};}),
 hbTool('history','Yearly share of adults with an indicator, for the US (median of states) or one state.',{indicator:opt(oneOf(Object.keys(IND),'Indicator (default obesity).')),questionId:opt(str('Question id.',20)),response:opt(str('Answer (default Yes).',120)),state:opt(str('Two-letter state code (default all-states median).',2))},
  async(a,{http})=>{const p=pick(a);const st=(a.state||'UW').toUpperCase();
   const r=await q(http,{select:'year,data_value,sample_size',where:"locationabbr='"+hbQ(st)+"' and questionid='"+hbQ(p.qid)+"' and response='"+hbQ(p.resp)+"' and break_out='Overall'",order:'year',limit:'100'});
   return {source:'CDC BRFSS, '+p.label+', '+(st==='UW'?'median of states and DC':st),rows:r.map(x=>({year:Number(x.year),percent:hbNum(x.data_value),sampleSize:hbNum(x.sample_size)}))};}),
]};
})();

export const btsData:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://data.bts.gov/resource/';
const q=(http:any,id:string,o:Record<string,string>)=>hbSoql(http,B,id,o);
const PORT='5rpz-kgm9',TAX='e5cn-ri8q',BIKE='g3h6-334u';
const PM:Record<string,[string,string]>={containers:['CONTAINER','TOTAL'],containerImports:['CONTAINER','IMPORTS'],containerExports:['CONTAINER','EXPORTS'],emptyContainers:['CONTAINER','EMPTY'],tons:['TOTAL TONNAGE','TOTAL'],foreignTons:['TOTAL TONNAGE','FOREIGN'],domesticTons:['TOTAL TONNAGE','DOMESTIC'],importTons:['TOTAL TONNAGE','IMPORTS'],exportTons:['TOTAL TONNAGE','EXPORTS'],dryBulkTons:['DRY BULK','TOTAL'],containerShipCalls:['VESSEL CALLS','Container'],dryBulkShipCalls:['VESSEL CALLS','Dry Bulk']};
const maxY=async(http:any,id:string,col:string,where?:string)=>Number((await q(http,id,{select:'max('+col+') as y',...(where?{where}:{})}))[0].y);
return {id:'bts_data',name:'BTS transportation statistics (ports, motor fuel taxes, bikeshare trips)',description:'Bureau of Transportation Statistics datasets: US water ports ranked by container TEUs, tonnage and vessel calls with each port\'s top commodities (Port Performance Freight Statistics, 2016 onward); state and federal gasoline and diesel tax rates (2015 onward); daily trips on the largest docked bikeshare systems (2019 onward).',tools:[
 hbTool('ports','US water ports ranked by containers, tonnage or vessel calls for a year.',{measure:opt(oneOf(Object.keys(PM),'What is ranked (default containers, in TEUs).')),year:opt(int('Year (default latest).',2016,2100)),region:opt(str('Only this coast or region text (e.g. Gulf, Pacific, Great Lakes).',40)),count:opt(int('How many (default 50).',1,300))},
  async(a,{http})=>{const [ct,tt]=PM[a.measure||'containers'];const base="cargo_type='"+ct+"' and trade_type='"+tt+"'";const y=a.year||await maxY(http,PORT,'reporting_year',base+' and volume IS NOT NULL');const w=[base,"reporting_year='"+y+"'",'volume IS NOT NULL'];if(a.region)w.push("upper(region) like '%"+hbQ(a.region.toUpperCase())+"%'");
   const r=await q(http,PORT,{select:'port_name,port_id,state,region,units,volume,percent_change',where:w.join(' and '),order:'volume DESC',limit:String(a.count||50)});
   return {source:'BTS Port Performance Freight Statistics '+y+', '+ct.toLowerCase()+' '+tt.toLowerCase(),rows:r.map((x,i)=>({rank:i+1,port:x.port_name,portId:x.port_id,state:x.state,region:x.region,value:hbNum(x.volume),units:x.units,changePercent:x.percent_change!=null?Math.round(Number(x.percent_change)*10)/10:null}))};}),
 hbTool('port_commodities','One port\'s top commodities by tonnage.',{port:str('Port name text (e.g. Houston, Long Beach).',80),year:opt(int('Year (default latest).',2020,2100)),food:opt(A.bool('Food and farm commodities only.'))},
  async(a,{http})=>{const ct=a.food?'TOP 5 FOOD/FARM COMMODITIES':'TOP 5 COMMODITIES';const pw="upper(port_name) like '%"+hbQ(a.port.toUpperCase())+"%'";const y=a.year||await maxY(http,PORT,'reporting_year',"cargo_type='"+ct+"' and "+pw);
   const r=await q(http,PORT,{select:'port_name,trade_type,volume',where:"cargo_type='"+ct+"' and trade_type!='TOTAL' and reporting_year='"+y+"' and "+pw,order:'volume DESC',limit:'50'});
   return {source:'BTS Port Performance Freight Statistics '+y+', '+ct.toLowerCase(),rows:r.map((x,i)=>({rank:i+1,port:x.port_name,commodity:x.trade_type,shortTons:hbNum(x.volume)}))};}),
 hbTool('fuel_taxes','States ranked by motor fuel tax rate (cents per gallon) for a year.',{fuel:opt(oneOf(['gasoline','diesel'],'Fuel (default gasoline).')),year:opt(int('Year (default latest).',2015,2100))},
  async(a,{http})=>{const f=a.fuel==='diesel'?'Diesel':'Gasoline';const y=a.year||await maxY(http,TAX,'year');
   const r=await q(http,TAX,{select:'state,abbrev,rate,note,effective_date',where:"fuel_type='"+f+"' and year='"+y+"'",order:'rate DESC',limit:'100'});
   const fed=r.find(x=>x.abbrev==='US');const s=r.filter(x=>x.abbrev!=='US');
   return {source:'BTS / FHWA state motor fuel tax rates '+y+', '+f.toLowerCase()+(fed?' (federal '+fed.rate+' cents)':''),rows:s.map((x,i)=>({rank:i+1,state:x.state,stateCode:x.abbrev,centsPerGallon:hbNum(x.rate),effective:x.effective_date?String(x.effective_date).slice(0,10):null,note:x.note||null}))};}),
 hbTool('bikeshare','Large docked bikeshare systems ranked by trips in a year, or one system\'s monthly trips.',{year:opt(int('Year (default latest full year).',2019,2100)),system:opt(str('System or city text for a monthly series (e.g. Citi Bike, Chicago).',60))},
  async(a,{http})=>{if(a.system){const t=a.system.toUpperCase().replace(/\s+/g,'');const sy=(await q(http,BIKE,{select:'sysname',group:'sysname',limit:'100'})).map(x=>x.sysname).find((n:string)=>n.toUpperCase().replace(/\s+/g,'').includes(t));if(!sy)throw Error('No system matches '+a.system);
    const r=await q(http,BIKE,{select:'date_trunc_ym(yr_mo_d) as m,sum(num_trip) as t,sum(sum_min) as mins',where:"sysname='"+hbQ(sy)+"'",group:'m',order:'m',limit:'500'});
    return {source:'BTS Docked Bikeshare Ridership, '+sy,rows:r.map(x=>({month:String(x.m).slice(0,7),trips:hbNum(x.t),averageMinutes:Number(x.t)>0?Math.round(10*Number(x.mins)/Number(x.t))/10:null}))};}
   const l=String((await q(http,BIKE,{select:'max(yr_mo_d) as d'}))[0].d);const y=a.year||Number(l.slice(0,4))-(l.slice(5,10)==='12-31'?0:1);
   const r=await q(http,BIKE,{select:'sysname,sum(num_trip) as t,sum(sum_min) as mins',where:"year='"+y+".0'",group:'sysname',order:'t DESC',limit:'50'});
   return {source:'BTS Docked Bikeshare Ridership '+y,rows:r.filter(x=>Number(x.t)>0).map((x,i)=>({rank:i+1,system:x.sysname,trips:hbNum(x.t),averageMinutes:Number(x.t)>0?Math.round(10*Number(x.mins)/Number(x.t))/10:null}))};}),
]};
})();
