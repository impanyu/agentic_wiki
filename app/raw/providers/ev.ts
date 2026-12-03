import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-02 (live calls): Washington State Department of Licensing "Electric Vehicle Population Data"
// (data.wa.gov Socrata f6w7-q2d2), one row per registered battery-electric or plug-in hybrid vehicle; grouped on the server.

const evTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const waEv:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://data.wa.gov/resource/f6w7-q2d2.json';
const soql=(http:any,o:Record<string,string>)=>http.json(B+'?'+Object.entries(o).map(([k,v])=>'$'+k+'='+encodeURIComponent(v)).join('&'),{cacheMs:12*3600_000,timeoutMs:90_000}) as Promise<any[]>;
const BY:Record<string,string>={make:'make',model:'make,model',county:'county',city:'city',modelYear:'model_year',type:'ev_type',utility:'electric_utility',district:'legislative_district'};
const esc=(s:string)=>s.toUpperCase().replace(/'/g,"''");
const where=(a:any)=>{const w=["state='WA'"];if(a.type)w.push("ev_type like '"+(a.type==='bev'?'Battery%':'Plug-in%')+"'");if(a.make)w.push("upper(make)='"+esc(a.make)+"'");if(a.county)w.push("upper(county)='"+esc(a.county)+"'");if(a.since)w.push("model_year>='"+a.since+"'");return w.join(' and ');};
const title=(s:any)=>s==null?null:String(s).toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());
return {id:'wa_ev',name:'Washington State electric vehicle registrations',description:'Every battery-electric and plug-in hybrid vehicle currently registered in Washington State (about 280,000), from the Department of Licensing: make, model, model year, county, city and electric utility.',tools:[
 evTool('ranking','Registered electric vehicles counted and ranked by make, model, county, city, model year, type or utility.',{by:oneOf(Object.keys(BY),'Group by.'),type:opt(oneOf(['bev','phev'],'Battery-electric or plug-in hybrid only.')),make:opt(str('Only this make (e.g. Tesla).',40)),county:opt(str('Only this county.',40)),since:opt(int('Only model years from this one.',1990,2100)),count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async(a,{http})=>{const g=BY[a.by]!;const [tot]=await soql(http,{select:'count(*) as n',where:where(a)});const total=Number(tot?.n||0);
   const r=await soql(http,{select:g+',count(*) as n',where:where(a),group:g,order:a.by==='modelYear'?'model_year DESC':'n DESC',limit:String(a.count||100)});
   return {source:'Washington State Department of Licensing, EV population data',total,rows:r.map((x,i)=>({rank:i+1,...(a.by==='model'?{make:title(x.make),model:title(x.model)}:{[a.by]:a.by==='type'||a.by==='modelYear'||a.by==='district'?x[g]:title(x[g])}),vehicles:Number(x.n),share:total?Math.round(Number(x.n)/total*1000)/10:null}))};}),
]};
})();
