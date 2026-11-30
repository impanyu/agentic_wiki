import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
// A directory node's brief (for agents) never reaches readers: app/entity-db/topic-text.ts.
const src=ts.transpile(readFileSync('app/entity-db/topic-text.ts','utf8').replace(/^import .*;$/gm,''),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022});
const t=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));

test('reader text: descriptions pass, briefs and policies do not',()=>{
 assert.equal(t.readerText('Every basketball team compared and ranked on win percentage, championships and more.'),'Every basketball team compared and ranked on win percentage, championships and more.');
 assert.equal(t.readerText('Researchers ranked by verified public scholarly records.\n\nEntity: researcher — a person whose …'),'Researchers ranked by verified public scholarly records.');
 assert.equal(t.readerText('Cover solo recording artists worldwide; bands remain in the existing Bands topic.'),'');
 assert.equal(t.readerText('People is a reference of notable humans. The public page must use the platform title convention and may publish only after ingestion.'),'People is a reference of notable humans.');
 assert.equal(t.readerText(''),'');
});
test('split: a brief keeps the whole text, the description only the reader part',()=>{
 assert.deepEqual(t.splitTopicText('Lakes of the world, ranked by area and depth.'),{description:'Lakes of the world, ranked by area and depth.',brief:null});
 const s=t.splitTopicText('Lakes ranked by area.\n\nMembership: every lake over 1 km².');
 assert.equal(s.description,'Lakes ranked by area.');assert.match(s.brief,/Membership/);
});
test('purpose statements and labelled notes are not descriptions',()=>{
 assert.equal(t.readerText('Readers comparing the countries of Eastern Africa on population; completes the set of 22 UN subregions.'),'');
 assert.equal(t.readerText('Entity: researcher — a person whose notability is research.'),'');
});
test('a description keeps its reader sentences and loses its instructions',()=>{
 assert.equal(t.readerText('Water resources by country on availability, stress and quality. Cover the worldwide set using UN-Water and FAO AQUASTAT.'),'Water resources by country on availability, stress and quality.');
});
