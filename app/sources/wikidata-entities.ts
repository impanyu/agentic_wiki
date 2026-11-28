// Wikidata entities' claims, 50 per call (wbgetentities). A deleted id fails the whole call (no-such-entity): it is
// dropped and the rest asked again; any other API error is raised, never read as "no data".
type Http={json:(url:string,o?:Record<string,unknown>)=>Promise<any>};
export async function wdClaims(h:Http,ids:string[]):Promise<Record<string,any>>{
 let list=[...new Set(ids.filter(q=>/^Q\d+$/.test(q)))];
 for(let tries=0;list.length&&tries<10;tries++){
  const j=await h.json('https://www.wikidata.org/w/api.php?'+new URLSearchParams({action:'wbgetentities',ids:list.join('|'),props:'claims',format:'json'}),{noCache:true,retries:2,timeoutMs:60_000});
  if(j?.error){if(j.error.code==='no-such-entity'&&j.error.id){list=list.filter(q=>q!==j.error.id);continue;}throw Error('Wikidata API: '+String(j.error.code||'')+' '+String(j.error.info||'').slice(0,200));}
  return j?.entities||{};
 }
 return {};
}
