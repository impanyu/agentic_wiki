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
