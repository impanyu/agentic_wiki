// Formats the official statistics publishers answer in, read into plain rows: delimited text (SDMX-CSV), JSON-stat
// (Eurostat, PxWeb, CSO) and SDMX-ML structure messages (dataflows, dimensions, codes). Pure functions, no I/O.

// A delimited text body into records (quoted fields may hold separators and line breaks).
export function csvRows(text:string,sep=','):Record<string,string>[]{
 const rows:string[][]=[];let row:string[]=[],cur='',q=false;
 for(let i=0;i<text.length;i++){const c=text[i];
  if(q){if(c==='"'){if(text[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=c;continue;}
  if(c==='"')q=true;else if(c===sep){row.push(cur);cur='';}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cur);cur='';if(row.length>1||row[0]!=='')rows.push(row);row=[];}
  else cur+=c;}
 if(cur!==''||row.length){row.push(cur);rows.push(row);}
 const [head,...body]=rows;if(!head)return [];
 const h=head.map(x=>x.replace(/^﻿/,'').trim());
 return body.map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]??''])));
}
export const numOrText=(v:string)=>v!==''&&/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(v.trim())?Number(v):v;

// JSON-stat 1.0 / 2.0 dataset → one row per value, each dimension as its label (and code).
export function jsonStatRows(j:any):Record<string,unknown>[]{
 const ds=j?.class==='dataset'?j:j?.dataset?j.dataset:Object.values(j||{}).find((x:any)=>x?.dimension)||j;
 if(!ds?.dimension)return [];
 const ids:string[]=ds.id||ds.dimension.id;const sizes:number[]=ds.size||ds.dimension.size;
 const dims=ids.map(id=>{const cat=ds.dimension[id].category||{};const idx=cat.index;
  const codes:string[]=Array.isArray(idx)?idx:idx?Object.keys(idx).sort((a,b)=>idx[a]-idx[b]):Object.keys(cat.label||{});
  return {id,label:ds.dimension[id].label||id,codes,labels:cat.label||{},units:cat.unit||{}};});
 const values=ds.value;const status=ds.status;const total=sizes.reduce((a,b)=>a*b,1);const rows:Record<string,unknown>[]=[];
 for(let n=0;n<total;n++){
  const v=Array.isArray(values)?values[n]:values?.[n];if(v==null)continue;
  let rest=n;const pos:number[]=new Array(ids.length);
  for(let d=ids.length-1;d>=0;d--){pos[d]=rest%sizes[d];rest=Math.floor(rest/sizes[d]);}
  const r:Record<string,unknown>={};
  dims.forEach((d,i)=>{const code=d.codes[pos[i]];r[d.id]=d.labels[code]??code;if(d.labels[code]&&d.labels[code]!==code)r[d.id+'_code']=code;const u=d.units[code];if(u?.label)r.unit=u.label;});
  r.value=v;const st=Array.isArray(status)?status[n]:status?.[n];if(st)r.status=st;rows.push(r);
 }
 return rows;
}

// SDMX-ML structure messages, read by their element names (namespaced as structure: / common:).
// Agencies use different namespace prefixes (structure:, str:, s:; common:, com:, c:): tags are read without them.
const plain=(xml:string)=>xml.replace(/<(\/?)[A-Za-z0-9]+:/g,'<$1');
const enName=(block:string)=>(block.match(/<Name xml:lang="en">([^<]*)<\/Name>/)||block.match(/<Name[^>]*>([^<]*)<\/Name>/))?.[1]?.trim()||'';
const blocks=(xml:string,tag:string)=>xml.split('<'+tag+' ').slice(1).map(b=>{const e=b.indexOf('</'+tag+'>');return e>=0?b.slice(0,e):b;});
const attr=(b:string,a:string)=>b.match(new RegExp('^[^>]*\\b'+a+'="([^"]*)"'))?.[1]||'';
export function sdmxFlows(xml:string):{ref:string;id:string;agency:string;version:string;name:string}[]{
 return blocks(plain(xml),'Dataflow').map(b=>{const id=attr(b,'id'),agency=attr(b,'agencyID'),version=attr(b,'version');return {ref:agency+','+id+','+version,id,agency,version,name:enName(b)};}).filter(f=>f.id);
}
export function sdmxStructure(xml:string,maxCodes=300):{dimensions:{id:string;position:number;codes:{id:string;name:string}[];codeCount:number}[];name:string}{
 const lists=new Map<string,{id:string;name:string}[]>();xml=plain(xml);
 for(const b of blocks(xml,'Codelist')){const id=attr(b,'id');const codes=blocks(b,'Code').map(c=>({id:attr(c,'id'),name:enName(c)}));lists.set(id,codes);}
 const flow=blocks(xml,'Dataflow')[0]||'';
 const concepts=new Map<string,string>();for(const c of blocks(xml,'Concept'))concepts.set(attr(c,'id'),c);
 const dims=blocks(xml,'Dimension').map(b=>{const clRef=(x:string)=>(x.match(/<Ref [^>]*(class="Codelist"|package="codelist")[^>]*>/)?.[0]||'').match(/\bid="([^"]+)"/)?.[1]||'';
  // The codelist is on the dimension, or (IMF) on the concept it stands for.
  let cl=clRef(b);if(!cl){const cid=(b.match(/<ConceptIdentity>\s*<Ref [^>]*>/)?.[0]||'').match(/\bid="([^"]+)"/)?.[1];if(cid){const c=concepts.get(cid);if(c)cl=clRef(c);}}const codes=lists.get(cl)||[];
  return {id:attr(b,'id'),position:Number(attr(b,'position'))||0,codes:codes.slice(0,maxCodes),codeCount:codes.length};}).filter(d=>d.id);
 return {name:enName(flow),dimensions:dims.sort((a,b)=>a.position-b.position)};
}

// A downloaded data file (CSV with any common delimiter, or JSON) into rows.
export function dataFileRows(text:string,format?:string):Record<string,unknown>[]{
 const t=text.replace(/^﻿/,'');const f=(format||'').toLowerCase();
 if(f.includes('json')||/^\s*[\[{]/.test(t)){const j=JSON.parse(t);const arr=Array.isArray(j)?j:Array.isArray(j?.data)?j.data:Array.isArray(j?.records)?j.records:Array.isArray(j?.features)?j.features.map((x:any)=>x.properties||x.attributes||x):Array.isArray(j?.results)?j.results:[];return arr;}
 const head=t.slice(0,t.indexOf('\n')>0?t.indexOf('\n'):t.length);
 const tabs=head.split('\t').length-1;
 const sep=tabs>=2?'\t':[';','|',','].map(c=>[c,head.split(c).length] as const).sort((a,b)=>b[1]-a[1])[0][0];
 return csvRows(t,sep).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,numOrText(v)])));
}
