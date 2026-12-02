import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Minerals, oil and wind power, studied 2026-12-02 (open files and APIs; live calls): USGS Mineral Commodity Summaries
// data release (ScienceBase), JODI-Oil World Database, the US Wind Turbine Database. Helpers are scoped inside each.

export const usgsMinerals:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
// The yearly data release lives on ScienceBase: find the newest "Commodity Salient … World Statistics" item and its CSV.
const load=async(http:any)=>{let url='';
 for(const y of [new Date().getUTCFullYear()+1,new Date().getUTCFullYear(),new Date().getUTCFullYear()-1]){
  const s=await http.json('https://www.sciencebase.gov/catalog/items?'+new URLSearchParams({q:'Mineral Commodity Summaries '+y+' Data Release Commodity Salient World Statistics',format:'json',max:'10'}),{cacheMs:7*24*3600_000}) as any;
  const item=(s.items||[]).find((x:any)=>/^Mineral Commodity Summaries \d{4} Data Release - Commodity Salient/.test(x.title)&&x.title.includes(String(y)));if(!item)continue;
  const it=await http.json('https://www.sciencebase.gov/catalog/item/'+item.id+'?format=json',{cacheMs:7*24*3600_000}) as any;
  url=(it.files||[]).find((f:any)=>/\.csv$/i.test(f.name))?.url||'';if(url)break;}
 if(!url)throw Error('No Mineral Commodity Summaries data release found on ScienceBase.');
 const r=await http.raw(url,{cacheMs:30*24*3600_000,timeoutMs:120_000});const text=new TextDecoder('windows-1252').decode(r.bytes);
 const f=await import('@/app/raw/formats');return f.csvRows(text);};
const num=(v:string)=>{const n=Number(String(v).replace(/,/g,''));return v&&Number.isFinite(n)?n:null;};
const STAT:Record<string,RegExp>={mine_production:/^Mine production/i,reserves:/^Reserves/i,refinery_production:/refinery production|smelter production|^Production$/i,capacity:/capacity/i};
return {id:'usgs_minerals',name:'USGS Mineral Commodity Summaries',description:'The US Geological Survey\'s yearly world statistics for ~90 mineral commodities (lithium, copper, rare earths, gold, cobalt, cement…): mine and refinery production and reserves by country, and US salient statistics.',tools:[
 tool('ranking','Countries ranked by mine production, refinery production, capacity or reserves of a commodity.',{commodity:str('Commodity as USGS names it (e.g. "Lithium", "Copper", "Rare earths", "Gold").',60),statistic:oneOf(Object.keys(STAT),'Statistic.'),year:opt(int('Year (default the latest in the release).',1990,2100))},
  async(a,{http})=>{const rows=(await load(http)).filter(r=>r.Commodity.toLowerCase()===a.commodity.toLowerCase()&&/^World/.test(r.Section)&&STAT[a.statistic].test(r.Statistics_detail||r.Statistics));
   if(!rows.length)throw Error('No '+a.statistic+' rows for "'+a.commodity+'" (see the commodities tool).');
   const y=String(a.year||Math.max(...rows.map(r=>Number(r.Year)).filter(Number.isFinite)));const out=rows.filter(r=>r.Year===y&&!/^World total|^Other countries/i.test(r.Country));
   const world=rows.find(r=>r.Year===y&&/^World total/i.test(r.Country));
   out.sort((p,q)=>(num(q.Value)??-1)-(num(p.Value)??-1));
   return {source:'USGS Mineral Commodity Summaries',worldTotal:world?num(world.Value):null,rows:out.map((r,i)=>({rank:i+1,country:r.Country,commodity:r.Commodity,statistic:r.Statistics_detail,year:Number(r.Year),value:num(r.Value),valueAsPublished:r.Value,unit:r.Unit,sharePct:world&&num(world.Value)&&num(r.Value)!=null?Math.round(num(r.Value)!/num(world.Value)!*1000)/10:null,notes:r.Notes||null}))};}),
 tool('commodities','The commodities in the release with what each covers.',{},
  async(_a,{http})=>{const n=new Map<string,{critical:string;stats:Set<string>}>();for(const r of await load(http)){if(!/^World/.test(r.Section))continue;const e=n.get(r.Commodity)||{critical:r['Is critical mineral 2025'],stats:new Set()};e.stats.add(r.Statistics_detail);n.set(r.Commodity,e);}
   return {rows:[...n].map(([commodity,e])=>({commodity,criticalMineral:e.critical,statistics:[...e.stats].join('; ')})).sort((p,q)=>p.commodity.localeCompare(q.commodity))};}),
]};
})();

