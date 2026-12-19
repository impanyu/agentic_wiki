import test from 'node:test';import assert from 'node:assert/strict';import {scratch} from './_emit.mjs';
// The sources asked per user (a user's own Stripe account, Shopify shop, WooCommerce shop). No account is ever asked
// here: each operation runs against a stand-in for what the platform hands a source's code (the key of a connection
// under env, its settings, and a door whose answers are shaped like the publishers' documented ones, second page
// included). All keys below are made up.
const {at}=scratch('per-user-test');
const lib=await at('sources/index'),{LIBRARY_SPECS}=await at('sources/registry'),{specProblems}=await at('sources/spec');
const all=lib.sourceLibrary();
const run=(id,operation,params,exits)=>all[id].run(operation,params,exits);
// What the platform hands the code: only the key the source names, the connection's settings, and its door.
const exitsOf=({key,keyName,settings={},json,raw,post})=>{const calls=[];const no=name=>async()=>{throw new Error('the code asked for '+name+', which this stand-in does not answer');};
 return {calls,settings,env:name=>name===keyName?key:undefined,http:{
  json:async(url,o)=>{calls.push({how:'json',url,o});return (json||no('json'))(url,o,calls.length);},
  raw:async(url,o)=>{calls.push({how:'raw',url,o});return (raw||no('raw'))(url,o,calls.length);},
  post:async(url,body,o)=>{calls.push({how:'post',url,body,o});return (post||no('post'))(url,body,o,calls.length);},
  text:no('text'),download:no('download')}};};
const refusal=(status,host,detail)=>Object.assign(new Error('The source answered '+status),{status,host,detail});
const q=url=>new URL(url).searchParams;

test('the three are described as asked per user: the key they are handed, an address that may name a setting',()=>{
 const want={stripe:['STRIPE_API_KEY','https://api.stripe.com'],shopify:['SHOPIFY_ACCESS_TOKEN','https://{shop}.myshopify.com'],woocommerce:['WOOCOMMERCE_API_KEY','https://{site}']};
 for(const [id,[key,base]] of Object.entries(want)){const d=all[id].describe;
  assert.equal(d.per_user,true,id);assert.equal(d.key_name,key);assert.equal(d.base,base);assert.equal(d.status,'on');assert.ok(d.licence&&d.terms&&d.note,id+' says its terms');
  assert.ok(Object.values(d.operations).every(o=>o.native===true&&o.returns.fields.length&&o.examples.length));assert.ok(d.operations[d.check.operation]);
  assert.deepEqual(specProblems(LIBRARY_SPECS.find(s=>s.id===id)),[]);}
 assert.deepEqual(Object.keys(all.stripe.describe.operations).sort(),['balance_transactions','charges','customers','invoices','products','subscriptions']);
 assert.deepEqual(Object.keys(all.shopify.describe.operations).sort(),['customers','inventory_levels','orders','products']);
 assert.deepEqual(Object.keys(all.woocommerce.describe.operations).sort(),['customers','orders','products']);
 // nothing else became per user, and a setting in an address is for those only
 assert.deepEqual(Object.entries(all).filter(([,s])=>s.describe.per_user!==undefined).map(([id])=>id).sort(),['shopify','stripe','woocommerce']);
 assert.equal(Object.values(all).filter(s=>/[{}]/.test(String(s.describe.base))).length,2);
 assert.equal(all.stripe.paces['api.stripe.com'],100);
 const s=LIBRARY_SPECS.find(x=>x.id==='stripe');
 assert.deepEqual(specProblems({...s,access:{...s.access,keyEnv:undefined}}),['a per-user source names the key it is handed (keyEnv)']);
 assert.deepEqual(specProblems({...s,access:{auth:'key',keyEnv:'X_KEY'},base:'https://{shop}.example.com'}),['only a per-user source names a setting in its address']);
});

