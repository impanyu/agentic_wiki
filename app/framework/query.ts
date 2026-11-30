// One query language for the whole framework. The Data layer answers it from our own stores; the Raw data layer answers
// the same query from the outside world. Every answer is the same JSON envelope (shape, data, ref, count, schema,
// provenance, paging). A query says what is wanted, never where or how it is stored.
//   {find:"country", fields:["population","gdp"], where:{continent:"Asia"}, period:"latest", sort:"population desc", limit:20}
//   related: {to:"FC Barcelona", by:"member_of"}   — members related to an entity
//   like: "iPhone 17" or a description             — the members most similar in meaning
//   search: "electric sedan"                        — the members matching the words
//   where: {name: "Lake Baikal"}                    — by name or alias
//   where: {ranking: "slug"}                         — the members of a published ranking
// The interpreter splits a query into lookups on the indexes it needs (class and conditions, name, keyword, meaning,
// graph), combines them and reads the fields from the storages; its answer lists the plan.
export type DataQuery={find:string;fields?:string[];where?:Record<string,unknown>;period?:string;sort?:string;limit?:number;offset?:number;
 related?:{to:string;by?:string};like?:string;search?:string};
export function queryProblem(q:unknown):string|null{
 if(!q||typeof q!=='object')return 'A query is a JSON object: {find, fields, where, period, sort, limit, related, like, search}.';
 const o=q as Record<string,unknown>;
 if(typeof o.find!=='string'||!o.find.trim())return 'find: the kind of thing wanted (a class, e.g. "country", "smartphone"; "*" for any kind).';
 if(o.fields!==undefined&&!(Array.isArray(o.fields)&&o.fields.every(f=>typeof f==='string')))return 'fields: a list of field names.';
 if(o.where!==undefined&&(typeof o.where!=='object'||Array.isArray(o.where)))return 'where: an object of conditions {field: value | [values] | {">": n} …}.';
 if(o.sort!==undefined&&!/^[\w.]+( (asc|desc))?$/i.test(String(o.sort)))return 'sort: "field desc" or "field asc".';
 if(o.limit!==undefined&&!(Number(o.limit)>0))return 'limit: a positive number.';
 if(o.offset!==undefined&&!(Number(o.offset)>=0))return 'offset: zero or more.';
 const extra=Object.keys(o).filter(k=>!['find','fields','where','period','sort','limit','offset','related','like','search'].includes(k));
 return extra.length?'Unknown query keys: '+extra.join(', ')+'.':null;
}
