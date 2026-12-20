import type {ProviderDef,ToolDef,Arg,ToolCtx} from '../base';
import {A} from '../base';
import {PublicHttpError} from '../http';
// WooCommerce, studied 2026-12-19 from the REST API documentation (woocommerce.github.io/woocommerce-rest-api-docs and
// developer.woocommerce.com/docs/apis/rest-api; no shop: never asked live). A user's own shop — a WordPress site with
// the WooCommerce plugin — asked through its REST API v3 at https://<site>/wp-json/wc/v3, with the consumer key and
// secret of a key the shop's owner made (WooCommerce > Settings > Advanced > REST API, Read access) as HTTP Basic
// auth over https. Lists are pages: page=1… with per_page (100 at most), and the answer's headers say how many there
// are (X-WP-Total, X-WP-TotalPages). Money is a string in the order's currency; dates come in the site's timezone and
// as GMT, and the GMT ones are the ones kept here.
export const woocommerce:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const KEY='WOOCOMMERCE_API_KEY';
type Obj=Record<string,any>;
const num=(v:unknown):number|null=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const gmt=(v:unknown):string|null=>v?String(v).replace(/(Z|[+-]\d{2}:\d{2})?$/,'Z'):null;
const names=(list:unknown):string|null=>Array.isArray(list)?list.map(x=>String((x as Obj)?.name||'')).filter(Boolean).join(', ')||null:null;
const DATE=/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/;
const moment=(s:string,end:boolean)=>s.length===10?s+(end?'T23:59:59':'T00:00:00'):s.length===16?s+':00':s;
const from=opt(str('Created on or after this day or moment (GMT), e.g. "2026-01-01".',20,DATE)),to=opt(str('Created on or before this day or moment (GMT); a day covers the whole day.',20,DATE));
const count=opt(int('How many (default 100, up to 10,000).',1,10000));
async function list(c:ToolCtx,path:string,a:Obj,filters:Record<string,unknown>):Promise<Obj[]>{
 const secret=c.env(KEY);
 if(!secret)throw Error('WooCommerce is asked with a user\'s own key: ask through a connection (connection.connect({source: "woocommerce", secret: "<consumer key>:<consumer secret>", settings: {site: "<shop.example.com>"}})).');
 if(!/^[^:\s]+:[^:\s]+$/.test(secret))throw Error('The key of this connection is not "<consumer key>:<consumer secret>" (ck_…:cs_…): its user connects again with both, joined by a colon.');
 const site=String(c.settings?.site||'').trim().toLowerCase();
 if(!/^[a-z0-9]([a-z0-9-]|\.(?!\.))*\.[a-z]{2,}$/.test(site))throw Error('The connection does not say which shop: settings {site: "<shop.example.com>"}, the domain the shop is at.');
 const headers={Authorization:'Basic '+Buffer.from(secret,'utf8').toString('base64')};
 const fixed=Object.entries({...filters,...(a.from?{after:moment(a.from,false)}:{}),...(a.to?{before:moment(a.to,true)}:{}),...(a.from||a.to?{dates_are_gmt:'true'}:{})}).filter(([,v])=>v!==undefined&&v!==null&&v!=='').map(([k,v])=>[k,String(v)]);
 const want=a.count||100,size=Math.min(100,want),rows:Obj[]=[];
 for(let page=1;rows.length<want;page++){
  const p=new URLSearchParams(fixed as [string,string][]);p.set('per_page',String(size));p.set('page',String(page));
  const url='https://'+site+'/wp-json/wc/v3/'+path+'?'+p;
  // noCache: the answer is this user's alone and is not to be remembered for the next one who asks the same address
  const failed=(e:unknown):never=>{
   if(e instanceof PublicHttpError&&e.status===401)throw Error('The shop at '+site+' did not accept the key of this connection (HTTP 401): the consumer key or secret is wrong or revoked, or the server drops the Authorization header. '+e.message);
   if(e instanceof PublicHttpError&&e.status===403)throw Error('The key of this connection may not read '+path+' at '+site+' (HTTP 403): it needs Read access, and a user who may see them.');
   if(e instanceof PublicHttpError&&e.status===404)throw Error('No WooCommerce REST API at https://'+site+'/wp-json/wc/v3 (HTTP 404): the setting "site" is the shop\'s domain, WooCommerce 3.5 or later, with pretty permalinks on.');
   throw e;};
  let data:unknown,total=0;
  if(c.http.raw){const r=await c.http.raw(url,{headers,noCache:true}).catch(failed);
   total=Number(Object.entries(r.headers).find(([k])=>k.toLowerCase()==='x-wp-totalpages')?.[1])||0;
   try{data=JSON.parse(new TextDecoder().decode(r.bytes));}catch{throw Error('The shop at '+site+' did not answer in JSON: is its REST API reachable at /wp-json/wc/v3?');}}
  else data=await c.http.json(url,{headers,noCache:true}).catch(failed);
  if(!Array.isArray(data))throw Error('The shop at '+site+' did not answer with a list'+(data&&typeof data==='object'&&(data as Obj).message?': '+String((data as Obj).message).slice(0,200):'')+'.');
  rows.push(...data as Obj[]);
  // the last page: the one the headers name, or failing them the first that is not full
  if(!data.length||(total?page>=total:data.length<size))break;}
 return rows.slice(0,want);
}
const out=(title:string,rows:Obj[])=>({title,source:'WooCommerce REST API v3 (the connected shop)',rows});
const place=(b:Obj|undefined)=>({city:b?.city||null,state:b?.state||null,country:b?.country||null,postcode:b?.postcode||null});
return {id:'woocommerce',name:'WooCommerce',description:'A user\'s own WooCommerce shop, read-only: orders, products and customers, asked with that shop\'s REST API key through a connection.',available:env=>!!env(KEY),tools:[
 tool('orders','Orders of the shop, newest first: totals in the order\'s currency, status, who bought, how it was paid.',
  {from,to,status:opt(oneOf(['any','pending','processing','on-hold','completed','cancelled','refunded','failed','trash'],'Only orders in this status (default any).')),customer:opt(int('Only the orders of this customer id.',1,2_000_000_000)),
   modified_from:opt(str('Only orders changed on or after this day or moment (GMT).',20,DATE)),count},
  async(a,c)=>out('WooCommerce orders',(await list(c,'orders',a,{orderby:'date',order:'desc',status:a.status,customer:a.customer,...(a.modified_from?{modified_after:moment(a.modified_from,false),dates_are_gmt:'true'}:{})})).map(o=>{const items:Obj[]=Array.isArray(o.line_items)?o.line_items:[];
   return {id:o.id,number:o.number??null,status:o.status??null,currency:o.currency??null,total:num(o.total),subtotal:items.length?Math.round(items.reduce((s,i)=>s+(num(i.subtotal)||0),0)*100)/100:null,tax:num(o.total_tax),shipping:num(o.shipping_total),discount:num(o.discount_total),
    items:items.length?items.reduce((s,i)=>s+(num(i.quantity)||0),0):null,customer_id:o.customer_id||null,customer_name:[o.billing?.first_name,o.billing?.last_name].filter(Boolean).join(' ')||null,customer_email:o.billing?.email||null,...place(o.billing),
    payment_method:o.payment_method_title||o.payment_method||null,created_via:o.created_via??null,created_at:gmt(o.date_created_gmt),modified_at:gmt(o.date_modified_gmt),paid_at:gmt(o.date_paid_gmt),completed_at:gmt(o.date_completed_gmt),customer_note:o.customer_note||null};}))),
 tool('products','Products of the shop, newest first: price, stock, sales, categories.',
  {from,to,status:opt(oneOf(['any','draft','pending','private','publish'],'Only products in this status (default any).')),type:opt(oneOf(['simple','grouped','external','variable'],'Only products of this type.')),sku:opt(str('Only the product with this SKU.',120)),
   category:opt(int('Only products of this category id.',1,2_000_000_000)),stock_status:opt(oneOf(['instock','outofstock','onbackorder'],'Only products in this stock status.')),count},
  async(a,c)=>out('WooCommerce products',(await list(c,'products',a,{orderby:'date',order:'desc',status:a.status,type:a.type,sku:a.sku,category:a.category,stock_status:a.stock_status})).map(p=>({id:p.id,name:p.name??null,slug:p.slug??null,url:p.permalink??null,type:p.type??null,status:p.status??null,sku:p.sku||null,
   price:num(p.price),regular_price:num(p.regular_price),sale_price:num(p.sale_price),on_sale:p.on_sale??null,total_sales:num(p.total_sales),stock_status:p.stock_status??null,stock_quantity:p.stock_quantity??null,manage_stock:p.manage_stock??null,categories:names(p.categories),tags:names(p.tags),
   average_rating:num(p.average_rating),rating_count:p.rating_count??null,featured:p.featured??null,virtual:p.virtual??null,downloadable:p.downloadable??null,variations:Array.isArray(p.variations)?p.variations.length:null,image:p.images?.[0]?.src||null,created_at:gmt(p.date_created_gmt),modified_at:gmt(p.date_modified_gmt)})))),
 tool('customers','Registered customers of the shop, newest first: contact and billing place.',
  {email:opt(str('Only the customer with this email.',320)),role:opt(oneOf(['customer','subscriber','all'],'Which accounts (default customer).')),count},
  async(a,c)=>out('WooCommerce customers',(await list(c,'customers',a,{orderby:'registered_date',order:'desc',email:a.email,role:a.role})).map(u=>({id:u.id,email:u.email||null,first_name:u.first_name||null,last_name:u.last_name||null,name:[u.first_name,u.last_name].filter(Boolean).join(' ')||null,username:u.username||null,role:u.role??null,
   is_paying_customer:u.is_paying_customer??null,company:u.billing?.company||null,phone:u.billing?.phone||null,...place(u.billing),created_at:gmt(u.date_created_gmt),modified_at:gmt(u.date_modified_gmt)})))),
]};
})();
