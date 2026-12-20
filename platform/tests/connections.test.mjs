import test from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'node:http';import {scratch} from './_emit.mjs';
// A user's own account at a source (connections.ts): the key is kept sealed and never shown, the source is asked with
// it, and what comes through is that user's alone to read.
process.env.PLATFORM_LOCAL_SOURCES='on';process.env.PLATFORM_SECRET_KEY='a-test-master-key-of-enough-length';
const {at}=scratch('connections-test');
const {openDb}=await at('open'),o=await at('objects'),layers=await at('layers');
const db=await openDb({memory:true});
const boss=layers.callerFor('work','user:admin'),ina=layers.callerFor('io_in','user:ina'),dana=layers.callerFor('data','user:dana');
const member=id=>({writes:[],sees:['io_out'],by:'user:'+id,user:id});const amy=member('amy'),bob=member('bob');
const call=(c,tool,args)=>o.callTool(db,c,tool,args);
// A stand-in for a shop platform: each shop has its own orders, and answers only its own token.
const SHOPS={'amy-shop':{token:'amy-token-123456',orders:[{number:1001,total:20,buyer:'Kim'},{number:1002,total:35,buyer:'Lee'}]},'bob-shop':{token:'bob-token-654321',orders:[{number:1001,total:99,buyer:'Max'}]}};
const seen=[];const server=createServer((req,res)=>{const u=new URL(req.url,'http://x');const [,shop,what]=u.pathname.split('/');seen.push(req.headers['x-shop-token']);
 const send=(code,body)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(body));};
 const s=SHOPS[shop];if(!s||what!=='orders')return send(404,{});if(req.headers['x-shop-token']!==s.token)return send(401,{error:'no'});send(200,{orders:s.orders});});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/{shop}';
test.after(async()=>{server.close();await db.close();});

