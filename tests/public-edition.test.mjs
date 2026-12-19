import test from 'node:test';import {z} from 'zod';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';import ts from 'typescript';
// The public edition (rankwiki): public data only, read-only public pages, no connectors.
const load=async(file,prelude='')=>import('data:text/javascript;base64,'+Buffer.from(prelude+ts.transpile(readFileSync(file,'utf8').replace(/^import .*;$/gm,'').replace(/^export (type )?\{[^}]*\} from .*;$/gm,''),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));

test('public data sources validate arguments, refuse unknown sources and tools, and save large tables as datasets',async()=>{
 const reply=(url)=>url.includes('/search/repositories')?{total_count:1,items:[{full_name:'a/b',stargazers_count:5}]}:url.includes('rss.marketingtools')?{feed:{results:Array.from({length:50},(_,i)=>({id:String(i),name:'App '+i,artistName:'Dev',artworkUrl100:'https://x/100x100bb.png',url:'https://apps.apple.com/'+i}))}}:{total:1,results:[{id:'i1',title:'Parcels',type:'Feature Service'}]};
 globalThis.publicTest={httpsTransport:async(url)=>{globalThis.publicTest.last=url;return {status:200,headers:{},text:JSON.stringify(reply(url))};},callMcp:async()=>({}),discoverMcp:async()=>[{name:'ask_question',description:'Ask. More text.',inputSchema:{type:'object',properties:{repoName:{},question:{}},required:['repoName']}}],
  saveDataset:async(scope,input)=>{globalThis.publicTest.saved={scope,input};return {datasetId:'ds_test0000',title:input.title,source:input.source,rowCount:input.rows.length,columns:[],preview:input.rows.slice(0,8)};},datasetScope:ctx=>ctx.agent?.id||ctx.userId,z};
 const src=['sources/http.ts','sources/paces.ts','app/public-data/fetcher.ts','sources/normalize.ts','sources/base.ts',...readdirSync('sources/providers').filter(f=>f!=='index.ts').map(f=>'sources/providers/'+f),'sources/providers/index.ts','app/public-data/service.ts'].map(f=>readFileSync(f,'utf8')).join('\n');
 const m=await import('data:text/javascript;base64,'+Buffer.from('const {httpsTransport,callMcp,discoverMcp,saveDataset,datasetScope,z}=globalThis.publicTest;\n'+ts.transpile(src.replace(/^import .*;$/gm,'').replace(/^export (type )?\{[^}]*\} from .*;$/gm,''),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
 delete process.env.YOUTUBE_API_KEY;const ctx={userId:'u1',agent:{id:'ag1'}};
 await assert.rejects(m.callPublicSource('slack','send_message',{},ctx),/Unknown public source/);
 await assert.rejects(m.callPublicSource('github','delete_repo',{},ctx),/Unknown tool/);
 await assert.rejects(m.callPublicSource('github','search_repositories',{query:'x',count:99},ctx),/Invalid arguments/);
 await assert.rejects(m.callPublicSource('arcgis','query_layer',{url:'https://example.com/data.json'},ctx),/FeatureServer/);
 await assert.rejects(m.callPublicSource('youtube','search',{query:'x'},ctx),/Unknown public source/);
 const repos=await m.callPublicSource('github','search_repositories',{query:'topic:llm',count:3},ctx);
 assert.equal(repos.items[0].fullName,'a/b');assert.match(globalThis.publicTest.last,/per_page=3/);
 const items=await m.callPublicSource('arcgis','search_items',{query:'parcels'},ctx);
 assert.equal(items.items[0].page,'https://www.arcgis.com/home/item.html?id=i1');assert.match(decodeURIComponent(globalThis.publicTest.last),/access:public/);
 const small=await m.callPublicSource('appstore','top_charts',{chart:'top-free-apps',count:10},ctx);
 assert.equal(small.rows.length,10);assert.equal(small.dataset,undefined);
 const big=await m.callPublicSource('appstore','top_charts',{chart:'top-free-apps',count:50},ctx);
 assert.equal(big.rows,undefined);assert.equal(big.dataset.datasetId,'ds_test0000');assert.equal(big.rowCount,50);assert.match(big.note,/50 rows saved as dataset ds_test0000/);
 assert.equal(globalThis.publicTest.saved.scope,'ag1');assert.equal(globalThis.publicTest.saved.input.rows[0].rank,1);
 const catalog=await m.listPublicSources(undefined,'');
 assert.ok(catalog.sources.length>=18);assert.ok(!catalog.sources.some(s=>s.id==='youtube'));
 assert.ok(catalog.sources.find(s=>s.id==='wikidata').tools.includes('sparql(query, limit?)'));
 assert.deepEqual(catalog.sources.find(s=>s.id==='deepwiki').tools,['ask_question(repoName, question?)']);
 const one=await m.listPublicSources(undefined,'worldbank');
 assert.equal(one.tools[0].inputSchema.required[0],'indicator');
 await assert.rejects(m.listPublicSources(undefined,'nope'),/Unknown public source/);
 assert.deepEqual(m.publicSourceTools[0].parameters.required,['source']);
});

test('a chosen language stays: bare page addresses open in it, files, sign-in and English stay put',async()=>{
 const prelude=`const NextResponse={redirect:(url,status)=>({url:String(url),status,headers:new Map()})};const DEFAULT_LOCALE='en';const isLocale=s=>['en','zh','fr'].includes(s);\n`;
 const {languageRedirect}=await load('proxy.ts',prelude);
 const req=(path,lang,method='GET')=>{const u=new URL('https://x.test'+path);return {method,cookies:{get:k=>k==='rw-lang'&&lang?{value:lang}:undefined},nextUrl:{pathname:u.pathname,clone:()=>new URL(u)}};};
 assert.equal(languageRedirect(req('/rankings/countries?rank=gdp','zh')).url,'https://x.test/zh/rankings/countries?rank=gdp');
 assert.equal(languageRedirect(req('/','zh')).url,'https://x.test/zh');
 assert.equal(languageRedirect(req('/e/74/china','zh')).status,307);
 for(const [path,lang,method] of [['/rankings/x','en'],['/rankings/x',undefined],['/rankings/x','xx'],['/rankings/x/data.csv','zh'],['/rankings/x/history.json','zh'],['/auth/google','zh'],['/admin','zh'],['/search','zh','POST']])
  assert.equal(languageRedirect(req(path,lang,method)),null,path+' '+lang);
});
