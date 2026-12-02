import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Internet networks, software packages and preprints, studied 2026-12-02 (open APIs; live calls): CAIDA AS Rank,
// ecosyste.ms packages, arXiv. Helpers are scoped inside each source.

export const caidaAsrank:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://api.asrank.caida.org/v2/graphql';
const gql=async(query:string)=>{const d=await import('@/app/raw/dump');const r=await d.postJson(API,{query}) as any;if(r.errors)throw Error('CAIDA AS Rank: '+r.errors[0]?.message);return r.data;};
return {id:'caida_asrank',name:'CAIDA AS Rank',description:'CAIDA\'s ranking of the internet\'s 120,000+ autonomous systems (networks) and their organisations by customer cone — how many networks, prefixes and addresses each reaches through its customers — from BGP routing data.',tools:[
 tool('networks','Autonomous systems (networks) or organisations ranked by customer cone, optionally of one country or with a name.',{of:opt(oneOf(['asns','organizations'],'Networks (default) or the organisations that run them.')),country:opt(str('Only this country (ISO2), filtered within the fetched top list.',2,/^[A-Z]{2}$/)),name:opt(str('Name contains.',60)),count:opt(int('How many (default 100, up to 5000).',1,5000))},
  async a=>{const want=a.count||100;const rows:any[]=[];const of=a.of||'asns';const scan=a.country?20000:want;
   for(let off=0;rows.length<want&&off<scan;off+=1000){const name=a.name?',name:'+JSON.stringify(a.name):'';
    const q=of==='asns'?`{ asns(first:1000, offset:${off}, sort:"rank"${name}) { edges { node { rank asn asnName source country { iso name } organization { orgName } cone { numberAsns numberPrefixes numberAddresses } asnDegree { total customer peer provider } } } } }`
     :`{ organizations(first:1000, offset:${off}, sort:"rank"${name}) { edges { node { rank orgId orgName country { iso name } cone { numberAsns numberPrefixes numberAddresses } } } } }`;
    const edges=(await gql(q))[of]?.edges||[];
    for(const {node:n} of edges){if(a.country&&n.country?.iso!==a.country)continue;
     rows.push(of==='asns'?{rank:n.rank,asn:Number(n.asn),name:n.asnName,organization:n.organization?.orgName||null,country:n.country?.iso||null,registry:n.source,coneAsns:n.cone?.numberAsns,conePrefixes:n.cone?.numberPrefixes,coneAddresses:n.cone?.numberAddresses,customers:n.asnDegree?.customer,peers:n.asnDegree?.peer,providers:n.asnDegree?.provider}
      :{rank:n.rank,organization:n.orgName,orgId:n.orgId,country:n.country?.iso||null,coneAsns:n.cone?.numberAsns,conePrefixes:n.cone?.numberPrefixes,coneAddresses:n.cone?.numberAddresses});}
    if(edges.length<1000)break;}
   return {source:'CAIDA AS Rank',rows:rows.slice(0,want)};}),
 tool('network','One autonomous system by number.',{asn:int('AS number.',1,4294967295)},
  async a=>{const n=(await gql(`{ asn(asn:"${a.asn}") { rank asn asnName source country { iso name } organization { orgName } cone { numberAsns numberPrefixes numberAddresses } asnDegree { total customer peer provider } } }`)).asn;
   if(!n)throw Error('AS'+a.asn+' is not in AS Rank.');
   return {rows:[{rank:n.rank,asn:Number(n.asn),name:n.asnName,organization:n.organization?.orgName||null,country:n.country?.iso||null,coneAsns:n.cone?.numberAsns,conePrefixes:n.cone?.numberPrefixes,coneAddresses:n.cone?.numberAddresses,customers:n.asnDegree?.customer,peers:n.asnDegree?.peer,providers:n.asnDegree?.provider}]};}),
]};
})();

