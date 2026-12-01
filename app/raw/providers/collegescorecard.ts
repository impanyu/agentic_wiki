import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// College Scorecard (US Department of Education), studied 2026-12-01: api.data.gov/ed/collegescorecard/v1/schools.
// Filters and sort run at the source; fields are dotted names (school.*, latest.*, location.*); 100 a page.
// A free api.data.gov key (COLLEGE_SCORECARD_API_KEY or DATA_GOV_API_KEY) allows 1,000 calls an hour; without one the
// shared DEMO_KEY allows about 10 an hour per address.
export const collegescorecard:ProviderDef=(()=>{
const {str,int,oneOf,list,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const DEFAULT=['id','school.name','school.city','school.state','school.ownership','school.school_url','school.degrees_awarded.predominant','school.carnegie_basic','location.lat','location.lon',
 'latest.student.size','latest.admissions.admission_rate.overall','latest.admissions.sat_scores.average.overall','latest.cost.tuition.in_state','latest.cost.tuition.out_of_state',
 'latest.cost.avg_net_price.overall','latest.completion.rate_suppressed.overall','latest.earnings.10_yrs_after_entry.median','latest.aid.median_debt.completers.overall','latest.school.endowment.end'];
return {id:'collegescorecard',name:'College Scorecard',description:'Every US college and university receiving federal aid (~6,300): size, admission rate, SAT, tuition, net price, completion, earnings 10 years after entry, debt, endowment; filtered and sorted at the source.',tools:[
 tool('schools','US institutions filtered and sorted at the source. Ownership 1 public, 2 private non-profit, 3 private for-profit; predominant degree 1 certificate, 2 associate, 3 bachelor, 4 graduate.',
  {state:opt(str('Two-letter state, e.g. "NE".',2,/^[A-Za-z]{2}$/)),name:opt(str('Name contains (e.g. "Nebraska").',120)),ownership:opt(oneOf(['1','2','3'],'Ownership.')),
   predominantDegree:opt(oneOf(['1','2','3','4'],'Predominant degree awarded.')),ids:opt(list('UNITIDs.',100,10)),
   fields:opt(list('Dotted field names (default a standard set; see the data dictionary).',60,120)),
   sort:opt(str('Field to sort by, with :desc or :asc, e.g. "latest.student.size:desc".',120,/^[a-z0-9_.]+(:(asc|desc))?$/)),count:opt(int('How many (default 100, up to 7,000).',1,7000))},
  async(a,{http,env})=>{
   const key=env('COLLEGE_SCORECARD_API_KEY')||env('DATA_GOV_API_KEY')||'DEMO_KEY';
   const p=new URLSearchParams({api_key:key,per_page:'100',fields:(a.fields||DEFAULT).join(',')});
   if(a.state)p.set('school.state',a.state.toUpperCase());if(a.name)p.set('school.name',a.name);if(a.ownership)p.set('school.ownership',a.ownership);
   if(a.predominantDegree)p.set('school.degrees_awarded.predominant',a.predominantDegree);if(a.ids)p.set('id',a.ids.join(','));if(a.sort)p.set('sort',a.sort);
   const want=a.count||100,rows:Record<string,unknown>[]=[];
   for(let page=0;rows.length<want;page++){p.set('page',String(page));
    const r=await http.json('https://api.data.gov/ed/collegescorecard/v1/schools?'+p,{cacheMs:12*3600_000}) as {metadata:{total:number};results:Record<string,unknown>[]};
    rows.push(...(r.results||[]));if(!r.results?.length||rows.length>=r.metadata.total)break;}
   return {title:'College Scorecard schools',source:'College Scorecard API (US Department of Education)',rows:rows.slice(0,want)};
  }),
]};
})();
