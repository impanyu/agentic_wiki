import type {ProviderDef,ToolDef,Arg,ToolCtx} from '../base';
import {A} from '../base';
import {PublicHttpError} from '../http';
// Stripe, studied 2026-12-19 from docs.stripe.com/api (no account: never asked live). A user's own account, asked with
// that user's key (a restricted key with read permissions, rk_…, or a secret key) sent as a Bearer token.
// Every list is GET /v1/<things>?limit=100, newest first, answered {object:"list", data:[…], has_more}; the next page
// is starting_after=<id of the last object>. The version is pinned (Stripe-Version) so the fields read here are the
// ones of that version whatever the account's default is. Amounts are integers in the currency's smallest unit.
export const stripe:ProviderDef=(()=>{
const {str,int,bool,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const KEY='STRIPE_API_KEY',VERSION='2026-12-16.endive',BASE='https://api.stripe.com/v1/';
type Obj=Record<string,any>;
// Amounts in major units: most currencies have two decimals, these have none or three (docs.stripe.com/currencies).
// ISK and UGX are sent as two-decimal amounts by Stripe although they have no minor unit, so they divide by 100 too.
const ZERO=new Set(['bif','clp','djf','gnf','jpy','kmf','krw','mga','pyg','rwf','vnd','vuv','xaf','xof','xpf']),THREE=new Set(['bhd','jod','kwd','omr','tnd']);
const major=(amount:unknown,currency:unknown):number|null=>{
 if(typeof amount!=='number')return null;const c=String(currency||'').toLowerCase();
 return ZERO.has(c)?amount:THREE.has(c)?amount/1000:amount/100;};
const when=(t:unknown):string|null=>typeof t==='number'?new Date(t*1000).toISOString():null;
const idOf=(v:unknown):string|null=>typeof v==='string'?v:v&&typeof v==='object'?String((v as Obj).id||'')||null:null;
const cur=(c:unknown):string|null=>c?String(c).toUpperCase():null;
// A day ("2026-01-31") or a moment ("2026-01-31T12:00:00Z") as Unix seconds; a day given as the end covers that whole day.
const DATE=/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})?)?$/;
const unix=(s:string,end:boolean):number=>{
 const day=s.length===10;const t=Date.parse(day?s+'T00:00:00Z':/(Z|[+-]\d{2}:\d{2})$/.test(s)?s:s+'Z');
 if(Number.isNaN(t))throw Error('"'+s+'" is not a date: give 2026-01-31 or 2026-01-31T12:00:00Z.');
 return Math.floor(t/1000)+(day&&end?86399:0);};
