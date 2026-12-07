import type {SourceSpec} from './spec';
// The Raw data layer's one interface over its studied sources. Every studied source — a dedicated provider, an open
// data portal ("portal:<host>") or a private platform the user connects ("private:<id>") — is described by its spec and
// called the same way: describe it (operations, parameters with meaning and allowed values, returned fields with meaning
// and unit, examples, pitfalls), check the arguments against the spec, call it. The spec is the contract: a parameter it
// does not describe is refused (it would widen the request), a required one must be given, and fixed arguments (a
// portal's address) cannot be overridden. app/sources/get.ts (source_describe / source_get) and the catalog use this.
type Row=Record<string,unknown>;
let byId:Map<string,SourceSpec>|null=null;
export async function studiedSpec(id:string):Promise<SourceSpec|null>{
 if(!byId){const {SPECS}=await import('./registry');byId=new Map(SPECS.map(s=>[s.id,s]));}
 // A source the source layer's agent declared: its spec is in the registry.
 return byId.get(id)||(await (await import('./declared')).declared()).get(id)?.spec||null;
}
export const isPrivate=(s:SourceSpec)=>s.via?.provider==='connector';

// What a collector reads before calling: the spec as operations with their parameters and returns.
export function describeStudied(s:SourceSpec){
 return {source:s.id,name:s.name,adapter:isPrivate(s)?'connection':'studied',publisher:s.publisher,firstHand:s.firstHand,...(s.copyOf?{copyOf:s.copyOf}:{}),
  terms:s.terms,access:{auth:s.access.auth,...(s.access.rateLimit?{rateLimit:s.access.rateLimit}:{}),...(s.access.notes?{notes:s.access.notes}:{})},
  updates:s.updates,coverage:s.coverage,...(s.country?{country:s.country}:{}),...(s.languages?.length?{languages:s.languages}:{}),docs:s.docs||s.homepage,
  operations:Object.entries(s.operations).map(([name,o])=>({name,description:o.means,
   params:Object.fromEntries(Object.entries(o.params).map(([k,p])=>[k,{type:p.type,description:p.means,...(p.values?{values:p.values}:{}),...(p.example?{example:p.example}:{}),...(p.required?{required:true}:{optional:true})}])),
   returns:o.returns,examples:o.examples,...(o.pitfalls?.length?{pitfalls:o.pitfalls}:{})}))};
}

// The arguments checked against the spec: the operation exists, every parameter is described, required ones are
// given, values of a closed list are among them, numbers are numbers. Returns the arguments to send (fixed ones added).
export function checkArgs(s:SourceSpec,operation:string,params:Row):Row{
 const o=s.operations[operation];
 if(!o)throw Error('Unknown operation "'+operation+'" of '+s.id+'; its operations: '+Object.keys(s.operations).join(', ')+'.');
 const names=Object.keys(o.params);
 const unknown=Object.keys(params).filter(k=>!names.includes(k));
 if(unknown.length)throw Error(s.id+'.'+operation+' takes no parameter '+unknown.join(', ')+(names.length?'; its parameters: '+names.join(', '):'; it takes none')+'.');
 const missing=names.filter(k=>o.params[k].required&&(params[k]==null||params[k]===''));
 if(missing.length)throw Error(s.id+'.'+operation+' needs '+missing.join(', ')+': '+missing.map(k=>o.params[k].means).join(' '));
 for(const [k,v] of Object.entries(params)){const p=o.params[k];if(v==null)continue;
  if((p.type==='integer'||p.type==='number')&&!(typeof v==='number'||typeof v==='string'&&v.trim()!==''&&Number.isFinite(Number(v))))throw Error(s.id+'.'+operation+': '+k+' must be a number.');
  if(p.type==='integer'&&!Number.isInteger(Number(v)))throw Error(s.id+'.'+operation+': '+k+' must be a whole number.');
  // A closed list of codes (not prose like "YYYY or YYYY-YYYY"): the value must be one of them.
  if(p.values?.length&&p.values.every(x=>/^[\w.:+-]{1,40}$/.test(x))&&(p.type==='string')&&typeof v==='string'&&!p.values.includes(v))
   throw Error(s.id+'.'+operation+': '+k+' must be one of '+p.values.join(', ')+'.');
 }
 // Numbers given as text become numbers (the providers' argument parsers are strict).
 const out:Row=Object.fromEntries(Object.entries(params).map(([k,v])=>[k,(o.params[k].type==='integer'||o.params[k].type==='number')&&typeof v==='string'?Number(v):v]));
 return {...out,...(s.via&&!isPrivate(s)?s.via.args:{})};
}

