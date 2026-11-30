import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
// Keys that name opposite things are never merged by the alignment (app/framework/data-align.ts).
const src=readFileSync('app/framework/data-align.ts','utf8');
const body=src.slice(src.indexOf('const QUALIFIERS'),src.indexOf('export function noMoreThan'));
const m=await import('data:text/javascript;base64,'+Buffer.from(ts.transpile(body,{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
test('start and end, first and last, entries and starts differ',()=>{
 for(const [a,b] of [['date_start_year','date_end_year'],['first_flight','last_flight'],['race_entries','race_starts'],['birth_date','death_date'],['latitude','longitude']])assert.equal(m.qualifiersDiffer(a,b),true,a+' vs '+b);
 assert.equal(m.qualifiersDiffer('area_km2','area'),false);
});