const from=opt(str('Created on or after this day or moment (UTC), e.g. "2026-01-01".',40,DATE)),to=opt(str('Created on or before this day or moment (UTC); a day covers the whole day.',40,DATE));
const count=opt(int('How many, newest first (default 100, up to 10,000).',1,10000));
const customer=opt(str('Only those of this customer (cus_…).',80,/^cus_[A-Za-z0-9]+$/));
async function list(c:ToolCtx,path:string,a:Obj,filters:Record<string,unknown>):Promise<Obj[]>{
 const key=c.env(KEY);
 if(!key)throw Error('Stripe is asked with a user\'s own key: ask through a connection (connection.connect({source: "stripe", secret: "<restricted key>"})).');
 const asked:Record<string,unknown>={...filters,...(a.from?{'created[gte]':unix(a.from,false)}:{}),...(a.to?{'created[lte]':unix(a.to,true)}:{})};
 const fixed=Object.entries(asked).filter(([,v])=>v!==undefined&&v!==null&&v!=='').map(([k,v])=>[k,String(v)]);
 const want=a.count||100,rows:Obj[]=[];let after='';
 while(rows.length<want){
  const p=new URLSearchParams(fixed as [string,string][]);p.set('limit',String(Math.min(100,want-rows.length)));if(after)p.set('starting_after',after);
  // noCache: the answer is this user's alone and is not to be remembered for the next one who asks the same address
  const r=await c.http.json(BASE+path+'?'+p,{headers:{Authorization:'Bearer '+key,'Stripe-Version':VERSION},noCache:true}).catch((e:unknown)=>{
   if(e instanceof PublicHttpError&&e.status===401)throw Error('Stripe did not accept the key of this connection (HTTP 401): it is wrong, expired or was rolled. Its user connects again with a current key.');
   if(e instanceof PublicHttpError&&e.status===403)throw Error('The key of this connection may not read '+path+' (HTTP 403): a restricted key needs Read permission for it. '+e.message);
   throw e;}) as {data?:Obj[];has_more?:boolean};
  const data=r?.data||[];rows.push(...data);
  if(!r?.has_more||!data.length)break;after=String(data[data.length-1].id);}
 return rows.slice(0,want);
}
const out=(title:string,rows:Obj[])=>({title,source:'Stripe API '+VERSION+' (the connected account)',rows});
return {id:'stripe',name:'Stripe',description:'A user\'s own Stripe account, read-only: charges, customers, invoices, subscriptions, products and balance transactions, asked with that user\'s key through a connection.',available:env=>!!env(KEY),tools:[
 tool('charges','Charges (payments attempted on the account), newest first: amount, status, who paid, with what.',{from,to,customer,count},
  async(a,c)=>out('Stripe charges',(await list(c,'charges',a,{customer:a.customer})).map(x=>({id:x.id,created:when(x.created),amount:major(x.amount,x.currency),amount_captured:major(x.amount_captured,x.currency),amount_refunded:major(x.amount_refunded,x.currency),currency:cur(x.currency),
   status:x.status??null,paid:x.paid??null,captured:x.captured??null,refunded:x.refunded??null,disputed:x.disputed??null,customer_id:idOf(x.customer),customer_email:x.billing_details?.email||x.receipt_email||null,customer_name:x.billing_details?.name||null,country:x.billing_details?.address?.country||null,
   description:x.description??null,payment_method_type:x.payment_method_details?.type||null,card_brand:x.payment_method_details?.card?.brand||null,card_last4:x.payment_method_details?.card?.last4||null,payment_intent:idOf(x.payment_intent),balance_transaction:idOf(x.balance_transaction),
   failure_code:x.failure_code??null,failure_message:x.failure_message??null,receipt_url:x.receipt_url??null,livemode:x.livemode??null})))),
 tool('customers','Customers of the account, newest first.',{from,to,email:opt(str('Only the customers with exactly this email (case-sensitive).',320)),count},
  async(a,c)=>out('Stripe customers',(await list(c,'customers',a,{email:a.email})).map(x=>({id:x.id,created:when(x.created),email:x.email??null,name:x.name??null,phone:x.phone??null,description:x.description??null,currency:cur(x.currency),
   balance:major(x.balance,x.currency),delinquent:x.delinquent??null,city:x.address?.city||null,state:x.address?.state||null,country:x.address?.country||null,postal_code:x.address?.postal_code||null,tax_exempt:x.tax_exempt??null,invoice_prefix:x.invoice_prefix??null,livemode:x.livemode??null})))),
 tool('invoices','Invoices, newest first: totals, what is due and paid, status, the customer and the subscription that made it.',
  {from,to,customer,status:opt(oneOf(['draft','open','paid','uncollectible','void'],'Only invoices in this status.')),subscription:opt(str('Only those of this subscription (sub_…).',80,/^sub_[A-Za-z0-9]+$/)),count},
  async(a,c)=>out('Stripe invoices',(await list(c,'invoices',a,{customer:a.customer,status:a.status,subscription:a.subscription})).map(x=>({id:x.id,number:x.number??null,created:when(x.created),status:x.status??null,currency:cur(x.currency),
   total:major(x.total,x.currency),subtotal:major(x.subtotal,x.currency),tax:typeof x.total==='number'&&typeof x.total_excluding_tax==='number'?major(x.total-x.total_excluding_tax,x.currency):null,amount_due:major(x.amount_due,x.currency),amount_paid:major(x.amount_paid,x.currency),amount_remaining:major(x.amount_remaining,x.currency),
   customer_id:idOf(x.customer),customer_email:x.customer_email??null,customer_name:x.customer_name??null,subscription_id:idOf(x.parent?.subscription_details?.subscription),billing_reason:x.billing_reason??null,collection_method:x.collection_method??null,
   due_date:when(x.due_date),period_start:when(x.period_start),period_end:when(x.period_end),finalized_at:when(x.status_transitions?.finalized_at),paid_at:when(x.status_transitions?.paid_at),attempt_count:x.attempt_count??null,hosted_invoice_url:x.hosted_invoice_url??null,invoice_pdf:x.invoice_pdf??null,livemode:x.livemode??null})))),
 tool('subscriptions','Subscriptions, newest first, in every status unless one is asked for: the customer, the price, the period, what it is worth per period.',
  {from,to,customer,status:opt(oneOf(['all','active','trialing','past_due','unpaid','paused','incomplete','incomplete_expired','canceled','ended'],'Status (default all; Stripe itself leaves cancelled ones out unless asked).')),price:opt(str('Only those holding this price (price_…).',80,/^price_[A-Za-z0-9]+$/)),count},
  async(a,c)=>out('Stripe subscriptions',(await list(c,'subscriptions',a,{customer:a.customer,status:a.status||'all',price:a.price})).map(x=>{
   const items:Obj[]=x.items?.data||[],first=items[0]||{};const starts=items.map(i=>i.current_period_start).filter(n=>typeof n==='number'),ends=items.map(i=>i.current_period_end).filter(n=>typeof n==='number');
   // what one period costs: each item's unit amount times its quantity; unknown when a price is tiered or metered
   const worth=items.length&&items.every(i=>typeof i.price?.unit_amount==='number')?items.reduce((s,i)=>s+i.price.unit_amount*(i.quantity??1),0):null;
   return {id:x.id,created:when(x.created),status:x.status??null,customer_id:idOf(x.customer),currency:cur(x.currency),amount:major(worth,x.currency),interval:first.price?.recurring?.interval||null,interval_count:first.price?.recurring?.interval_count??null,
    items:items.length,price_id:first.price?.id||null,product_id:idOf(first.price?.product),quantity:first.quantity??null,start_date:when(x.start_date),current_period_start:starts.length?when(Math.max(...starts)):null,current_period_end:ends.length?when(Math.min(...ends)):null,
    cancel_at_period_end:x.cancel_at_period_end??null,cancel_at:when(x.cancel_at),canceled_at:when(x.canceled_at),ended_at:when(x.ended_at),trial_start:when(x.trial_start),trial_end:when(x.trial_end),collection_method:x.collection_method??null,latest_invoice:idOf(x.latest_invoice),livemode:x.livemode??null};}))),
 tool('products','Products of the account\'s catalogue, newest first, each with its default price.',{from,to,active:opt(bool('Only products on sale (true) or archived ones (false).')),count},
  async(a,c)=>out('Stripe products',(await list(c,'products',a,{active:a.active,'expand[]':'data.default_price'})).map(x=>{const p=x.default_price&&typeof x.default_price==='object'?x.default_price as Obj:null;
   return {id:x.id,name:x.name??null,active:x.active??null,description:x.description??null,created:when(x.created),updated:when(x.updated),default_price_id:idOf(x.default_price),price:p?major(p.unit_amount,p.currency):null,currency:p?cur(p.currency):null,
    price_type:p?.type||null,price_interval:p?.recurring?.interval||null,unit_label:x.unit_label??null,shippable:x.shippable??null,tax_code:idOf(x.tax_code),url:x.url??null,image:x.images?.[0]||null,statement_descriptor:x.statement_descriptor??null,livemode:x.livemode??null};}))),
 tool('balance_transactions','Every movement of the account\'s balance, newest first: charges, refunds, fees, payouts, with gross, fee and net.',
  {from,to,type:opt(str('Only this type, e.g. "charge", "refund", "payout", "stripe_fee".',60,/^[a-z_]+$/)),currency:opt(str('Only this currency, e.g. "usd".',3,/^[A-Za-z]{3}$/)),payout:opt(str('Only the movements paid out in this payout (po_…).',80,/^po_[A-Za-z0-9]+$/)),count},
  async(a,c)=>out('Stripe balance transactions',(await list(c,'balance_transactions',a,{type:a.type,currency:a.currency?.toLowerCase(),payout:a.payout})).map(x=>({id:x.id,created:when(x.created),available_on:when(x.available_on),type:x.type??null,reporting_category:x.reporting_category??null,status:x.status??null,
   currency:cur(x.currency),amount:major(x.amount,x.currency),fee:major(x.fee,x.currency),net:major(x.net,x.currency),description:x.description??null,source:idOf(x.source),exchange_rate:x.exchange_rate??null,balance_type:x.balance_type??null})))),
]};
})();
