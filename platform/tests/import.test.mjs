import test from 'node:test';import assert from 'node:assert/strict';import {scratch} from './_emit.mjs';
// Files into objects, by program and with no model (formats.ts, import.ts): the way in keeps the file; the data
// layer defines the class and takes the rows in.
const {at}=scratch('import-test');
const {openDb}=await at('open'),{serve}=await at('server'),access=await at('access'),layers=await at('layers'),fmt=await at('formats'),o=await at('objects');
const db=await openDb({memory:true});const s=await serve(db,{});test.after(async()=>{await s.close();await db.close();});
const admin=await access.firstAdmin(db);const boss=layers.callerFor('work','user:admin');
await access.addUser(db,boss,{id:'dana',name:'Dana',role:'data'});await access.addUser(db,boss,{id:'ivo',name:'Ivo',role:'io_in'});await access.addUser(db,boss,{id:'mo',name:'Mo',role:'member'});
const dana=await access.issueKey(db,boss,'dana'),ivo=await access.issueKey(db,boss,'ivo'),mo=await access.issueKey(db,boss,'mo');
const url='http://127.0.0.1:'+s.port;
const upload=async(key,name,text)=>{const r=await fetch(url+'/files?name='+encodeURIComponent(name),{method:'POST',headers:{authorization:'Bearer '+key},body:text});return {status:r.status,...await r.json()};};
const call=async(key,method,args)=>{const r=await fetch(url+'/call',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({method,args})});return r.json();};
const bytes=t=>new TextEncoder().encode(t);

test('a table is read by program: separator, quotes, header, the type of each column, the column that names the rows',()=>{
 const t=fmt.readTable(bytes('\uFEFFPart No;Name;Qty;Unit Price;Arrived;In Stock;ZIP\nB-1;"Bolt; hex";40;0.25;2026-11-03;yes;02139\nN-7;"Nut ""fine""";3;1,250.50;2026-11-04;no;68508\n'));
 assert.equal(t.format,'csv');assert.equal(t.separator,';');assert.deepEqual(t.columns,['part_no','name','qty','unit_price','arrived','in_stock','zip']);
 assert.deepEqual(t.rows[0],{part_no:'B-1',name:'Bolt; hex',qty:'40',unit_price:'0.25',arrived:'2026-11-03',in_stock:'yes',zip:'02139'});assert.equal(t.rows[1].name,'Nut "fine"');
 const cols=fmt.columnsOf(t);assert.deepEqual(cols.map(c=>c.type),['text','text','number','number','date','flag','text']);     // a code that starts with 0 stays a text
 assert.deepEqual(cols[3].sample,[0.25,1250.5]);assert.equal(fmt.keyColumn(t,cols),'part_no');
 // no header: the columns are numbered; the same name twice: made different
 assert.deepEqual(fmt.readTable(bytes('1,Bolt\n2,Nut\n')).columns,['column_1','column_2']);assert.deepEqual(fmt.keysOf(['Name','name','','9 lives']),['name','name_2','column_3','c_9_lives']);
 // JSON, JSON inside one object, JSON lines
 assert.deepEqual(fmt.readTable(bytes('[{"Id":1,"Name":"A"},{"Id":2,"Extra":true}]')).columns,['id','name','extra']);
 assert.equal(fmt.readTable(bytes('{"total":2,"items":[{"a":1},{"a":2}]}')).rows.length,2);
 assert.equal(fmt.readTable(bytes('{"a":1}\n{"a":2}\n{"a":3}\n'),'x.jsonl').format,'jsonl');
 assert.throws(()=>fmt.readTable(bytes('[1,2,3]')),/not a list of rows/);
});

