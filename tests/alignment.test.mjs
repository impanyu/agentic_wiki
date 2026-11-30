import test from 'node:test';import assert from 'node:assert/strict';
const {matchColumn,valuesFit,norm}=await import('../app/framework/alignment.ts');
const {COMMON_CLASSES}=await import('../app/framework/common-classes.ts');
const fields=[...COMMON_CLASSES.thing.fields,...COMMON_CLASSES.place.fields];
const pick=(col,s=[])=>matchColumn(col,s,fields).decided?.key||null;
test('normalizes column names',()=>{assert.equal(norm('countryLabel'),'country label');assert.equal(norm('Area_(km²)'),'area km²');});
test('matches synonyms by match words',()=>{
 assert.equal(pick('Total Population',[1200,3400]),'population');
 assert.equal(pick('lat',['51.5','40.1']),'latitude');
 assert.equal(pick('zip',['68508']),'postal_code');
 assert.equal(pick('countryLabel',['France','Spain']),'country');
 assert.equal(pick('countryiso3code',['FRA','ESP']),'country_iso3');
 assert.equal(pick('Area (km2)',[100,200]),'area');
});
test('exclusion words block near misses',()=>{
 assert.equal(pick('population density',[120,30]),null);
 assert.equal(pick('population growth rate',[1.2]),null);
 assert.equal(pick('water area',[12]),null);
});
test('values must fit the field',()=>{
 assert.equal(pick('population',['many','few']),null);
 assert.ok(valuesFit({key:'website',kind:'attribute',type:'url'},['https://a.org','www.b.com']));
 assert.ok(!valuesFit({key:'country_iso3',kind:'attribute',type:'code'},['France','Spain']));
});
test('unknown columns stay undecided',()=>{assert.equal(pick('dbXrefs',['x']),null);assert.equal(pick('servtype_desc',['a']),null);});
test('Sources layer tidies SDMX: standard names, the value named after the flow, numbers, bookkeeping dropped',async()=>{
 const {tidySdmx}=await import('../app/sources/protocols.ts');
 const t=tidySdmx([{DATAFLOW:'ILO:DF_UNE',REF_AREA:'DEU',SEX:'SEX_T',TIME_PERIOD:'2023',OBS_VALUE:'2.978',UNIT_MEASURE:'PT',OBS_STATUS:''}],'DF_UNE','Unemployment rate by sex and age');
 assert.deepEqual(t.rows[0],{place:'DEU',sex:'SEX_T',period:'2023',unemployment_rate_by_sex_and_age:2.978,unit:'PT',status:null});
 assert.equal(t.columns.find(c=>c.name==='unemployment_rate_by_sex_and_age').unit,'PT');
});
test('template cleanup plans: style keys, own fields meaning an inherited one, own duplicates; qualified fields stay',async()=>{
 const {readFileSync,writeFileSync,mkdirSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {pathToFileURL}=await import('node:url');const dir=pathToFileURL(tmpdir()+'/align-test/');mkdirSync(dir,{recursive:true});
 writeFileSync(new URL('template-clean.ts',dir),readFileSync(new URL('../app/framework/template-clean.ts',import.meta.url),'utf8').replace("from './alignment'","from '"+new URL('../app/framework/alignment.ts',import.meta.url).href+"'"));
 const {planClass}=await import(new URL('template-clean.ts',dir).href);
 const inh=[{key:'population',kind:'metric',unit:'people',match:['population']},{key:'width_mm',kind:'metric',unit:'mm'},{key:'country',kind:'attribute'}];
 const own=[{key:'annualVisitors',kind:'metric'},{key:'total_population',kind:'metric'},{key:'beam_width_mm',kind:'metric'},{key:'acquisition_count_5y',kind:'metric'},{key:'acquisitions_count_5y',kind:'metric'},{key:'country',kind:'attribute'},{key:'country_count',kind:'metric'}];
 const p=planClass(own,inh).map(m=>m.from+'→'+m.to+':'+m.why).sort();
 assert.deepEqual(p,['acquisitions_count_5y→acquisition_count_5y:own','annualVisitors→annual_visitors:style','total_population→population:inherited']);
});
test('REST parameters become a query: where with operators and lists, sort direction, paging',async()=>{
 const {parseListParams}=await import('../app/framework/rest-params.ts');
 const q=parseListParams(new URLSearchParams('fields=gdp,population&sort=-gdp&where[continent]=Asia&where[population][gt]=1000000&where[region]=East,South&limit=500&offset=20&q=island'));
 assert.deepEqual(q,{fields:['gdp','population'],sort:'gdp desc',where:{continent:'Asia',population:{'>':1000000},region:['East','South']},search:'island',limit:200,offset:20});
});
test('the address grammar: a plain field=value is a condition, field[gt]= a comparison, reserved words are the query\'s own',async()=>{
 const {parseListParams}=await import('../app/framework/rest-params.ts');
 const q=parseListParams(new URLSearchParams('country=Canada&area[gte]=1000&sort=-area&fields=area&ranking=largest-lakes&period=2020&limit=5'));
 assert.deepEqual(q,{fields:['area'],sort:'area desc',where:{country:'Canada',area:{'>=':1000},ranking:'largest-lakes'},period:'2020',limit:5,offset:0});
});
test('project API templates: {param} placeholders filled, whole-string ones keep the value',async()=>{
 const {fill}=await import('../app/framework/rest-params.ts');
 assert.deepEqual(fill({find:'building',where:{country:'{country}',height:{'>':'{min}'}},title:'Tallest in {country}'},{country:'Japan',min:'200'}),{find:'building',where:{country:'Japan',height:{'>':200}},title:'Tallest in Japan'});
});