test('a platform brings them in as per-user sources and asks them only through a connection',async()=>{
 const app=await at('platform/application'),{openDb}=await at('platform/open'),o=await at('platform/objects'),layers=await at('platform/layers');
 app.install({sources:all});const db=await openDb({memory:true});
 try{const ina=layers.callerFor('io_in','user:ina'),dana=layers.callerFor('data','user:dana');
  assert.deepEqual(await o.callTool(db,ina,'source.install',{ids:['stripe','shopify','woocommerce']}),{created:3,updated:0,same:0});
  assert.deepEqual(await o.callTool(db,ina,'source.install',{ids:['stripe','shopify','woocommerce']}),{created:0,updated:0,same:3});
  const s=await o.callTool(db,dana,'source.get',{id:'shopify'});assert.equal(s.per_user,true);assert.equal(s.base,'https://{shop}.myshopify.com');assert.equal(s.key_name,'SHOPIFY_ACCESS_TOKEN');
  await assert.rejects(()=>o.callTool(db,dana,'source.ask',{id:'stripe',operation:'customers',params:{count:1}}),/asked with a user's own account: \{connection/);
  await assert.rejects(()=>o.callTool(db,dana,'source.ask',{id:'woocommerce',operation:'orders',params:{status:'shipped'}}),/"status" is one of any, pending/);
 }finally{await db.close();}
});

// ── Stripe: GET /v1/<things>?limit=…&starting_after=<last id>, {object:"list", data, has_more} ──
const charge=(i,more={})=>({id:'ch_fake'+String(i).padStart(4,'0'),object:'charge',amount:1099,amount_captured:1099,amount_refunded:0,balance_transaction:'txn_fake'+i,billing_details:{address:{city:null,country:'US',line1:null,line2:null,postal_code:null,state:null},email:'jenny@example.com',name:'Jenny Rosen',phone:null},
 captured:true,created:1679090539,currency:'usd',customer:'cus_fake1',description:null,disputed:false,failure_code:null,failure_message:null,livemode:false,paid:true,payment_intent:'pi_fake'+i,payment_method:'card_fake',
 payment_method_details:{card:{brand:'visa',country:'US',exp_month:3,exp_year:2030,last4:'4242'},type:'card'},receipt_email:null,receipt_url:'https://pay.stripe.com/receipts/fake',refunded:false,status:'succeeded',...more});
const stripeExits=(pages,key='sk_test_fake')=>exitsOf({key,keyName:'STRIPE_API_KEY',json:async(url,o,n)=>pages(url,o,n)});
const listOf=(data,has_more=false,path='/v1/charges')=>({object:'list',url:path,has_more,data});

test('stripe: the key goes as a Bearer token with the pinned version; pages follow starting_after while has_more; count caps',async()=>{
 const x=stripeExits(url=>{const p=q(url);const n=Number(p.get('limit'));const start=p.get('starting_after')?Number(p.get('starting_after').slice(-4)):0;
  return listOf(Array.from({length:n},(_,i)=>charge(start+i+1)),true);});                        // an account with always more
 const r=await run('stripe','charges',{count:150,from:'2026-11-01',to:'2026-11-30'},x);
 assert.equal(r.rows.length,150);assert.equal(x.calls.length,2);assert.ok(x.calls.every(c=>c.how==='json'));
 const [a,b]=x.calls;assert.equal(new URL(a.url).origin+new URL(a.url).pathname,'https://api.stripe.com/v1/charges');
 assert.deepEqual(a.o.headers,{Authorization:'Bearer sk_test_fake','Stripe-Version':'2026-12-16.endive'});assert.equal(a.o.noCache,true,'a user\'s answer is not remembered for the next');
 assert.ok(!a.url.includes('sk_test_fake'),'the key is never in the address');
 assert.equal(q(a.url).get('limit'),'100');assert.equal(q(a.url).get('starting_after'),null);
 assert.equal(q(a.url).get('created[gte]'),String(Date.UTC(2026,10,1)/1000));assert.equal(q(a.url).get('created[lte]'),String(Date.UTC(2026,10,30,23,59,59)/1000));
 assert.equal(q(b.url).get('limit'),'50');assert.equal(q(b.url).get('starting_after'),'ch_fake0100');assert.equal(q(b.url).get('created[gte]'),q(a.url).get('created[gte]'));
 assert.deepEqual(r.rows[0],{id:'ch_fake0001',created:'2023-03-17T22:02:19.000Z',amount:10.99,amount_captured:10.99,amount_refunded:0,currency:'USD',status:'succeeded',paid:true,captured:true,refunded:false,disputed:false,customer_id:'cus_fake1',
  customer_email:'jenny@example.com',customer_name:'Jenny Rosen',country:'US',description:null,payment_method_type:'card',card_brand:'visa',card_last4:'4242',payment_intent:'pi_fake1',balance_transaction:'txn_fake1',failure_code:null,failure_message:null,receipt_url:'https://pay.stripe.com/receipts/fake',livemode:false});
 assert.equal(r.rows[149].id,'ch_fake0150');
 // the list ends where has_more is false, however many were wanted
 const y=stripeExits((url,o,n)=>n===1?listOf([charge(1),charge(2)],true):listOf([charge(3)],false));
 assert.equal((await run('stripe','charges',{},y)).rows.length,3);assert.equal(y.calls.length,2);assert.equal(q(y.calls[1].url).get('starting_after'),'ch_fake0002');assert.equal(q(y.calls[0].url).get('limit'),'100');
});
test('stripe: amounts are in major units of the currency, whatever its minor unit',async()=>{
 const x=stripeExits(()=>listOf([charge(1,{amount:500,amount_captured:500,currency:'jpy'}),charge(2,{amount:12345,amount_captured:12345,currency:'kwd'}),charge(3,{amount:2050,amount_captured:0,amount_refunded:2050,currency:'eur',status:'failed',paid:false,customer:{id:'cus_expanded',object:'customer'},billing_details:{address:null,email:null,name:null},receipt_email:'r@example.com'})]));
 const r=await run('stripe','charges',{count:3},x);
 assert.deepEqual(r.rows.map(c=>[c.amount,c.currency]),[[500,'JPY'],[12.345,'KWD'],[20.5,'EUR']]);assert.equal(r.rows[2].customer_id,'cus_expanded');assert.equal(r.rows[2].customer_email,'r@example.com');assert.equal(r.rows[2].amount_refunded,20.5);
});
test('stripe: customers, invoices, subscriptions, products and balance transactions come as plain columns',async()=>{
 const customer={id:'cus_fake1',object:'customer',address:{city:'Lincoln',country:'US',line1:'1 Main',line2:null,postal_code:'68501',state:'NE'},balance:-500,created:1680893993,currency:'usd',default_source:null,delinquent:false,description:null,email:'jennyrosen@example.com',invoice_prefix:'0759376C',livemode:false,metadata:{},name:'Jenny Rosen',phone:null,tax_exempt:'none'};
 let x=stripeExits(()=>listOf([customer],false,'/v1/customers'));let r=await run('stripe','customers',{email:'jennyrosen@example.com',from:'2023-04-07T00:00:00Z'},x);
 assert.equal(new URL(x.calls[0].url).pathname,'/v1/customers');assert.equal(q(x.calls[0].url).get('email'),'jennyrosen@example.com');assert.equal(q(x.calls[0].url).get('created[gte]'),'1680825600');
 assert.deepEqual(r.rows,[{id:'cus_fake1',created:'2023-04-07T18:59:53.000Z',email:'jennyrosen@example.com',name:'Jenny Rosen',phone:null,description:null,currency:'USD',balance:-5,delinquent:false,city:'Lincoln',state:'NE',country:'US',postal_code:'68501',tax_exempt:'none',invoice_prefix:'0759376C',livemode:false}]);

 const invoice={id:'in_fake1',object:'invoice',amount_due:2400,amount_paid:2400,amount_overpaid:0,amount_remaining:0,attempt_count:1,billing_reason:'subscription_cycle',collection_method:'charge_automatically',created:1680644467,currency:'usd',customer:'cus_fake1',customer_email:'jennyrosen@example.com',customer_name:'Jenny Rosen',
  due_date:null,hosted_invoice_url:'https://invoice.stripe.com/i/fake',invoice_pdf:'https://pay.stripe.com/invoice/fake/pdf',livemode:false,number:'0759376C-0001',parent:{quote_details:null,subscription_details:{metadata:{},subscription:'sub_fake1'},type:'subscription_details'},period_end:1680644467,period_start:1677966067,
  status:'paid',status_transitions:{finalized_at:1680644500,marked_uncollectible_at:null,paid_at:1680644600,voided_at:null},subtotal:2000,subtotal_excluding_tax:2000,total:2400,total_excluding_tax:2000};
 x=stripeExits(()=>listOf([invoice,{...invoice,id:'in_fake2',parent:null,status:'draft',number:null,status_transitions:{finalized_at:null,paid_at:null}}],false,'/v1/invoices'));r=await run('stripe','invoices',{status:'paid',customer:'cus_fake1',subscription:'sub_fake1'},x);
 assert.equal(new URL(x.calls[0].url).pathname,'/v1/invoices');assert.equal(q(x.calls[0].url).get('status'),'paid');assert.equal(q(x.calls[0].url).get('customer'),'cus_fake1');assert.equal(q(x.calls[0].url).get('subscription'),'sub_fake1');
 assert.deepEqual(r.rows[0],{id:'in_fake1',number:'0759376C-0001',created:'2023-04-04T21:41:07.000Z',status:'paid',currency:'USD',total:24,subtotal:20,tax:4,amount_due:24,amount_paid:24,amount_remaining:0,customer_id:'cus_fake1',customer_email:'jennyrosen@example.com',customer_name:'Jenny Rosen',subscription_id:'sub_fake1',
  billing_reason:'subscription_cycle',collection_method:'charge_automatically',due_date:null,period_start:'2023-03-04T21:41:07.000Z',period_end:'2023-04-04T21:41:07.000Z',finalized_at:'2023-04-04T21:41:40.000Z',paid_at:'2023-04-04T21:43:20.000Z',attempt_count:1,hosted_invoice_url:'https://invoice.stripe.com/i/fake',invoice_pdf:'https://pay.stripe.com/invoice/fake/pdf',livemode:false});
 assert.equal(r.rows[1].subscription_id,null);assert.equal(r.rows[1].paid_at,null);

 const item=(price,quantity,start,end)=>({id:'si_fake',object:'subscription_item',created:1679609768,current_period_end:end,current_period_start:start,price:{id:price,object:'price',active:true,currency:'usd',product:'prod_fake1',recurring:{interval:'month',interval_count:1,usage_type:'licensed'},type:'recurring',unit_amount:1000},quantity});
 const subscription={id:'sub_fake1',object:'subscription',billing_cycle_anchor:1679609767,cancel_at:null,cancel_at_period_end:false,canceled_at:null,collection_method:'charge_automatically',created:1679609767,currency:'usd',customer:'cus_fake1',ended_at:null,
  items:{object:'list',data:[item('price_fake1',3,1679609767,1682288167),item('price_fake2',1,1679700000,1682200000)],has_more:false},latest_invoice:'in_fake1',livemode:false,start_date:1679609767,status:'active',trial_end:null,trial_start:null};
 x=stripeExits(()=>listOf([subscription],false,'/v1/subscriptions'));r=await run('stripe','subscriptions',{},x);
 assert.equal(new URL(x.calls[0].url).pathname,'/v1/subscriptions');assert.equal(q(x.calls[0].url).get('status'),'all','cancelled ones are asked for too');
 assert.deepEqual(r.rows,[{id:'sub_fake1',created:'2023-03-23T22:16:07.000Z',status:'active',customer_id:'cus_fake1',currency:'USD',amount:40,interval:'month',interval_count:1,items:2,price_id:'price_fake1',product_id:'prod_fake1',quantity:3,start_date:'2023-03-23T22:16:07.000Z',
  current_period_start:'2023-03-24T23:20:00.000Z',current_period_end:'2023-04-22T21:46:40.000Z',cancel_at_period_end:false,cancel_at:null,canceled_at:null,ended_at:null,trial_start:null,trial_end:null,collection_method:'charge_automatically',latest_invoice:'in_fake1',livemode:false}]);
 x=stripeExits(()=>listOf([],false));await run('stripe','subscriptions',{status:'canceled',price:'price_fake1'},x);assert.equal(q(x.calls[0].url).get('status'),'canceled');assert.equal(q(x.calls[0].url).get('price'),'price_fake1');

 const product={id:'prod_fake1',object:'product',active:true,created:1678833149,default_price:{id:'price_fake1',object:'price',currency:'usd',recurring:{interval:'month',interval_count:1},type:'recurring',unit_amount:1500},description:null,images:['https://files.stripe.com/fake.png'],livemode:false,metadata:{},name:'Gold Plan',shippable:null,statement_descriptor:null,tax_code:null,unit_label:'seat',updated:1678833149,url:null};
 x=stripeExits(()=>listOf([product,{...product,id:'prod_fake2',default_price:null,images:[]}],false,'/v1/products'));r=await run('stripe','products',{active:true},x);
 assert.equal(new URL(x.calls[0].url).pathname,'/v1/products');assert.equal(q(x.calls[0].url).get('active'),'true');assert.equal(q(x.calls[0].url).get('expand[]'),'data.default_price');
 assert.deepEqual(r.rows[0],{id:'prod_fake1',name:'Gold Plan',active:true,description:null,created:'2023-03-14T22:32:29.000Z',updated:'2023-03-14T22:32:29.000Z',default_price_id:'price_fake1',price:15,currency:'USD',price_type:'recurring',price_interval:'month',unit_label:'seat',shippable:null,tax_code:null,url:null,image:'https://files.stripe.com/fake.png',statement_descriptor:null,livemode:false});
 assert.deepEqual([r.rows[1].default_price_id,r.rows[1].price,r.rows[1].currency,r.rows[1].image],[null,null,null,null]);

 const txn={id:'txn_fake1',object:'balance_transaction',amount:-400,available_on:1678043844,balance_type:'payments',created:1678043844,currency:'usd',description:null,exchange_rate:null,fee:0,fee_details:[],net:-400,reporting_category:'transfer',source:'tr_fake1',status:'available',type:'transfer'};
 x=stripeExits(()=>listOf([txn,{...txn,id:'txn_fake2',amount:1099,fee:62,net:1037,type:'charge',reporting_category:'charge',source:'ch_fake1'}],false,'/v1/balance_transactions'));r=await run('stripe','balance_transactions',{type:'charge',currency:'USD',payout:'po_fake1'},x);
 assert.equal(new URL(x.calls[0].url).pathname,'/v1/balance_transactions');assert.deepEqual([q(x.calls[0].url).get('type'),q(x.calls[0].url).get('currency'),q(x.calls[0].url).get('payout')],['charge','usd','po_fake1']);
 assert.deepEqual(r.rows[0],{id:'txn_fake1',created:'2023-03-05T19:17:24.000Z',available_on:'2023-03-05T19:17:24.000Z',type:'transfer',reporting_category:'transfer',status:'available',currency:'USD',amount:-4,fee:0,net:-4,description:null,source:'tr_fake1',exchange_rate:null,balance_type:'payments'});
 assert.deepEqual([r.rows[1].amount,r.rows[1].fee,r.rows[1].net],[10.99,0.62,10.37]);
});
test('stripe: no key, a refused key and a key without permission each say so, and never show the key',async()=>{
 const none=stripeExits(()=>listOf([]),null);
 await assert.rejects(()=>run('stripe','charges',{},none),/asked with a user's own key: ask through a connection \(connection\.connect\(\{source: "stripe"/);assert.equal(none.calls.length,0,'nothing is asked without a key');
 const bad=stripeExits(()=>{throw refusal(401,'api.stripe.com','Invalid API Key provided');});
 await assert.rejects(()=>run('stripe','customers',{},bad),e=>/did not accept the key of this connection \(HTTP 401\)/.test(e.message)&&!e.message.includes('sk_test_fake'));
 const narrow=stripeExits(()=>{throw refusal(403,'api.stripe.com','The provided key does not have the required permissions');},'rk_test_fake');
 await assert.rejects(()=>run('stripe','invoices',{},narrow),e=>/may not read invoices \(HTTP 403\).*Read permission/.test(e.message)&&!e.message.includes('rk_test_fake'));
 await assert.rejects(()=>run('stripe','charges',{count:20000},stripeExits(()=>listOf([]))),/count/);
 await assert.rejects(()=>run('stripe','charges',{from:'last week'},stripeExits(()=>listOf([]))),/from/);
});

// ── Shopify: POST …/admin/api/2026-10/graphql.json, {data:{<things>:{nodes, pageInfo{hasNextPage endCursor}}}} ──
const shopExits=(post,{key='shpat_fake_token',settings={shop:'my-shop'}}={})=>exitsOf({key,keyName:'SHOPIFY_ACCESS_TOKEN',settings,post});
const GQL='https://my-shop.myshopify.com/admin/api/2026-10/graphql.json';
const cost={requestedQueryCost:802,actualQueryCost:402,throttleStatus:{maximumAvailable:2000,currentlyAvailable:1598,restoreRate:100}};
const bag=amount=>({shopMoney:{amount,currencyCode:'CAD'}});
const order=i=>({id:'gid://shopify/Order/'+(1000+i),legacyResourceId:String(1000+i),name:'#'+(1000+i),createdAt:'2026-11-02T10:00:00Z',processedAt:'2026-11-02T10:00:01Z',updatedAt:'2026-11-03T08:00:00Z',cancelledAt:null,closedAt:null,cancelReason:null,displayFinancialStatus:'PARTIALLY_REFUNDED',displayFulfillmentStatus:'FULFILLED',
 currencyCode:'CAD',test:false,sourceName:'web',tags:['vip','wholesale'],note:null,email:'buyer@example.com',subtotalLineItemsQuantity:3,totalPriceSet:bag('2000.0'),subtotalPriceSet:bag('1800.50'),totalTaxSet:bag('99.5'),totalShippingPriceSet:bag('100.0'),totalDiscountsSet:bag('0.0'),totalRefundedSet:bag('20.0'),
 customer:{id:'gid://shopify/Customer/77',displayName:'Jenny Rosen',defaultEmailAddress:{emailAddress:'jenny@example.com'}},shippingAddress:{city:'Ottawa',provinceCode:'ON',countryCodeV2:'CA'}});
const conn=(field,nodes,endCursor)=>({data:{[field]:{nodes,pageInfo:{hasNextPage:!!endCursor,endCursor:endCursor||null}}},extensions:{cost}});

test('shopify: the token goes in X-Shopify-Access-Token to the shop of the settings; pages follow endCursor while hasNextPage; count caps',async()=>{
 const x=shopExits(async(url,body)=>{const start=body.variables.after?Number(body.variables.after.slice(6)):0;
  return conn('orders',Array.from({length:body.variables.first},(_,i)=>order(start+i+1)),'cursor'+(start+body.variables.first));});          // a shop with always more
 const r=await run('shopify','orders',{count:70,from:'2026-11-01',to:'2026-11-30',financial_status:'partially_refunded'},x);
 assert.equal(r.rows.length,70);assert.equal(x.calls.length,2);assert.ok(x.calls.every(c=>c.how==='post'&&c.url===GQL));
 const [a,b]=x.calls;assert.deepEqual(a.o.headers,{'X-Shopify-Access-Token':'shpat_fake_token'});assert.ok(!JSON.stringify(a.body).includes('shpat_fake_token'));
 assert.match(a.body.query,/^query\(\$first:Int!,\$after:String,\$query:String\)\{orders\(first:\$first,after:\$after,query:\$query,sortKey:CREATED_AT,reverse:true\)\{nodes\{id legacyResourceId name /);assert.match(a.body.query,/pageInfo\{hasNextPage endCursor\}/);
 assert.deepEqual(a.body.variables,{query:"created_at:>='2026-11-01T00:00:00Z' created_at:<='2026-11-30T23:59:59Z' financial_status:partially_refunded",first:50,after:null});
 assert.deepEqual(b.body.variables,{query:a.body.variables.query,first:20,after:'cursor50'});
 assert.deepEqual(r.rows[0],{id:'1001',name:'#1001',created_at:'2026-11-02T10:00:00Z',processed_at:'2026-11-02T10:00:01Z',updated_at:'2026-11-03T08:00:00Z',cancelled_at:null,closed_at:null,cancel_reason:null,financial_status:'partially_refunded',fulfillment_status:'fulfilled',currency:'CAD',
  total:2000,subtotal:1800.5,tax:99.5,shipping:100,discounts:0,refunded:20,items:3,customer_id:'77',customer_name:'Jenny Rosen',customer_email:'buyer@example.com',city:'Ottawa',province:'ON',country:'CA',source:'web',tags:'vip, wholesale',test:false,note:null});
 assert.equal(r.rows[69].id,'1070');assert.equal(r.note,undefined);
 // the list ends where hasNextPage is false
 const y=shopExits(async(url,body)=>body.variables.after?conn('orders',[order(3)]):conn('orders',[order(1),order(2)],'next'));
 const all3=await run('shopify','orders',{},y);assert.equal(all3.rows.length,3);assert.equal(y.calls.length,2);assert.equal(y.calls[1].body.variables.after,'next');assert.equal(y.calls[0].body.variables.query,null);
 // a shop given with its whole myshopify address is the same shop
 const z=shopExits(async()=>conn('orders',[]),{settings:{shop:'My-Shop.myshopify.com'}});await run('shopify','orders',{},z);assert.equal(z.calls[0].url,GQL);
});
test('shopify: products, customers and inventory levels come as plain columns',async()=>{
 const product={id:'gid://shopify/Product/501',legacyResourceId:'501',title:'Snowboard',handle:'snowboard',status:'ACTIVE',vendor:'Snowdevil',productType:'snowboard',tags:['winter'],createdAt:'2026-01-05T00:00:00Z',updatedAt:'2026-02-01T00:00:00Z',publishedAt:'2026-01-06T00:00:00Z',totalInventory:42,tracksInventory:true,hasOnlyDefaultVariant:false,isGiftCard:false,
  onlineStoreUrl:'https://my-shop.example.com/products/snowboard',variantsCount:{count:3},category:{name:'Snowboards'},priceRangeV2:{minVariantPrice:{amount:'499.0',currencyCode:'CAD'},maxVariantPrice:{amount:'699.95'}}};
 let x=shopExits(async()=>conn('products',[product]));let r=await run('shopify','products',{status:'active',vendor:"Snow'devil",from:'2026-01-01T12:00:00Z'},x);
 assert.match(x.calls[0].body.query,/\{products\(first:\$first,after:\$after,query:\$query,sortKey:CREATED_AT,reverse:true\)/);
 assert.deepEqual(x.calls[0].body.variables,{query:"created_at:>='2026-01-01T12:00:00Z' status:active vendor:'Snow devil'",first:100,after:null});
 assert.deepEqual(r.rows,[{id:'501',title:'Snowboard',handle:'snowboard',status:'active',vendor:'Snowdevil',product_type:'snowboard',category:'Snowboards',tags:'winter',price_min:499,price_max:699.95,currency:'CAD',variants:3,total_inventory:42,tracks_inventory:true,gift_card:false,
  url:'https://my-shop.example.com/products/snowboard',created_at:'2026-01-05T00:00:00Z',updated_at:'2026-02-01T00:00:00Z',published_at:'2026-01-06T00:00:00Z'}]);

 const customer={id:'gid://shopify/Customer/77',legacyResourceId:'77',displayName:'Jenny Rosen',firstName:'Jenny',lastName:'Rosen',createdAt:'2025-06-01T00:00:00Z',updatedAt:'2026-11-03T00:00:00Z',numberOfOrders:'12',state:'ENABLED',verifiedEmail:true,tags:[],note:null,locale:'en-CA',taxExempt:false,
  amountSpent:{amount:'1234.5',currencyCode:'CAD'},defaultEmailAddress:{emailAddress:'jenny@example.com',marketingState:'SUBSCRIBED'},defaultPhoneNumber:{phoneNumber:'+16135550100'},defaultAddress:{city:'Ottawa',provinceCode:'ON',countryCodeV2:'CA',zip:'K1A 0B1'}};
 x=shopExits(async()=>conn('customers',[customer,{...customer,id:'gid://shopify/Customer/78',legacyResourceId:'78',defaultEmailAddress:null,defaultPhoneNumber:null,defaultAddress:null}]));r=await run('shopify','customers',{from:'2025-01-01',email:'jenny@example.com',count:2},x);
 assert.deepEqual(x.calls[0].body.variables,{query:"customer_date:>='2025-01-01T00:00:00Z' email:'jenny@example.com'",first:2,after:null});
 assert.deepEqual(r.rows[0],{id:'77',name:'Jenny Rosen',first_name:'Jenny',last_name:'Rosen',email:'jenny@example.com',email_marketing:'subscribed',phone:'+16135550100',orders:12,amount_spent:1234.5,currency:'CAD',state:'enabled',verified_email:true,city:'Ottawa',province:'ON',country:'CA',zip:'K1A 0B1',
  tags:null,locale:'en-CA',tax_exempt:false,note:null,created_at:'2025-06-01T00:00:00Z',updated_at:'2026-11-03T00:00:00Z'});
 assert.deepEqual([r.rows[1].email,r.rows[1].phone,r.rows[1].city],[null,null,null]);

 // inventory: the locations, then each location's levels by cursor
 const level=(i,q)=>({id:'gid://shopify/InventoryLevel/'+i+'?inventory_item_id='+i,updatedAt:'2026-12-01T00:00:00Z',quantities:[{name:'available',quantity:q},{name:'on_hand',quantity:q+2},{name:'committed',quantity:2},{name:'incoming',quantity:0}],
  item:{id:'gid://shopify/InventoryItem/'+i,sku:'SB-'+i,tracked:true,variant:{id:'gid://shopify/ProductVariant/'+(900+i),displayName:'Snowboard - Large',product:{id:'gid://shopify/Product/501',title:'Snowboard'}}}});
 x=shopExits(async(url,body)=>{
  if(body.query.includes('locations('))return conn('locations',[{id:'gid://shopify/Location/1',name:'Warehouse'},{id:'gid://shopify/Location/2',name:'Shop'}]);
  const levels=body.variables.id.endsWith('/1')?(body.variables.after?[level(3,7)]:[level(1,5),level(2,0)]):[level(1,1)];
  return {data:{location:{inventoryLevels:{nodes:levels,pageInfo:{hasNextPage:body.variables.id.endsWith('/1')&&!body.variables.after,endCursor:'L2'}}}},extensions:{cost}};});
 r=await run('shopify','inventory_levels',{},x);
 assert.deepEqual(x.calls.map(c=>[c.body.query.match(/\{(\w+)\(/)[1],c.body.variables.id||null,c.body.variables.after]),[['locations',null,null],['location','gid://shopify/Location/1',null],['location','gid://shopify/Location/1','L2'],['location','gid://shopify/Location/2',null]]);
 assert.match(x.calls[1].body.query,/inventoryLevels\(first:\$first,after:\$after\)\{nodes\{id updatedAt quantities\(names:\["available","on_hand","committed","incoming"\]\)\{name quantity\}/);
 assert.equal(r.rows.length,4);
 assert.deepEqual(r.rows[0],{inventory_item_id:'1',sku:'SB-1',product:'Snowboard',variant:'Snowboard - Large',product_id:'501',variant_id:'901',location_id:'1',location:'Warehouse',available:5,on_hand:7,committed:2,incoming:0,tracked:true,updated_at:'2026-12-01T00:00:00Z'});
 assert.deepEqual(r.rows.map(l=>[l.location,l.sku,l.available]),[['Warehouse','SB-1',5],['Warehouse','SB-2',0],['Warehouse','SB-3',7],['Shop','SB-1',1]]);
 assert.equal((await run('shopify','inventory_levels',{count:2},x)).rows.length,2,'count caps');
});
test('shopify: an app of the Dev Dashboard gives its client id and secret, exchanged for a token first',async()=>{
 const x=shopExits(async(url,body)=>url.endsWith('/admin/oauth/access_token')?{access_token:'exchanged_fake_token',scope:'read_products',expires_in:86399}:conn('products',[]),{key:'fake_client_id:fake_client_secret'});
 await run('shopify','products',{},x);
 assert.equal(x.calls[0].url,'https://my-shop.myshopify.com/admin/oauth/access_token');assert.equal(x.calls[0].body,'grant_type=client_credentials&client_id=fake_client_id&client_secret=fake_client_secret');assert.deepEqual(x.calls[0].o.headers,{'Content-Type':'application/x-www-form-urlencoded'});
 assert.equal(x.calls[1].url,GQL);assert.deepEqual(x.calls[1].o.headers,{'X-Shopify-Access-Token':'exchanged_fake_token'});
 const refused=shopExits(async()=>{throw refusal(400,'my-shop.myshopify.com','app_not_installed');},{key:'fake_client_id:fake_client_secret'});
 await assert.rejects(()=>run('shopify','products',{},refused),e=>/gave no token for the app of this connection \(HTTP 400\)/.test(e.message)&&!e.message.includes('fake_client_secret'));
});
test('shopify: a page that costs too much is asked smaller, a throttled one again, a field the app may not read comes back empty with a note',async()=>{
 const sizes=[];let x=shopExits(async(url,body)=>{sizes.push(body.variables.first);
  return body.variables.first>25?{errors:[{message:'Query cost is 1602, which exceeds the single query max cost limit (1000).',extensions:{code:'MAX_COST_EXCEEDED',cost:1602,maxCost:1000}}]}:conn('orders',[order(1)]);});
 assert.equal((await run('shopify','orders',{},x)).rows.length,1);assert.deepEqual(sizes,[50,25]);
 let n=0;x=shopExits(async()=>++n===1?{errors:[{message:'Throttled',extensions:{code:'THROTTLED'}}],extensions:{cost:{requestedQueryCost:802,throttleStatus:{maximumAvailable:2000,currentlyAvailable:750,restoreRate:100}}}}:conn('orders',[order(1)]));
 const began=Date.now();assert.equal((await run('shopify','orders',{},x)).rows.length,1);assert.equal(n,2);assert.ok(Date.now()-began>=900,'it waited for the points to come back');
 x=shopExits(async()=>({data:{orders:{nodes:[{...order(1),email:null,customer:null}],pageInfo:{hasNextPage:false,endCursor:null}}},errors:[{message:'Access denied for customer field.',path:['orders','nodes',0,'customer'],extensions:{code:'ACCESS_DENIED',requiredAccess:'`read_customers` access scope.'}}]}));
 const r=await run('shopify','orders',{},x);assert.equal(r.rows[0].customer_name,null);assert.equal(r.rows[0].total,2000);assert.match(r.note,/may not read them: `read_customers` access scope\./);
 x=shopExits(async()=>({errors:[{message:'Access denied for orders field.',extensions:{code:'ACCESS_DENIED',requiredAccess:'`read_orders` access scope.'}}]}));
 await assert.rejects(()=>run('shopify','orders',{},x),/Shopify refused the question: Access denied for orders field\. \(`read_orders` access scope\.\)/);
});
test('shopify: no key, no shop and a refused token each say so, and never show the token',async()=>{
 const none=shopExits(async()=>conn('orders',[]),{key:null});
 await assert.rejects(()=>run('shopify','orders',{},none),/asked with a user's own key: ask through a connection \(connection\.connect\(\{source: "shopify"/);assert.equal(none.calls.length,0);
 for(const settings of [{},{shop:'evil.example.com/x'},{shop:'a.b'}]){const x=shopExits(async()=>conn('orders',[]),{settings});
  await assert.rejects(()=>run('shopify','orders',{},x),/does not say which shop: settings \{shop/);assert.equal(x.calls.length,0,'nothing is sent anywhere else');}
 const bad=shopExits(async()=>{throw refusal(401,'my-shop.myshopify.com','[API] Invalid API key or access token');});
 await assert.rejects(()=>run('shopify','customers',{},bad),e=>/did not accept the token of this connection \(HTTP 401\)/.test(e.message)&&!e.message.includes('shpat_fake_token'));
 await assert.rejects(()=>run('shopify','orders',{count:10001},shopExits(async()=>conn('orders',[]))),/count/);
});

// ── WooCommerce: GET https://<site>/wp-json/wc/v3/<things>?per_page=100&page=n, a JSON list, X-WP-TotalPages ──
const wooExits=(raw,{key='ck_fake:cs_fake',settings={site:'shop.example.com'}}={})=>exitsOf({key,keyName:'WOOCOMMERCE_API_KEY',settings,raw});
const answer=(list,total,pages)=>({status:200,url:'',headers:{'content-type':'application/json; charset=UTF-8','x-wp-total':String(total),'x-wp-totalpages':String(pages)},bytes:new TextEncoder().encode(JSON.stringify(list))});
const wooOrder=i=>({id:700+i,parent_id:0,number:String(700+i),order_key:'wc_order_fake',created_via:'checkout',version:'9.4.0',status:'processing',currency:'EUR',date_created:'2026-11-02T12:00:00',date_created_gmt:'2026-11-02T11:00:00',date_modified:'2026-11-02T12:05:00',date_modified_gmt:'2026-11-02T11:05:00',
 discount_total:'5.00',discount_tax:'0.00',shipping_total:'10.00',shipping_tax:'0.00',cart_tax:'1.35',total:'29.35',total_tax:'1.35',prices_include_tax:false,customer_id:i%2?25:0,customer_note:'',
 billing:{first_name:'John',last_name:'Doe',company:'',address_1:'969 Market',address_2:'',city:'San Francisco',state:'CA',postcode:'94103',country:'US',email:'john.doe@example.com',phone:'(555) 555-5555'},shipping:{first_name:'John',last_name:'Doe',city:'San Francisco',state:'CA',postcode:'94103',country:'US'},
 payment_method:'bacs',payment_method_title:'Direct Bank Transfer',transaction_id:'',date_paid:'2026-11-02T12:01:00',date_paid_gmt:'2026-11-02T11:01:00',date_completed:null,date_completed_gmt:null,
 line_items:[{id:315,name:'Woo Single #1',product_id:93,variation_id:0,quantity:2,subtotal:'6.00',subtotal_tax:'0.45',total:'6.00',total_tax:'0.45',sku:'',price:3},{id:316,name:'Ship Your Idea',product_id:22,variation_id:23,quantity:1,subtotal:'12.00',subtotal_tax:'0.90',total:'12.00',total_tax:'0.90',sku:'Bar3',price:12}]});

test('woocommerce: consumer key and secret go as Basic auth to the site of the settings; pages run to X-WP-TotalPages; count caps',async()=>{
 const x=wooExits(async url=>{const page=Number(q(url).get('page')),size=Number(q(url).get('per_page'));return answer(Array.from({length:page<3?size:30},(_,i)=>wooOrder((page-1)*size+i+1)),230,3);});   // 230 orders in 3 pages
 const r=await run('woocommerce','orders',{count:150,from:'2026-11-01',to:'2026-11-30T18:00',status:'processing',customer:25},x);
 assert.equal(r.rows.length,150);assert.equal(x.calls.length,2);assert.ok(x.calls.every(c=>c.how==='raw'));
 const [a,b]=x.calls;assert.equal(new URL(a.url).origin+new URL(a.url).pathname,'https://shop.example.com/wp-json/wc/v3/orders');
 assert.deepEqual(a.o.headers,{Authorization:'Basic '+Buffer.from('ck_fake:cs_fake').toString('base64')});assert.equal(a.o.noCache,true);assert.ok(!/ck_fake|cs_fake|consumer_/.test(a.url),'the key is never in the address');
 assert.deepEqual(Object.fromEntries(q(a.url)),{orderby:'date',order:'desc',status:'processing',customer:'25',after:'2026-11-01T00:00:00',before:'2026-11-30T18:00:00',dates_are_gmt:'true',per_page:'100',page:'1'});
 assert.equal(q(b.url).get('page'),'2');assert.equal(q(b.url).get('per_page'),'100');assert.equal(q(b.url).get('after'),'2026-11-01T00:00:00');
 assert.deepEqual(r.rows[0],{id:701,number:'701',status:'processing',currency:'EUR',total:29.35,subtotal:18,tax:1.35,shipping:10,discount:5,items:3,customer_id:25,customer_name:'John Doe',customer_email:'john.doe@example.com',city:'San Francisco',state:'CA',country:'US',postcode:'94103',
  payment_method:'Direct Bank Transfer',created_via:'checkout',created_at:'2026-11-02T11:00:00Z',modified_at:'2026-11-02T11:05:00Z',paid_at:'2026-11-02T11:01:00Z',completed_at:null,customer_note:null});
 assert.equal(r.rows[1].customer_id,null,'a guest has no customer');assert.equal(r.rows[149].id,850);
 // everything: stops at the last page the headers name, without asking for a page that is not there
 const y=wooExits(async url=>{const page=Number(q(url).get('page'));return answer(Array.from({length:page<3?100:30},(_,i)=>wooOrder((page-1)*100+i+1)),230,3);});
 assert.equal((await run('woocommerce','orders',{count:10000,modified_from:'2026-12-01'},y)).rows.length,230);assert.equal(y.calls.length,3);
 assert.equal(q(y.calls[0].url).get('modified_after'),'2026-12-01T00:00:00');assert.equal(q(y.calls[0].url).get('dates_are_gmt'),'true');assert.equal(q(y.calls[0].url).get('status'),null);
 // a server that sends no such headers: the first page that is not full is the last
 const z=wooExits(async url=>({...answer(Number(q(url).get('page'))===1?Array.from({length:100},(_,i)=>wooOrder(i)):[wooOrder(100)],0,0),headers:{}}));
 assert.equal((await run('woocommerce','orders',{count:500},z)).rows.length,101);assert.equal(z.calls.length,2);
 const one=wooExits(async url=>answer([wooOrder(1)].slice(0,Number(q(url).get('per_page'))),230,230));assert.equal((await run('woocommerce','orders',{count:1},one)).rows.length,1);assert.equal(q(one.calls[0].url).get('per_page'),'1');assert.equal(one.calls.length,1);
});
test('woocommerce: products and customers come as plain columns',async()=>{
 const product={id:794,name:'Premium Quality',slug:'premium-quality-19',permalink:'https://shop.example.com/product/premium-quality-19/',date_created:'2026-03-23T17:01:14',date_created_gmt:'2026-03-23T20:01:14',date_modified:'2026-03-23T17:01:14',date_modified_gmt:'2026-03-23T20:01:14',type:'variable',status:'publish',featured:false,catalog_visibility:'visible',
  sku:'',price:'21.99',regular_price:'21.99',sale_price:'',on_sale:false,purchasable:true,total_sales:14,virtual:false,downloadable:false,manage_stock:false,stock_quantity:null,stock_status:'instock',average_rating:'4.50',rating_count:2,categories:[{id:9,name:'Clothing',slug:'clothing'},{id:14,name:'T-shirts',slug:'t-shirts'}],tags:[],
  images:[{id:792,src:'https://shop.example.com/wp-content/uploads/T_2_front.jpg',name:'',alt:''}],variations:[795,796]};
 let x=wooExits(async()=>answer([product],1,1));let r=await run('woocommerce','products',{status:'publish',type:'variable',sku:'WOO-1',category:9,stock_status:'instock',from:'2026-01-01'},x);
 assert.equal(new URL(x.calls[0].url).pathname,'/wp-json/wc/v3/products');
 assert.deepEqual(Object.fromEntries(q(x.calls[0].url)),{orderby:'date',order:'desc',status:'publish',type:'variable',sku:'WOO-1',category:'9',stock_status:'instock',after:'2026-01-01T00:00:00',dates_are_gmt:'true',per_page:'100',page:'1'});
 assert.deepEqual(r.rows,[{id:794,name:'Premium Quality',slug:'premium-quality-19',url:'https://shop.example.com/product/premium-quality-19/',type:'variable',status:'publish',sku:null,price:21.99,regular_price:21.99,sale_price:null,on_sale:false,total_sales:14,stock_status:'instock',stock_quantity:null,manage_stock:false,
  categories:'Clothing, T-shirts',tags:null,average_rating:4.5,rating_count:2,featured:false,virtual:false,downloadable:false,variations:2,image:'https://shop.example.com/wp-content/uploads/T_2_front.jpg',created_at:'2026-03-23T20:01:14Z',modified_at:'2026-03-23T20:01:14Z'}]);

 const customer={id:25,date_created:'2026-03-21T16:09:28',date_created_gmt:'2026-03-21T19:09:28',date_modified:'2026-03-21T16:09:30',date_modified_gmt:'2026-03-21T19:09:30',email:'john.doe@example.com',first_name:'John',last_name:'Doe',role:'customer',username:'john.doe',
  billing:{first_name:'John',last_name:'Doe',company:'Doe Ltd',address_1:'969 Market',address_2:'',city:'San Francisco',state:'CA',postcode:'94103',country:'US',email:'john.doe@example.com',phone:'(555) 555-5555'},shipping:{},is_paying_customer:true,avatar_url:'https://secure.gravatar.com/avatar/fake',meta_data:[]};
 x=wooExits(async()=>answer([customer],1,1));r=await run('woocommerce','customers',{email:'john.doe@example.com',role:'all'},x);
 assert.equal(new URL(x.calls[0].url).pathname,'/wp-json/wc/v3/customers');assert.deepEqual(Object.fromEntries(q(x.calls[0].url)),{orderby:'registered_date',order:'desc',email:'john.doe@example.com',role:'all',per_page:'100',page:'1'});
 assert.deepEqual(r.rows,[{id:25,email:'john.doe@example.com',first_name:'John',last_name:'Doe',name:'John Doe',username:'john.doe',role:'customer',is_paying_customer:true,company:'Doe Ltd',phone:'(555) 555-5555',city:'San Francisco',state:'CA',country:'US',postcode:'94103',created_at:'2026-03-21T19:09:28Z',modified_at:'2026-03-21T19:09:30Z'}]);
});
test('woocommerce: no key, a key that is not key:secret, no site and a refused key each say so, and never show the key',async()=>{
 const none=wooExits(async()=>answer([],0,0),{key:null});
 await assert.rejects(()=>run('woocommerce','orders',{},none),/asked with a user's own key: ask through a connection \(connection\.connect\(\{source: "woocommerce", secret: "<consumer key>:<consumer secret>"/);assert.equal(none.calls.length,0);
 const half=wooExits(async()=>answer([],0,0),{key:'ck_fake_only_the_key'});
 await assert.rejects(()=>run('woocommerce','orders',{},half),e=>/is not "<consumer key>:<consumer secret>"/.test(e.message)&&!e.message.includes('ck_fake_only_the_key'));assert.equal(half.calls.length,0);
 for(const settings of [{},{site:'localhost'},{site:'shop.example.com/path'},{site:'user@shop.example.com'}]){const x=wooExits(async()=>answer([],0,0),{settings});
  await assert.rejects(()=>run('woocommerce','orders',{},x),/does not say which shop: settings \{site/);assert.equal(x.calls.length,0);}
 const bad=wooExits(async()=>{throw refusal(401,'shop.example.com','{"code":"woocommerce_rest_cannot_view","message":"Sorry, you cannot list resources."}');});
 await assert.rejects(()=>run('woocommerce','orders',{},bad),e=>/did not accept the key of this connection \(HTTP 401\)/.test(e.message)&&!/ck_fake|cs_fake/.test(e.message));
 const gone=wooExits(async()=>{throw refusal(404,'shop.example.com','rest_no_route');});
 await assert.rejects(()=>run('woocommerce','products',{},gone),/No WooCommerce REST API at https:\/\/shop\.example\.com\/wp-json\/wc\/v3 \(HTTP 404\)/);
 const html=wooExits(async()=>({status:200,url:'',headers:{},bytes:new TextEncoder().encode('<html>Maintenance</html>')}));
 await assert.rejects(()=>run('woocommerce','products',{},html),/did not answer in JSON/);
 await assert.rejects(()=>run('woocommerce','orders',{status:'shipped'},wooExits(async()=>answer([],0,0))),/status/);
});
