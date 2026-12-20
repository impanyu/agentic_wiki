import test from 'node:test';import assert from 'node:assert/strict';import {scratch} from './_emit.mjs';
// Classes a library brings ready-made (packs.ts), and what their feeds need to fill one class from several sources:
// matching the object a row is about, adding without making, and refs found through a field.
process.env.PLATFORM_SECRET_KEY='a-test-master-key-of-enough-length';
const {at}=scratch('packs-test');
const {openDb}=await at('open'),o=await at('objects'),layers=await at('layers'),app=await at('application');
const db=await openDb({memory:true});test.after(()=>db.close());
const boss=layers.callerFor('work','user:admin'),dana=layers.callerFor('data','user:dana');const call=(c,t,a)=>o.callTool(db,c,t,a);
// Two stand-in sources that name countries differently, and one that lists ports by a country code.
const src=(title,ops,run)=>({describe:{title,publisher:title,base:'https://example.org',licence:'CC0',operations:Object.fromEntries(ops.map(n=>[n,{native:true,means:n,params:[]}]))},run:async op=>run(op)});
let atlas=[{iso3:'NLD',iso2:'NL',name:'Netherlands'},{iso3:'BEL',iso2:'BE',name:'Belgium'}];
const SALES={'tok-of-amy-1234':[{no:7,sum:12}],'tok-of-bob-5678':[{no:7,sum:50},{no:8,sum:5}]};
app.install({sources:{
  till:{describe:{title:'Till',publisher:'Till',base:'https://{shop}.example.org',licence:'the user\'s own data',per_user:true,key_name:'TILL_KEY',operations:{sales:{native:true,means:'sales',params:[]}}},
   run:async(op,params,exits)=>({rows:(SALES[exits.env('TILL_KEY')]||[]).map(r=>({...r,shop:exits.settings.shop}))})},
  atlas:src('Atlas',['countries'],()=>({rows:atlas})),
  ledger:src('Ledger',['wealth','people'],op=>op==='wealth'?{rows:[{code:'NLD',gdp:1000},{code:'BEL',gdp:600},{code:'XXK',gdp:9}]}:{rows:[{cc:'nl',people:18},{cc:'BE',people:12},{cc:'ZZ',people:1}]}),
  harbours:src('Harbours',['ports'],()=>({rows:[{locode:'NLRTM',name:'Rotterdam',country:'NL'},{locode:'BEANR',name:'Antwerp',country:'be'},{locode:'XXABC',name:'Nowhere',country:'QQ'}]}))},
 packs:{
  sale:{id:'sale',title:'Sales',means:'What a shop sold, for the test.',needs:['till'],
   definition:'class sale {\n  @layer data\n  sum: number\n  shop: text\n}',
   feeds:[{id:'sale-list',source:'till',operation:'sales',key:'no',every:'1d'}]},
  land:{id:'land',title:'Lands',means:'Countries, for the test.',needs:['atlas','ledger'],
   definition:'class land {\n  @layer data\n  name: text, required, searchable\n  iso2: text, indexed\n  gdp: number\n  people: number\n}',
   feeds:[{id:'land-list',source:'atlas',operation:'countries',key:'iso3',every:'30d'},
    {id:'land-wealth',source:'ledger',operation:'wealth',key:'code',create:false,every:'30d'},
    {id:'land-people',source:'ledger',operation:'people',key:'cc',match:'iso2',every:'30d'}]},
  port:{id:'port',title:'Ports',means:'Sea ports, for the test.',needs:['harbours'],with:['land'],
   definition:'class port {\n  @layer data\n  name: text, required\n  land: ref land\n}',
   feeds:[{id:'port-list',source:'harbours',operation:'ports',key:'locode',map:{land:'country'},refs:{land:{by:'iso2'}},every:'30d'}]}}});

