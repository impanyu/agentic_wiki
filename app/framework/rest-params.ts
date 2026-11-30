// REST parameters of the data APIs (app/api/v1) turned into the query language.
type Row=Record<string,unknown>;
export function parseListParams(sp:URLSearchParams):Row{
 const where:Row={};
 for(const [k,v] of sp.entries()){const m=/^where\[([^\]]+)\](?:\[(gt|gte|lt|lte|ne|eq)\])?$/.exec(k);if(!m)continue;
  const val:unknown=v.includes(',')?v.split(',').map(s=>s.trim()):/^-?\d+(\.\d+)?$/.test(v)?Number(v):v;
  if(m[2]){const op={gt:'>',gte:'>=',lt:'<',lte:'<=',ne:'!=',eq:'='}[m[2]]!;where[m[1]]={...((where[m[1]]&&typeof where[m[1]]==='object'&&!Array.isArray(where[m[1]]))?where[m[1]] as Row:{}),[op]:val};}
  else where[m[1]]=val;}
 const sort=sp.get('sort');const q:Row={};
 if(sp.get('fields'))q.fields=sp.get('fields')!.split(',').map(s=>s.trim()).filter(Boolean);
 if(sort)q.sort=sort.startsWith('-')?sort.slice(1)+' desc':sort.replace(/^\+/,'')+' asc';
 if(Object.keys(where).length)q.where=where;
 for(const k of ['period','like'])if(sp.get(k))q[k]=sp.get(k);
 if(sp.get('q'))q.search=sp.get('q');
 if(sp.get('related'))q.related={to:sp.get('related'),...(sp.get('by')?{by:sp.get('by')}:{})};
 q.limit=Math.min(200,Math.max(1,Number(sp.get('limit'))||50));q.offset=Math.max(0,Number(sp.get('offset'))||0);
 return q;
}
