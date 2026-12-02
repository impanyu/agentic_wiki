import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Official statistics over SDMX 2.1 REST, studied 2026-12-01 (live calls to each agency): one protocol, many first-hand
// publishers. dataflows lists what an agency publishes; structure gives a dataflow's dimensions in key order with their
// codes; data takes a key (codes per dimension joined by ".", several codes by "+", empty = all) and returns SDMX-CSV.
// Structure messages can exceed the 8 MB response limit, so they are read as bulk files (cached a week).
export const sdmx:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
// struct: the path of structure queries (Bundesbank serves them under /metadata); dataId: the data path takes the bare
// flow id instead of the full ref.
const AG:Record<string,{base:string;flows:string;accept:string;sep?:string;name:string;struct?:string;dataId?:boolean}>={
 OECD:{base:'https://sdmx.oecd.org/public/rest',flows:'/dataflow/all',accept:'application/vnd.sdmx.data+csv;version=1.0.0',name:'OECD (38 member countries and partners)'},
 ESTAT:{base:'https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1',flows:'/dataflow/ESTAT/all/latest',accept:'application/vnd.sdmx.data+csv;version=1.0.0',name:'Eurostat (EU, EFTA and candidate countries, regions)'},
 IMF:{base:'https://api.imf.org/external/sdmx/2.1',flows:'/dataflow/all',accept:'application/vnd.sdmx.data+csv;version=1.0.0',name:'International Monetary Fund (WEO, IFS, BOP…)'},
 ILO:{base:'https://sdmx.ilo.org/rest',flows:'/dataflow/ILO',accept:'application/vnd.sdmx.data+csv;version=1.0.0',name:'International Labour Organization (ILOSTAT)'},
 UNICEF:{base:'https://sdmx.data.unicef.org/ws/public/sdmxapi/rest',flows:'/dataflow/UNICEF',accept:'application/vnd.sdmx.data+csv;version=1.0.0',name:'UNICEF (child mortality, nutrition, education)'},
 ECB:{base:'https://data-api.ecb.europa.eu/service',flows:'/dataflow/ECB',accept:'text/csv',name:'European Central Bank'},
 BIS:{base:'https://stats.bis.org/api/v1',flows:'/dataflow/BIS',accept:'application/vnd.sdmx.data+csv;version=1.0.0',name:'Bank for International Settlements'},
 ABS:{base:'https://data.api.abs.gov.au/rest',flows:'/dataflow/ABS',accept:'application/vnd.sdmx.data+csv;version=1.0.0',name:'Australian Bureau of Statistics'},
 FAO:{base:'https://nsi-release-ro-statsuite.fao.org/rest',flows:'/dataflow/FAO',accept:'application/vnd.sdmx.data+csv;version=1.0.0',name:'Food and Agriculture Organization (the SDG indicators FAO is custodian of: hunger, food loss, fish stocks, forests, land, water)'},
 SPC:{base:'https://stats-sdmx-disseminate.pacificdata.org/rest',flows:'/dataflow/SPC',accept:'application/vnd.sdmx.data+csv;version=1.0.0',name:'Pacific Community (22 Pacific island countries and territories)'},
 BBK:{base:'https://api.statistiken.bundesbank.de/rest',flows:'/metadata/dataflow/BBK',struct:'/metadata/dataflow',dataId:true,accept:'application/vnd.sdmx.data+csv;version=1.0.0',name:'Deutsche Bundesbank (German banking, money, exchange rates, external sector)'},
 NB:{base:'https://data.norges-bank.no/api',flows:'/dataflow/NB',accept:'application/vnd.sdmx.data+csv;version=1.0.0',dataId:true,name:'Norges Bank (exchange rates, interest rates, Norway)'},
 ISTAT:{base:'https://esploradati.istat.it/SDMXWS/rest',flows:'/dataflow/IT1',accept:'application/vnd.sdmx.data+csv;version=1.0.0',name:'Istat, Italian National Institute of Statistics'},
};
const AGENCIES=Object.keys(AG);
const H=(ag:string)=>({Accept:AG[ag].accept,'Accept-Language':'en'});
const xmlOf=async(url:string)=>{const d=await import('@/app/raw/dump');const {readFileSync}=await import('node:fs');return readFileSync(await d.dumpFile(url,{maxAgeHours:7*24,maxMB:200,headers:{Accept:'application/vnd.sdmx.structure+xml;version=2.1'}}),'utf8');};
return {id:'sdmx',name:'Official statistics (SDMX)',description:'Statistics published by international organisations and national offices over the SDMX standard: '+AGENCIES.map(a=>a+' — '+AG[a].name).join('; ')+'. Thousands of dataflows: GDP, prices, labour, population, trade, health, education, finance.',tools:[
 tool('dataflows','The dataflows (datasets) an agency publishes, found by words in their name.',{agency:oneOf(AGENCIES,'Agency.'),query:opt(str('Words in the name, e.g. "unemployment rate".',120))},
  async a=>{
   const f=await import('@/app/raw/formats');const flows=f.sdmxFlows(await xmlOf(AG[a.agency].base+AG[a.agency].flows));
   const w=(a.query||'').toLowerCase().split(/\s+/).filter(Boolean);
   return {rows:flows.filter(x=>w.every((t:string)=>(x.name+' '+x.id).toLowerCase().includes(t))).slice(0,80).map(x=>({ref:x.ref,id:x.id,name:x.name}))};
  }),
 tool('structure','A dataflow\'s dimensions in key order, each with its codes (id and name): build the data key from them.',{agency:oneOf(AGENCIES,'Agency.'),flow:str('Dataflow ref from dataflows ("AGENCY,ID,VERSION").',160,/^[A-Za-z0-9_.@,$-]+$/),
   dimension:opt(str('Only this dimension, with all its codes.',60)),codeQuery:opt(str('Only codes whose name contains this.',80))},
  async a=>{
   const f=await import('@/app/raw/formats');const [agency,id,version]=a.flow.split(',');
   if(!id)throw Error('flow must be the ref from dataflows: "AGENCY,ID,VERSION".');
   const G=AG[a.agency];let xml:string;
   // Bundesbank: the dataflow names its data structure, which is asked for with its codelists.
   if(G.struct){const flowXml=await xmlOf(G.base+G.struct+'/'+agency+'/'+id);const dsd=(flowXml.match(/<Ref [^>]*class="DataStructure"[^>]*>/)?.[0]||'').match(/\bid="([^"]+)"/)?.[1];
    if(!dsd)throw Error('No data structure named by '+a.flow);xml=flowXml+await xmlOf(G.base+'/metadata/datastructure/'+agency+'/'+dsd+'?references=children');}
   else xml=await xmlOf(G.base+'/dataflow/'+agency+'/'+id+'/'+(version||'latest')+'?references=descendants&detail=referencepartial');
   const s=f.sdmxStructure(xml,a.dimension?100000:300);
   const q=(a.codeQuery||'').toLowerCase();
   const dims=s.dimensions.filter(d=>!a.dimension||d.id===a.dimension).map(d=>({...d,codes:q?d.codes.filter(c=>(c.name+' '+c.id).toLowerCase().includes(q)):d.codes}));
   return {name:s.name,keyOrder:s.dimensions.map(d=>d.id).join('.'),dimensions:dims};
  }),
 tool('data','Values of a dataflow for a key (one position per dimension in keyOrder; codes joined by "+"; empty position = all), e.g. OECD unemployment: flow "OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M,1.0", key ".UNE_LF_M...Y._T.Y_GE15..M".',
  {agency:oneOf(AGENCIES,'Agency.'),flow:str('Dataflow ref.',160,/^[A-Za-z0-9_.@,$-]+$/),key:str('Data key ("all" for every series — only for small flows).',600,/^[A-Za-z0-9_.+@*-]*$/),
   startPeriod:opt(str('From period (2020, 2024-Q1, 2024-06).',10,/^\d{4}(-[QMSW]?\d{1,2})?$/)),endPeriod:opt(str('To period.',10,/^\d{4}(-[QMSW]?\d{1,2})?$/)),
   lastN:opt(int('Only the last N observations of each series.',1,500))},
  async(a,{http})=>{
   const p=new URLSearchParams();if(a.startPeriod)p.set('startPeriod',a.startPeriod);if(a.endPeriod)p.set('endPeriod',a.endPeriod);if(a.lastN)p.set('lastNObservations',String(a.lastN));
   if(!http.text)throw Error('text transport unavailable');
   const text=await http.text(AG[a.agency].base+'/data/'+(AG[a.agency].dataId?a.flow.split(',')[1]||a.flow:a.flow)+'/'+(a.key||'all')+(p.size?'?'+p:''),{headers:H(a.agency),cacheMs:12*3600_000,timeoutMs:90_000});
   const f=await import('@/app/raw/formats');const sep=(text.split('\n')[0].match(/;/g)||[]).length>(text.split('\n')[0].match(/,/g)||[]).length?';':',';
   const rows=f.csvRows(text,sep).map(r=>{const o:Record<string,unknown>={};for(const [h,v] of Object.entries(r)){const k=h.split(':')[0].trim();if(v!=='')o[k]=k==='OBS_VALUE'?f.numOrText(v):v;}return o;});
   return {title:a.agency+' '+a.flow,source:AG[a.agency].name+' SDMX '+a.flow,rows};
  }),
]};
})();
