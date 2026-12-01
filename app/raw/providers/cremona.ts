import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Cremona's elliptic curve database, studied 2026-12-01: github.com/JohnCremona/ecdata (Artistic-2.0), files of
// whitespace-separated fields per conductor block of 10,000 (allbsd.00000-09999 …; docs/file-format.txt). allbsd: ID AI R
// T CP OM L1 REG SHA. The LMFDB web API serves the same data but challenges automated clients, so the publisher's files
// are read here (each block once a week).
export const cremona:ProviderDef=(()=>{
const {int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const RAW='https://raw.githubusercontent.com/JohnCremona/ecdata/master/allbsd/allbsd.';
const block=(k:number)=>{const lo=k*10000,hi=lo+9999;const p=(n:number)=>String(n).padStart(lo>=100000?6:5,'0');return p(lo)+'-'+p(hi);};
return {id:'cremona',name:'Cremona elliptic curve database',description:'All elliptic curves over Q of conductor up to 500,000 (3 M+ curves): Cremona label, Weierstrass coefficients, rank, torsion order, Tamagawa product, real period, special L-value, regulator, analytic order of Sha.',tools:[
 tool('curves','Curves in a conductor range, filtered by rank and torsion; in conductor order.',
  {conductorMin:opt(int('Conductor at least (default 1).',1,499999)),conductorMax:opt(int('Conductor at most (default conductorMin + 9,999).',1,499999)),
   rank:opt(int('Rank.',0,30)),torsion:opt(int('Torsion order.',1,16)),minSha:opt(int('Analytic Sha at least.',1,1000000)),count:opt(int('How many (default 1,000, up to 300,000).',1,300000))},
  async a=>{
   const d=await import('@/app/raw/dump');const lo=a.conductorMin||1,hi=a.conductorMax||lo+9999;const want=a.count||1000;const rows:Record<string,unknown>[]=[];
   for(let k=Math.floor(lo/10000);k<=Math.floor(hi/10000)&&rows.length<want;k++){
    const path=await d.dumpFile(RAW+block(k),{maxAgeHours:7*24});
    const {readFileSync}=await import('node:fs');
    for(const line of readFileSync(path,'utf8').split('\n')){
     const f=line.trim().split(/\s+/);if(f.length<11)continue;const N=Number(f[0]);if(N<lo||N>hi)continue;
     const r=Number(f[4]),t=Number(f[5]),sha=Number(f[11]??f[10]);
     if(a.rank!=null&&r!==a.rank)continue;if(a.torsion!=null&&t!==a.torsion)continue;if(a.minSha!=null&&!(sha>=a.minSha))continue;
     rows.push({label:f[0]+f[1]+f[2],conductor:N,isogenyClass:f[0]+f[1],ainvs:f[3],rank:r,torsion:t,tamagawaProduct:Number(f[6]),realPeriod:Number(f[7]),lValue:Number(f[8]),regulator:Number(f[9]),sha:Math.round(sha*1e6)/1e6});
     if(rows.length>=want)break;
    }
   }
   return {title:'Cremona elliptic curves '+lo+'–'+hi,source:'Cremona ecdata allbsd (github.com/JohnCremona/ecdata)',rows};
  }),
]};
})();
