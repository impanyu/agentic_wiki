import {readFileSync,readdirSync} from 'node:fs';import ts from 'typescript';
const load=p=>import('data:text/javascript;base64,'+Buffer.from(ts.transpile(readFileSync(p,'utf8').replace(/^import .*;$/gm,''),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
globalThis.rawSpecTest={z:(await import('zod')).z};
const files=['public-data/fetcher.ts','public-data/normalize.ts','public-data/sources.ts',...readdirSync('app/raw/providers').filter(f=>f!=='index.ts').map(f=>'raw/providers/'+f),'raw/providers/index.ts'];
const src=files.map(f=>readFileSync('app/'+f,'utf8')).join('\n');
const m=await import('data:text/javascript;base64,'+Buffer.from('const {z}=globalThis.rawSpecTest;\n'+ts.transpile(src.replace(/^import .*;$/gm,''),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022})).toString('base64'));
const providers=[...m.FIXED_SOURCES,...m.RAW_PROVIDERS];const seen=new Set();
let undescribedArgs=0,reqMismatch=0,missingOps=0;
for(const f of readdirSync('app/raw/sources').filter(f=>f.endsWith('.ts')))for(const s of Object.values(await load('app/raw/sources/'+f))){
 const p=providers.find(x=>x.id===s.id);seen.add(s.id);
 for(const t of p.tools){const o=s.operations[t.name];if(!o){missingOps++;console.log('OP',s.id+'.'+t.name);continue;}
  for(const [k,a] of Object.entries(t.args)){if(!(k in o.params)){undescribedArgs++;console.log('ARG',s.id+'.'+t.name+'.'+k);}
   else if(!!o.params[k].required!==!a.optional){reqMismatch++;console.log('REQ',s.id+'.'+t.name+'.'+k,'spec',!!o.params[k].required,'tool',!a.optional);}}}
}
console.log('providers without spec:',providers.filter(p=>!seen.has(p.id)).map(p=>p.id+'('+(p.tools?.length??'mcp')+')').join(' '));
console.log({undescribedArgs,reqMismatch,missingOps});
