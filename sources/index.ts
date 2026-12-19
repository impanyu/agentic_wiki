import type {NativeSource,SourceExits} from '../platform/application';
import {LIBRARY_SPECS} from './registry';import {RAW_PROVIDERS} from './providers/index';import {FIXED_SOURCES,parseToolArgs,type ProviderDef} from './base';
import {HOST_PACES} from './paces';import {PublicHttpError,type Http} from './http';import {throughDoor} from './door';import type {SourceSpec} from './spec';
// The source library: sources studied one by one and written in code, offered to a platform that installs this
// library. Each has a specification (specs/: who publishes it, under what licence, its operations with their
// parameters and returned fields, a live check) and an implementation (providers/) that reaches the outside only
// through the Http it is handed — under the platform, the platform's one door.
//
//   install({sources: sourceLibrary()})      (install is the platform's, application.ts)
//
// Nothing is in a platform's database until an administrator brings a source there (source.install).
type Row=Record<string,unknown>;
// A source's address: its home page (https, no query), or failing that its documentation or its host.
const address=(s:SourceSpec):string=>{
 for(const c of [s.homepage,s.docs]){try{const u=new URL(String(c));if(u.protocol==='https:'&&!u.username)return u.origin+u.pathname.replace(/\/+$/,'');}catch{/* the next */}}
 try{return 'https://'+new URL(String(s.homepage)).hostname;}catch{return 'https://'+s.id.replace(/^portal:/,'').replace(/[^a-z0-9.-]/gi,'-');}
};
// What the platform's source object says of it.
export function describe(s:SourceSpec):Row{
 return {title:s.name,publisher:s.publisher,base:s.base||address(s),...(s.access.perUser?{per_user:true}:{}),...(s.docs?{docs:s.docs}:{}),licence:s.terms.licence,terms:s.terms.use+(s.terms.attribution?' Attribution: '+s.terms.attribution+'.':''),
  first_hand:s.firstHand,...(s.copyOf?{copy_of:s.copyOf}:{}),coverage:s.coverage,updates:s.updates,...(s.access.keyEnv?{key_name:s.access.keyEnv}:{}),
  ...(s.access.rateLimit||s.access.notes?{note:[s.access.rateLimit,s.access.notes].filter(Boolean).join(' ')}:{}),
  operations:Object.fromEntries(Object.entries(s.operations).map(([name,o])=>[name,{native:true,means:o.means,
   params:Object.entries(o.params).map(([k,p])=>({name:k,type:p.type,means:p.means,...(p.values?{values:p.values}:{}),...(p.example?{example:p.example}:{}),...(p.required?{required:true}:{})})),
   returns:o.returns,examples:o.examples,...(o.pitfalls?.length?{pitfalls:o.pitfalls}:{})}])),
  check:s.check,status:'on'};
}
// The platform's door as the Http the implementations know, its refusals as the error they look for.
const known=(e:unknown):never=>{const x=e as {status?:unknown;host?:unknown;detail?:unknown};if(x&&typeof x.status==='number'&&typeof x.host==='string'&&!(e instanceof PublicHttpError))throw new PublicHttpError(x.status,x.host,String(x.detail||''));throw e;};
const httpOf=(exits:SourceExits):Http=>({json:(u,o)=>exits.http.json(u,o).catch(known),text:(u,o)=>exits.http.text(u,o).catch(known),raw:(u,o)=>exits.http.raw(u,o).catch(known)});
let built:Record<string,NativeSource>|null=null;
export function sourceLibrary():Record<string,NativeSource>{
 if(built)return built;
 const providers=new Map<string,ProviderDef>([...FIXED_SOURCES,...RAW_PROVIDERS].map(p=>[p.id,p]));const out:Record<string,NativeSource>={};
 for(const s of LIBRARY_SPECS){
  const p=providers.get(s.via?.provider||s.id);if(!p)continue;
  out[s.id]={describe:describe(s),paces:HOST_PACES,run:async(operation,params,exits)=>{
   const tool=p.tools.find(t=>t.name===operation);if(!tool)throw new Error('The source "'+s.id+'" has no code for "'+operation+'".');
   // A source served through a shared adapter (an open data portal) is that adapter with the portal fixed.
   const args=parseToolArgs(s.id,tool,{...params,...(s.via?.args||{})});
   return throughDoor({text:(u,o)=>exits.http.text(u,o).catch(known),post:(u,b,o)=>exits.http.post(u,b,o).catch(known),download:(u,f,o)=>exits.http.download(u,f,o)},()=>tool.run(args,{http:httpOf(exits),env:exits.env,settings:exits.settings||{}}));}};
 }
 return built=out;
}
// Would the source's code take these parameters: what its own check of them says ('' when it would).
export function argsProblem(id:string,operation:string,params:Row):string{
 const s=LIBRARY_SPECS.find(x=>x.id===id);const p=s&&[...FIXED_SOURCES,...RAW_PROVIDERS].find(x=>x.id===(s.via?.provider||s.id));const tool=p?.tools.find(t=>t.name===operation);
 if(!s||!tool)return 'no such source or operation';
 try{parseToolArgs(id,tool,{...params,...(s.via?.args||{})});return '';}catch(e){return String((e as Error).message);}
}
// The specs with no implementation here, and the implementations with no spec: both should be empty.
export function unmatched():{specs:string[];providers:string[]}{
 const providers=new Map<string,ProviderDef>([...FIXED_SOURCES,...RAW_PROVIDERS].map(p=>[p.id,p]));const used=new Set(LIBRARY_SPECS.map(s=>s.via?.provider||s.id));
 return {specs:LIBRARY_SPECS.filter(s=>!providers.has(s.via?.provider||s.id)).map(s=>s.id),providers:[...providers.keys()].filter(id=>!used.has(id))};
}
