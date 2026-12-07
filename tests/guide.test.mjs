import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
// The guide (app/framework/front.ts): when the program is sure by itself — every word typed is explained by one
// candidate page — no model is asked; one word left unexplained and it does not decide.
const m=await import('data:text/javascript;base64,'+Buffer.from(ts.transpile(readFileSync('app/framework/front.ts','utf8'),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
const pages=[{href:'/geography/countries',kind:'ranking',title:'Countries of the World Rankings'},{href:'/geography/lakes-ranking/americas/canada',kind:'ranking',title:'Lake Rankings in Canada'},
 {href:'/geography/countries/africa',kind:'ranking',title:'Countries in Africa'},{href:'/e/12/china',kind:'member',title:'China'}];
const classes=[{class:'country',fields:[{key:'life_expectancy_years'},{key:'population'},{key:'population_density'},{key:'gdp'},{key:'gdp_per_capita'}]},{class:'lake',fields:[{key:'area'},{key:'max_depth'}]}];
test('every word explained by one page: the program gives it, with the field to order by',()=>{
 assert.deepEqual(m.sure('which countries have the highest life expectancy',pages,classes),{href:'/geography/countries',title:'Countries of the World Rankings',rank:'life_expectancy_years'});
 assert.deepEqual(m.sure('largest lakes in Canada by area',pages,classes),{href:'/geography/lakes-ranking/americas/canada',title:'Lake Rankings in Canada',rank:'area'});
 assert.deepEqual(m.sure('countries in Africa',pages,classes),{href:'/geography/countries/africa',title:'Countries in Africa'});
 // The field named is the nearest one: "population" is population, not population density.
 assert.equal(m.sure('countries in africa by population',pages,classes).rank,'population');
});
test('a word left unexplained: the program does not decide',()=>{
 assert.equal(m.sure('the population number on the China page is wrong, it shows last decade\'s figure',pages,classes),null);
 assert.equal(m.sure('best pizza restaurants on Mars',pages,classes),null);
 assert.equal(m.sure('countries with nuclear weapons',pages,classes),null);
 assert.equal(m.sure('population of China',pages,classes),null); // a member page takes no ordering
 assert.equal(m.sure('哪些国家预期寿命最高',pages,classes),null);
});