export const jodiOil:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const FLOWS:Record<string,string>={production:'INDPROD',exports:'TOTEXPSB',imports:'TOTIMPSB',refinery_intake:'REFINOBS',closing_stocks:'CLOSTLV',direct_use:'DIRECUSE'};
const PRODUCTS:Record<string,string>={crude:'CRUDEOIL',ngl:'NGL',other:'OTHERCRUDE',total:'TOTCRUDE'};
const yearRows=async(year:number)=>{const d=await import('@/app/raw/dump');const path=await d.dumpFile('https://www.jodidata.org/_resources/files/downloads/oil-data/annual-csv/primary/'+year+'.csv',{maxAgeHours:7*24,maxMB:200,key:'jodi-oil-primary-'+year+'.csv'});
 const out:any[]=[];for await(const r of d.records(path))if(r.UNIT_MEASURE==='KBD')out.push({REF_AREA:r.REF_AREA,TIME_PERIOD:r.TIME_PERIOD,ENERGY_PRODUCT:r.ENERGY_PRODUCT,FLOW_BREAKDOWN:r.FLOW_BREAKDOWN,UNIT_MEASURE:r.UNIT_MEASURE,OBS_VALUE:r.OBS_VALUE??'',ASSESSMENT_CODE:r.ASSESSMENT_CODE});return out;};
return {id:'jodi_oil',name:'JODI-Oil World Database',description:'The Joint Organisations Data Initiative (IEF with APEC, Eurostat, IEA, OPEC, OLADE, UNSD…): monthly crude oil and NGL production, exports, imports, refinery intake and stocks reported by 100+ countries since 2002.',tools:[
 tool('ranking','Countries ranked by a crude-oil flow for a month or a year\'s average (thousand barrels a day).',{flow:oneOf(Object.keys(FLOWS),'Flow.'),product:opt(oneOf(Object.keys(PRODUCTS),'crude (default), ngl, other, total.')),year:int('Year.',2002,2100),month:opt(int('Month 1–12 (default: average of the months reported).',1,12))},
  async a=>{const rowsOf=await yearRows(a.year);const prod=PRODUCTS[a.product||'crude'],flow=FLOWS[a.flow];const m=a.month?a.year+'-'+String(a.month).padStart(2,'0'):null;
   const by=new Map<string,{sum:number;n:number;q:number}>();
   for(const r of rowsOf){if(r.ENERGY_PRODUCT!==prod||r.FLOW_BREAKDOWN!==flow||r.UNIT_MEASURE!=='KBD')continue;if(m&&r.TIME_PERIOD!==m)continue;const v=Number(r.OBS_VALUE);if(r.OBS_VALUE===''||!Number.isFinite(v))continue;
    const e=by.get(r.REF_AREA)||{sum:0,n:0,q:0};e.sum+=v;e.n++;e.q=Math.max(e.q,Number(r.ASSESSMENT_CODE)||0);by.set(r.REF_AREA,e);}
   const rows=[...by].map(([c,e])=>({country:c,kbd:Math.round(e.sum/e.n*10)/10,monthsReported:e.n,worstAssessment:e.q})).sort((p,q)=>q.kbd-p.kbd);
   return {source:'JODI-Oil World Database '+(m||a.year+' (monthly average)'),rows:rows.map((r,i)=>({rank:i+1,...r,flow:a.flow,product:a.product||'crude',unit:'thousand barrels per day'}))};}),
 tool('series','One country\'s monthly crude-oil flow (thousand barrels a day) over a year.',{country:str('ISO2 code (e.g. "SA", "US").',2,/^[A-Z]{2}$/),flow:oneOf(Object.keys(FLOWS),'Flow.'),year:int('Year.',2002,2100)},
  async a=>{const rowsOf=await yearRows(a.year);return {source:'JODI-Oil',rows:rowsOf.filter(r=>r.REF_AREA===a.country&&r.ENERGY_PRODUCT==='CRUDEOIL'&&r.FLOW_BREAKDOWN===FLOWS[a.flow]&&r.UNIT_MEASURE==='KBD').map(r=>({country:r.REF_AREA,month:r.TIME_PERIOD,kbd:r.OBS_VALUE===''||isNaN(Number(r.OBS_VALUE))?null:Number(r.OBS_VALUE),assessment:Number(r.ASSESSMENT_CODE)||null}))};}),
]};
})();

