import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';import {z} from 'zod';
const strip=p=>readFileSync(p,'utf8').replace(/^import .*;$/gm,'');const load=async s=>import('data:text/javascript;base64,'+Buffer.from(ts.transpile(s,{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
globalThis.catalogZ=z;
test('transport sends multipart bytes intact and rejects binary files in text mode',async()=>{
 const {EventEmitter}=await import('node:events'),{Readable}=await import('node:stream');let contentType='text/csv',disposition='',payload=Buffer.from('name,value\n北京,12'),sent;
 globalThis.textHttp={lookup:async()=>[{address:'203.0.113.10'}],sourceUrl:u=>new URL(u),publicIPv4:()=>true,request:(_url,options,callback)=>{const req=new EventEmitter();req.end=body=>{sent=body;queueMicrotask(()=>{const res=Readable.from([payload]);res.statusCode=200;res.headers={'content-type':contentType,'content-disposition':disposition};callback(res);});};return req;}};
 const h=await load('const {lookup,sourceUrl,publicIPv4,request}=globalThis.textHttp;\n'+strip('app/connectors/http.ts'));
 const body=Buffer.from('multipart bytes');const result=await h.remoteRequest('https://api.example.org/files/1/download/',{},body,undefined,'GET',true,{textResponse:true});assert.equal(sent,body);assert.equal(result.data.content,'name,value\n北京,12');
 contentType='application/octet-stream';disposition='attachment; filename="weather.json"';
 assert.equal((await h.remoteRequest('https://api.example.org/files/1/download/',{},undefined,undefined,'GET',true,{textResponse:true})).data.content,'name,value\n北京,12');
 payload=Buffer.from([0xff,0xfe,0x00]);await assert.rejects(h.remoteRequest('https://api.example.org/files/1/download/',{},undefined,undefined,'GET',true,{textResponse:true}),/Invalid connector response/);
 payload=Buffer.from('safe text');contentType='application/pdf';await assert.rejects(h.remoteRequest('https://api.example.org/files/1/download/',{},undefined,undefined,'GET',true,{textResponse:true}),/not a supported text/);
 delete globalThis.textHttp;
});

