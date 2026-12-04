import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Hardware benchmarks. Specs: app/raw/sources/benchmarks.ts.

const bmTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// Blender Open Data (studied 2026-12-03): opendata.blender.org/benchmarks/query/?...&response_type=datatables, the
// median Blender Benchmark score (samples per minute over three scenes) per device from users' submitted runs. Data CC0;
// robots.txt allows the query pages (content signal use=reference, ai-train=no; /snapshots/ is off limits).
export const blenderBenchmark:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://opendata.blender.org/benchmarks/query/?';
const GPU=['OPTIX','CUDA','HIP','METAL','ONEAPI'];
const q=(http:any,p:[string,string][])=>http.json(B+new URLSearchParams([...p,['response_type','datatables']]),{cacheMs:24*3600_000,timeoutMs:60_000});
const vnum=(v:string)=>v.split('.').map(n=>Number(n)||0).reduce((s,n)=>s*1000+n,0);
const versions=async(http:any)=>{const r=await q(http,[['group_by','blender_version']]);return (r.rows||[]).map((x:any[])=>({version:String(x[0]),median:x[1],runs:x[2]})).sort((a:any,b:any)=>vnum(b.version)-vnum(a.version));};
const pick=async(http:any,v?:string)=>{if(v)return v;const vs=await versions(http);return (vs.find((x:any)=>x.runs>=300)||vs[0]).version;};
return {id:'blender_benchmark',name:'Blender Open Data benchmark',description:'Blender Open Data: median Blender Benchmark rendering scores (samples per minute) of CPUs and GPUs from users\' submitted runs, per Blender version and GPU backend (OptiX, CUDA, HIP, Metal, oneAPI), with the number of runs behind each median.',tools:[
 bmTool('gpus','GPUs ranked by median score for a Blender version.',{version:opt(str('Blender version (default the newest with at least 300 runs).',10)),backend:opt(oneOf(GPU,'Only one GPU backend.')),minRuns:opt(int('Leave out devices with fewer runs (default 3).',1,1000)),query:opt(str('Text in the device name (e.g. RTX, Radeon, M4).',40)),count:opt(int('How many (default 50).',1,500))},
  async(a,{http})=>{const v=await pick(http,a.version);const r=await q(http,[...(a.backend?[a.backend]:GPU).map(c=>['compute_type',c] as [string,string]),['group_by','device_name'],['group_by','compute_type'],['blender_version',v]]);
   let rows=(r.rows||[]).map((x:any[])=>({device:x[0],backend:x[1],medianScore:Math.round(10*x[2])/10,runs:x[3]})).filter((x:any)=>x.runs>=(a.minRuns??3));if(a.query){const t=a.query.toLowerCase();rows=rows.filter((x:any)=>x.device.toLowerCase().includes(t));}
   rows.sort((x:any,z:any)=>z.medianScore-x.medianScore);return {source:'Blender Open Data, Blender '+v+' GPU benchmark medians',rows:rows.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...x,blenderVersion:v}))};}),
 bmTool('cpus','CPUs ranked by median score for a Blender version.',{version:opt(str('Blender version (default the newest with at least 300 runs).',10)),minRuns:opt(int('Leave out devices with fewer runs (default 3).',1,1000)),query:opt(str('Text in the device name (e.g. Ryzen, Xeon, Apple M4).',40)),count:opt(int('How many (default 50).',1,500))},
  async(a,{http})=>{const v=await pick(http,a.version);const r=await q(http,[['compute_type','CPU'],['group_by','device_name'],['blender_version',v]]);
   let rows=(r.rows||[]).map((x:any[])=>({device:x[0],medianScore:Math.round(10*x[1])/10,runs:x[2]})).filter((x:any)=>x.runs>=(a.minRuns??3));if(a.query){const t=a.query.toLowerCase();rows=rows.filter((x:any)=>x.device.toLowerCase().includes(t));}
   rows.sort((x:any,z:any)=>z.medianScore-x.medianScore);return {source:'Blender Open Data, Blender '+v+' CPU benchmark medians',rows:rows.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...x,blenderVersion:v}))};}),
 bmTool('versions','Blender versions with the number of benchmark runs.',{},
  async(a,{http})=>({source:'Blender Open Data, runs per Blender version',rows:(await versions(http)).map((x:any)=>({version:x.version,runs:x.runs,medianScoreAllDevices:Math.round(10*x.median)/10}))})),
]};
})();