export const uswtdb:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://energy.usgs.gov/api/uswtdb/v1/turbines';
const all=async(http:any,state?:string)=>{const out:any[]=[];for(let off=0;off<200000;off+=20000){const p=new URLSearchParams({select:'p_name,p_year,p_tnum,p_cap,t_state,t_county,t_manu,t_model,t_cap,t_hh,t_rd,t_ttlh,t_offshore,eia_id',limit:'20000',offset:String(off)});if(state)p.set('t_state','eq.'+state);
 const r=await http.json(API+'?'+p,{cacheMs:30*24*3600_000,timeoutMs:120_000}) as any[];out.push(...r);if(r.length<20000)break;}return out;};
return {id:'uswtdb',name:'US Wind Turbine Database',description:'USGS, LBNL and the American Clean Power Association\'s database of every utility-scale wind turbine in the US (~78,000): project, capacity, manufacturer, model, hub height, rotor diameter, location and year.',tools:[
 tool('projects','Wind projects ranked by capacity (or turbines, or newest), optionally in a state.',{by:opt(oneOf(['capacity','turbines','newest'],'Order (default capacity).')),state:opt(str('State (two letters).',2,/^[A-Z]{2}$/)),count:opt(int('How many (default 100, up to 3000).',1,3000))},
  async(a,{http})=>{const m=new Map<string,any>();for(const t of await all(http,a.state)){const k=t.p_name+'|'+t.t_state;let e=m.get(k);
    if(!e){e={project:t.p_name,state:t.t_state,county:t.t_county,year:t.p_year,capacityMw:t.p_cap,turbines:0,manufacturers:new Set<string>(),models:new Set<string>(),offshore:!!t.t_offshore,eiaId:t.eia_id};m.set(k,e);}
    e.turbines++;if(t.t_manu)e.manufacturers.add(t.t_manu);if(t.t_model)e.models.add(t.t_model);}
   const rows=[...m.values()].map(e=>({...e,manufacturers:[...e.manufacturers].join(', '),models:[...e.models].join(', ')}));
   rows.sort((p,q)=>a.by==='turbines'?q.turbines-p.turbines:a.by==='newest'?(q.year||0)-(p.year||0):(q.capacityMw||0)-(p.capacityMw||0));
   return {source:'US Wind Turbine Database (USGS/LBNL/ACP)',rows:rows.slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}))};}),
 tool('counts','Turbines and capacity counted by state, manufacturer, model or year.',{by:oneOf(['state','manufacturer','model','year'],'Count by.'),state:opt(str('Only this state.',2,/^[A-Z]{2}$/))},
  async(a,{http})=>{const col:Record<string,string>={state:'t_state',manufacturer:'t_manu',model:'t_model',year:'p_year'};const m=new Map<string,{n:number;kw:number}>();
   for(const t of await all(http,a.state)){const k=String(t[col[a.by]]??'unknown');const e=m.get(k)||{n:0,kw:0};e.n++;e.kw+=Number(t.t_cap)||0;m.set(k,e);}
   const rows=[...m].map(([k,e])=>({[a.by]:k,turbines:e.n,capacityMw:Math.round(e.kw/100)/10})) as any[];rows.sort((p,q)=>a.by==='year'?Number(q.year)-Number(p.year):q.capacityMw-p.capacityMw);
   return {source:'US Wind Turbine Database',rows};}),
]};
})();

