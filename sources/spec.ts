// The Raw data layer's source contract (framework: every project).
//
// Each source the platform reads is studied once and written down here, precisely enough that a collector writing a
// recipe can pinpoint where a piece of data is and how to get exactly it — never "download everything and look":
//  - who publishes it, whether it is first-hand or a copy of another source, its licence and terms;
//  - how to reach it (key or none, rate limits), how often it changes, what it covers;
//  - its operations: what each one answers, its parameters (meaning, type, allowed values), the fields it returns
//    (meaning, unit), worked examples, and the pitfalls found while studying it;
//  - a live check: one small real call and what it must return, run on a schedule; a failure goes to the source keeper.
// The specs are code (beside each source's implementation) and are mirrored into the raw_sources table, which the
// catalog, the collectors' tools and /api/raw/v1 read.
export type ParamSpec={type:'string'|'integer'|'number'|'boolean'|'list';means:string;values?:string[];example?:string;required?:boolean};
export type FieldSpec={name:string;means:string;unit?:string;type?:'number'|'string'|'date'|'id'|'url'|'list'|'object'};
export type OperationSpec={
 means:string;
 params:Record<string,ParamSpec>;
 returns:{shape:'records'|'record'|'series'|'table'|'text';fields:FieldSpec[];paging?:string;limits?:string};
 examples:{args:Record<string,unknown>;finds:string}[];
 pitfalls?:string[];
 // A declared source's operation says how it is called (./declared.ts); one written in code has its code instead.
 call?:{url:string;format?:string;select?:string;pages?:number;nextPage?:string};
};
export type SourceSpec={
 id:string;name:string;publisher:string;
 // First-hand: the publisher's own data. A copy names the source it copies (prefer the original).
 firstHand:boolean;copyOf?:string;
 homepage:string;docs?:string;
 terms:{licence:string;use:string;attribution?:string};
 // perUser: the source holds what belongs to a user (their shop, their payments) and is asked with that user's own key,
 // through a connection (platform/connections.ts): the code is handed that key under keyEnv, and the plain settings of
 // the account the user gave (ToolCtx.settings).
 access:{auth:'none'|'key';keyEnv?:string;perUser?:boolean;rateLimit?:string;notes?:string};
 // The address its operations start from, when it is not the home page. A per-user source may name settings of the
 // account in it ("https://{shop}.myshopify.com"): a connection must then give each of them.
 base?:string;
 updates:string;coverage:string;
 operations:Record<string,OperationSpec>;
 check:{operation:string;args:Record<string,unknown>;expect:{minRows:number;fields:string[]}};
 // A source served through a shared protocol adapter (a CKAN or Socrata portal…): calls go to that provider with these
 // arguments fixed (e.g. {portal:"data.gov.uk"}). country/languages place the source for a multilingual site.
 via?:{provider:string;args:Record<string,unknown>};country?:string;languages?:string[];
};
// A spec is complete when every operation is described down to its fields and has an example, and its check names an
// operation it has.
export function specProblems(s:SourceSpec):string[]{
 const p:string[]=[];
 if(!s.publisher)p.push('publisher');if(!s.terms?.licence)p.push('licence');if(!s.updates)p.push('updates');if(!s.coverage)p.push('coverage');
 if(!s.firstHand&&!s.copyOf)p.push('a copy must name the source it copies');
 if(s.access?.perUser&&!s.access.keyEnv)p.push('a per-user source names the key it is handed (keyEnv)');
 if(s.base!==undefined&&!/^https:\/\/[^?#@\s]+$/.test(s.base))p.push('base is an https address with no query');
 if(!s.access?.perUser&&/[{}]/.test(s.base||''))p.push('only a per-user source names a setting in its address');
 const ops=Object.entries(s.operations||{});if(!ops.length)p.push('operations');
 for(const [n,o] of ops){
  if(!o.means)p.push(n+': means');
  for(const [k,v] of Object.entries(o.params||{}))if(!v.means)p.push(n+'.'+k+': means');
  if(!o.returns?.fields?.length)p.push(n+': returned fields');
  for(const f of o.returns?.fields||[])if(!f.means)p.push(n+' → '+f.name+': means');
  if(!o.examples?.length)p.push(n+': example');
 }
 if(!s.operations?.[s.check?.operation])p.push('check: unknown operation '+s.check?.operation);
 return p;
}
