import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): OpenRouter public API (openrouter.ai/api/v1/models, /models/{id}/endpoints,
// /providers; documented, no key needed for these). OpenRouter routes requests to hundreds of language models across
// many inference providers; prices are per token in US dollars.

const aiTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const openRouter:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://openrouter.ai/api/v1/';
const perM=(v:any)=>{const n=Number(v);return v==null||!Number.isFinite(n)||n<0?null:Math.round(n*1e6*10000)/10000;};
const day=(s:number)=>s?new Date(s*1000).toISOString().slice(0,10):null;
const models=async(http:any)=>{const r=await http.json(B+'models',{cacheMs:6*3600_000,timeoutMs:60_000});const d=r?.data||[];if(d.length<100)throw Error('OpenRouter listed only '+d.length+' models.');return d;};
const row=(m:any)=>({model:m.name,id:m.id,maker:String(m.id).split('/')[0],created:day(m.created),contextLength:m.context_length??null,maxOutput:m.top_provider?.max_completion_tokens??null,inputPerMillion:perM(m.pricing?.prompt),outputPerMillion:perM(m.pricing?.completion),cachedInputPerMillion:perM(m.pricing?.input_cache_read),inputs:(m.architecture?.input_modalities||[]).join(', '),outputs:(m.architecture?.output_modalities||[]).join(', '),openWeights:m.is_open_weight==null?null:m.is_open_weight?'yes':'no',huggingFace:m.hugging_face_id||null,tools:(m.supported_parameters||[]).includes('tools')?'yes':'no',reasoning:(m.supported_parameters||[]).includes('reasoning')?'yes':'no',url:'https://openrouter.ai/'+m.id});
const BY:Record<string,(x:any)=>number>={newest:x=>-(Date.parse(x.created||'')||0),cheapest:x=>3*(x.inputPerMillion??1e9)+(x.outputPerMillion??1e9),priciest:x=>-(3*(x.inputPerMillion??0)+(x.outputPerMillion??0)),context:x=>-(x.contextLength??0)};
return {id:'openrouter',name:'OpenRouter AI model catalogue',description:'OpenRouter\'s catalogue of about 470 large language and multimodal AI models from all major labs and open-weight makers, with price per million input and output tokens, context window, maximum output, input and output types, open-weight status, tool and reasoning support, and for each model the inference providers serving it with their price, quantisation, uptime, latency and throughput.',tools:[
 aiTool('models','AI models ranked newest first, cheapest, priciest or by context window, filtered by maker, text, input type or open weights.',{by:opt(oneOf(Object.keys(BY),'Order (default newest); cheapest and priciest use a blended price of 3 input to 1 output tokens and skip models with a zero price.')),maker:opt(str('Maker id (e.g. openai, anthropic, google, meta-llama, deepseek, qwen, mistralai, x-ai).',40)),query:opt(str('Text in the model name or id.',60)),input:opt(oneOf(['text','image','audio','video','file'],'Accepts this input type.')),openWeights:opt(A.bool('Only open-weight models.')),free:opt(A.bool('Include free (zero-price) variants (default excluded from cheapest).')),count:opt(int('How many (default 50, up to 600).',1,600))},
  async(a,{http})=>{let r=(await models(http)).map(row);if(a.maker){const t=a.maker.toLowerCase();r=r.filter((x:any)=>x.maker===t);}if(a.query){const t=a.query.toLowerCase();r=r.filter((x:any)=>(x.model+' '+x.id).toLowerCase().includes(t));}if(a.input)r=r.filter((x:any)=>x.inputs.split(', ').includes(a.input));if(a.openWeights)r=r.filter((x:any)=>x.openWeights==='yes');
   if(!a.free)r=r.filter((x:any)=>!String(x.id).endsWith(':free')&&!(a.by==='cheapest'&&x.inputPerMillion===0&&x.outputPerMillion===0));r=r.filter((x:any)=>!(a.by==='cheapest'||a.by==='priciest')||(x.inputPerMillion>0&&x.outputPerMillion>0));
   const k=BY[a.by||'newest'];r=[...r].sort((x:any,z:any)=>k(x)-k(z));
   return {source:'OpenRouter model catalogue (prices in US dollars per million tokens)',rows:r.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...x}))};}),
 aiTool('model_providers','The inference providers serving one model, cheapest first, with quantisation, context, uptime, latency and throughput.',{id:str('Model id (e.g. deepseek/deepseek-chat, meta-llama/llama-3.3-70b-instruct).',100)},
  async(a,{http})=>{const r=await http.json(B+'models/'+a.id.trim().split('/').map(encodeURIComponent).join('/')+'/endpoints',{cacheMs:3600_000,timeoutMs:60_000});const e=r?.data?.endpoints||[];
   return {source:'OpenRouter endpoints, '+(r?.data?.name||a.id),rows:e.map((x:any)=>({provider:x.provider_name,tag:x.tag,quantization:x.quantization||null,inputPerMillion:perM(x.pricing?.prompt),outputPerMillion:perM(x.pricing?.completion),contextLength:x.context_length??null,maxOutput:x.max_completion_tokens??null,uptimeLastDayPercent:x.uptime_last_1d!=null?Math.round(x.uptime_last_1d*10)/10:null,latencyMs:x.latency_last_30m??null,tokensPerSecond:x.throughput_last_30m??null})).sort((x:any,z:any)=>((x.inputPerMillion??1e9)+(x.outputPerMillion??1e9))-((z.inputPerMillion??1e9)+(z.outputPerMillion??1e9))).map((x:any,i:number)=>({rank:i+1,...x}))};}),
 aiTool('makers','Model makers ranked by number of models in the catalogue, with their newest model.',{count:opt(int('How many (default 50).',1,300))},
  async(a,{http})=>{const m=new Map<string,{n:number;open:number;newest:any}>();for(const x of (await models(http)).map(row)){if(String(x.id).endsWith(':free'))continue;const o=m.get(x.maker)||{n:0,open:0,newest:null};o.n++;if(x.openWeights==='yes')o.open++;if(!o.newest||String(x.created)>String(o.newest.created))o.newest=x;m.set(x.maker,o);}
   return {source:'OpenRouter model catalogue',rows:[...m.entries()].sort((x,z)=>z[1].n-x[1].n).slice(0,a.count||50).map(([k,o],i)=>({rank:i+1,maker:k,models:o.n,openWeightModels:o.open,newestModel:o.newest?.model??null,newestModelDate:o.newest?.created??null}))};}),
 aiTool('providers','Inference providers on OpenRouter with headquarters and data-centre countries.',{},
  async(a,{http})=>{const r=await http.json(B+'providers',{cacheMs:24*3600_000,timeoutMs:60_000});
   return {source:'OpenRouter providers',rows:(r?.data||[]).map((x:any)=>({provider:x.name,slug:x.slug,headquarters:x.headquarters??null,datacenters:(x.datacenters||[]).join(', ')||null,termsUrl:x.terms_of_service_url??null,privacyUrl:x.privacy_policy_url??null,statusPage:x.status_page_url??null}))};}),
]};
})();

