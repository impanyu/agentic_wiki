import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// More package registries and a nature-observation network, studied 2026-12-02 (open APIs; live calls): RubyGems,
// Packagist (PHP), NuGet (.NET), CRAN download logs (R), iNaturalist. Helpers are scoped inside each source.

export const rubygems:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const row=(g:any)=>({gem:g.name,downloads:g.downloads,versionDownloads:g.version_downloads,version:g.version,authors:g.authors,licenses:(g.licenses||[]).join(','),homepage:g.homepage_uri||null,source:g.source_code_uri||null,url:g.project_uri});
return {id:'rubygems',name:'RubyGems',description:'The Ruby package registry (190,000+ gems): total downloads, latest version, authors and licence of every gem.',tools:[
 tool('search','Gems matching words, with all-time downloads (most downloaded first).',{query:str('Words.',100),count:opt(int('How many (default 90, up to 300).',1,300))},
  async(a,{http})=>{const rows:any[]=[];const want=a.count||90;
   for(let page=1;rows.length<want&&page<=10;page++){const r=await http.json('https://rubygems.org/api/v1/search.json?'+new URLSearchParams({query:a.query,page:String(page)}),{cacheMs:7*24*3600_000}) as any[];
    rows.push(...(r||[]).map(row));if((r||[]).length<30)break;}
   rows.sort((p,q)=>q.downloads-p.downloads);return {source:'RubyGems.org API',rows:rows.slice(0,want)};}),
 tool('gems','Details of named gems.',{gems:A.list('Gem names.',50,100)},
  async(a,{http})=>{const rows:any[]=[];for(const g of a.gems){try{rows.push(row(await http.json('https://rubygems.org/api/v1/gems/'+encodeURIComponent(g)+'.json',{cacheMs:7*24*3600_000})));}catch{rows.push({gem:g,downloads:null});}}
   return {source:'RubyGems.org API',rows};}),
]};
})();

export const packagist:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const row=(p:any)=>({package:p.name,description:p.description||'',downloads:p.downloads,favers:p.favers,repository:p.repository||null,url:p.url});
return {id:'packagist',name:'Packagist',description:'The PHP (Composer) package registry (480,000+ packages): all-time installs and stars, the popular list and search.',tools:[
 tool('popular','Packages in Packagist\'s popularity order (recent installs), with all-time installs.',{count:opt(int('How many (default 100, up to 2000).',1,2000))},
  async(a,{http})=>{const rows:any[]=[];const want=a.count||100;
   for(let page=1;rows.length<want&&page<=20;page++){const r=await http.json('https://packagist.org/explore/popular.json?per_page=100&page='+page,{cacheMs:24*3600_000}) as any;rows.push(...(r.packages||[]).map(row));if(!r.next)break;}
   return {source:'Packagist popular packages',rows:rows.slice(0,want).map((r,i)=>({popularityRank:i+1,...r}))};}),
 tool('search','Packages matching words, optionally of a type or tag.',{query:str('Words.',100),type:opt(str('Package type (library, symfony-bundle, wordpress-plugin…).',60)),tag:opt(str('Tag.',60)),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{const rows:any[]=[];const want=a.count||50;
   for(let page=1;rows.length<want&&page<=5;page++){const p=new URLSearchParams({q:a.query,per_page:'100',page:String(page)});if(a.type)p.set('type',a.type);if(a.tag)p.set('tags',a.tag);
    const r=await http.json('https://packagist.org/search.json?'+p,{cacheMs:7*24*3600_000}) as any;rows.push(...(r.results||[]).map(row));if(!r.next)break;}
   return {source:'Packagist search',rows:rows.slice(0,want)};}),
]};
})();

