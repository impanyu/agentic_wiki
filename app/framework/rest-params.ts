// The address grammar of the Data layer's APIs (and of pages): the path names classes from broad to narrow, then a
// member, then a measure; the query string holds everything else. Reserved words are the query's own parts; any
// other parameter is a condition on a field:
//   continent=Asia            equal (a comma makes a list: any of)
//   population[gt]=1000000    compare: gt, gte, lt, lte, ne, eq   (where[field]… is accepted too)
//   sort=-gdp                 order (minus: descending)          fields=a,b   limit=50   offset=0
//   period=2023               the period of the values           ranking=<slug>   members of a published ranking
//   q=words                   keyword                            like=text or a member   meaning
//   related=FC Barcelona&by=member_of                            linked members
type Row=Record<string,unknown>;
export const RESERVED=new Set(['fields','sort','limit','offset','period','like','q','related','by','ranking','lang','format']);
const value=(v:string):unknown=>v.includes(',')?v.split(',').map(s=>s.trim()):/^-?\d+(\.\d+)?$/.test(v)?Number(v):v;
export function parseListParams(sp:URLSearchParams):Row{
 const where:Row={};
 for(const [k,v] of sp.entries()){
  const m=/^(?:where\[([^\]]+)\]|([a-z][a-z0-9_]*))(?:\[(gt|gte|lt|lte|ne|eq)\])?$/.exec(k);if(!m)continue;
  const f=m[1]||m[2];if(!m[1]&&RESERVED.has(f))continue;
  if(m[3]){const op={gt:'>',gte:'>=',lt:'<',lte:'<=',ne:'!=',eq:'='}[m[3]]!;where[f]={...((where[f]&&typeof where[f]==='object'&&!Array.isArray(where[f]))?where[f] as Row:{}),[op]:value(v)};}
  else where[f]=value(v);}
 if(sp.get('ranking'))where.ranking=sp.get('ranking');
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

// {param} placeholders in a query template, filled from the call's parameters (a whole-string placeholder keeps the type).
export function fill(v:unknown,params:Record<string,string>):unknown{
 if(typeof v==='string'){const m=/^\{(\w+)\}$/.exec(v);if(m){const x=params[m[1]]??'';return /^-?\d+(\.\d+)?$/.test(x)?Number(x):x;}return v.replace(/\{(\w+)\}/g,(_,k)=>params[k]??'');}
 if(Array.isArray(v))return v.map(x=>fill(x,params));
 if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v as Row).map(([k,x])=>[k,fill(x,params)]));
 return v;
}

