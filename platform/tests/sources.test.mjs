import test from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'node:http';import {scratch} from './_emit.mjs';
// Sources and feeds (sources.ts, feeds.ts): a source only knows how to be asked; the data layer says, with a feed,
// which class its rows become. Everything that goes out leaves by one door, where the rules are kept.
process.env.PLATFORM_LOCAL_SOURCES='on';process.env.TEST_SOURCE_KEY='s3cret-value';
const {at}=scratch('sources-test');
const {openDb}=await at('open'),o=await at('objects'),layers=await at('layers'),{shell}=await at('shell'),src=await at('sources');
const db=await openDb({memory:true});
const boss=layers.callerFor('work','user:admin'),ina=layers.callerFor('io_in','user:ina'),dana=layers.callerFor('data','user:dana');
const call=(c,tool,args)=>o.callTool(db,c,tool,args);
// A stand-in for the outside world.
let stock=[{code:'b1',title:'Hex bolt',count:40},{code:'n7',title:'Nut',count:3}];const seen=[];let robots='User-agent: *\nDisallow: /private/\n';
const server=createServer((req,res)=>{const u=new URL(req.url,'http://x');seen.push({path:u.pathname,query:u.search,agent:req.headers['user-agent'],key:req.headers['x-api-key']});
 const send=(code,type,body)=>{res.writeHead(code,{'content-type':type});res.end(body);};
 if(u.pathname==='/robots.txt')return send(200,'text/plain',robots);
 if(u.pathname==='/v1/stock')return send(200,'application/json',JSON.stringify({data:{items:stock.filter(s=>!u.searchParams.get('min')||s.count>=Number(u.searchParams.get('min')))}}));
 if(u.pathname.startsWith('/v1/stock/'))return send(200,'application/json',JSON.stringify({data:{items:stock.filter(s=>s.code===u.pathname.split('/').pop())}}));
 if(u.pathname==='/v1/makers.csv')return send(200,'text/csv','maker,city\nAcme,Lincoln\nBoltco,Omaha\n');
 if(u.pathname==='/v1/many')return send(200,'application/json',JSON.stringify(Array.from({length:450},(_,i)=>({code:'p'+i,title:'Part '+i,count:i}))));
 if(u.pathname==='/private/list')return send(200,'application/json','[]');
 if(u.pathname==='/v1/broken')return send(503,'text/plain','no');
 send(404,'text/plain','no');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
test.after(async()=>{server.close();await db.close();});
const OPS={stock:{path:'/v1/stock',means:'What is in stock',rows:'data.items',params:[{name:'min',means:'Only with at least this many'}]},one:{path:'/v1/stock/{code}',rows:'data.items',params:[{name:'code',required:true}]},
 makers:{path:'/v1/makers.csv',format:'csv'},many:{path:'/v1/many'},hidden:{path:'/private/list'},broken:{path:'/v1/broken'}};

test('a source is described by the way in: its address, its licence, its operations — and what may not be said is refused',async()=>{
 const bad=(data,re)=>assert.rejects(()=>call(ina,'source.create',{id:'bad',data,reason:'a source'}),re);
 await bad({base:'http://example.org'},/reached over https/);
 await bad({base:'https://user:pw@example.org'},/an address only/);
 await bad({base:'https://example.org/v1?key=abc'},/an address only/);
 await bad({base:'https://example.org',status:'on'},/only with its licence said/);
 await bad({base:'https://example.org',key_name:'my key'},/name of an environment variable/);
 await bad({base:'https://example.org',operations:{list:{path:'/a?b=1'}}},/holds no query/);
 await bad({base:'https://example.org',operations:{list:{path:'/a/{id}'}}},/names \{id\}, which is not among its params/);
 const r=await call(ina,'source.create',{id:'warehouse',data:{title:'Warehouse stock',base,operations:OPS,pace_ms:0,fresh_s:0,key_name:'TEST_SOURCE_KEY',key_in:'header:X-Api-Key'},reason:'the warehouse answers over the web'});
 assert.equal(r.created,true);
 await assert.rejects(()=>call(dana,'source.create',{id:'mine',data:{base:'https://example.org'},reason:'not my layer'}),/layer/);          // the data layer does not write the way in
});
test('asking a source: rows with where they came from; parameters are checked; nothing is stored by asking',async()=>{
 const r=await call(dana,'source.ask',{id:'warehouse',operation:'stock'});
 assert.deepEqual(r.rows,stock);assert.equal(r.total,2);assert.deepEqual(r.columns.map(c=>[c.key,c.type]),[['code','text'],['title','text'],['count','number']]);
 assert.equal(r.url,base+'/v1/stock');assert.equal(r.source,'warehouse');assert.ok(!('table' in JSON.parse(JSON.stringify(r))));
 const last=seen.at(-1);assert.match(last.agent,/^autonomous-data-platform\//);assert.equal(last.key,'s3cret-value');assert.ok(!JSON.stringify(r).includes('s3cret'));
 assert.equal(seen.filter(s=>s.path==='/robots.txt').length,1);                                                                          // robots.txt was read first, once
 assert.deepEqual((await call(dana,'source.ask',{id:'warehouse',operation:'stock',params:{min:10}})).rows.map(x=>x.code),['b1']);
 assert.deepEqual((await call(dana,'source.ask',{id:'warehouse',operation:'one',params:{code:'n7'}})).rows.map(x=>x.title),['Nut']);
 assert.deepEqual((await call(dana,'source.ask',{id:'warehouse',operation:'makers'})).rows,[{maker:'Acme',city:'Lincoln'},{maker:'Boltco',city:'Omaha'}]);
 await assert.rejects(()=>call(dana,'source.ask',{id:'warehouse',operation:'one'}),/needs "code"/);
 await assert.rejects(()=>call(dana,'source.ask',{id:'warehouse',operation:'stock',params:{max:1}}),/has no parameter "max". Its parameters: min/);
 await assert.rejects(()=>call(dana,'source.ask',{id:'warehouse',operation:'prices'}),/has no operation "prices". Its operations: broken, hidden, makers, many, one, stock/);
 await assert.rejects(()=>call(dana,'source.ask',{id:'warehouse',operation:'hidden'}),/robots\.txt does not allow/);
 assert.equal(seen.some(s=>s.path==='/private/list'),false);
 await assert.rejects(()=>call(dana,'source.ask',{id:'warehouse',operation:'broken'}),/answered 503/);
 // from the language
 assert.deepEqual((await shell(db,dana,'return source.ask({id: "warehouse", operation: "stock"}).rows.map(r => r.code)')).returned,['b1','n7']);
 const c=await call(ina,'source.check',{id:'warehouse'});
 assert.deepEqual(c.operations.map(x=>[x.operation,x.asked,x.ok]),[['broken',true,false],['hidden',true,false],['makers',true,true],['many',true,true],['one',false,undefined],['stock',true,true]]);
});
test('the door itself: only public https addresses; robots.txt read as written',async()=>{
 await assert.rejects(()=>src.fetchFrom({url:'http://example.org/a',paceKey:'t'}),/Only https/);
 await assert.rejects(()=>src.fetchFrom({url:'https://10.0.0.5/a',paceKey:'t'}),/private network/);
 await assert.rejects(()=>src.fetchFrom({url:'https://169.254.169.254/latest/meta-data',paceKey:'t'}),/private network/);
 await assert.rejects(()=>src.fetchFrom({url:'https://[::1]/a',paceKey:'t'}),/private network|not found/);
 const rules=[{allow:false,path:'/api/'},{allow:true,path:'/api/open/'},{allow:false,path:'/*.pdf$'}];
 assert.equal(src.robotsAllow(rules,'/api/x'),false);assert.equal(src.robotsAllow(rules,'/api/open/x'),true);assert.equal(src.robotsAllow(rules,'/doc/a.pdf'),false);assert.equal(src.robotsAllow(rules,'/doc/a.pdf.html'),true);assert.equal(src.robotsAllow([],'/x'),true);
});
test('a feed, written by the data layer, says which class the rows become; running it twice changes nothing; several feeds fill one class',async()=>{
 await call(dana,'class.define',{reason:'the stock',source:'class part {\n  @layer data\n  name: text, required\n  count: number\n  maker: text\n}'});
 const bad=(data,re)=>assert.rejects(()=>call(dana,'feed.create',{id:'bad',data,reason:'a feed'}),re);
 await bad({class:'nothing',source:'warehouse',operation:'stock'},/no class "nothing"/);
 await bad({class:'part',source:'nowhere',operation:'stock'},/no source "nowhere"/);
 await bad({class:'part',source:'warehouse',operation:'prices'},/one of the source's operations: broken, hidden/);
 await bad({class:'part',source:'warehouse',operation:'stock',params:{max:1}},/has no parameter "max"/);
 await bad({class:'part',source:'warehouse',operation:'stock',map:{label:'title'}},/"label", which is not a field of part/);
 await bad({class:'part',source:'warehouse',operation:'stock',every:'sometimes'},/how often it runs/);
 await bad({class:'source',source:'warehouse',operation:'stock'},/fills a class of the data layer/);
 await assert.rejects(()=>call(ina,'feed.create',{id:'x',data:{class:'part',source:'warehouse',operation:'stock'},reason:'not my layer'}),/layer/);   // the way in does not say what its rows become
 await call(dana,'feed.create',{id:'part-from-warehouse',data:{class:'part',source:'warehouse',operation:'stock',map:{name:'title'},key:'code',every:'1h'},reason:'parts come from the warehouse'});
 const dry=await call(dana,'feed.run',{id:'part-from-warehouse',dry:true});assert.equal(dry.ok,true,JSON.stringify(dry));assert.equal(dry.created,2);assert.equal((await call(dana,'part.list',{})).rows.length,0);
 const first=await call(dana,'feed.run',{id:'part-from-warehouse'});assert.deepEqual([first.ok,first.created,first.updated,first.same],[true,2,0,0],JSON.stringify(first));
 assert.deepEqual((await call(dana,'part.get',{id:'b1'})),{...(await call(dana,'part.get',{id:'b1'})),name:'Hex bolt',count:40});
 const again=await call(dana,'feed.run',{id:'part-from-warehouse'});assert.deepEqual([again.created,again.updated,again.same],[0,0,2]);
 stock=[{code:'b1',title:'Hex bolt',count:35},{code:'n7',title:'Nut',count:3},{code:'w2',title:'Washer',count:90}];
 const third=await call(dana,'feed.run',{id:'part-from-warehouse'});assert.deepEqual([third.created,third.updated,third.same],[1,1,1]);
 // every change says where it came from
 const h=await call(dana,'part.history',{id:'b1'});assert.match(JSON.stringify(h),/from the source warehouse, stock; feed part-from-warehouse/);
 // a second feed, another operation of the source, fills other fields of the same class… here: makers as parts would be wrong, so another class
 await call(dana,'class.define',{reason:'who makes them',source:'class maker {\n  @layer data\n  city: text\n}'});
 await call(dana,'feed.create',{id:'maker-from-warehouse',data:{class:'maker',source:'warehouse',operation:'makers',key:'maker'},reason:'makers too'});
 const m=await call(dana,'feed.run',{id:'maker-from-warehouse'});assert.equal(m.created,2);assert.equal((await call(dana,'maker.get',{id:'Acme'})).city,'Lincoln');
 // a source on trial gives 200 rows at a time; turned on (its licence said), all of them
 await call(dana,'feed.create',{id:'part-many',data:{class:'part',source:'warehouse',operation:'many',map:{name:'title'},key:'code'},reason:'the long list'});
 const t=await call(dana,'feed.run',{id:'part-many'});assert.equal(t.created,200);assert.match(t.trial,/on trial: 200 of 450 rows/);
 await call(ina,'source.update',{id:'warehouse',data:{status:'on',licence:'CC BY 4.0'},reason:'its terms were read'});
 const all=await call(dana,'feed.run',{id:'part-many'});assert.deepEqual([all.created,all.same],[250,200]);assert.equal(all.licence,'CC BY 4.0');
});
test('feeds run by themselves when their time has come; a failure is kept and told, and does not stop the others',async()=>{
 await call(dana,'feed.create',{id:'part-broken',data:{class:'part',source:'warehouse',operation:'broken',every:'1h'},reason:'one that fails'});
 await db.query(`update feed_runs set at = now() - interval '2 hours' where feed = 'part-from-warehouse'`);
 const r=await call(dana,'feed.due',{});assert.equal(r.due,2);assert.deepEqual(r.failed,['part-broken']);assert.deepEqual(r.ran.find(x=>x.feed==='part-from-warehouse'),{feed:'part-from-warehouse',created:0,updated:0,same:3,failed:0});
 assert.equal((await call(dana,'feed.due',{})).due,0);                                                    // neither is due again within the hour
 const s=await call(dana,'feed.state',{id:'part-broken'});assert.equal(s.rows[0].ok,false);assert.equal(s.rows[0].failures,1);assert.match(s.rows[0].result.problem,/answered 503/);
 // the platform's own job does the same, and tells the data layer
 const ops=await at('operations');const job=ops.PLATFORM_JOBS.find(j=>j.id==='data.feeds');await db.query(`update feed_runs set at = now() - interval '2 hours' where feed = 'part-broken'`);
 const ran=await shell(db,dana,job.script);assert.ok(!ran.error,JSON.stringify(ran));assert.deepEqual(ran.returned.failed,['part-broken']);
 const told=(await db.query(`select pool from work_tasks where pool='data'`)).rows;assert.equal(told.length,1,JSON.stringify(told));
 // a source turned off is not asked
 await call(ina,'source.update',{id:'warehouse',data:{status:'off'},reason:'paused'});const n=seen.length;
 const off=await call(dana,'feed.run',{id:'part-from-warehouse'});assert.equal(off.ok,false);assert.match(off.problem,/turned off/);assert.equal(seen.length,n);
});
test('rows that hold objects are laid flat, and a column may be named as the source wrote it',async()=>{
 const f=await at('formats');const t=f.readTable(new TextEncoder().encode(JSON.stringify([{id:'GBR',iso2Code:'GB',region:{id:'ECS',value:'Europe'},tags:['a','b']}])),'rows.json');
 assert.deepEqual(t.columns,['id','iso2code','region_id','region_value','tags']);assert.deepEqual(t.rows[0],{id:'GBR',iso2code:'GB',region_id:'ECS',region_value:'Europe',tags:['a','b']});
 const imp=await at('import');await call(dana,'class.define',{reason:'countries',source:'class country {\n  @layer data\n  iso2: text\n  region: text\n}'});
 const r=await imp.takeRows(db,dana,{class:'country',table:t,key:'id',map:{iso2:'iso2Code',region:'region.value'},reason:'a trial',origin:'from a trial',numbered:'trial'});
 assert.equal(r.created,1);const c=await call(dana,'country.get',{id:'GBR'});assert.deepEqual([c.iso2,c.region],['GB','Europe']);
});
test('a library brings sources written in code: installed on request, answered through the door, with only the keys they name; nobody rewrites them',async()=>{
 const app=await at('application');process.env.OTHER_SECRET='not-for-this-source';
 const describe={title:'Depot',publisher:'The depot',base,licence:'CC0',key_name:'TEST_SOURCE_KEY',coverage:'What the depot holds',
  operations:{low:{native:true,means:'Parts running low',params:[{name:'below',type:'integer',required:true,means:'Fewer than this many'},{name:'kind',type:'string',values:['all','small']}]}},
  check:{operation:'low',args:{below:50},expect:{minRows:1,fields:['code','title']}}};
 const got=[];
 app.install({sources:{depot:{describe,paces:{'127.0.0.1':0},run:async(operation,params,exits)=>{got.push({operation,params,key:exits.env('TEST_SOURCE_KEY'),other:exits.env('OTHER_SECRET')});
  const r=await exits.http.json(base+'/v1/stock',{noCache:true});return {source:'Depot stock',rows:r.data.items.filter(x=>x.count<params.below).map(x=>({code:x.code,title:x.title,left:x.count}))};}}}});
 const lib=await call(dana,'source.library',{});assert.deepEqual(lib.rows.map(r=>[r.id,r.installed,r.operations]),[['depot',false,['low']]]);
 assert.equal((await call(dana,'source.library',{q:'nothing like it'})).total,0);
 await assert.rejects(()=>call(dana,'source.install',{ids:['depot']}),/layer|not one of|cannot/i);                                        // the way in installs its sources
 await assert.rejects(()=>call(ina,'source.install',{ids:['nope']}),/The library has no source "nope"/);
 assert.deepEqual(await call(ina,'source.install',{ids:['depot']}),{created:1,updated:0,same:0});assert.deepEqual(await call(ina,'source.install',{ids:['depot']}),{created:0,updated:0,same:1});
 assert.equal((await call(dana,'source.library',{})).rows[0].installed,true);
 await call(ina,'source.update',{id:'warehouse',data:{status:'on'},reason:'back on'});const before=seen.length;
 const r=await call(dana,'source.ask',{id:'depot',operation:'low',params:{below:'50'}});
 assert.deepEqual(r.rows,[{code:'b1',title:'Hex bolt',left:35},{code:'n7',title:'Nut',left:3}]);assert.deepEqual(r.about,{source:'Depot stock'});assert.equal(r.licence,'CC0');
 assert.deepEqual(got.at(-1),{operation:'low',params:{below:50},key:'s3cret-value',other:undefined});                                      // a number as a number; its own key and no other
 assert.equal(seen.length,before+1);assert.match(seen.at(-1).agent,/^autonomous-data-platform\//);                                       // it went out by the platform's door
 await assert.rejects(()=>call(dana,'source.ask',{id:'depot',operation:'low'}),/needs "below"/);
 await assert.rejects(()=>call(dana,'source.ask',{id:'depot',operation:'low',params:{below:5,kind:'huge'}}),/"kind" is one of all, small/);
 await assert.rejects(()=>call(dana,'source.ask',{id:'depot',operation:'low',params:{below:5,where:'x'}}),/has no parameter "where"/);
 const c=await call(ina,'source.check',{id:'depot'});assert.equal(c.ok,true,JSON.stringify(c));
 // what the library wrote stays the library's; status and note are the administrator's
 await assert.rejects(()=>call(ina,'source.update',{id:'depot',data:{operations:{low:{path:'/elsewhere'}}},reason:'point it elsewhere'}),/one of the library's sources: its operations is the library's/);
 await assert.rejects(()=>call(ina,'source.update',{id:'depot',data:{base:'https://example.org'},reason:'point it elsewhere'}),/its base is the library's/);
 await call(ina,'source.update',{id:'depot',data:{status:'off',note:'paused for now'},reason:'paused'});await assert.rejects(()=>call(dana,'source.ask',{id:'depot',operation:'low',params:{below:5}}),/turned off/);
 await call(ina,'source.update',{id:'depot',data:{status:'on'},reason:'back'});
 // a source made by hand cannot claim to be code
 await assert.rejects(()=>call(ina,'source.create',{id:'fake',data:{base:'https://example.org',operations:{run:{native:true}}},reason:'try'}),/only a source a library brought is answered by code/);
 // a feed takes a library's source like any other
 await call(dana,'class.define',{reason:'what to reorder',source:'class reorder {\n  @layer data\n  title: text\n  left: number\n}'});
 await call(dana,'feed.create',{id:'reorder-from-depot',data:{class:'reorder',source:'depot',operation:'low',params:{below:50},key:'code'},reason:'what runs low'});
 const f=await call(dana,'feed.run',{id:'reorder-from-depot'});assert.deepEqual([f.ok,f.created],[true,2],JSON.stringify(f));assert.equal((await call(dana,'reorder.get',{id:'n7'})).left,3);
 // the door retries a source that is busy, and no other failure
 let n=0;const busy=createServer((req,res)=>{if(req.url==='/robots.txt'){res.writeHead(404);return res.end();}n++;if(n<2){res.writeHead(503,{'retry-after':'0'});return res.end('busy');}res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true}');});
 await new Promise(r=>busy.listen(0,'127.0.0.1',r));const at2='http://127.0.0.1:'+busy.address().port;
 try{const ex=src.exitsFor({describe:{},run:async()=>null,paces:{'127.0.0.1':0}},[]);assert.deepEqual(await ex.http.json(at2+'/a',{noCache:true}),{ok:true});assert.equal(n,2);}
 finally{busy.close();}
});