export const ecosystems:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://packages.ecosyste.ms/api/v1/';const H={headers:{Accept:'application/json'}};
const SORT:Record<string,string>={downloads:'downloads',dependent_packages:'dependent_packages_count',dependent_repos:'dependent_repos_count'};
return {id:'ecosystems',name:'ecosyste.ms packages',description:'ecosyste.ms\' open index of 100+ package registries (npm, PyPI, Go, Maven, NuGet, Packagist, crates.io, RubyGems, Hex, Conda, CocoaPods, Docker Hub, Hugging Face…): packages ranked by downloads or by how many packages and repositories depend on them.',tools:[
 tool('packages','Packages of a registry ranked by downloads or dependents.',{registry:str('Registry name as ecosyste.ms writes it (e.g. "npmjs.org", "pypi.org", "proxy.golang.org", "repo1.maven.org", "crates.io"); see registries.',60,/^[a-z0-9.-]+$/),by:oneOf(Object.keys(SORT),'Order.'),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const rows:any[]=[];const want=a.count||100;
   for(let page=1;rows.length<want&&page<=10;page++){const r=await http.json(API+'registries/'+encodeURIComponent(a.registry)+'/packages?'+new URLSearchParams({sort:SORT[a.by],order:'desc',per_page:'100',page:String(page)}),{...H,cacheMs:7*24*3600_000,timeoutMs:90_000}) as any[];
    rows.push(...(r||[]).map(p=>({package:p.name,downloads:p.downloads??null,downloadsPeriod:p.downloads_period||null,dependentPackages:p.dependent_packages_count??null,dependentRepos:p.dependent_repos_count??null,latestVersion:p.latest_release_number||null,licenses:p.licenses||null,repository:p.repository_url||null,description:String(p.description||'').slice(0,200)})));if((r||[]).length<100)break;}
   return {source:'ecosyste.ms packages, '+a.registry,rows:rows.slice(0,want).map((r,i)=>({rank:i+1,registry:a.registry,...r}))};}),
 tool('registries','Every indexed registry with its package count.',{},
  async(_a,{http})=>{const rows:any[]=[];for(let page=1;page<=5;page++){const r=await http.json(API+'registries?per_page=100&page='+page,{...H,cacheMs:7*24*3600_000}) as any[];rows.push(...(r||[]));if((r||[]).length<100)break;}
   return {source:'ecosyste.ms',rows:rows.map(x=>({registry:x.name,ecosystem:x.ecosystem,packages:x.packages_count,versions:x.versions_count,maintainers:x.maintainers_count??null,url:x.url})).sort((p,q)=>(q.packages||0)-(p.packages||0))};}),
]};
})();