export const nuget:ProviderDef=(()=>{
const {str,int,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'nuget',name:'NuGet',description:'The .NET package registry (500,000+ packages): all-time downloads, owners, verified-owner flag, latest version and tags.',tools:[
 tool('packages','Packages ranked by all-time downloads, optionally matching words (owner:, tags:, id: qualifiers work).',{query:opt(str('Words or qualifiers (e.g. "owner:Microsoft", "tags:json").',120)),count:opt(int('How many (default 100, up to 3000).',1,3000))},
  async(a,{http})=>{const rows:any[]=[];const want=a.count||100;
   for(let skip=0;rows.length<want&&skip<3000;skip+=1000){const p=new URLSearchParams({q:a.query||'',take:String(Math.min(1000,want-rows.length)),skip:String(skip),prerelease:'false',semVerLevel:'2.0.0',sortBy:'totalDownloads-desc'});
    const r=await http.json('https://azuresearch-usnc.nuget.org/query?'+p,{cacheMs:24*3600_000,timeoutMs:60_000}) as any;const d=r.data||[];
    rows.push(...d.map((x:any)=>({package:x.id,downloads:x.totalDownloads,version:x.version,owners:(x.owners||[]).join(','),verified:!!x.verified,title:x.title||null,tags:(x.tags||[]).slice(0,10).join(','),description:String(x.description||'').slice(0,300),url:'https://www.nuget.org/packages/'+x.id})));if(d.length<1000)break;}
   rows.sort((p,q)=>q.downloads-p.downloads);return {source:'NuGet search API (sorted by total downloads)',rows:rows.slice(0,want).map((r,i)=>({rank:i+1,...r}))};}),
]};
})();

export const cran:ProviderDef=(()=>{
const {int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'cran',name:'CRAN download logs (cranlogs)',description:'Downloads of R packages from the RStudio/Posit CRAN mirror (the most used one), via the cranlogs service: top packages and counts of named packages.',tools:[
 tool('top','The most downloaded R packages of the last day, week or month.',{period:oneOf(['last-day','last-week','last-month'],'Period.'),count:opt(int('How many (default 100, the most cranlogs gives).',1,100))},
  async(a,{http})=>{const r=await http.json('https://cranlogs.r-pkg.org/top/'+a.period+'/'+(a.count||100),{cacheMs:24*3600_000}) as any;
   return {source:'cranlogs '+a.period+' ('+String(r.start).slice(0,10)+' to '+String(r.end).slice(0,10)+')',rows:(r.downloads||[]).map((x:any,i:number)=>({rank:i+1,package:x.package,downloads:Number(x.downloads)}))};}),
 tool('downloads','Downloads of named R packages over a period, ranked.',{packages:A.list('Package names.',100,80),period:opt(oneOf(['last-day','last-week','last-month'],'Period (default last-month).'))},
  async(a,{http})=>{const r=await http.json('https://cranlogs.r-pkg.org/downloads/total/'+(a.period||'last-month')+'/'+a.packages.map(encodeURIComponent).join(','),{cacheMs:24*3600_000}) as any[];
   return {source:'cranlogs',rows:(r||[]).map(x=>({package:x.package,downloads:x.downloads,start:x.start,end:x.end})).sort((p,q)=>q.downloads-p.downloads)};}),
]};
})();

export const inaturalist:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const API='https://api.inaturalist.org/v1/';
const ICONIC=['Aves','Mammalia','Reptilia','Amphibia','Actinopterygii','Mollusca','Arachnida','Insecta','Plantae','Fungi','Protozoa','Chromista','Animalia'];
const place=async(http:any,name?:string)=>{if(!name)return undefined;const r=await http.json(API+'places/autocomplete?'+new URLSearchParams({q:name,per_page:'1'}),{cacheMs:30*24*3600_000}) as any;
 const p=r.results?.[0];if(!p)throw Error('No iNaturalist place named "'+name+'".');return p;};
