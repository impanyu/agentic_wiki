import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/benchmarks.ts.

export const blenderBenchmarkSpec:SourceSpec={
 id:'blender_benchmark',name:'Blender Open Data benchmark',publisher:'Blender Foundation',firstHand:true,homepage:'https://opendata.blender.org',docs:'https://opendata.blender.org/about/',
 terms:{licence:'CC0 (benchmark data)',use:'Free to use; the site\'s content signal allows reference use and forbids AI training on its pages.',attribution:'Blender Open Data'},access:{auth:'none',notes:'opendata.blender.org/benchmarks/query/?compute_type=&group_by=device_name&blender_version=&response_type=datatables; cached a day. /snapshots/ is disallowed by robots.txt.'},
 updates:'Continuously as users submit runs.',coverage:'CPUs and GPUs (OptiX, CUDA, HIP, Metal, oneAPI backends) benchmarked with Blender 3.0 onward.',
 operations:{
  gpus:{means:'GPUs by median score.',params:{version:{type:'string',means:'Blender version.'},backend:{type:'string',means:'Backend.',values:['OPTIX','CUDA','HIP','METAL','ONEAPI']},minRuns:{type:'integer',means:'Minimum runs.'},query:{type:'string',means:'Device text.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'device',means:'Device',type:'string'},{name:'backend',means:'GPU backend',type:'string'},{name:'medianScore',means:'Median samples per minute',type:'number'},{name:'runs',means:'Runs behind the median',type:'number'},{name:'blenderVersion',means:'Blender version',type:'string'}]},
   examples:[{args:{},finds:'RTX PRO 6000 Blackwell and RTX 5090 (OptiX) about 19,000 to 20,000.'}],pitfalls:['Scores are only comparable within one Blender version.','A device appears once per backend; OptiX beats CUDA on the same NVIDIA card.','Few runs means a noisy median.']},
  cpus:{means:'CPUs by median score.',params:{version:{type:'string',means:'Blender version.'},minRuns:{type:'integer',means:'Minimum runs.'},query:{type:'string',means:'Device text.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'device',means:'CPU',type:'string'},{name:'medianScore',means:'Median samples per minute',type:'number'},{name:'runs',means:'Runs',type:'number'},{name:'blenderVersion',means:'Version',type:'string'}]},
   examples:[{args:{},finds:'Threadripper PRO and Apple M5 Ultra lead.'}],pitfalls:['Laptop chips vary with power limits.']},
  versions:{means:'Runs per version.',params:{},returns:{shape:'records',fields:[{name:'version',means:'Version',type:'string'},{name:'runs',means:'Runs',type:'number'},{name:'medianScoreAllDevices',means:'Median of all runs',type:'number'}]},examples:[{args:{},finds:'5.2.0 about 13,000 runs.'}],pitfalls:[]},
 },
 check:{operation:'gpus',args:{count:50},expect:{minRows:30,fields:['device','medianScore']}},
};
