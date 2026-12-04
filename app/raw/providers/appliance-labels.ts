import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Appliance energy-label registries (model-level efficiency). Specs: app/raw/sources/appliance-labels.ts.
// (US ENERGY STAR: energystar; California solar equipment: cec_solar.)

const hkTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// Hong Kong Mandatory Energy Efficiency Labelling Scheme (studied 2026-12-03): EMSD publishes one CSV per product type,
// www.emsd.gov.hk/energylabel/files/meels_{rac,ref,wm,tv,dh,stewh,ic,led,cfl,gc,giwh}.csv (UTF-8 with BOM, 50-900 KB,
// about 9,800 listed models in all; listed on DATA.GOV.HK as "Product Models under MEELS"). Columns: information provider
// and brand (English, Traditional and Simplified Chinese), reference number, year, model, energy efficiency grade 1 (best)
// to 5, annual energy consumption and the type's measured values (CSPF, energy consumption index, Esp, EEI, efficacy,
// thermal efficiency…), place of manufacture, still supplied (Yes/No/No Information), last updated. Chinese columns are
// dropped. Each file is kept a day.
export const hkEnergyLabel:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://www.emsd.gov.hk/energylabel/files/meels_';
// code → name, efficiency column and whether higher is better, size column.
const T:Record<string,{name:string;eff:string;effName:string;higher:boolean;size?:string;sizeName?:string}>={
 rac:{name:'Room air conditioners',eff:'Cooling Seasonal Performance Factor (CSPF)',effName:'CSPF',higher:true,size:'Rated Cooling Capacity (kW)',sizeName:'cooling capacity kW'},
 ref:{name:'Refrigerators and freezers',eff:'Energy Consumption Index (%)',effName:'energy consumption index %',higher:false,size:'Rated Total Storage Volume (litre)',sizeName:'total volume litres'},
 wm:{name:'Washing machines',eff:'Specific Energy Consumption (Esp) (kWh/kg/cycle)',effName:'kWh per kg per cycle',higher:false,size:'Rated Washing Capacity (kg)',sizeName:'capacity kg'},
 tv:{name:'Televisions',eff:'Energy Efficiency Index',effName:'energy efficiency index',higher:false,size:'Diagonal Screen Size (cm)',sizeName:'screen cm'},
 dh:{name:'Dehumidifiers',eff:'Energy Factor (litre/kWh)',effName:'litres per kWh',higher:true,size:'Rated Dehumidifying Capacity (litre/day)',sizeName:'litres per day'},
 stewh:{name:'Storage electric water heaters',eff:'Energy Consumption Index (%)',effName:'energy consumption index %',higher:false,size:'Rated Water Storage Capacity (litre)',sizeName:'storage litres'},
 ic:{name:'Induction cookers',eff:'Thermal Efficiency (%)',effName:'thermal efficiency %',higher:true,size:'Total Rated Power (W)',sizeName:'rated power W'},
 led:{name:'LED lamps',eff:'Luminous Efficacy (Lumen/W)',effName:'lumens per watt',higher:true,size:'Rated Luminous Flux (initial) (lm)',sizeName:'lumens'},
 cfl:{name:'Compact fluorescent lamps',eff:'Luminous Efficacy (Lumen/W)',effName:'lumens per watt',higher:true,size:'Rated Luminous Flux (lm)',sizeName:'lumens'},
 gc:{name:'Gas cookers',eff:'Thermal Efficiency (%)',effName:'thermal efficiency %',higher:true},
 giwh:{name:'Gas instantaneous water heaters',eff:'Thermal Efficiency (%) at 100% Load Condition',effName:'thermal efficiency % (full load)',higher:true,size:'Rated Heat Input (kW)',sizeName:'heat input kW'},
};
type R={type:string;provider:string;ref:string;year:number|null;brand:string;model:string;grade:number|null;annualKwh:number|null;eff:number|null;size:number|null;madeIn:string|null;supplied:string;updated:string|null;specs:Record<string,string|number>};
const memo=new Map<string,{at:number;rows:R[]}>();
const camel=(s:string)=>s.replace(/\(([^)]*)\)/g,' $1').replace(/%/g,' pct').replace(/[^A-Za-z0-9]+/g,' ').trim().split(' ').map((w,i)=>i?w[0].toUpperCase()+w.slice(1):w.toLowerCase()).join('');
const SKIP=/Chinese|^Information Provider|^Reference Number|^Year$|^Brand English|^Model$|^Energy Efficiency Grade|^Annual Energy Consumption|^Place of Manufacture|^Product being Supplied|^Supply Information Last Updated/;
const num=(v:any)=>{const t=String(v??'').trim();if(!t)return null;const x=Number(t);return Number.isFinite(x)?x:null;};
const load=async(http:any,type:string):Promise<R[]>=>{const hit=memo.get(type);if(hit&&Date.now()-hit.at<12*3600_000)return hit.rows;const {csvRows}=await import('@/app/raw/formats');const t=T[type];
 const x:string=await http.text(B+type+'.csv',{cacheMs:24*3600_000,timeoutMs:60_000});const rows:R[]=[];
 for(const r of csvRows(x.replace(/^﻿/,''))){const brand=String(r['Brand English']||'').trim();const model=String(r.Model||'').trim();if(!brand&&!model)continue;
  const gk=Object.keys(r).find(k=>/^Energy Efficiency Grade/.test(k)&&!/Heating/.test(k));const ak=Object.keys(r).find(k=>/^Annual (Standby Loss )?Energy Consumption/.test(k)&&!/Heating/.test(k));
  const specs:Record<string,string|number>={};for(const [k,v] of Object.entries(r)){if(SKIP.test(k)||String(v).trim()==='')continue;const n=num(v);specs[camel(k)]=n??String(v).trim();}
  rows.push({type,provider:String(r['Information Provider English']||'').trim(),ref:String(r['Reference Number']||'').trim(),year:num(r.Year),brand,model,grade:gk?num(r[gk]):null,annualKwh:ak?num(r[ak]):null,eff:num(r[t.eff]),size:t.size?num(r[t.size]):null,madeIn:String(r['Place of Manufacture English']||'').trim()||null,supplied:String(r['Product being Supplied by Information Provider']||'').trim()||'No Information',updated:String(r['Supply Information Last Updated Date']||'').trim()||null,specs});}
 if(rows.length<100)throw Error('EMSD '+type+' list parsed to only '+rows.length+' models.');memo.set(type,{at:Date.now(),rows});return rows;};