// Stack Overflow Developer Survey (studied 2026-12-03): the published aggregate results, one JSON per survey section
// in github.com/StackExchange/Survey packages/archive/{year}/json/{technology,work,ai,knowledge}.json (ODbL for the
// data; site text CC BY-SA 4.0). The 2026 survey changed the JSON layout to flat {slice, series, response, count, pct}
// rows, which this reads; earlier years are reachable through the *_Timeseries entries.
export const soSurvey:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://raw.githubusercontent.com/StackExchange/Survey/main/packages/archive/';
const FILES=['technology','work','ai','knowledge'];
const strip=(s:any)=>String(s||'').replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const file=async(http:any,f:string,year?:number)=>{const cur=new Date().getUTCFullYear();const ys=year?[year]:[cur,cur-1,cur-2].filter(y=>y>=2026);
 for(const y of ys){try{const j=await http.json(B+y+'/json/'+f+'.json',{cacheMs:7*24*3600_000,timeoutMs:60_000});if(j&&typeof j==='object'&&!Array.isArray(j))return {year:y,j};}catch(e){if(year)throw e;}}
 throw Error('No Stack Overflow survey '+f+' results found for '+(year||ys.join('/'))+'.');};
const find=async(http:any,q:string,year?:number,only?:string)=>{const t=q.toLowerCase();for(const f of only?[only]:FILES){const {year:y,j}=await file(http,f,year);const k=Object.keys(j).find(k=>k.toLowerCase()===t);if(k&&j[k]?.data)return {year:y,f,k,x:j[k]};}throw Error('No survey question named '+q+' (use the questions tool).');};
return {id:'so_survey',name:'Stack Overflow Developer Survey',description:'Results of Stack Overflow\'s annual survey of developers worldwide (tens of thousands of respondents): share using each programming language, database, cloud platform, web framework, IDE, AI model vendor and tool, which are most admired and desired, trends since 2017, and median salary by role and country, split by experience.',tools:[
 aiTool('questions','The survey questions available (keys to use with results).',{section:opt(oneOf(FILES,'Survey section (default all).')),year:opt(int('Survey year (2026 or later; default latest).',2026,2100))},
  async(a,{http})=>{const rows:any[]=[];for(const f of a.section?[a.section]:FILES){const {year:y,j}=await file(http,f,a.year);for(const [k,x] of Object.entries<any>(j)){if(!x?.data||!x?.meta)continue;const s0=(x.meta.slices||[])[0];rows.push({question:k,section:f,year:y,text:strip(x.meta.question).slice(0,300),respondents:s0?.n??null,slices:(x.meta.slices||[]).map((s:any)=>s.slice_value).join('; '),series:[...new Set(x.data.map((r:any)=>r.series).filter((v:any)=>v!=null))].slice(0,12).join('; ')||null});}}
   return {source:'Stack Overflow Developer Survey',rows};}),
 aiTool('results','Answers to one survey question ranked by share of respondents (or median salary), for all respondents or one slice.',{question:str('Question key (e.g. Languages, Databases, CloudPlat, WebFramework, DevIDE, LLM, DA_Language, Compensation, Scatter_Compensation_Country, Country, Role).',60),series:opt(str('Series for questions that have one (e.g. Admired or Desired for DA_ questions; a year for _Timeseries).',40)),slice:opt(str('Slice name (default All Respondents; e.g. 16+ yrs work exp, Used for AI).',60)),year:opt(int('Survey year (2026 or later; default latest).',2026,2100)),minRespondents:opt(int('Leave out answers given by fewer respondents (default 30).',0,100000)),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{const {year:y,k,x}=await find(http,a.question,a.year);const sl=(x.meta.slices||[]);const si=a.slice?sl.findIndex((s:any)=>String(s.slice_value).toLowerCase()===a.slice!.toLowerCase()):0;if(si<0)throw Error('No slice '+a.slice+'; slices: '+sl.map((s:any)=>s.slice_value).join('; '));
   const ser=[...new Set(x.data.filter((r:any)=>r.slice===si).map((r:any)=>r.series))];const want=a.series??(ser.length>1&&ser[0]!=null?ser[0]:undefined);
   const mr=a.minRespondents??30;let r=x.data.filter((d:any)=>d.slice===si&&(want==null||String(d.series)===String(want))&&(d.count==null||d.count>=mr));const sal=r.some((d:any)=>d.median_yearly_salary_usd!=null);
   r=[...r].sort((p:any,q:any)=>sal?(q.median_yearly_salary_usd??-1)-(p.median_yearly_salary_usd??-1):(q.pct??-1)-(p.pct??-1)||(q.count??0)-(p.count??0));
   return {source:'Stack Overflow Developer Survey '+y+', '+k+(want!=null?' ('+want+')':'')+', '+(sl[si]?.slice_value||'all respondents')+(sl[si]?.n?' (n='+sl[si].n+')':''),rows:r.slice(0,a.count||50).map((d:any,i:number)=>({rank:i+1,answer:d.response,series:d.series??null,respondents:d.count??null,percent:d.pct!=null?Math.round(d.pct*1000)/10:null,medianSalaryUsd:d.median_yearly_salary_usd??null,meanYearsExperience:d.mean_prof_years??null}))};}),
 aiTool('trend','Share of respondents using a technology in every survey year since 2017.',{topic:oneOf(['Languages','Databases','WebFramework'],'Which list.'),answer:opt(str('One technology (e.g. Rust, PostgreSQL, React); default all, latest year ranking.',40))},
  async(a,{http})=>{const {year:y,x}=await find(http,a.topic+'_Timeseries',undefined,'technology');let r=x.data.filter((d:any)=>d.slice===0);
   if(a.answer){const t=a.answer.toLowerCase();r=r.filter((d:any)=>String(d.series).toLowerCase()===t||String(d.series).toLowerCase().startsWith(t+' '));if(!r.length)throw Error('No '+a.answer+' in '+a.topic);return {source:'Stack Overflow Developer Survey, '+a.topic+' since 2017 (as of '+y+')',rows:r.sort((p:any,q:any)=>String(p.response).localeCompare(String(q.response))).map((d:any)=>({year:Number(d.response),technology:d.series,percent:d.pct!=null?Math.round(d.pct*1000)/10:null}))};}
   const years=[...new Set<string>(r.map((d:any)=>String(d.response)))].sort();const last=years[years.length-1];const first=years[0];const by=new Map<string,Record<string,number|null>>();for(const d of r){const o=by.get(d.series)||{};o[String(d.response)]=d.pct;by.set(d.series,o);}
   return {source:'Stack Overflow Developer Survey, '+a.topic+', '+first+' to '+last,rows:[...by.entries()].sort((p,q)=>(q[1][last]??-1)-(p[1][last]??-1)).map(([s,o],i)=>({rank:i+1,technology:s,percentLatest:o[last]!=null?Math.round(o[last]*1000)/10:null,percentFirstYear:o[first]!=null?Math.round(o[first]*1000)/10:null,latestYear:Number(last),firstYear:Number(first)}))};}),
]};
})();