test('a source asked per user names a setting of the account in its address; another source may not',async()=>{
 await assert.rejects(()=>call(ina,'source.create',{id:'plain',data:{base},reason:'a plain source'}),/Only a source asked per user/);
 await call(ina,'source.create',{id:'shop',data:{title:'Shop platform',base,per_user:true,key_in:'header:X-Shop-Token',licence:'the user\'s own data',status:'on',operations:{orders:{path:'/orders',rows:'orders'}}},reason:'a shop platform'});
 await assert.rejects(()=>call(ina,'source.ask',{id:'shop',operation:'orders'}),/asked with a user's own account/);
});
test('a person connects their own account; the key is sealed, never shown, and nobody writes a connection by hand',async()=>{
 await assert.rejects(()=>call(amy,'connection.connect',{source:'shop',secret:SHOPS['amy-shop'].token}),/needs \{settings: \{"shop"/);
 await assert.rejects(()=>call(amy,'connection.connect',{source:'shop',secret:'x'.repeat(20),settings:{shop:'a/b'}}),/settings are plain names/);
 await assert.rejects(()=>call(amy,'connection.connect',{source:'shop',secret:SHOPS['bob-shop'].token,settings:{shop:'bob-shop'},user:'bob'}),/only an administrator connects one for another user/);
 await assert.rejects(()=>call({...ina,by:'agent:io_in'},'connection.connect',{source:'shop',secret:'x'.repeat(20),settings:{shop:'s'}}),/Only a person connects/);
 const r=await call(amy,'connection.connect',{source:'shop',secret:SHOPS['amy-shop'].token,settings:{shop:'amy-shop'}});assert.equal(r.connected.id,'shop.amy');
 await call(boss,'connection.connect',{source:'shop',secret:SHOPS['bob-shop'].token,settings:{shop:'bob-shop'},user:'bob'});
 assert.ok(!JSON.stringify(r).includes(SHOPS['amy-shop'].token));
 const everything=JSON.stringify([(await db.query('select * from objects')).rows,(await db.query('select * from secrets')).rows,(await db.query('select * from object_changes').catch(()=>({rows:[]}))).rows]);
 assert.ok(!everything.includes('amy-token')&&!everything.includes('bob-token'),'a key is stored in the clear');
 assert.deepEqual((await call(amy,'connection.mine',{})).rows.map(x=>x.id),['shop.amy']);assert.deepEqual((await call(boss,'connection.mine',{})).rows.map(x=>x.id),['shop.amy','shop.bob']);
 await assert.rejects(()=>call(ina,'connection.create',{id:'shop.eve',data:{source:'shop',user:'eve'},reason:'by hand'}),/made by its user/);
 await assert.rejects(()=>call(ina,'connection.update',{id:'shop.amy',data:{user:'eve'},reason:'take it'}),/made by its user/);
});
test('the source is asked with the user\'s key at the user\'s address, and the answer is not kept for anyone else',async()=>{
 const a=await call(ina,'source.ask',{id:'shop',operation:'orders',connection:'shop.amy'});assert.deepEqual([a.total,a.readers,a.rows[0].buyer],[2,['amy'],'Kim']);
 const b=await call(ina,'source.ask',{id:'shop',operation:'orders',connection:'shop.bob'});assert.deepEqual([b.total,b.readers,b.rows[0].buyer],[1,['bob'],'Max']);
 assert.deepEqual(seen.slice(-2),[SHOPS['amy-shop'].token,SHOPS['bob-shop'].token]);
 await assert.rejects(()=>call(ina,'source.ask',{id:'shop',operation:'orders',connection:'shop.nobody'}),/No connection/);
});
test('a feed through a connection: the objects are the user\'s alone to read and named after them',async()=>{
 await call(dana,'class.define',{reason:'orders',source:'class order {\n  @layer data\n  number: number\n  total: number\n  buyer: text, searchable\n}'});
 await assert.rejects(()=>call(dana,'feed.create',{id:'orders-none',data:{class:'order',source:'shop',operation:'orders',key:'number'},reason:'orders of nobody'}),/asked per user: name whose account/);
 for(const u of ['amy','bob'])await call(dana,'feed.create',{id:'orders-'+u,data:{class:'order',source:'shop',operation:'orders',key:'number',connection:'shop.'+u},reason:'orders of '+u});
 assert.deepEqual(await call(dana,'feed.run',{id:'orders-amy'}).then(r=>[r.ok,r.created]),[true,2]);assert.deepEqual(await call(dana,'feed.run',{id:'orders-bob'}).then(r=>[r.ok,r.created]),[true,1]);
 const rows=(await db.query(`select id, readers, data->>'buyer' buyer from objects where kind='order' order by id`)).rows;
 assert.deepEqual(rows.map(r=>[r.id,r.readers,r.buyer]),[['amy:shop:1001',['amy'],'Kim'],['amy:shop:1002',['amy'],'Lee'],['bob:shop:1001',['bob'],'Max']]);
 assert.deepEqual(await call(dana,'feed.run',{id:'orders-amy'}).then(r=>[r.created,r.same]),[0,2]);
 // at the way out each user reads only their own
 const out=id=>({writes:[],sees:['io_out','data'],by:'user:'+id,user:id});
 assert.deepEqual((await o.list(db,out('amy'),{class:'order',sort:'id'})).rows.map(r=>r.id),['amy:shop:1001','amy:shop:1002']);
 assert.deepEqual((await o.list(db,out('bob'),{class:'order',sort:'id'})).rows.map(r=>r.id),['bob:shop:1001']);
});
test('ending a connection throws the key away; what was taken in stays',async()=>{
 await assert.rejects(()=>call(bob,'connection.disconnect',{id:'shop.amy'}),/No connection "shop.amy" of yours/);
 await call(amy,'connection.disconnect',{id:'shop.amy'});assert.equal((await db.query(`select 1 from secrets where id='connection:shop.amy'`)).rows.length,0);
 const r=await call(dana,'feed.run',{id:'orders-amy'});assert.equal(r.ok,false);assert.match(r.problem,/is ended/);
 assert.equal((await db.query(`select count(*)::int n from objects where kind='order' and id like 'amy:%'`)).rows[0].n,2);
 process.env.PLATFORM_SECRET_KEY='another-master-key-of-enough-length';
 await assert.rejects(()=>call(ina,'source.ask',{id:'shop',operation:'orders',connection:'shop.bob'}),/cannot be opened/);
});