// Call a studied public source: the provider behind it (its own, or the shared portal adapter with the portal fixed).
export async function callStudied(s:SourceSpec,operation:string,params:Row,ctx:{userId:string;agent?:{id:string}|null},signal?:AbortSignal):Promise<unknown>{
 const args=checkArgs(s,operation,params);
 if(isPrivate(s))return callPrivate(s,operation,args,ctx.userId,signal);
 const d=await import('./declared');if(d.callOf(s,operation)){const {datasetScope}=await import('@/app/data-tools/datasets');return d.runDeclared(s,operation,args,datasetScope(ctx),signal);}
 const {callPublicSource}=await import('@/app/public-data/service');
 return callPublicSource(s.via?.provider||s.id,operation,args,ctx,signal);
}

// A private platform is read through the asking user's own connection to it, never anyone else's: the values read
// belong to that user (stored under their access descriptor by the Data layer).
const STORAGE:Record<string,string>={'google-drive':'google',dropbox:'dropbox',onedrive:'onedrive'};
async function callPrivate(s:SourceSpec,operation:string,args:Row,userId:string,signal?:AbortSignal):Promise<unknown>{
 if(!userId||userId==='system'||userId.startsWith('guest:'))throw Error(s.name+' is a private platform: it is read only through a signed-in user\'s own connection.');
 const {PRIVATE_PLATFORMS}=await import('./private-platforms');const p=PRIVATE_PLATFORMS.find(x=>'private:'+x.id===s.id);if(!p)throw Error('Unknown platform '+s.id);
 const {connections,callConnector}=await import('@/app/connectors/service');
 const norm=(u:string)=>u.replace(/\/+$/,'').toLowerCase();
 const c=(await connections(userId)).find(x=>x.connected&&x.enabled&&(STORAGE[p.id]?x.id===STORAGE[p.id]:!!p.url&&!!(x as {url?:string}).url&&norm(String((x as {url?:string}).url))===norm(p.url)));
 if(!c)throw Error('Connect '+p.name+' first (Connectors: '+p.setup+').');
 if(p.kind==='mcp'){
  if(operation==='tools')return {rows:c.tools.filter(t=>c.allowed.includes(t.name)).map(t=>({name:t.name,description:t.description}))};
  // Collection only reads: a tool that may change the user's data is not called from here.
  const tool=c.tools.find(t=>t.name===String(args.tool));
  if(!tool)throw Error(p.name+' has no tool '+args.tool+'; its tools: '+c.tools.map(t=>t.name).join(', '));
  if(!tool.annotations?.readOnlyHint)throw Error(p.name+'.'+tool.name+' is not marked read-only by the platform: data collection uses read tools only.');
  let a:unknown={};try{a=args.args?JSON.parse(String(args.args)):{};}catch{throw Error('args must be a JSON object.');}
  return callConnector(userId,c.id,String(args.tool),a,undefined,signal);
 }
 if(p.kind==='storage'){
  if(operation==='list')return callConnector(userId,c.id,'list',args.path?{parent:String(args.path)}:{rootOnly:true},undefined,signal);
  return callConnector(userId,c.id,'read',{id:String(args.item)},undefined,signal);
 }
 throw Error(p.name+' connections are not available yet.');
}
