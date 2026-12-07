import {PUBLIC_EDITION} from '@/app/edition';
// Curated sources only (user decision 2026-12-03). RankWiki collects data only from curated sources: sources studied
// one by one into a full spec and a provider (app/raw/sources, app/raw/providers). Open data portals ("portal:<host>",
// one shared adapter, not studied one by one), private platforms, catalogue leads and raw web fetching are not
// curated. Data that only such sources hold waits until its source is curated. The source maintainer (keeper) keeps
// the fetching tools to study new sources; nobody else collects with them, and no collection rule may use them.
export const CURATED_ONLY=PUBLIC_EDITION;
export const isCuratedId=(id:string)=>!!id&&!id.startsWith('portal:')&&!id.startsWith('private:');
export async function curatedSpec(id:string){
 const {studiedSpec}=await import('./interface');const s=await studiedSpec(String(id||'').trim());
 if(!s||!isCuratedId(s.id))return null;
 // A declared source counts once its live check passes.
 const d=(await (await import('./declared')).declared()).get(s.id);
 return d&&d.status!=='ok'?null:s;
}
export const notCurated=(what:string)=>what+' is not a curated source: RankWiki collects only from curated sources (raw_spec with an empty id lists them; source_catalog finds them by subject). When none of them holds the data, leave it: it waits until its source is curated.';
export async function requireCurated(source:string){
 if(!CURATED_ONLY)return;if(!(await curatedSpec(source)))throw Error(notCurated('"'+source+'"'));
}
// The hosts of the curated sources (homepage, docs and the addresses their access notes name): a curated source's
// published bulk file may be loaded with bulk_import.
let hosts:Set<string>|null=null;
export async function curatedHosts():Promise<Set<string>>{
 if(hosts)return hosts;const {SPECS}=await import('./registry');const out=new Set<string>();
 const add=(u:string)=>{const h=u.toLowerCase().replace(/^https?:\/\//,'').split(/[/?#:]/)[0].replace(/^www\./,'');if(/\.[a-z]{2,}$/.test(h))out.add(h);};
 for(const s of SPECS){if(!isCuratedId(s.id))continue;for(const u of [s.homepage,s.docs||''])if(u)add(u);
  for(const m of String(s.access.notes||'').matchAll(/(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?=[/\s,;:)]|$)/gi))add(m[1]);}
 hosts=out;return out;
}
export async function curatedUrl(url:string){
 let h='';try{h=new URL(url).hostname.toLowerCase().replace(/^www\./,'');}catch{return false;}
 const hs=await curatedHosts();return hs.has(h)||[...hs].some(x=>h.endsWith('.'+x));
}
// Collection rules: the steps a rule may use, and what in a rule is not curated.
export const CURATED_RECIPE_TOOLS=['source_get','call_public_source','query_data','describe_data','entity_upsert','bulk_import','define_metric','compute_metric'];
export async function uncuratedSteps(steps:{id:string;tool:string;args:Record<string,unknown>}[]):Promise<string[]>{
 const out:string[]=[];
 for(const s of steps){
  if(!CURATED_RECIPE_TOOLS.includes(s.tool)){out.push('step "'+s.id+'" uses '+s.tool+' (raw fetching)');continue;}
  if(s.tool==='source_get'||s.tool==='call_public_source'){const id=String(s.args.source??s.args.sourceId??'');if(!(await curatedSpec(id)))out.push('step "'+s.id+'" reads '+(id||'an unnamed source'));}
  if(s.tool==='bulk_import'){const u=String(s.args.url||s.args.indexUrl||'');if(!(await curatedUrl(u)))out.push('step "'+s.id+'" loads '+(u||'a file')+' (not a curated source\'s file)');}
 }
 return out;
}
