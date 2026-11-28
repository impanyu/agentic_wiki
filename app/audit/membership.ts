import type {Queryable} from '@/app/entity-db/client';
// Data layer standard, enforced by the Auditor: a class's members are what its definition admits. Each class anchors
// its universe to Wikidata classes (universe.wikidataClasses, or the VALUES ?k { wd:Q… } of its Wikidata member list);
// a member linked to Wikidata must be an instance of one of them or of a subclass (a lagoon is not a lake, a natural
// lake is not a reservoir), must still exist (no dissolution or end date; not a paleolake, a former country …), and in
// a class whose members nearly all carry a Wikidata link, a member without one is suspect (World Bank aggregates
// among countries). Large classes are checked on a sample.
type Row=Record<string,unknown>;
type Http={json:(url:string,o?:Row)=>Promise<any>};
// Wikidata classes of things that no longer exist (whatever the class).
export const FORMER=new Set(['Q55965244'/*paleolake*/,'Q15893266'/*former entity*/,'Q3024240'/*historical country*/,'Q19953632'/*former administrative territorial entity*/,'Q1620908'/*historical region*/]);
export function anchorsOf(schema:Row):string[]{
 const u=(schema.universe||{}) as Row;const out=new Set<string>();
 for(const q of Array.isArray(u.wikidataClasses)?u.wikidataClasses as unknown[]:[])if(/^Q\d+$/.test(String(q)))out.add(String(q));
 for(const l of Array.isArray(u.lists)?u.lists as Row[]:[]){const q=String(l.query||'');const m=/VALUES\s*\?\w+\s*\{([^}]*)\}/i.exec(q);if(m&&/wikidata/i.test(String(l.id||l.name||l.url||'')))for(const x of m[1].matchAll(/wd:(Q\d+)/g))out.add(x[1]);}
 return [...out];
}
async function subclasses(h:Http,anchors:string[]):Promise<Set<string>>{
 const q=`SELECT DISTINCT ?c WHERE { VALUES ?k { ${anchors.map(a=>'wd:'+a).join(' ')} } ?c wdt:P279* ?k } LIMIT 60000`;
 const j=await h.json('https://query.wikidata.org/sparql?'+new URLSearchParams({query:q,format:'json'}),{headers:{Accept:'application/sparql-results+json'},timeoutMs:65_000,retries:1});
 return new Set<string>([...anchors,...(j?.results?.bindings||[]).map((b:any)=>String(b.c?.value||'').replace(/^.*\//,''))]);
}
export type MembershipFinding={check:string;severity:'blocker'|'major'|'minor';count:number;detail:string;examples:string[]};
export async function membershipAudit(db:Queryable,type:string,{sample=1500}:{sample?:number}={}):Promise<MembershipFinding[]>{
 const {effectiveType}=await import('@/app/entity-db/inherit');
 const et=(await db.query<{schema:Row}>(`select schema from entity_types where type=$1`,[type])).rows[0];if(!et)return [];
 let anchors=anchorsOf(et.schema);
 if(!anchors.length){const eff=await effectiveType(db,type).catch(()=>null);anchors=eff?anchorsOf(eff.schema as Row):[];}
 const out:MembershipFinding[]=[];
 // Members directly of this class (subclasses are audited as their own classes).
 const tot=(await db.query<{n:number;wd:number}>(`select count(*)::int n, count(*) filter (where ids ? 'wikidata')::int wd from entities where type=$1`,[type])).rows[0];
 if(!tot?.n)return out;
 // No identity where nearly all have one.
 if(anchors.length&&tot.wd>=0.9*tot.n&&tot.wd<tot.n){
  const r=(await db.query<{name:string}>(`select name from entities where type=$1 and not (ids ? 'wikidata') order by name limit 8`,[type])).rows;
  out.push({check:'no-identity',severity:tot.n-tot.wd>=3?'major':'minor',count:tot.n-tot.wd,detail:`${tot.n-tot.wd} member(s) without a Wikidata link where ${tot.wd} of ${tot.n} have one: often things that are not members (aggregates, groups, rows of a source's table) — check each against the class's admission rule`,examples:r.map(x=>x.name)});
 }
 if(!anchors.length)return out;
 const members=(await db.query<{name:string;q:string}>(`select name, ids->>'wikidata' q from entities where type=$1 and ids->>'wikidata' ~ '^Q[0-9]+$' order by random() limit $2`,[type,sample])).rows;
 if(!members.length)return out;
 const {createFetcher}=await import('@/app/public-data/fetcher');const {httpsTransport}=await import('@/app/public-data/transport');const {wdClaims}=await import('@/app/sources/wikidata-entities');
 const h=createFetcher({transport:httpsTransport,cacheMs:3600_000});
 const allowed=await subclasses(h,anchors).catch(()=>null);
 const wrong:string[]=[],gone:string[]=[];let checked=0;
 for(let i=0;i<members.length;i+=50){
  const ents=await wdClaims(h,members.slice(i,i+50).map(m=>m.q)).catch(()=>({}) as Record<string,any>);
  for(const m of members.slice(i,i+50)){const e=ents[m.q];if(!e)continue;checked++;const c=e.claims||{};
   const p31=(c.P31||[]).filter((x:any)=>x.rank!=='deprecated').map((x:any)=>x.mainsnak?.datavalue?.value?.id).filter(Boolean) as string[];
   if(c.P576?.length||(c.P582?.length&&!c.P580)||p31.some(t=>FORMER.has(t)))gone.push(m.name);
   else if(allowed&&p31.length&&!p31.some(t=>allowed.has(t)))wrong.push(`${m.name} (${p31.slice(0,3).join(', ')})`);}
 }
 const scale=members.length<(tot.wd||0)?` (in a sample of ${checked} of ${tot.wd})`:'';
 // Most of a class outside its anchors is the anchors' fault (books are "literary works" in Wikidata): the definition
 // is widened (class_spec), the members stay.
 if(wrong.length>0.3*checked)out.push({check:'anchors-too-narrow',severity:'major',count:wrong.length,detail:`${wrong.length} of ${checked} checked members are outside the class's Wikidata anchors (${anchors.join(', ')}): the anchors are too narrow for what the class admits (or the class mixes two kinds). Add the classes these members are instances of to universe.wikidataClasses when the definition admits them, or split the class.`,examples:wrong.slice(0,8)});
 else if(wrong.length)out.push({check:'not-a-member',severity:wrong.length>=3&&wrong.length>=0.01*checked?'blocker':'major',count:wrong.length,detail:`${wrong.length} member(s)${scale} whose Wikidata class is none of the class's anchors (${anchors.join(', ')}) or their subclasses: move each to the class it belongs to, or widen the anchors if the definition admits it`,examples:wrong.slice(0,8)});
 if(gone.length)out.push({check:'no-longer-exists',severity:gone.length>=3?'blocker':'major',count:gone.length,detail:`${gone.length} member(s)${scale} that no longer exist (dissolved, ended, former or prehistoric): a ranking of the class ranks what exists — move them to a class of former things or mark them`,examples:gone.slice(0,8)});
 return out;
}
