import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';import {pathToFileURL} from 'node:url';import ts from 'typescript';
// The Sources layer: request outcomes per host (health), the register's status and access route (registry), and the
// automatic headless rendering of JavaScript-built pages (page-load).
const dir='node_modules/.cache/sources-layer-test';mkdirSync(dir,{recursive:true});
const emit=(f,out,fix=s=>s)=>writeFileSync(dir+'/'+out,fix(ts.transpile(readFileSync(f,'utf8'),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})));
emit('app/sources/health.ts','health.mjs');
emit('app/sources/registry.ts','registry.mjs',s=>s.replace("from './health'","from './health.mjs'"));
emit('app/data-tools/page-load.ts','page-load.mjs',s=>s.replace(/import \{ ?sourceText ?\} from '@\/app\/url-content\/fetch';/,"const sourceText=h=>h.replace(/<script[\\s\\S]*?<\\/script>/gi,' ').replace(/<[^>]+>/g,' ');"));
const h=await import(pathToFileURL(dir+'/health.mjs').href),r=await import(pathToFileURL(dir+'/registry.mjs').href),p=await import(pathToFileURL(dir+'/page-load.mjs').href);
test('request outcomes by HTTP status and host',()=>{
 assert.equal(h.outcomeOf(200),'ok');assert.equal(h.outcomeOf(403),'denied');assert.equal(h.outcomeOf(401),'denied');
 assert.equal(h.outcomeOf(429),'limited');assert.equal(h.outcomeOf(500),'failed');assert.equal(h.outcomeOf(null),'failed');
 assert.equal(h.hostOf('https://www.Example.org/a?b=1'),'example.org');assert.equal(h.hostOf('nope'),'');
});
test('source status over 7 days',()=>{
 const s=(c,ok,d,l,f,rec=0,fail=0)=>r.statusOf({calls7:c,ok7:ok,denied7:d,limited7:l,failed7:f},rec,fail);
 assert.equal(s(10,9,1,0,0),'ok');assert.equal(s(10,2,8,0,0),'blocked');assert.equal(s(10,3,0,7,0),'limited');
 assert.equal(s(10,2,0,0,8),'down');assert.equal(s(10,5,2,0,3),'degraded');assert.equal(s(0,0,0,0,0,2,2),'failing');
 assert.equal(s(0,0,0,0,0,2,0),'idle');assert.equal(s(10,9,1,0,0,3,3),'failing');
});
test('access route of a source',()=>{
 assert.equal(r.accessOf('call_public_source',''),'api');
 assert.equal(r.accessOf('fetch_data','https://example.org/data/all.csv'),'bulk');
 assert.equal(r.accessOf('fetch_data','https://api.example.org/v2/items?format=json'),'api');
 assert.equal(r.accessOf('extract_tables','https://en.wikipedia.org/wiki/List'),'page');
 assert.equal(r.accessOf('extract_fields','https://shop.example/p/1',true),'render');
 assert.equal(r.accessOf('fetch_data','https://web.archive.org/web/2024/https://x.org'),'archive');
});
test('JavaScript-built pages are recognised as shells',()=>{
 assert.equal(p.jsShell('<html><body><div id="root"></div><script src=a.js></script></body></html>'),true);
 assert.equal(p.jsShell('<html><body><noscript>You need to enable JavaScript to run this app.</noscript><div id="x"></div><script></script></body></html>'),true);
 assert.equal(p.jsShell('<html><body><script></script><script></script><script></script><p>Loading</p></body></html>'),true);
 assert.equal(p.jsShell('<html><body><table>'+'<tr><td>Row with some words in it</td><td>123</td></tr>'.repeat(120)+'</table><script></script></body></html>'),false);
 assert.equal(p.jsShell(''),false);
 p.rememberRender('https://spa.example/x');assert.equal(p.hostNeedsRender('https://spa.example/other'),true);assert.equal(p.hostNeedsRender('https://plain.example/'),false);
});
emit('app/sources/social.ts','social.mjs');
const so=await import(pathToFileURL(dir+'/social.mjs').href);
test('social follower counts: latest per platform, stale and implausible ones dropped',()=>{
 const y=new Date().getUTCFullYear();
 const m=so.latestFollowers([
  {item:'Q1',n:1000,date:(y-1)+'-01-01T00:00:00Z',q:'P2002'},{item:'Q1',n:2000,date:y+'-02-01T00:00:00Z',q:'P6552'},
  {item:'Q1',n:500,date:y+'-01-01T00:00:00Z',q:'P2003'},{item:'Q1',n:9,date:(y-10)+'-01-01T00:00:00Z',q:'P7085'},
  {item:'Q1',n:7,date:y+'-01-01T00:00:00Z',q:null},{item:'Q2',n:5e9,date:y+'-01-01T00:00:00Z',q:'P2397'},{item:'Q2',n:12.5,date:y+'-01-01T00:00:00Z',q:'P2397'}]);
 assert.deepEqual([...m.get('Q1').entries()].map(([p,v])=>[p,v.n]).sort(),[['instagram',500],['x',2000]]);
 assert.equal(m.has('Q2'),false);
 assert.equal(so.FOLLOWER_METRIC.youtube,'youtube_subscribers');
 assert.ok(r.SOCIAL_PLATFORMS.some(p=>p.host==='graph.facebook.com')&&r.SOCIAL_PLATFORMS.every(p=>p.env.length&&p.needs));
});
emit('app/sources/wikidata-units.ts','wikidata-units.mjs');
const wu=await import(pathToFileURL(dir+'/wikidata-units.mjs').href);
test('Wikidata quantities are converted from their recorded unit',()=>{
 assert.equal(wu.convert('+3240','http://www.wikidata.org/entity/Q35852','km2'),32.4);// hectares
 assert.equal(wu.convert('82350','http://www.wikidata.org/entity/Q712226','km2'),82350);
 assert.equal(Math.round(wu.convert('1000','http://www.wikidata.org/entity/Q3710','m')),305);// feet
 assert.equal(wu.convert('5','http://www.wikidata.org/entity/Q828224','km'),5);
 assert.equal(wu.convert('5','1','km2'),null);
 assert.equal(wu.pickStatement([{rank:'normal',mainsnak:{datavalue:{value:{amount:'1'}}}},{rank:'preferred',mainsnak:{datavalue:{value:{amount:'2'}}}}]).mainsnak.datavalue.value.amount,'2');
});
writeFileSync(dir+'/link-check.mjs',ts.transpile(readFileSync('app/ops/link-check.ts','utf8'),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}).replace(/^import .*$/mg,''));
const lc=await import(pathToFileURL(dir+'/link-check.mjs').href);
test('presentation checks: internal ids shown to readers, Rank by choices',()=>{
 assert.deepEqual(lc.rawIds('<h1>Lakes Rankings in Q48</h1><p>Infiniti Q50 review</p><a>Q1644978</a><script>var Q12345=1</script>').sort(),['Q1644978','Q48']);
 assert.deepEqual(lc.rawIds('<p>Sales in Q3 2025 rose</p>'),[]);
 assert.deepEqual(lc.rankOptions('<select><option value="latest">latest</option><option value="2012">2012</option></select><select><option value="area_km2">Area</option><option value="elevation_m">E</option></select>'),['area_km2','elevation_m']);
});
writeFileSync(dir+'/checks.mjs',ts.transpile(readFileSync('app/work/checks.ts','utf8'),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}).replace(/^import .*$/mg,''));
const ck=await import(pathToFileURL(dir+'/checks.mjs').href);
test('a check is a kind of problem found everywhere, new, and not a query for looking around',()=>{
 const ex=[{id:'agent-failed-data-loading-recipes',title:'Failed data loading recipes',sql:'select type target from recipes where status=\'failed\'',created_by:'agent:collector'}];
 assert.match(ck.checkProposalProblem({title:'List all rankings with their type',sql:'select 1',found:3},ex),/looking around/);
 assert.match(ck.checkProposalProblem({title:'City population missing',sql:"select id target from entities where type = 'city'",found:3},ex),/one class/);
 assert.match(ck.checkProposalProblem({title:'Rankings with empty criteria',sql:'select slug target from rankings',found:0},ex),/finds nothing/);
 assert.match(ck.checkProposalProblem({title:'Failed MLS data loading recipes',sql:'select 2',found:4},ex),/exists already/);
 assert.equal(ck.checkProposalProblem({title:'Measures whose sources disagree tenfold',sql:'select type target from observations',found:12},ex),null);
});
writeFileSync(dir+'/template-init.mjs',ts.transpile(readFileSync('app/work/template-init.ts','utf8'),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}).replace(/^import .*$/mg,''));
const ti=await import(pathToFileURL(dir+'/template-init.mjs').href);
test('a class template is accepted with enough sourced fields, not counting restated inherited ones',()=>{
 const f=(key,kind='metric',src=true)=>({key,kind,sources:src?[{url:'https://x.org',name:'X',field:'f',access:'open'}]:[],source_needed:!src&&kind==='attribute'});
 const spec={audience:'',ranking_criteria:[],composites:[],fields:[...Array.from({length:30},(_,i)=>f('m'+i)),...Array.from({length:12},(_,i)=>f('a'+i,'attribute',false)),f('population')]};
 assert.equal(ti.templateProblem(spec,new Set(['population']),{fields:50,metrics:15},{fields:10,metrics:5}),null);
 assert.match(ti.templateProblem(spec,new Set(['population']),{fields:80,metrics:25},{fields:10,metrics:5}),/52 fields/);
 assert.match(ti.templateProblem({...spec,fields:[...spec.fields,f('m99','metric',false)]},new Set(),{fields:10,metrics:5},{fields:0,metrics:0}),/neither a source/);
});
test('a template field written as one line is read back',()=>{
 assert.deepEqual(ti.parseFieldLine('median_age|metric|years|none|demography'),{key:'median_age',kind:'metric',unit:'years',order:'none',aspect:'demography',values:[]});
 assert.equal(ti.parseFieldLine('governor_party|attribute|||politics').kind,'attribute');
 assert.equal(ti.parseFieldLine('Bad Key|metric'),null);
});
test('a source as a tool: its address template filled from parameters',async()=>{
 writeFileSync(dir+'/profiles.mjs',ts.transpile(readFileSync('app/sources/profiles.ts','utf8'),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}).replace(/^import .*$/mg,''));
 const pr=await import(pathToFileURL(dir+'/profiles.mjs').href);
 assert.equal(pr.fillTemplate('https://api.worldbank.org/v2/country/{country}/indicator/{indicator}?date={year}&format=json',{country:'CHN',indicator:'SP.POP.TOTL',year:'2023'}),'https://api.worldbank.org/v2/country/CHN/indicator/SP.POP.TOTL?date=2023&format=json');
});
test('the Sources layer describes any structure, nested or not',async()=>{
 writeFileSync(dir+'/get.mjs',ts.transpile(readFileSync('app/sources/get.ts','utf8'),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}).replace(/^import .*$/mg,''));
 const g=await import(pathToFileURL(dir+'/get.mjs').href);
 const s=[{name:'A',price:{amount:5,currency:'USD'},tags:['x']},{name:'B',price:{amount:7.5,currency:'EUR'},tags:[]},{name:'C',price:null}].map(r=>g.inferSchema(r)).reduce(g.mergeSchema);
 assert.equal(s.type,'object');assert.equal(s.properties.price.type,'object');assert.equal(s.properties.price.properties.amount.type,'number');
 assert.equal(s.properties.tags.type,'array');assert.equal(s.properties.tags.items.type,'string');
 assert.equal(g.mergeSchema({type:'string'},{type:'number'}).type,'mixed');
});
