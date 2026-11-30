// The scope rules of app/framework/tenancy.ts (pure functions, used by the write door and the readers).
export const PUBLIC='public';
export type Scope=string;
const TENANT=/^t_[a-z0-9]{6,40}$/;
export const isTenant=(s:string)=>TENANT.test(s);
export function checkScope(s:string|undefined|null):Scope{const v=String(s||PUBLIC);if(v!==PUBLIC&&!isTenant(v))throw Error('Unknown scope '+v+'.');return v;}
// The scopes a reader may see.
export function visibleScopes(reader?:string|null):Scope[]{return reader&&isTenant(reader)?[PUBLIC,reader]:[PUBLIC];}
// The scope of data derived from inputs of these scopes (the strictest), or an error when two tenants meet.
export function combineScopes(scopes:Iterable<string>):{scope:Scope}|{error:string}{
 const t=new Set([...scopes].filter(s=>s&&s!==PUBLIC));
 if(t.size>1)return {error:'inputs belong to different tenants ('+[...t].join(', ')+'): no one may see both, so nothing derived from them is stored'};
 return {scope:t.size?[...t][0]:PUBLIC};
}
// A private value's source carries its tenant, so the (member, measure, period, source) key never meets a public one.
export function scopedSource(scope:Scope,source:string):string{
 if(scope===PUBLIC)return source.startsWith('tenant:')?source.replace(/^tenant:[^/]*\//,''):source;
 const prefix='tenant:'+scope+'/';return source.startsWith(prefix)?source:prefix+source.replace(/^tenant:[^/]*\//,'');
}