export const arxiv:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://export.arxiv.org/api/query?';
const total=(xml:string)=>Number(xml.match(/<opensearch:totalResults[^>]*>(\d+)</)?.[1]??NaN);
const tag=(s:string,t:string)=>(s.match(new RegExp('<'+t+'[^>]*>([\\s\\S]*?)</'+t+'>'))?.[1]||'').replace(/\s+/g,' ').trim();
return {id:'arxiv',name:'arXiv',description:'The open preprint server of physics, mathematics, computer science, statistics, economics and biology (2.5M+ papers): paper counts by category and period, and the newest papers matching a query.',tools:[
 tool('counts','Papers submitted in a period for each of the given categories (or queries), ranked.',{categories:A.list('arXiv categories (e.g. "cs.AI", "cs.LG", "hep-th", "math.AG") or full queries.',30,120),from:str('Start date YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/),to:str('End date YYYY-MM-DD.',10,/^\d{4}-\d{2}-\d{2}$/)},
  async(a,{http})=>{const span='['+a.from.replace(/-/g,'')+'0000 TO '+a.to.replace(/-/g,'')+'2359]';const rows:any[]=[];
   for(const c of a.categories){const q=(/[:\s]/.test(c)?'('+c+')':'cat:'+c)+' AND submittedDate:'+span;
    const xml=await http.text!(API+new URLSearchParams({search_query:q,max_results:'1'}),{cacheMs:7*24*3600_000,timeoutMs:60_000});rows.push({category:c,from:a.from,to:a.to,papers:total(xml)});}
   return {source:'arXiv API',rows:rows.sort((p,q)=>q.papers-p.papers)};}),
 tool('papers','Newest (or most relevant) papers matching a query.',{query:str('arXiv query, e.g. "cat:cs.CL AND ti:transformer" or plain words.',300),relevance:opt(A.bool('Order by relevance instead of newest.')),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{const q=/:/.test(a.query)?a.query:'all:'+a.query.trim().split(/\s+/).join(' AND all:');
   const xml=await http.text!(API+new URLSearchParams({search_query:q,max_results:String(a.count||50),sortBy:a.relevance?'relevance':'submittedDate',sortOrder:'descending'}),{cacheMs:24*3600_000,timeoutMs:90_000});
   const rows=[...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m=>{const e=m[1];return {title:tag(e,'title'),authors:[...e.matchAll(/<name>([^<]+)<\/name>/g)].map(x=>x[1]).slice(0,10).join('; '),published:tag(e,'published').slice(0,10),updated:tag(e,'updated').slice(0,10),category:e.match(/<arxiv:primary_category[^>]*term="([^"]+)"/)?.[1]||null,id:tag(e,'id').replace(/^https?:\/\/arxiv\.org\/abs\//,''),url:tag(e,'id')};});
   return {source:'arXiv API',total:total(xml),rows};}),
]};
})();

export const nihReporter:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://api.reporter.nih.gov/v2/projects/search';
const STATES='AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU AS MP'.split(' ');
const FIELDS=['ProjectNum','Organization','AwardAmount','AgencyIcAdmin','ActivityCode','ProjectTitle','ContactPiName','DirectCostAmt','IndirectCostAmt','FiscalYear','ProjectStartDate','ProjectEndDate'];
const row=(p:any)=>({project:p.project_num,title:p.project_title,organization:p.organization?.org_name||null,city:p.organization?.org_city||null,state:p.organization?.org_state||null,country:p.organization?.org_country||null,institute:p.agency_ic_admin?.abbreviation||null,activity:p.activity_code||null,pi:String(p.contact_pi_name||'').trim().replace(/\s+,\s*/,', ')||null,award:p.award_amount??null,direct:p.direct_cost_amt??null,indirect:p.indirect_cost_amt??null,fiscalYear:p.fiscal_year,start:String(p.project_start_date||'').slice(0,10)||null,end:String(p.project_end_date||'').slice(0,10)||null});
const fetchAll=async(criteria:any,max:number,sort=true)=>{const d=await import('@/app/raw/dump');const rows:any[]=[];
 for(let off=0;rows.length<max&&off<15000;off+=500){const r=await d.postJson(API,{criteria,include_fields:FIELDS,offset:off,limit:Math.min(500,max-rows.length),...(sort?{sort_field:'award_amount',sort_order:'desc'}:{})},{timeoutMs:120_000,maxMB:40}) as any;
  const res=r.results||[];rows.push(...res.map(row));if(res.length<500||off+500>=(r.meta?.total||0))break;await new Promise(f=>setTimeout(f,1000));}
 return rows;};
const crit=(a:any)=>{const c:any={fiscal_years:[a.year]};if(a.state)c.org_states=[a.state];if(a.organization)c.org_names=[a.organization];if(a.institute)c.agencies=[a.institute];if(a.activity)c.activity_codes=[a.activity];if(a.text)c.advanced_text_search={operator:'and',search_field:'projecttitle,terms,abstracttext',search_text:a.text};return c;};
const filters=(o:any={})=>({year:int('NIH fiscal year.',1985,2100),state:opt(str('Organisation state (two letters).',2,/^[A-Z]{2}$/)),organization:opt(str('Organisation name (as NIH writes it, e.g. "UNIVERSITY OF NEBRASKA MEDICAL CENTER"; * wildcards allowed).',120)),institute:opt(str('Administering institute abbreviation (NCI, NIA, NIAID, NHLBI, NIGMS…).',12,/^[A-Z&]+$/)),activity:opt(str('Activity code (R01, U01, P30, T32…).',4,/^[A-Z0-9]{3}$/)),text:opt(str('Words in title, terms or abstract.',200)),...o});
return {id:'nih_reporter',name:'NIH RePORTER',description:'Every grant, contract and intramural project funded by the US National Institutes of Health (~80,000 a year, ~$40B): organisation, institute, activity code, PI and award amount; totals by organisation, state, institute or activity.',tools:[
 tool('projects','NIH-funded projects of a fiscal year, largest awards first, filtered by state, organisation, institute, activity code or words.',filters({count:opt(int('How many (default 100, up to 15000).',1,15000))}),
  async a=>{const rows=await fetchAll(crit(a),a.count||100);return {source:'NIH RePORTER, FY'+a.year,rows};}),
 tool('totals','NIH funding of a fiscal year summed by organisation, state, institute or activity code (all projects matching the filters), ranked.',filters({by:oneOf(['organization','state','institute','activity'],'Group by.'),count:opt(int('How many groups (default all).',1,20000))}),
  async a=>{let rows:any[]=[];
   if(a.state||a.organization)rows=await fetchAll(crit(a),15000,false);
   else for(const s of STATES)rows.push(...await fetchAll(crit({...a,state:s}),15000,false));
   const g=new Map<string,any>();
   for(const r of rows){const k=a.by==='organization'?(r.organization||'?')+'|'+(r.state||r.country||''):a.by==='state'?r.state||r.country||'?':a.by==='institute'?r.institute||'?':r.activity||'?';
    const x=g.get(k)||{key:k,organization:a.by==='organization'?r.organization:undefined,city:a.by==='organization'?r.city:undefined,state:a.by==='organization'||a.by==='state'?r.state:undefined,institute:a.by==='institute'?r.institute:undefined,activity:a.by==='activity'?r.activity:undefined,funding:0,projects:0};
    x.funding+=r.award||0;x.projects++;g.set(k,x);}
   const out=[...g.values()].sort((p,q)=>q.funding-p.funding).slice(0,a.count||1e9).map((x,i)=>{const {key,...rest}=x;return {rank:i+1,...Object.fromEntries(Object.entries(rest).filter(([,v])=>v!==undefined))};});
   return {source:'NIH RePORTER, FY'+a.year+(a.state||a.organization?'':' (US states and territories; foreign organisations not included)'),projects:rows.length,rows:out};}),
]};
})();

export const nsfAwards:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://api.nsf.gov/services/v1/awards.json?';
const PF='id,title,awardeeName,awardeeCity,awardeeStateCode,fundsObligatedAmt,estimatedTotalAmt,date,startDate,expDate,fundProgramName,orgLongName,orgLongName2,piFirstName,piLastName,transType,cfdaNumber';
const us=(s:string)=>{const m=String(s||'').match(/^(\d\d)\/(\d\d)\/(\d{4})$/);return m?m[3]+'-'+m[1]+'-'+m[2]:null;};
const row=(x:any)=>({award:x.id,title:x.title,awardee:x.awardeeName,city:x.awardeeCity||null,state:x.awardeeStateCode||null,obligated:x.fundsObligatedAmt!=null?Number(x.fundsObligatedAmt):null,estimatedTotal:x.estimatedTotalAmt!=null?Number(x.estimatedTotalAmt):null,awarded:us(x.date),start:us(x.startDate),end:us(x.expDate),program:x.fundProgramName||null,directorate:x.orgLongName||null,division:x.orgLongName2||null,pi:[x.piFirstName,x.piLastName].filter(Boolean).join(' ')||null,type:x.transType||null,url:'https://www.nsf.gov/awardsearch/showAward?AWD_ID='+x.id});
const fetchAll=async(http:any,a:any,max:number)=>{const rows:any[]=[];
 for(let off=0;rows.length<max&&off<30000;off+=500){const p=new URLSearchParams({dateStart:'01/01/'+a.year,dateEnd:'12/31/'+a.year,printFields:PF,rpp:'500',offset:String(off)});
  if(a.state)p.set('awardeeStateCode',a.state);if(a.awardee)p.set('awardeeName',a.awardee);if(a.keyword)p.set('keyword',a.keyword);
  const r=await http.json(API+p,{cacheMs:7*24*3600_000,timeoutMs:120_000}) as any;const aw=r.response?.award||[];rows.push(...aw.map(row));if(aw.length<500)break;}
 return rows;};
const filters=(o:any={})=>({year:int('Calendar year the award was made.',1960,2100),state:opt(str('Awardee state (two letters).',2,/^[A-Z]{2}$/)),awardee:opt(str('Awardee (organisation) name contains.',120)),keyword:opt(str('Words in title or abstract.',200)),...o});
return {id:'nsf_awards',name:'NSF Award Search',description:'Every award of the US National Science Foundation (~10,000 new awards a year): awardee, directorate, division, program, PI, obligated and estimated total amounts; totals by awardee, state, directorate, division or program.',tools:[
 tool('awards','NSF awards made in a year, largest obligated first, filtered by state, awardee or words.',filters({count:opt(int('How many (default 100, up to 30000).',1,30000))}),
  async(a,{http})=>{const rows=(await fetchAll(http,a,30000)).sort((p,q)=>(q.obligated||0)-(p.obligated||0));return {source:'NSF Award Search API, awards made in '+a.year,total:rows.length,rows:rows.slice(0,a.count||100)};}),
 tool('totals','NSF awards made in a year summed by awardee, state, directorate, division or program, ranked by obligated amount.',filters({by:oneOf(['awardee','state','directorate','division','program'],'Group by.'),count:opt(int('How many groups (default all).',1,20000))}),
  async(a,{http})=>{const rows=await fetchAll(http,a,30000);const g=new Map<string,any>();
   for(const r of rows){const k=a.by==='awardee'?(r.awardee||'?')+'|'+(r.state||''):(r as any)[a.by]||'?';
    const x=g.get(k)||{...(a.by==='awardee'?{awardee:r.awardee,city:r.city,state:r.state}:{[a.by]:(r as any)[a.by]||'?'}),obligated:0,estimatedTotal:0,awards:0};
    x.obligated+=r.obligated||0;x.estimatedTotal+=r.estimatedTotal||0;x.awards++;g.set(k,x);}
   return {source:'NSF Award Search API, awards made in '+a.year,awards:rows.length,rows:[...g.values()].sort((p,q)=>q.obligated-p.obligated).slice(0,a.count||1e9).map((x,i)=>({rank:i+1,...x}))};}),
]};
})();