const CSV='part_no,name,qty,unit_price,arrived,supplier\nB-1,Bolt,40,0.25,2026-11-03,Acme\nN-7,Nut,3,0.10,2026-11-04,Acme\nW-2,Washer,120,0.05,2026-11-04,Bolt & Co\n';
let fileId;
test('the way in keeps a file once; who is not of the way in cannot send one',async()=>{
 const up=await upload(ivo,'parts 2026.csv',CSV);assert.equal(up.ok,true,JSON.stringify(up));fileId=up.file.id;
 assert.match(fileId,/^parts_2026-[0-9a-f]{8}$/);assert.equal(up.file.format,'csv');assert.equal(up.file.rows,3);assert.equal(up.file.size,CSV.length);assert.match(up.file.key,/^[0-9a-f]{64}$/);
 assert.equal((await upload(ivo,'parts 2026.csv',CSV)).file.already,true);                                              // the same bytes: the same file
 assert.equal((await upload(dana,'x.csv','a,b\n1,2\n')).ok,false);assert.equal((await upload(mo,'x.csv','a,b\n1,2\n')).ok,false);
 assert.equal((await upload(ivo,'../../etc/passwd','a,b\n1,2\n')).file.name,'.._.._etc_passwd');assert.match((await call(ivo,'file.list',{})).result.rows.map(r=>r.id).join(' '),/etc_passwd-[0-9a-f]{8}/);
 assert.equal((await fetch(url+'/files?name=x.csv',{method:'POST',body:'a,b\n'})).status,401);
});
test('inspect writes the class from the columns; the data layer defines it and takes the rows in; again changes nothing',async()=>{
 const seen=(await call(dana,'file.inspect',{id:fileId,class:'part'})).result;
 assert.equal(seen.rows,3);assert.equal(seen.key,'part_no');assert.deepEqual(seen.columns.map(c=>[c.key,c.type]),[['part_no','text'],['name','text'],['qty','number'],['unit_price','number'],['arrived','date'],['supplier','text']]);
 assert.equal(seen.definition,'class part {\n  @layer data\n  @means "Rows of the file parts 2026.csv"\n  part_no: text\n  name: text\n  qty: number\n  unit_price: number\n  arrived: date\n  supplier: text\n}');
 // the way in cannot make the class or take the rows in: that is the data layer's
 assert.equal((await call(ivo,'part.import',{file:fileId,reason:'bring them in'})).ok,false);
 const def=await call(dana,'class.define',{source:seen.definition.replace('  supplier: text\n',''),reason:'parts from the file'});assert.equal(def.ok,true,JSON.stringify(def));
 const dry=(await call(dana,'part.import',{file:fileId,reason:'look first',dry:true})).result;assert.equal(dry.created,3);assert.equal((await call(dana,'part.list',{})).result.rows.length,0);
 const r=(await call(dana,'part.import',{file:fileId,reason:'first load'})).result;
 assert.deepEqual([r.rows,r.created,r.updated,r.same,r.failed],[3,3,0,0,[]]);assert.deepEqual(r.columns_left,['supplier']);assert.equal(r.key,'part_no');
 const bolt=(await call(dana,'part.get',{id:'B-1'})).result;assert.deepEqual([bolt.name,bolt.qty,bolt.unit_price,bolt.arrived],['Bolt',40,0.25,'2026-11-03T00:00:00.000Z']);
 // where it came from is in the change record
 assert.match((await call(dana,'part.history',{id:'B-1'})).result.versions[0].reason,new RegExp('first load \\(from the file '+fileId+'\\)'));
 const again=(await call(dana,'part.import',{file:fileId,reason:'the same again'})).result;assert.deepEqual([again.created,again.updated,again.same],[0,0,3]);
 assert.equal(bolt.version,(await call(dana,'part.get',{id:'B-1'})).result.version);
});
test('a newer file changes only what differs; a bad row is reported and the rest goes in; columns can be named',async()=>{
 const up=await upload(ivo,'parts-december.csv','code,title,qty\nB-1,Bolt,35\nN-7,Nut,3\nX-9,Rivet,many\nR-4,Rivet,500\n');
 const miss=await call(dana,'part.import',{file:up.file.id,reason:'december count'});assert.equal(miss.ok,true);
 assert.deepEqual([miss.result.created,miss.result.updated,miss.result.same,miss.result.failed.length],[1,1,1,1]);          // qty is a field; code names the rows
 assert.deepEqual(miss.result.failed[0],{row:3,error:'"many" is not a number (qty)'});
 const named=(await call(dana,'part.import',{file:up.file.id,reason:'with the names',map:{name:'title'},key:'code'})).result;
 assert.deepEqual([named.created,named.updated,named.same],[0,1,2]);assert.equal((await call(dana,'part.get',{id:'R-4'})).result.name,'Rivet');
 assert.equal((await call(dana,'part.get',{id:'B-1'})).result.qty,35);
 assert.match((await call(dana,'part.import',{file:up.file.id,reason:'a wrong name',map:{name:'label'}})).error,/"label", which is not a column of what came in/);
 assert.match((await call(dana,'part.import',{file:'nothing-00000000',reason:'no such file'})).error,/./);
 // an import is undone like any other work: the objects keep their versions
 assert.equal((await call(dana,'part.history',{id:'B-1'})).result.versions.length,2);
});
