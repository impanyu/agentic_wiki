// Reading tables out of files, by program: delimited text (CSV and its relatives), JSON, and JSON lines. What a
// program can tell for certain it tells itself — the separator, the header, the type of each column — and no model
// is asked. Dependency-free.
export type Table={format:'csv'|'json'|'jsonl';separator?:string;columns:string[];rows:Record<string,unknown>[]};
export type Column={key:string;name:string;type:'text'|'number'|'date'|'flag';filled:number;distinct:number;sample:unknown[]};
const text=(bytes:Uint8Array):string=>{const t=new TextDecoder('utf-8').decode(bytes);return t.charCodeAt(0)===0xFEFF?t.slice(1):t;};

// Delimited text: fields may be quoted, a quote inside a quoted field is doubled, a quoted field may hold line breaks.
export function parseDelimited(src:string,sep:string):string[][]{
 const out:string[][]=[];let row:string[]=[],cell='',quoted=false,i=0;const n=src.length;
 while(i<n){const ch=src[i];
  if(quoted){if(ch==='"'){if(src[i+1]==='"'){cell+='"';i+=2;continue;}quoted=false;i++;continue;}cell+=ch;i++;continue;}
  if(ch==='"'&&cell===''){quoted=true;i++;continue;}
  if(ch===sep){row.push(cell);cell='';i++;continue;}
  if(ch==='\n'||ch==='\r'){if(ch==='\r'&&src[i+1]==='\n')i++;row.push(cell);cell='';if(row.length>1||row[0]!=='')out.push(row);row=[];i++;continue;}
  cell+=ch;i++;}
 row.push(cell);if(row.length>1||row[0]!=='')out.push(row);return out;
}
// The separator is the one that splits the first lines into the same number of fields, more than one.
export function separatorOf(src:string):string{
 const head=src.slice(0,20_000);let best=',',score=0;
 for(const sep of [',',';','\t','|']){const rows=parseDelimited(head,sep).slice(0,20);if(rows.length<1)continue;
  const w=rows[0].length;if(w<2)continue;const same=rows.filter(r=>r.length===w).length/rows.length;const s=same*w;if(s>score){score=s;best=sep;}}
 return best;
}
// A column's name as a field's key: lowercase words joined by underscores; made different when two would be the same.
export function keysOf(names:string[]):string[]{
 const seen=new Map<string,number>();
 return names.map((raw,i)=>{let k=String(raw??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,40);
  if(!k)k='column_'+(i+1);if(!/^[a-z]/.test(k))k='c_'+k;const n=(seen.get(k)||0)+1;seen.set(k,n);return n>1?k+'_'+n:k;});
}
const NUM=/^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/,DATE=/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/,YES=['true','yes','y'],NO=['false','no','n'];
const typeOf=(values:string[]):Column['type']=>{
 if(!values.length)return 'text';
 if(values.every(v=>NUM.test(v))&&!values.some(v=>/^0\d/.test(v)))return 'number';           // a code that starts with 0 stays a text
 if(values.every(v=>DATE.test(v)&&!Number.isNaN(Date.parse(v))))return 'date';
 if(values.every(v=>YES.includes(v.toLowerCase())||NO.includes(v.toLowerCase())))return 'flag';
 return 'text';
};
export function valueAs(v:unknown,type:Column['type']):unknown{
 if(v===null||v===undefined)return undefined;if(typeof v!=='string')return v;const s=v.trim();if(s==='')return undefined;
 if(type==='number')return Number(s.replace(/,/g,''));if(type==='flag')return YES.includes(s.toLowerCase());return s;
}
export function readTable(bytes:Uint8Array,name=''):Table{
 const src=text(bytes),lead=src.trimStart()[0];
 if(lead==='['||(lead==='{'&&!/\.(jsonl|ndjson)$/i.test(name)&&!/^\s*\{[^\n]*\}\s*\n\s*\{/.test(src))){
  let v:unknown;try{v=JSON.parse(src);}catch(e){throw new Error('The file looks like JSON but cannot be read: '+(e as Error).message);}
  if(v&&typeof v==='object'&&!Array.isArray(v)){const lists=Object.values(v as object).filter(x=>Array.isArray(x)&&x.length&&typeof x[0]==='object');if(lists.length!==1)throw new Error('The JSON file is one object, not a list of rows, and does not hold exactly one list of rows.');v=lists[0];}
  return fromObjects(v as unknown[],'json');}
 if(lead==='{'){const rows=src.split(/\r?\n/).filter(l=>l.trim()).map((l,i)=>{try{return JSON.parse(l);}catch{throw new Error('Line '+(i+1)+' is not JSON.');}});return fromObjects(rows,'jsonl');}
 const separator=separatorOf(src),cells=parseDelimited(src,separator);if(cells.length<1)throw new Error('The file is empty.');
 // The first line is a header unless it holds a number: a header names, it does not count.
 const first=cells[0],header=!first.some(c=>NUM.test(c.trim()))&&first.some(c=>c.trim()!=='');
 const columns=keysOf(header?first:first.map(()=>'')),body=header?cells.slice(1):cells;
 return {format:'csv',separator,columns,rows:body.map(r=>Object.fromEntries(columns.map((k,i)=>[k,r[i]??''])))};
}
// A row that holds objects is laid flat: {region: {id, value}} gives the columns region_id and region_value (three
// deep at most; a list stays a list).
const flat=(r:Record<string,unknown>,pre='',depth=0,out:Record<string,unknown>={}):Record<string,unknown>=>{
 for(const [k,v] of Object.entries(r)){if(v&&typeof v==='object'&&!Array.isArray(v)&&depth<3&&Object.keys(v).length)flat(v as Record<string,unknown>,pre+k+'.',depth+1,out);else out[pre+k]=v;}return out;};
function fromObjects(given:unknown[],format:'json'|'jsonl'):Table{
 if(!Array.isArray(given)||given.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw new Error('The file is not a list of rows (objects).');
 const list=given.map(r=>flat(r as Record<string,unknown>));
 const names:string[]=[];for(const r of list.slice(0,5000))for(const k of Object.keys(r as object))if(!names.includes(k))names.push(k);
 const columns=keysOf(names);return {format,columns,rows:list.map(r=>Object.fromEntries(columns.map((k,i)=>[k,(r as Record<string,unknown>)[names[i]]])))};
}
// What each column holds, judged from every row.
export function columnsOf(t:Table):Column[]{
 return t.columns.map(key=>{const raw=t.rows.map(r=>r[key]).filter(v=>v!==null&&v!==undefined&&String(v).trim()!=='');
  const strings=raw.filter(v=>typeof v==='string').map(v=>(v as string).trim());
  const type:Column['type']=raw.length&&raw.every(v=>typeof v==='number')?'number':raw.length&&raw.every(v=>typeof v==='boolean')?'flag':strings.length===raw.length?typeOf(strings):'text';
  return {key,name:key,type,filled:raw.length,distinct:new Set(raw.map(v=>typeof v==='object'?JSON.stringify(v):String(v))).size,sample:raw.slice(0,3).map(v=>valueAs(v,type))};});
}
// The column that names each row: filled in every row, different in every row; one called id (or ending in _id) first.
export function keyColumn(t:Table,cols:Column[]):string|null{
 const n=t.rows.length;if(!n)return null;const fit=cols.filter(c=>c.filled===n&&c.distinct===n&&c.sample.every(v=>typeof v!=='object'));
 return (fit.find(c=>c.key==='id')||fit.find(c=>/(^|_)(id|code|key)$/.test(c.key))||fit.find(c=>c.type==='text')||fit[0])?.key??null;
}