const TYPES=Object.keys(T);
const type=oneOf(TYPES,'Product type: rac air conditioners, ref refrigerators, wm washing machines, tv televisions, dh dehumidifiers, stewh storage water heaters, ic induction cookers, led LED lamps, cfl compact fluorescent lamps, gc gas cookers, giwh gas water heaters.');
const filt=(r:R[],a:any)=>{if(a.brand){const t=a.brand.toLowerCase();r=r.filter(x=>x.brand.toLowerCase()===t);}if(a.grade)r=r.filter(x=>x.grade===a.grade);if(a.onSale)r=r.filter(x=>x.supplied==='Yes');if(a.minSize!=null)r=r.filter(x=>x.size!=null&&x.size>=a.minSize);if(a.maxSize!=null)r=r.filter(x=>x.size!=null&&x.size<=a.maxSize);if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>(x.brand+' '+x.model).toLowerCase().includes(t));}return r;};
const common={brand:opt(str('Brand (English, exact, case-insensitive), e.g. "Samsung".',60)),grade:opt(int('Only this grade (1 = most efficient … 5).',1,5)),onSale:opt(A.bool('Only models the supplier says are still supplied.')),minSize:opt(A.num('Minimum size in the type\'s size unit (cooling kW, litres, kg, screen cm, lumens…).',0,100000)),maxSize:opt(A.num('Maximum size in the same unit.',0,100000))};
return {id:'hk_energy_label',name:'Hong Kong energy label registry (EMSD)',description:'Every appliance model listed under Hong Kong\'s Mandatory Energy Efficiency Labelling Scheme (about 9,800 models): air conditioners, refrigerators, washing machines, televisions, dehumidifiers, water heaters, induction and gas cookers, LED and CFL lamps, with brand, model, energy grade 1-5, annual kWh and the measured efficiency (CSPF, energy consumption index, kWh/kg, lumens per watt, thermal efficiency).',tools:[
 hkTool('models','Models of one product type ranked by measured efficiency (best first), filtered by brand, grade, size or still on sale.',{type,...common,query:opt(str('Words in brand or model.',60)),sort:opt(oneOf(['efficiency','annualKwh','grade','size','newest'],'Order (default efficiency: best measured value first; annualKwh lowest first; size largest first).')),count:opt(int('How many (default 50).',1,3000))},
  async(a,{http})=>{const t=T[a.type];let r=filt(await load(http,a.type),a);const s=a.sort||'efficiency';
   const key=(x:R)=>s==='efficiency'?x.eff:s==='annualKwh'?x.annualKwh:s==='grade'?x.grade:s==='size'?x.size:x.year;const up=s==='efficiency'?!t.higher:s==='annualKwh'||s==='grade';
   r=r.filter(x=>key(x)!=null).sort((p,q)=>up?key(p)!-key(q)!:key(q)!-key(p)!);
   return {source:'Electrical and Mechanical Services Department, Hong Kong (MEELS), '+t.name,efficiencyMeasure:t.effName+(t.higher?' (higher is better)':' (lower is better)'),total:r.length,rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,brand:x.brand,model:x.model,grade:x.grade,efficiency:x.eff,annualKwh:x.annualKwh,size:x.size,year:x.year,onSale:x.supplied,madeIn:x.madeIn,supplier:x.provider,reference:x.ref,lastUpdated:x.updated,...x.specs}))};}),
 hkTool('brands','Brands of one product type ranked by number of listed models, with grade-1 share, average grade and best measured efficiency.',{type,onSale:opt(A.bool('Only models still supplied.')),grade:opt(int('Only this grade.',1,5)),count:opt(int('How many (default 50).',1,500))},
  async(a,{http})=>{const t=T[a.type];const r=filt(await load(http,a.type),a);const m=new Map<string,R[]>();for(const x of r){const k=x.brand.toLowerCase();const l=m.get(k)||[];l.push(x);m.set(k,l);}
   const out=[...m.values()].map(l=>{const g=l.map(x=>x.grade).filter((v):v is number=>v!=null);const e=l.map(x=>x.eff).filter((v):v is number=>v!=null);const best=e.length?(t.higher?Math.max(...e):Math.min(...e)):null;
    return {brand:l[0].brand,models:l.length,grade1:l.filter(x=>x.grade===1).length,grade1Share:Math.round(l.filter(x=>x.grade===1).length/l.length*1000)/10,avgGrade:g.length?Math.round(g.reduce((p,q)=>p+q,0)/g.length*100)/100:null,bestEfficiency:best,onSale:l.filter(x=>x.supplied==='Yes').length};}).sort((p,q)=>q.models-p.models);
   return {source:'Electrical and Mechanical Services Department, Hong Kong (MEELS), '+t.name,efficiencyMeasure:t.effName+(t.higher?' (higher is better)':' (lower is better)'),total:r.length,rows:out.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 hkTool('types','The product types with their number of listed models, grade split and how many are still supplied.',{},
  async(a,{http})=>{const out=[];for(const k of TYPES){const r=await load(http,k);const g=(n:number)=>r.filter(x=>x.grade===n).length;out.push({type:k,name:T[k].name,models:r.length,grade1:g(1),grade2:g(2),grade3:g(3),grade4:g(4),grade5:g(5),onSale:r.filter(x=>x.supplied==='Yes').length,brands:new Set(r.map(x=>x.brand.toLowerCase())).size,efficiencyMeasure:T[k].effName});}
   return {source:'Electrical and Mechanical Services Department, Hong Kong (MEELS)',rows:out};}),
]};
})();
