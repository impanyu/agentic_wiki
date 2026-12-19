import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
// A source the source layer's agent declares (app/raw/declared.ts): a complete spec whose operations say how they are
// called; no code. The pure parts: what makes a spec complete, and how a call's address is filled.
const load=async(f,pre='')=>import('data:text/javascript;base64,'+Buffer.from(ts.transpile(pre+readFileSync(f,'utf8').replace(/^import .*;$/gm,'').replace(/^export (type )?\{[^}]*\} from .*;$/gm,''),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
const spec=await load('sources/spec.ts');globalThis.__specProblems=spec.specProblems;
const m=await load('app/raw/declared.ts','const specProblems=globalThis.__specProblems;\n');
const good=()=>({id:'example_stats',name:'Example Statistics',publisher:'Example Office',firstHand:true,homepage:'https://stats.example.org',terms:{licence:'CC BY 4.0',use:'Any use with attribution.'},access:{auth:'none'},
 updates:'Yearly.',coverage:'Every region, from 2000.',
 operations:{regions:{means:'Each region\'s population for a year.',params:{year:{type:'integer',means:'The year.',example:'2024',required:true},country:{type:'string',means:'ISO2 code; all when left out.'}},
  returns:{shape:'records',fields:[{name:'region',means:'Region name'},{name:'population',means:'People',unit:'people'}]},examples:[{args:{year:2024},finds:'Every region in 2024.'}],
  call:{url:'https://stats.example.org/api/regions?year={year}&country={country}',format:'json',select:'data'}}},
 check:{operation:'regions',args:{year:2024},expect:{minRows:3,fields:['region','population']}}});
test('a complete declared source has no problems; what is missing is named',()=>{
 assert.deepEqual(m.declaredProblems(good(),new Set(['worldbank'])),[]);
 const p=x=>m.declaredProblems(x,new Set(['worldbank'])).join(' | ');
 let s=good();s.id='worldbank';assert.match(p(s),/written in code/);
 s=good();delete s.operations.regions.call;assert.match(p(s),/regions: call/);
 s=good();s.operations.regions.call.url='http://stats.example.org/x?year={year}&country={country}';assert.match(p(s),/https address/);
 s=good();s.operations.regions.call.url='https://stats.example.org/api?y={yr}&country={country}';assert.match(p(s),/uses \{yr\}/);assert.match(p(s),/parameter year is not used/);
 s=good();s.operations.regions.returns.fields[0].means='';assert.match(p(s),/region: means/);
 s=good();s.terms.licence='';assert.match(p(s),/licence/);
 s=good();s.via={provider:'worldbank',args:{}};assert.match(p(s),/via/);
});
test('the address of a call: values encoded, a parameter without a value left out',()=>{
 assert.equal(m.fillUrl('https://a.org/api/regions?year={year}&country={country}',{year:2024}),'https://a.org/api/regions?year=2024');
 assert.equal(m.fillUrl('https://a.org/api/{kind}/list?q={q}&n={n}',{kind:'lakes',q:'north & south',n:5}),'https://a.org/api/lakes/list?q=north%20%26%20south&n=5');
 assert.equal(m.fillUrl('https://a.org/x?c={c}',{c:['US','CA']}),'https://a.org/x?c=US%2CCA');
 assert.throws(()=>m.fillUrl('https://a.org/api/{kind}/list',{}),/path/);
});
