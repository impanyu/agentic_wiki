import './edition-globals.mjs';import {Script} from 'node:vm';
globalThis.reviewDraftCode=async()=>{};globalThis.assertReviewed=async()=>({approved:true,issues:[],summary:''});globalThis.checkFrontendSyntax=async a=>{const {Script}=await import('node:vm');try{new Script(a.javascript);}catch{throw Error('Frontend JavaScript syntax error in main.js');}};
globalThis.chartBlockErrors=()=>[];
globalThis.editScript=Script;
import {customDesign} from './fixtures/custom-style.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';import ts from 'typescript';import {z} from 'zod';
const load=async s=>import('data:text/javascript;base64,'+Buffer.from(ts.transpile(readFileSync('app/page-permissions.ts','utf8').replace(/import [\s\S]*?from ['"][^'"]+['"];?/g,'')+'\n'+s,{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
const strip=p=>readFileSync(p,'utf8').replace(/import [\s\S]*?from ['"][^'"]+['"];?/g,'');
test('session routing table records question-to-session bindings independently per user',async()=>{
 const db=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'));
 db.exec("INSERT INTO pages(id,owner_id,question,title,summary,body,category,sources,visibility,created_at,kind) VALUES('chat','alice','Career planning','Career','','','Chat','[]','public','now','dynamic');INSERT INTO questions(id,page_id,normalized,question,embedding,created_at,routing_scope) VALUES('q','chat','career planning','Career planning','[]','now','session')");
 globalThis.sessionDb=()=>({prepare:sql=>({bind:(...args)=>({first:async()=>db.prepare(sql).get(...args),run:async()=>db.prepare(sql).run(...args)})})});const s=await load('const database=globalThis.sessionDb;\n'+strip('app/chat/session.ts'));
 const alice=await s.ensurePageSession('chat','alice');await s.rememberSessionRoutes('chat','alice',alice.id);const again=await s.ensurePageSession('chat','alice');assert.equal(again.id,alice.id);
 const bob=await s.ensurePageSession('chat','bob');await s.rememberSessionRoutes('chat','bob',bob.id);assert.notEqual(alice.id,bob.id);assert.equal(db.prepare('SELECT count(*) n FROM session_routes').get().n,2);assert.equal(db.prepare("SELECT session_id FROM session_routes WHERE owner_id='alice' AND question_id='q'").get().session_id,alice.id);db.close();delete globalThis.sessionDb;
});