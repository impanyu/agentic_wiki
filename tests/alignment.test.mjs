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