// LMArena leaderboard (studied 2026-12-03): the official leaderboard dataset huggingface.co/datasets/lmarena-ai/
// leaderboard-dataset (CC BY 4.0), one config per arena (text, webdev, vision, text_to_image, search, agent…), split
// "latest" (current board, every category) and "full" (every published board since 2023). Read through the Hugging
// Face dataset viewer API (datasets-server.huggingface.co /filter with "column"='value' conditions, 100 rows a page,
// /statistics for category counts). The viewer is sometimes busy, so calls are retried once.
export const lmArena:ProviderDef=(()=>{
const {str,int,opt}=A;
const DS='https://datasets-server.huggingface.co/';const Q='dataset=lmarena-ai%2Fleaderboard-dataset';
const get=async(http:any,url:string,cacheMs:number)=>{let last:any;for(let i=0;i<2;i++){try{const r=await http.json(url,{cacheMs,timeoutMs:60_000});if(r&&!r.error)return r;last=Error(String(r?.error||'empty response'));}catch(e){last=e;}}throw last;};
const esc=(s:string)=>s.replace(/'/g,"''");
const filter=async(http:any,config:string,split:string,where:string,orderby:string,max:number)=>{const out:any[]=[];for(let off=0;off<max;off+=100){const r=await get(http,DS+'filter?'+Q+'&config='+encodeURIComponent(config)+'&split='+split+'&where='+encodeURIComponent(where)+'&orderby='+encodeURIComponent(orderby)+'&offset='+off+'&length='+Math.min(100,max-off),6*3600_000);out.push(...(r.rows||[]).map((x:any)=>x.row));if(off+100>=(r.num_rows_total||0))break;}return out;};
const r1=(v:any)=>v==null?null:Math.round(Number(v)*10)/10;
return {id:'lmarena',name:'LMArena leaderboard',description:'LMArena (formerly Chatbot Arena), the crowd-sourced leaderboard where millions of people vote between anonymous AI model answers: ratings with confidence intervals, rank and vote count for each model in the text arena and its categories (coding, math, creative writing, hard prompts, languages, industries), and in the webdev, vision, search, document, agent, text-to-image, image-edit and video arenas, with every published board since 2023.',tools:[
 aiTool('leaderboard','The current leaderboard of one arena and category, by rank.',{arena:opt(str('Arena (default text; also webdev, vision, search, document, agent, text_to_image, image_edit, text_to_video, image_to_video, video_edit, text_style_control, vision_style_control, search_style_control, document_style_control).',40)),category:opt(str('Category (default overall; text categories include coding, math, creative_writing, hard_prompts, instruction_following, multi_turn, longer_query, english, chinese, german, japanese, expert, industry_software_and_it_services).',70)),organization:opt(str('Only this organisation (e.g. google, openai, anthropic, deepseek).',40)),openOnly:opt(A.bool('Only models with an open licence (not Proprietary).')),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{const arena=a.arena||'text';let where='"category"=\''+esc(a.category||'overall')+'\'';if(a.organization)where+=' AND "organization"=\''+esc(a.organization.toLowerCase())+'\'';if(a.openOnly)where+=' AND "license"!=\'Proprietary\'';
   const r=await filter(http,arena,'latest',where,'"rank"',a.count||50);if(!r.length)throw Error('No rows for arena '+arena+', category '+(a.category||'overall')+' (see the categories tool).');
   return {source:'LMArena leaderboard ('+arena+', '+(a.category||'overall')+'), published '+r[0].leaderboard_publish_date+', CC BY 4.0',rows:r.map((x:any)=>({rank:x.rank,model:x.model_name,organization:x.organization,license:x.license,rating:r1(x.rating),ratingLower:r1(x.rating_lower),ratingUpper:r1(x.rating_upper),votes:x.vote_count,published:x.leaderboard_publish_date}))};}),
 aiTool('categories','The categories of one arena with the number of models ranked in each.',{arena:opt(str('Arena (default text).',40))},
  async(a,{http})=>{const s=await get(http,DS+'statistics?'+Q+'&config='+encodeURIComponent(a.arena||'text')+'&split=latest',24*3600_000);const c=(s.statistics||[]).find((x:any)=>x.column_name==='category');const f=c?.column_statistics?.frequencies||{};
   return {source:'LMArena leaderboard ('+(a.arena||'text')+')',rows:Object.entries<number>(f).sort((x,z)=>z[1]-x[1]).map(([k,n])=>({category:k,models:n}))};}),
 aiTool('history','One model\'s rating and rank on every published leaderboard.',{model:str('Model name exactly as on the board (e.g. gpt-4o-2024-05-13, Gemini 4 Neon (High)).',100),arena:opt(str('Arena (default text).',40)),category:opt(str('Category (default overall).',70))},
  async(a,{http})=>{const r=await filter(http,a.arena||'text','full','"model_name"=\''+esc(a.model)+'\' AND "category"=\''+esc(a.category||'overall')+'\'','"leaderboard_publish_date"',500);if(!r.length)throw Error('No published boards list '+a.model+' (names must match exactly; see leaderboard).');
   return {source:'LMArena leaderboard history ('+(a.arena||'text')+', '+(a.category||'overall')+')',rows:r.map((x:any)=>({published:x.leaderboard_publish_date,model:x.model_name,rank:x.rank,rating:r1(x.rating),votes:x.vote_count}))};}),
]};
})();

// SWE-bench leaderboards (studied 2026-12-03): github.com/SWE-bench/swe-bench.github.io data/leaderboards.json (about
// 4 MB; boards Verified, Lite, Test, Multilingual, Multimodal; repository licence CC BY-NC 4.0).
export const sweBench:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://raw.githubusercontent.com/SWE-bench/swe-bench.github.io/master/data/leaderboards.json';
const BOARDS=['Verified','Lite','Test','Multilingual','Multimodal'];
const tf=(v:any)=>{const t=String(v).toLowerCase();return t==='true'?'yes':t==='false'?'no':null;};
const nz=(v:any)=>v==null||v==='None'||v===''||v===false?null:v;
const n=(v:any)=>{const x=Number(nz(v));return nz(v)==null||!Number.isFinite(x)?null:x;};
const d8=(v:any)=>{const s=String(nz(v)||'');return /^\d{8}$/.test(s)?s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6):s||null;};
const load=async(http:any)=>{const j=await http.json(URL,{cacheMs:24*3600_000,timeoutMs:120_000});const L=j?.leaderboards||[];if(!L.length)throw Error('SWE-bench leaderboards file not as expected.');return L;};
const row=(r:any)=>({system:r.name,model:nz(r.model_display),modelOrg:nz(r.model_org),agent:nz(r.agent),agentOrg:nz(r.agent_org),resolvedPercent:n(r.resolved),date:nz(r.date),modelReleased:d8(r.model_release_date),costPerTask:n(r.instance_cost)!=null?Math.round(n(r.instance_cost)!*1000)/1000:null,openWeightModel:tf(r.os_model),openSourceSystem:tf(r.os_system),verifiedBySweBench:tf(r.checked),site:nz(r.site)});
return {id:'swebench',name:'SWE-bench leaderboards',description:'SWE-bench, the benchmark of AI systems fixing real GitHub issues in Python (and other languages) repositories: share of tasks resolved by each submitted agent and model on the Verified, Lite, full Test, Multilingual and Multimodal boards, with date, model maker, cost per task and whether model and system are open.',tools:[
 aiTool('leaderboard','Submissions on one SWE-bench board ranked by share of tasks resolved.',{board:opt(oneOf(BOARDS,'Board (default Verified, 500 human-checked tasks).')),query:opt(str('Text in system, model or organisation.',60)),openWeights:opt(A.bool('Only submissions using open-weight models.')),since:opt(str('Submitted on or after YYYY-MM-DD.',10)),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{const b=(await load(http)).find((x:any)=>x.name===(a.board||'Verified'));if(!b)throw Error('No board '+a.board);let r=(b.results||[]).map(row);
   if(a.query){const t=a.query.toLowerCase();r=r.filter((x:any)=>[x.system,x.model,x.modelOrg,x.agent,x.agentOrg].join(' ').toLowerCase().includes(t));}if(a.openWeights)r=r.filter((x:any)=>x.openWeightModel==='yes');if(a.since)r=r.filter((x:any)=>String(x.date||'')>=a.since!);
   r=[...r].sort((x:any,z:any)=>(z.resolvedPercent??-1)-(x.resolvedPercent??-1));
   return {source:'SWE-bench '+b.name+' leaderboard (swebench.com, CC BY-NC 4.0)',rows:r.slice(0,a.count||50).map((x:any,i:number)=>({rank:i+1,...x}))};}),
 aiTool('models','Models ranked by their best result on one board (any agent).',{board:opt(oneOf(BOARDS,'Board (default Verified).')),count:opt(int('How many (default 50).',1,500))},
  async(a,{http})=>{const b=(await load(http)).find((x:any)=>x.name===(a.board||'Verified'));if(!b)throw Error('No board '+a.board);const m=new Map<string,any>();
   for(const x of (b.results||[]).map(row)){if(!x.model||x.resolvedPercent==null)continue;const o=m.get(x.model);if(!o||x.resolvedPercent>o.resolvedPercent)m.set(x.model,{...x,submissions:(o?.submissions||0)+1});else o.submissions++;}
   return {source:'SWE-bench '+b.name+' leaderboard, best submission per model (CC BY-NC 4.0)',rows:[...m.values()].sort((x,z)=>z.resolvedPercent-x.resolvedPercent).slice(0,a.count||50).map((x,i)=>({rank:i+1,model:x.model,modelOrg:x.modelOrg,bestResolvedPercent:x.resolvedPercent,bestSystem:x.system,date:x.date,submissions:x.submissions,openWeightModel:x.openWeightModel}))};}),
]};
})();

