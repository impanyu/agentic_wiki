import type {Db,Row} from './db';import type {Caller} from './layers';import {fileStore} from './files';import {readTable,columnsOf,keyColumn,valueAs,keysOf,type Column,type Table} from './formats';
// Files into objects, by program. The way in (io_in) keeps the file: its bytes in the file store, and an object of
// class "file" that names them. The data layer decides what the file becomes: a class is defined (file.inspect
// writes the definition for a person or an agent to read and change), and the class takes the rows in
// (<class>.import). Nothing goes from the way in straight to anywhere else: the import is the data layer's own
// write, and every object it makes says in its change record which file it came from.
const idOf=(v:unknown):string=>String(v??'').trim().replace(/\s+/g,'_').replace(/[^A-Za-z0-9._:-]/g,'-').slice(0,120);
// Keep a file someone sent: its bytes go to the file store, an object of class "file" names them.
export async function keep(db:Db,c:Caller,a:{name:string;bytes:Uint8Array;note?:string}):Promise<Row>{
 const {create,get}=await import('./objects');
 const name=String(a.name||'').replace(/[\\/]/g,'_').replace(/[^\w.\- ()]/g,'_').slice(0,120)||'file';
 if(!a.bytes.byteLength)throw new Error('The file is empty.');
 const stored=await (await fileStore()).put(a.bytes);const id=(idOf(name.replace(/\.[A-Za-z0-9]+$/,'')).replace(/^[^A-Za-z0-9]+/,'')||'file')+'-'+stored.key.slice(0,8);
 const had=await get(db,c,{class:'file',id}).catch(()=>null) as Row|null;if(had)return {...had,already:true};
 let format='',rows:number|undefined;try{const t=readTable(a.bytes,name);format=t.format;rows=t.rows.length;}catch{format='';}
 await create(db,c,{class:'file',id,data:{name,key:stored.key,size:stored.size,...(format?{format,rows}:{}),...(a.note?{note:String(a.note).slice(0,500)}:{})},reason:'file received'});
 return await get(db,c,{class:'file',id}) as Row;
}
async function tableOf(db:Db,c:Caller,fileId:unknown){
 const {get}=await import('./objects');if(!fileId)throw new Error('Name the file: {file: "<its id>"} (file.list shows them).');
 const f=await get(db,c,{class:'file',id:String(fileId)}) as Row;const bytes=await (await fileStore()).get(String(f.key));
 if(!bytes)throw new Error('The bytes of the file "'+f.id+'" are not in the file store.');
 const table=readTable(bytes,String(f.name));return {file:f,table,columns:columnsOf(table)};
}
const fieldLine=(c:Column,key:string|null)=>'  '+c.key+': '+c.type+(c.key!==key&&c.filled>0&&c.filled===c.distinct&&c.type==='text'?'':'');
// What a file holds: its columns with their types, the column that names each row, and a class definition written
// from them — a starting point, to be read and changed before it is defined.
export async function inspect(db:Db,c:Caller,a:{id?:unknown;class?:unknown}):Promise<unknown>{
 const {file,table,columns}=await tableOf(db,c,a.id);const key=keyColumn(table,columns);
 const cls=String(a.class||'').trim()||idOf(String(file.name).replace(/\.[A-Za-z0-9]+$/,'')).toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').replace(/^(\d)/,'c_$1')||'thing';
 const fields=columns.filter(col=>col.key!=='id');
 const definition='class '+cls+' {\n  @layer data\n  @means "Rows of the file '+String(file.name).replace(/"/g,'')+'"\n'+fields.map(col=>fieldLine(col,key)).join('\n')+'\n}';
 return {file:file.id,format:table.format,...(table.separator?{separator:table.separator==='\t'?'tab':table.separator}:{}),rows:table.rows.length,columns,
  key:key,key_note:key?'"'+key+'" is filled and different in every row: it names the objects.':'No column is filled and different in every row: the objects are numbered, or name the column with {key}.',
  definition,next:'Read the definition, change what is not right, then: class.define({source: <the definition>, reason}) and '+cls+'.import({file: "'+file.id+'", reason'+(key?'':', key: "<a column>"')+'}).',sample:table.rows.slice(0,3)};
}
// Take the rows of a file into a class: a row whose object is not there is made, one that is there is changed where
// it differs, one that is the same is left. Only columns the class has as fields are taken (or as {map} says);
// values are read as the field's type. Running it again with the same file changes nothing.
// Rows into a class — the one way in for a table, whether it came as a file or from a source: a row whose object is not
// there is made, one that is there is changed where it differs, one that is the same is left. Only columns the class has
// as fields are taken (or as {map} says, field ← column); values are read as the field's type. The same rows again
// change nothing. origin goes into every change record, so each object says where it came from.
export async function takeRows(db:Db,c:Caller,a:{class?:string;table:Table;key?:unknown;map?:unknown;reason?:unknown;dry?:unknown;origin:string;numbered:string;create?:unknown;match?:unknown;refs?:unknown;readers?:string[];prefix?:string}):Promise<Row>{
 const o=await import('./objects');const table=a.table,columns=columnsOf(table);
 const k=await o.describe(db,c,{name:String(a.class)}) as {class:string;fields:{key:string;type:string;ref?:string}[]};
 const reason=String(a.reason||'').trim();if(reason.length<3)throw new Error('Say why (reason): every change names its reason.');
 const map={...(a.map&&typeof a.map==='object'&&!Array.isArray(a.map)?a.map:{})} as Record<string,string>;           // field ← column
 // A column may be named as the source wrote it (iso2Code, region.value): it is read as the table names it.
 const named=(col:string):string=>table.columns.includes(col)?col:keysOf([col])[0];
 for(const f of Object.keys(map))map[f]=named(String(map[f]));
 const fields=k.fields.filter(f=>f.key!=='id');const from=(f:string)=>map[f]||f;
 for(const [f,col] of Object.entries(map)){if(!fields.some(x=>x.key===f))throw new Error('map names "'+f+'", which is not a field of '+k.class+'.');if(!table.columns.includes(String(col)))throw new Error('map takes "'+f+'" from "'+col+'", which is not a column of what came in ('+table.columns.join(', ')+').');}
 const taken=fields.filter(f=>table.columns.includes(from(f.key)));
 if(!taken.length)throw new Error('No column of what came in is a field of '+k.class+'. Its fields: '+fields.map(f=>f.key).join(', ')+'; the columns: '+table.columns.join(', ')+'. Name them with {map: {<field>: "<column>"}}.');
 const key=a.key?named(String(a.key)):keyColumn(table,columns);if(key&&!table.columns.includes(key))throw new Error('key "'+key+'" is not a column of what came in.');
 const left=table.columns.filter(col=>col!==key&&!taken.some(f=>from(f.key)===col));
 if(table.rows.length>50_000)throw new Error('More than 50,000 rows at once: split it.');
 let created=0,updated=0,same=0;const failed:Row[]=[];const dry=a.dry===true;const why=reason+' ('+a.origin+')';
 // Several sources fill one class: a row is matched to the object it is about by the key (the object's id) or, when
 // another source names things otherwise, by a field (match: the key column holds that field's value). A source that
 // only adds to what is there makes no objects (create: false). A ref the source gives by a code (a country as "GB")
 // is found through the field of the class it points to (refs: {country: {by: "iso2"}}); one not found is left empty.
 const norm=(v:unknown)=>String(v??'').trim().toLowerCase();
 const lookup=async(kind:string,by:string):Promise<Map<string,string>>=>{await o.describe(db,c,{name:kind});     // only a class the caller reads
  const rows=by==='id'?(await db.query<{id:string;v:string}>('select id, id as v from objects where kind=$1',[kind])).rows:(await db.query<{id:string;v:string}>('select id, data->>$2 as v from objects where kind=$1 and data ? $2',[kind,by])).rows;
  return new Map(rows.filter(r=>r.v!==null&&r.v!=='').map(r=>[norm(r.v),r.id]));};
 const match=a.match?String(a.match):'';if(match&&!fields.some(f=>f.key===match))throw new Error('match names "'+match+'", which is not a field of '+k.class+'.');
 if(match&&!key)throw new Error('match needs the key column: the column that holds the value of "'+match+'".');
 const matched=match?await lookup(k.class,match):null;
 const refSpec=(a.refs&&typeof a.refs==='object'&&!Array.isArray(a.refs)?a.refs:{}) as Record<string,{by?:string}>;const refMaps=new Map<string,Map<string,string>>();
 for(const [f,spec] of Object.entries(refSpec)){const fd=fields.find(x=>x.key===f);if(!fd||fd.type!=='ref'||!fd.ref)throw new Error('refs names "'+f+'", which is not a ref field of '+k.class+'.');
  refMaps.set(f,await lookup(fd.ref,String(spec?.by||'id')));}
 let unmatched=0,absent=0,unresolved=0;
 for(const [i,row] of table.rows.entries()){
  try{
   const pre=a.prefix||'';      // what belongs to a user is named after them and the source: two users' order 1001, or one user's in two shops, are different objects
   const id=matched&&key?matched.get(norm(row[key]))||'':key?(idOf(row[key])?pre+idOf(row[key]):''):pre+a.numbered+':'+(i+1);
   if(!id){if(matched){unmatched++;continue;}throw new Error('the key column "'+key+'" is empty');}
   const data:Row={};for(const f of taken){
    const refs=refMaps.get(f.key);if(refs){const raw=row[from(f.key)];if(raw===undefined||raw===null||raw==='')continue;const to=refs.get(norm(raw));if(to)data[f.key]=to;else unresolved++;continue;}
    const v=valueAs(row[from(f.key)],f.type==='number'?'number':f.type==='flag'?'flag':f.type==='date'?'date':'text');
    if(v!==undefined){if(f.type==='number'&&!Number.isFinite(v as number))throw new Error('"'+String(row[from(f.key)])+'" is not a number ('+f.key+')');data[f.key]=v;}}
   const cur=await o.get(db,c,{class:k.class,id}).catch(()=>null) as Row|null;
   if(!cur){if(a.create===false){absent++;continue;}if(!dry)await o.create(db,c,{class:k.class,id,data,reason:why,...(a.readers?{readers:a.readers}:{})});created++;}
   else{const diff:Row={};for(const f of taken){const v=data[f.key];if(v===undefined)continue;const was=cur[f.key];
     const equal=f.type==='date'?was!==undefined&&was!==null&&Date.parse(String(was))===Date.parse(String(v)):JSON.stringify(was)===JSON.stringify(v);if(!equal)diff[f.key]=v;}
    if(Object.keys(diff).length){if(!dry)await o.update(db,c,{class:k.class,id,data:diff,reason:why,...(a.readers?{readers:a.readers}:{})});updated++;}else same++;}
  }catch(e){if(failed.length<50)failed.push({row:i+1,error:String((e as Error).message)});else if(failed.length===50)failed.push({row:i+1,error:'… and more'});}
 }
 return {class:k.class,rows:table.rows.length,created,updated,same,failed,...(matched?{unmatched}:{}),...(a.create===false?{absent}:{}),...(refMaps.size?{unresolved}:{}),...(dry?{dry:true}:{}),fields_taken:taken.map(f=>f.key),...(left.length?{columns_left:left,columns_note:'These columns are not fields of '+k.class+': add the fields to the class, or name them with {map}.'}:{}),key:key||'(numbered by row)'};
}

// Take the rows of a file into a class.
export async function importRows(db:Db,c:Caller,a:{class?:string;file?:unknown;key?:unknown;map?:unknown;reason?:unknown;dry?:unknown}):Promise<unknown>{
 const {file,table}=await tableOf(db,c,a.file);
 return {file:file.id,...await takeRows(db,c,{class:a.class,table,key:a.key,map:a.map,reason:a.reason,dry:a.dry,origin:'from the file '+file.id,numbered:String(file.id)})};
}
