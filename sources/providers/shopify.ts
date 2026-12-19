import type {ProviderDef,ToolDef,Arg,ToolCtx} from '../base';
import {A} from '../base';
import {PublicHttpError} from '../http';
// Shopify, studied 2026-12-19 from shopify.dev (no shop: never asked live). A user's own shop, asked through the
// GraphQL Admin API — the REST Admin API is legacy since 2024-10-01 and is not written against. Every question is a
// POST to https://{shop}.myshopify.com/admin/api/<version>/graphql.json with the token in X-Shopify-Access-Token.
// Lists are connections: first (250 at most) and after=<pageInfo.endCursor> while pageInfo.hasNextPage. A query is
// priced in points before it runs (an object 1, a connection by its `first`), 1,000 at most, and a shop restores 100
// points a second on the standard plan: page sizes here keep each page well under 1,000 and are halved if Shopify
// still says a page costs too much; a throttled page is asked again once the points are back.
export const shopify:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const KEY='SHOPIFY_ACCESS_TOKEN',VERSION='2026-10';
type Obj=Record<string,any>;
type Shop={url:string;token:string;denied:Set<string>};
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
// The shop of the connection and a token for it. The key is the Admin API access token of the shop's custom app, or
// "<client id>:<client secret>" of an app made in the Dev Dashboard, which is exchanged for a token (good for a day).
async function open(c:ToolCtx):Promise<Shop>{
 const secret=c.env(KEY);
 if(!secret)throw Error('Shopify is asked with a user\'s own key: ask through a connection (connection.connect({source: "shopify", secret: "<Admin API access token>", settings: {shop: "<my-shop>"}})).');
 const name=String(c.settings?.shop||'').trim().toLowerCase().replace(/^https:\/\//,'').replace(/\.myshopify\.com\/?$/,'');
 if(!/^[a-z0-9][a-z0-9-]{0,60}$/.test(name))throw Error('The connection does not say which shop: settings {shop: "<my-shop>"}, the name before .myshopify.com.');
 const host='https://'+name+'.myshopify.com';const door=(await import('../door')).door();
 if(!door)throw Error('Shopify answers only questions sent as a body: its code runs through a platform\'s door.');
 let token=secret;const pair=/^([^:\s]+):([^:\s]+)$/.exec(secret);
 if(pair){
  const r=await door.post(host+'/admin/oauth/access_token',new URLSearchParams({grant_type:'client_credentials',client_id:pair[1],client_secret:pair[2]}).toString(),{headers:{'Content-Type':'application/x-www-form-urlencoded'}}).catch((e:unknown)=>{
   throw Error('Shopify gave no token for the app of this connection'+(e instanceof PublicHttpError?' (HTTP '+e.status+')':'')+': the client id and secret must be those of an app installed on '+name+'.myshopify.com, of the same organization.');}) as Obj;
  token=String(r?.access_token||'');if(!token)throw Error('Shopify gave no token for the app of this connection.');}
 return {url:host+'/admin/api/'+VERSION+'/graphql.json',token,denied:new Set()};
}
class TooCostly extends Error{}
// One question. Shopify answers 200 also when it refuses: the refusal is in errors[].extensions.code.
async function ask(shop:Shop,query:string,variables:Obj):Promise<Obj>{
 const door=(await import('../door')).door()!;
 for(let attempt=0;;attempt++){
  const r=await door.post(shop.url,{query,variables},{headers:{'X-Shopify-Access-Token':shop.token}}).catch((e:unknown)=>{
   if(e instanceof PublicHttpError&&e.status===401)throw Error('Shopify did not accept the token of this connection (HTTP 401): it is wrong, expired or the app was uninstalled. Its user connects again.');
   if(e instanceof PublicHttpError&&e.status===404)throw Error('No shop at '+new URL(shop.url).hostname+' (HTTP 404): the connection\'s setting "shop" is the name before .myshopify.com.');
   throw e;}) as Obj;
  const errors:Obj[]=Array.isArray(r?.errors)?r.errors:[];const codes=errors.map(e=>String(e?.extensions?.code||''));
  if(codes.includes('THROTTLED')&&attempt<3){const cost=r?.extensions?.cost||{},t=cost.throttleStatus||{};
   await wait(Math.min(10_000,Math.max(1000,Math.ceil(((cost.requestedQueryCost||0)-(t.currentlyAvailable||0))/(t.restoreRate||100)*1000))));continue;}
  if(codes.includes('MAX_COST_EXCEEDED'))throw new TooCostly(String(errors[0]?.message||'The query costs too much.'));
  // A field the app may not read (customers' names without the scope) comes back empty with ACCESS_DENIED: the rest stands.
  if(errors.length&&r?.data&&codes.every(k=>k==='ACCESS_DENIED')){for(const e of errors)shop.denied.add(String(e?.extensions?.requiredAccess||e?.message||'').slice(0,160));return r.data;}
  if(errors.length)throw Error('Shopify refused the question: '+errors.map(e=>String(e?.message||'')+(e?.extensions?.requiredAccess?' ('+e.extensions.requiredAccess+')':'')).join('; ').slice(0,500));
  if(!r?.data)throw Error('Shopify gave no data.');
  return r.data;}
}
// A whole connection, page after page, up to `want` nodes. at(data) is where the connection is in the answer.
async function pages(shop:Shop,query:string,variables:Obj,at:(d:Obj)=>Obj|null|undefined,want:number,size:number):Promise<Obj[]>{
 const nodes:Obj[]=[];let after:string|null=null;
 while(nodes.length<want){
  let d:Obj;
  try{d=await ask(shop,query,{...variables,first:Math.min(size,want-nodes.length),after});}
  catch(e){if(e instanceof TooCostly&&size>5){size=Math.floor(size/2);continue;}throw e;}
  const conn=at(d);if(!conn)break;
  nodes.push(...(conn.nodes||[]));
  if(!conn.pageInfo?.hasNextPage||!conn.pageInfo.endCursor||!(conn.nodes||[]).length)break;after=conn.pageInfo.endCursor;}
 return nodes.slice(0,want);
}
const PAGE='pageInfo{hasNextPage endCursor}';
const tail=(gid:unknown):string|null=>gid?String(gid).split('/').pop()!.split('?')[0]:null;
const num=(v:unknown):number|null=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const money=(bag:Obj|null|undefined)=>num(bag?.shopMoney?.amount);
const low=(v:unknown):string|null=>v?String(v).toLowerCase():null;
const DATE=/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})?)?$/;
const from=opt(str('Created on or after this day or moment, e.g. "2026-01-01".',30,DATE)),to=opt(str('Created on or before this day or moment; a day covers the whole day.',30,DATE));
const moment=(s:string,end:boolean)=>s.length===10?s+(end?'T23:59:59Z':'T00:00:00Z'):/(Z|[+-]\d{2}:\d{2})$/.test(s)?s:s+'Z';
// Shopify's search syntax: terms joined by spaces are all required; a value is quoted.
const search=(field:string,a:Obj,more:(string|false|undefined)[]=[])=>[a.from&&field+':>=\''+moment(a.from,false)+'\'',a.to&&field+':<=\''+moment(a.to,true)+'\'',...more].filter(Boolean).join(' ')||null;
const word=(v:string)=>'\''+v.replace(/['\\]/g,' ')+'\'';
const out=(shop:Shop,title:string,rows:Obj[])=>({title,source:'Shopify GraphQL Admin API '+VERSION+' (the connected shop)',...(shop.denied.size?{note:'Some fields are empty because the app of this connection may not read them: '+[...shop.denied].join('; ')}:{}),rows});
return {id:'shopify',name:'Shopify',description:'A user\'s own Shopify shop, read-only: orders, products, customers and inventory levels, asked with the token of that shop\'s custom app through a connection.',available:env=>!!env(KEY),tools:[
 tool('orders','Orders of the shop, newest first: totals in the shop\'s currency, payment and fulfilment status, the customer.',
  {from,to,status:opt(oneOf(['open','closed','cancelled','not_closed'],'Only orders in this state.')),financial_status:opt(oneOf(['paid','pending','authorized','partially_paid','partially_refunded','refunded','voided','expired'],'Only orders in this payment status.')),count:opt(int('How many, newest first (default 100, up to 10,000).',1,10000))},
  async(a,c)=>{const shop=await open(c);
   const nodes=await pages(shop,`query($first:Int!,$after:String,$query:String){orders(first:$first,after:$after,query:$query,sortKey:CREATED_AT,reverse:true){nodes{id legacyResourceId name createdAt processedAt updatedAt cancelledAt closedAt cancelReason displayFinancialStatus displayFulfillmentStatus currencyCode test sourceName tags note email subtotalLineItemsQuantity totalPriceSet{shopMoney{amount currencyCode}} subtotalPriceSet{shopMoney{amount}} totalTaxSet{shopMoney{amount}} totalShippingPriceSet{shopMoney{amount}} totalDiscountsSet{shopMoney{amount}} totalRefundedSet{shopMoney{amount}} customer{id displayName defaultEmailAddress{emailAddress}} shippingAddress{city provinceCode countryCodeV2}} ${PAGE}}}`,
    {query:search('created_at',a,[a.status&&'status:'+a.status,a.financial_status&&'financial_status:'+a.financial_status])},d=>d.orders,a.count||100,50);
   return out(shop,'Shopify orders',nodes.map(o=>({id:String(o.legacyResourceId??tail(o.id)),name:o.name??null,created_at:o.createdAt??null,processed_at:o.processedAt??null,updated_at:o.updatedAt??null,cancelled_at:o.cancelledAt??null,closed_at:o.closedAt??null,cancel_reason:low(o.cancelReason),
    financial_status:low(o.displayFinancialStatus),fulfillment_status:low(o.displayFulfillmentStatus),currency:o.totalPriceSet?.shopMoney?.currencyCode||o.currencyCode||null,total:money(o.totalPriceSet),subtotal:money(o.subtotalPriceSet),tax:money(o.totalTaxSet),shipping:money(o.totalShippingPriceSet),discounts:money(o.totalDiscountsSet),refunded:money(o.totalRefundedSet),
    items:o.subtotalLineItemsQuantity??null,customer_id:tail(o.customer?.id),customer_name:o.customer?.displayName||null,customer_email:o.email||o.customer?.defaultEmailAddress?.emailAddress||null,city:o.shippingAddress?.city||null,province:o.shippingAddress?.provinceCode||null,country:o.shippingAddress?.countryCodeV2||null,
    source:o.sourceName??null,tags:(o.tags||[]).join(', ')||null,test:o.test??null,note:o.note??null})));}),
 tool('products','Products of the shop, newest first: status, vendor, type, price range, stock.',
  {from,to,status:opt(oneOf(['active','archived','draft','unlisted'],'Only products in this status.')),vendor:opt(str('Only this vendor.',120)),product_type:opt(str('Only this product type.',120)),count:opt(int('How many, newest first (default 100, up to 10,000).',1,10000))},
  async(a,c)=>{const shop=await open(c);
   const nodes=await pages(shop,`query($first:Int!,$after:String,$query:String){products(first:$first,after:$after,query:$query,sortKey:CREATED_AT,reverse:true){nodes{id legacyResourceId title handle status vendor productType tags createdAt updatedAt publishedAt totalInventory tracksInventory hasOnlyDefaultVariant isGiftCard onlineStoreUrl variantsCount{count} category{name} priceRangeV2{minVariantPrice{amount currencyCode} maxVariantPrice{amount}}} ${PAGE}}}`,
    {query:search('created_at',a,[a.status&&'status:'+a.status,a.vendor&&'vendor:'+word(a.vendor),a.product_type&&'product_type:'+word(a.product_type)])},d=>d.products,a.count||100,100);
   return out(shop,'Shopify products',nodes.map(p=>({id:String(p.legacyResourceId??tail(p.id)),title:p.title??null,handle:p.handle??null,status:low(p.status),vendor:p.vendor||null,product_type:p.productType||null,category:p.category?.name||null,tags:(p.tags||[]).join(', ')||null,
    price_min:num(p.priceRangeV2?.minVariantPrice?.amount),price_max:num(p.priceRangeV2?.maxVariantPrice?.amount),currency:p.priceRangeV2?.minVariantPrice?.currencyCode||null,variants:p.variantsCount?.count??null,total_inventory:p.totalInventory??null,tracks_inventory:p.tracksInventory??null,
    gift_card:p.isGiftCard??null,url:p.onlineStoreUrl??null,created_at:p.createdAt??null,updated_at:p.updatedAt??null,published_at:p.publishedAt??null})));}),
 tool('customers','Customers of the shop, newest first: contact, how many orders, how much spent.',
  {from,to,email:opt(str('Only the customer with this email.',320)),count:opt(int('How many, newest first (default 100, up to 10,000).',1,10000))},
  async(a,c)=>{const shop=await open(c);
   const nodes=await pages(shop,`query($first:Int!,$after:String,$query:String){customers(first:$first,after:$after,query:$query,sortKey:CREATED_AT,reverse:true){nodes{id legacyResourceId displayName firstName lastName createdAt updatedAt numberOfOrders state verifiedEmail tags note locale taxExempt amountSpent{amount currencyCode} defaultEmailAddress{emailAddress marketingState} defaultPhoneNumber{phoneNumber} defaultAddress{city provinceCode countryCodeV2 zip}} ${PAGE}}}`,
    {query:search('customer_date',a,[a.email&&'email:'+word(a.email)])},d=>d.customers,a.count||100,100);
   return out(shop,'Shopify customers',nodes.map(u=>({id:String(u.legacyResourceId??tail(u.id)),name:u.displayName||null,first_name:u.firstName||null,last_name:u.lastName||null,email:u.defaultEmailAddress?.emailAddress||null,email_marketing:low(u.defaultEmailAddress?.marketingState),phone:u.defaultPhoneNumber?.phoneNumber||null,
    orders:num(u.numberOfOrders),amount_spent:num(u.amountSpent?.amount),currency:u.amountSpent?.currencyCode||null,state:low(u.state),verified_email:u.verifiedEmail??null,city:u.defaultAddress?.city||null,province:u.defaultAddress?.provinceCode||null,country:u.defaultAddress?.countryCodeV2||null,zip:u.defaultAddress?.zip||null,
    tags:(u.tags||[]).join(', ')||null,locale:u.locale??null,tax_exempt:u.taxExempt??null,note:u.note??null,created_at:u.createdAt??null,updated_at:u.updatedAt??null})));}),
 tool('inventory_levels','What is in stock where: one row per item and location, with the quantities available, on hand, committed and incoming.',
  {count:opt(int('How many rows (default 250, up to 10,000).',1,10000))},
  async(a,c)=>{const shop=await open(c);const want=a.count||250;
   const places=await pages(shop,`query($first:Int!,$after:String){locations(first:$first,after:$after){nodes{id name} ${PAGE}}}`,{},d=>d.locations,250,50);
   const rows:Obj[]=[];
   for(const place of places){if(rows.length>=want)break;
    const levels=await pages(shop,`query($first:Int!,$after:String,$id:ID!){location(id:$id){inventoryLevels(first:$first,after:$after){nodes{id updatedAt quantities(names:["available","on_hand","committed","incoming"]){name quantity} item{id sku tracked variant{id displayName product{id title}}}} ${PAGE}}}}`,
     {id:place.id},d=>d.location?.inventoryLevels,want-rows.length,50);
    for(const l of levels){const q=Object.fromEntries((l.quantities||[]).map((x:Obj)=>[String(x.name),num(x.quantity)]));
     rows.push({inventory_item_id:tail(l.item?.id),sku:l.item?.sku||null,product:l.item?.variant?.product?.title||null,variant:l.item?.variant?.displayName||null,product_id:tail(l.item?.variant?.product?.id),variant_id:tail(l.item?.variant?.id),location_id:tail(place.id),location:place.name??null,
      available:q.available??null,on_hand:q.on_hand??null,committed:q.committed??null,incoming:q.incoming??null,tracked:l.item?.tracked??null,updated_at:l.updatedAt??null});}}
   return out(shop,'Shopify inventory levels',rows.slice(0,want));}),
]};
})();