// Aider LLM leaderboards (studied 2026-12-03): YAML result files in github.com/Aider-AI/aider (Apache 2.0)
// aider/website/_data/polyglot_leaderboard.yml (225 Exercism exercises in six languages) and edit_leaderboard.yml.
export const aiderBench:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://raw.githubusercontent.com/Aider-AI/aider/main/aider/website/_data/';
// The files are a flat YAML list of "key: value" maps; parsed here without a YAML library.
const parse=(t:string)=>{const out:Record<string,string>[]=[];let cur:Record<string,string>|null=null;for(const line of t.split('\n')){const m=/^(- |  )([A-Za-z_0-9]+):\s*(.*)$/.exec(line);if(!m)continue;if(m[1]==='- '){cur={};out.push(cur);}if(cur)cur[m[2]]=m[3].replace(/^['"]|['"]$/g,'');}return out;};
const num=(v?:string)=>{const x=Number(v);return v==null||v===''||!Number.isFinite(x)?null:x;};
return {id:'aider_bench',name:'Aider LLM coding leaderboards',description:'Aider\'s benchmarks of how well language models edit code: the polyglot benchmark (225 hard Exercism exercises in C++, Go, Java, JavaScript, Python and Rust) and the older Python editing benchmark, with pass rate after one and two tries, share of well-formed edits, edit format, cost and time per case.',tools:[
 aiTool('leaderboard','Models ranked by pass rate (after two tries) on an Aider benchmark.',{benchmark:opt(oneOf(['polyglot','edit'],'Benchmark (default polyglot).')),query:opt(str('Text in the model name.',60)),count:opt(int('How many (default 50, up to 500).',1,500))},
  async(a,{http})=>{const f=(a.benchmark||'polyglot')==='edit'?'edit_leaderboard.yml':'polyglot_leaderboard.yml';const rows=parse(String(await (http as any).text(B+f,{cacheMs:24*3600_000,timeoutMs:60_000})));if(rows.length<20)throw Error('Aider leaderboard parsed to only '+rows.length+' rows.');
   let r=rows.map(x=>({model:x.model,passRate2:num(x.pass_rate_2),passRate1:num(x.pass_rate_1),wellFormedPercent:num(x.percent_cases_well_formed),editFormat:x.edit_format||null,totalCostUsd:num(x.total_cost),secondsPerCase:num(x.seconds_per_case),testCases:num(x.test_cases),date:x.date||null,command:x.command||null}));
   if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>String(x.model).toLowerCase().includes(t));}r.sort((x,z)=>(z.passRate2??-1)-(x.passRate2??-1));
   return {source:'Aider '+(a.benchmark||'polyglot')+' leaderboard (aider.chat)',rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
]};
})();