export const euEts:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
// The EU Union Registry publishes one workbook per compliance year, linked from its report page with a dated name.
const load=async()=>{const d=await import('@/app/raw/dump');
 const html=await fetch('https://union-registry-data.ec.europa.eu/report/welcome',{headers:{'User-Agent':'Mozilla/5.0 (compatible; rankwiki-bot/1.0; +https://rankwiki.aisoup.net)'},signal:AbortSignal.timeout(60_000)}).then(r=>r.ok?r.text():'').catch(()=>'');
 const href=[...html.matchAll(/href="([^"]*filename=verified_emissions_(\d{4})_en\.xlsx)"/g)].sort((p,q)=>Number(q[2])-Number(p[2]))[0]?.[1];
 const url=href?(href.startsWith('http')?href:'https://climate.ec.europa.eu'+href):'https://climate.ec.europa.eu/document/download/53018483-62b3-499e-9ab9-b4a831cc44f4_en?filename=verified_emissions_2025_en.xlsx';
 const path=await d.dumpFile(url.replace(/&amp;/g,'&'),{maxAgeHours:30*24,maxMB:40,key:'eu-ets-verified-emissions.xlsx'});
 const acts=new Map((await d.xlsxSheetRows(path,/^activity codes$/,/^code$/)).map(r=>[Number(r.code),String(r['new descriptions aligned']||r.description)]));
 const rows=await d.xlsxSheetRows(path,/^data$/,/^REGISTRY_CODE$/);return {rows,acts};};
const num=(v:unknown)=>typeof v==='number'?v:null;
return {id:'eu_ets',name:'EU Emissions Trading System (verified emissions)',description:'The EU Union Registry\'s verified CO₂-equivalent emissions and free allocation of every installation, aircraft operator and ship operator in the EU ETS (EU, Iceland, Liechtenstein, Norway, Northern Ireland) since 2008.',tools:[
 tool('installations','Installations or operators ranked by verified emissions for a year, optionally one country, activity or name.',{year:int('Year.',2008,2100),country:opt(str('Registry country code (e.g. "DE", "PL"; "EU" for aviation administered by the Commission).',2,/^[A-Z]{2}$/)),activity:opt(str('Activity words (e.g. "Combustion", "cement", "Aircraft", "Maritime").',60)),name:opt(str('Name contains.',80)),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async a=>{const {rows,acts}=await load();const col='VERIFIED_EMISSIONS_'+a.year;if(!(col in (rows[0]||{})))throw Error('No verified emissions for '+a.year+'.');
   // Aircraft and ship operators carry a number in the installation name: the operator account names them.
   const out=rows.map(r=>({installation:/AIRCRAFT|MARITIME/.test(String(r.ACCOUNT_TYPE))?r.IDENTIFIER_IN_REG:r.INSTALLATION_NAME,operatorAccount:r.IDENTIFIER_IN_REG,country:r.REGISTRY_CODE,installationId:r.INSTALLATION_IDENTIFIER,activity:acts.get(Number(r.MAIN_ACTIVITY_TYPE_CODE))||String(r.MAIN_ACTIVITY_TYPE_CODE),accountType:r.ACCOUNT_TYPE,year:a.year,verifiedEmissionsTco2e:num(r[col]),freeAllocation:num(r['ALLOCATION_'+a.year]??r['ALLOCATION'+a.year]),closed:r.ACCOUNT_CLOSURE||null}))
    .filter(r=>r.verifiedEmissionsTco2e!=null&&(!a.country||r.country===a.country)&&(!a.activity||r.activity.toLowerCase().includes(a.activity.toLowerCase()))&&(!a.name||String(r.installation).toLowerCase().includes(a.name.toLowerCase())||String(r.operatorAccount).toLowerCase().includes(a.name.toLowerCase())))
    .sort((p,q)=>q.verifiedEmissionsTco2e!-p.verifiedEmissionsTco2e!);
   return {source:'EU Union Registry verified emissions',rows:out.slice(0,a.count||100).map((r,i)=>({rank:i+1,...r}))};}),
 tool('totals','Verified emissions summed by country or activity for a year.',{by:oneOf(['country','activity'],'Group by.'),year:int('Year.',2008,2100)},
  async a=>{const {rows,acts}=await load();const col='VERIFIED_EMISSIONS_'+a.year;const m=new Map<string,{t:number;n:number}>();
   for(const r of rows){const v=num(r[col]);if(v==null)continue;const k=a.by==='country'?String(r.REGISTRY_CODE):acts.get(Number(r.MAIN_ACTIVITY_TYPE_CODE))||String(r.MAIN_ACTIVITY_TYPE_CODE);const e=m.get(k)||{t:0,n:0};e.t+=v;e.n++;m.set(k,e);}
   return {source:'EU Union Registry verified emissions '+a.year,rows:[...m].map(([k,e])=>({[a.by]:k,year:a.year,verifiedEmissionsTco2e:e.t,installations:e.n})).sort((p:any,q:any)=>q.verifiedEmissionsTco2e-p.verifiedEmissionsTco2e)};}),
]};
})();