test('the library offers classes; an administrator brings one in with what it needs and what it points to',async()=>{
 const lib=await call(dana,'class.library',{});assert.deepEqual(lib.rows.map(r=>[r.id,r.installed,r.feeds,r.with]),[['land',false,3,[]],['port',false,1,['land']],['sale',false,1,[]]]);
 assert.deepEqual((await call(dana,'class.library',{q:'sea ports'})).rows.map(r=>r.id),['port']);
 await assert.rejects(()=>call(dana,'class.install',{ids:['port']}),/layer|not one of|cannot/i);                    // a layer does not install across layers: the administrator does
 await assert.rejects(()=>call(boss,'class.install',{ids:['nothing']}),/The library has no class "nothing"/);
 const r=await call(boss,'class.install',{ids:['port']});                                                          // land comes along: port points to it
 assert.deepEqual(r.installed.map(x=>[x.class,x.sources.created,x.feeds.created]),[['land',2,3],['port',1,1]]);
 assert.deepEqual((await call(dana,'class.library',{})).rows.map(r=>r.installed),[true,true,false]);
 assert.deepEqual((await call(dana,'feed.list',{sort:'id'})).rows.map(f=>[f.id,f.class,f.status]),[['land-list','land','on'],['land-people','land','on'],['land-wealth','land','on'],['port-list','port','on']]);
 const again=await call(boss,'class.install',{ids:['port','land']});assert.deepEqual(again.installed.map(x=>[x.sources.same,x.feeds.same]),[[2,3],[1,1]]);   // the same again changes nothing
});
test('several sources fill one class: one makes the objects, one adds by the same id, one is matched through a field',async()=>{
 // before the objects are there, the feeds that only add make nothing
 const early=await call(dana,'feed.run',{id:'land-wealth'});assert.deepEqual([early.created,early.absent],[0,3]);
 const made=await call(dana,'feed.run',{id:'land-list'});assert.deepEqual([made.created,made.updated],[2,0]);
 const wealth=await call(dana,'feed.run',{id:'land-wealth'});assert.deepEqual([wealth.created,wealth.updated,wealth.absent],[0,2,1]);
 const people=await call(dana,'feed.run',{id:'land-people'});assert.deepEqual([people.created,people.updated,people.unmatched],[0,2,1]);
 assert.deepEqual(await call(dana,'land.list',{sort:'id',fields:['name','iso2','gdp','people']}).then(r=>r.rows.map(x=>[x.id,x.name,x.gdp,x.people])),[['BEL','Belgium',600,12],['NLD','Netherlands',1000,18]]);
 // run again: nothing changes; each source touches only its own fields
 assert.deepEqual(await call(dana,'feed.run',{id:'land-wealth'}).then(r=>[r.updated,r.same]),[0,2]);
 atlas=[{iso3:'NLD',iso2:'NL',name:'Kingdom of the Netherlands'},{iso3:'BEL',iso2:'BE',name:'Belgium'}];
 assert.deepEqual(await call(dana,'feed.run',{id:'land-list'}).then(r=>[r.updated,r.same]),[1,1]);assert.equal((await call(dana,'land.get',{id:'NLD'})).gdp,1000);
});
test('a ref the source gives by a code is found through a field of the class it points to; one not found is left empty and counted',async()=>{
 const r=await call(dana,'feed.run',{id:'port-list'});assert.deepEqual([r.ok,r.created,r.unresolved,r.failed.length],[true,3,1,0],JSON.stringify(r));
 assert.deepEqual((await call(dana,'port.list',{sort:'id'})).rows.map(p=>[p.id,p.land??null]),[['BEANR','BEL'],['NLRTM','NLD'],['XXABC',null]]);
 assert.deepEqual((await call(dana,'land.related',{id:'NLD',direction:'in'})).rows.map(x=>x.class+':'+x.id),['port:NLRTM']);      // and is a relation like any other
 await assert.rejects(()=>call(dana,'feed.update',{id:'port-list',data:{refs:{name:{by:'iso2'}}},reason:'wrong'}),/"name", which is not a ref field of port/);
 await assert.rejects(()=>call(dana,'feed.update',{id:'land-people',data:{match:'nothing'},reason:'wrong'}),/"nothing" is not a field of land/);
});
test('a class brought in is the platform\'s own from then on: its fields and feeds change like any other',async()=>{
 await call(dana,'class.define',{reason:'one more field',source:'class land {\n  @layer data\n  name: text, required, searchable\n  iso2: text, indexed\n  gdp: number\n  people: number\n  motto: text\n}'});
 await call(dana,'land.update',{id:'BEL',data:{motto:'Unity makes strength'},reason:'added by hand'});
 await call(dana,'feed.update',{id:'land-people',data:{status:'off'},reason:'not needed'});
 await call(boss,'class.install',{ids:['land'],feeds:'off'});                                                      // bringing it in again leaves the class and its feeds as the platform has them
 const d=await o.describe(db,dana,{name:'land'});assert.ok(d.fields.some(f=>f.key==='motto'));assert.equal((await call(dana,'land.get',{id:'BEL'})).motto,'Unity makes strength');
 assert.equal((await call(dana,'feed.get',{id:'land-people'})).status,'off');
 await call(dana,'feed.delete',{id:'land-wealth',reason:'dropped by mistake'});
 const back=await call(boss,'class.install',{ids:['land']});assert.deepEqual([back.installed[0].kept,back.installed[0].feeds],[true,{created:1,updated:0,same:2}]);     // what is missing is added
 await call(dana,'feed.update',{id:'land-list',data:{every:'1d'},reason:'more often'});
 const renewed=await call(boss,'class.install',{ids:['land'],renew:true}).catch(e=>e);assert.match(String(renewed.message),/"motto" cannot be removed while the class has objects/);   // renewing never takes away what holds data
});
test('a class filled from a source asked per user: each connected account gets its own feed, and its own objects',async()=>{
 const member=id=>({writes:[],sees:['io_out'],by:'user:'+id,user:id});
 const r=await call(boss,'class.install',{ids:['sale']});assert.deepEqual(r.installed[0].feeds,{created:0,updated:0,same:0});   // nobody is connected yet
 const amy=await call(member('amy'),'connection.connect',{source:'till',secret:'tok-of-amy-1234',settings:{shop:'amys'}});assert.deepEqual(amy.feeds,['sale-list.amy']);
 await call(member('bob'),'connection.connect',{source:'till',secret:'tok-of-bob-5678',settings:{shop:'bobs'}});
 const due=await call(dana,'feed.due',{limit:50});assert.deepEqual(due.ran.filter(x=>String(x.feed).startsWith('sale-')).map(x=>[x.feed,x.created]).sort(),[['sale-list.amy',1],['sale-list.bob',2]]);
 const rows=(await db.query("select id, readers, data from objects where kind='sale' order by id")).rows;
 assert.deepEqual(rows.map(x=>[x.id,x.readers,x.data.sum,x.data.shop]),[['amy:till:7',['amy'],12,'amys'],['bob:till:7',['bob'],50,'bobs'],['bob:till:8',['bob'],5,'bobs']]);
 assert.deepEqual((await call(boss,'class.install',{ids:['sale']})).installed[0].feeds,{created:0,updated:0,same:0});            // and bringing it in again makes none twice
});