return {id:'inaturalist',name:'iNaturalist',description:'The citizen-science network of 250M+ geotagged, photo-backed observations of wild species: species most observed in any place (country, state, park), by group and year, and the top observers.',tools:[
 tool('species','Species ranked by research-grade observations in a place, optionally one group and year.',{place:opt(str('Place name (e.g. "Nebraska", "Japan", "Yellowstone"); default the world.',100)),group:opt(oneOf(ICONIC,'Iconic group (Aves = birds, Plantae = plants…).')),year:opt(int('Year observed.',1900,2100)),count:opt(int('How many (default 100, up to 500).',1,500))},
  async(a,{http})=>{const p=await place(http,a.place);const rows:any[]=[];const want=a.count||100;
   for(let page=1;rows.length<want&&page<=1;page++){const q=new URLSearchParams({quality_grade:'research',per_page:String(Math.min(500,want)),page:String(page)});if(p)q.set('place_id',String(p.id));if(a.group)q.set('iconic_taxa',a.group);if(a.year)q.set('year',String(a.year));
    const r=await http.json(API+'observations/species_counts?'+q,{cacheMs:7*24*3600_000,timeoutMs:90_000}) as any;
    rows.push(...(r.results||[]).map((x:any)=>({species:x.taxon?.name,commonName:x.taxon?.preferred_common_name||null,taxonId:x.taxon?.id,observations:x.count,rank:x.taxon?.rank,group:x.taxon?.iconic_taxon_name||null,conservationStatus:x.taxon?.conservation_status?.status||null,wikipedia:x.taxon?.wikipedia_url||null})));}
   return {source:'iNaturalist research-grade observations'+(p?', '+p.display_name:'')+(a.year?', '+a.year:''),rows:rows.slice(0,want)};}),
 tool('observers','People with the most research-grade observations in a place (optionally a group and year).',{place:opt(str('Place name.',100)),group:opt(oneOf(ICONIC,'Iconic group.')),year:opt(int('Year.',1900,2100)),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{const p=await place(http,a.place);const q=new URLSearchParams({quality_grade:'research',per_page:String(a.count||50)});if(p)q.set('place_id',String(p.id));if(a.group)q.set('iconic_taxa',a.group);if(a.year)q.set('year',String(a.year));
   const r=await http.json(API+'observations/observers?'+q,{cacheMs:7*24*3600_000,timeoutMs:90_000}) as any;
   return {source:'iNaturalist observers'+(p?', '+p.display_name:''),rows:(r.results||[]).map((x:any,i:number)=>({rank:i+1,login:x.user?.login,observations:x.observation_count,species:x.species_count}))};}),
 tool('places','iNaturalist places matching a name (to check which place a name resolves to).',{query:str('Name.',100)},
  async(a,{http})=>{const r=await http.json(API+'places/autocomplete?'+new URLSearchParams({q:a.query,per_page:'20'}),{cacheMs:30*24*3600_000}) as any;
   return {rows:(r.results||[]).map((p:any)=>({id:p.id,name:p.display_name,placeType:p.place_type,adminLevel:p.admin_level??null}))};}),
]};
})();

// Terraform Registry (studied 2026-12-03): registry.terraform.io/v2/providers and /v2/modules (public JSON:API used by
// the registry website; robots.txt allows all). Sorted by all-time downloads; up to 100 per page.
export const terraformRegistry:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://registry.terraform.io/v2/';
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const pages=async(http:any,path:string,want:number)=>{const out:any[]=[];for(let p=1;out.length<want&&p<=20;p++){const r=await http.json(B+path+(path.includes('?')?'&':'?')+'page%5Bsize%5D=100&page%5Bnumber%5D='+p,{cacheMs:24*3600_000,timeoutMs:60_000});out.push(...(r.data||[]));if(!r.links?.next)break;}return out.slice(0,want);};
return {id:'terraform_registry',name:'Terraform Registry',description:'HashiCorp\'s public Terraform Registry: about 6,000 infrastructure providers (official, partner and community) and 15,000+ modules, with all-time downloads, tier, namespace, description and source repository.',tools:[
 tool('providers','Providers ranked by all-time downloads, optionally by tier.',{tier:opt(oneOf(['official','partner','community'],'Tier.')),query:opt(str('Text in name or description.',60)),count:opt(int('How many (default 50, up to 2000).',1,2000))},
  async(a,{http})=>{let d=await pages(http,'providers?sort=-downloads'+(a.tier?'&filter%5Btier%5D='+a.tier:''),a.query?2000:(a.count||50));if(a.query){const t=a.query.toLowerCase();d=d.filter((x:any)=>(x.attributes['full-name']+' '+(x.attributes.description||'')).toLowerCase().includes(t));}
   return {source:'Terraform Registry providers by downloads',rows:d.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,provider:x.attributes['full-name'],tier:x.attributes.tier,downloads:x.attributes.downloads,description:x.attributes.description||null,source:x.attributes.source||null,url:'https://registry.terraform.io/providers/'+x.attributes['full-name']}))};}),
 tool('modules','Modules ranked by all-time downloads, optionally for one cloud provider.',{provider:opt(str('Target provider name (e.g. aws, azurerm, google, kubernetes).',40)),count:opt(int('How many (default 50, up to 2000).',1,2000))},
  async(a,{http})=>{let d=await pages(http,'modules?sort=-downloads'+(a.provider?'&filter%5Bprovider%5D='+encodeURIComponent(a.provider):''),a.count||50);
   return {source:'Terraform Registry modules by downloads',rows:d.map((x:any,i:number)=>({rank:i+1,module:x.attributes['full-name'],targetProvider:x.attributes['provider-name'],downloads:x.attributes.downloads,verified:x.attributes.verified?'yes':'no',source:x.attributes.source||null,url:'https://registry.terraform.io/modules/'+x.attributes['full-name']}))};}),
]};
})();
