import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Retail price observations from statistics offices. Specs: app/raw/sources/retail-prices.ts.

const rpTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

// ONS consumer price quotes (studied 2026-12-03): the individual shop prices collected for the UK CPI/RPI, one CSV per
// month linked from www.ons.gov.uk/economy/inflationandpriceindices/datasets/consumerpriceindicescpiandretailpricesindexrpi
// itemindicesandpricequotes as /file?uri=.../pricequotes{month}{year}/upload-pricequotes{YYYYMM}.csv (about 9 MB, about
// 93,000 quotes for about 400 items: QUOTE_DATE, CS_ID/CS_DESC (ITEM_ID/ITEM_DESC before 2026), VALIDITY, SHOP_CODE, PRICE
// in GBP, INDICATOR_BOX (S sale, R recovery, C/N comparable or not, M missing, T out of stock, W size change), REGION
// (2 London … 13 Northern Ireland), SHOP_TYPE (1 multiple, 2 independent), weights and base prices). Published about a
// month after collection. Files before 2026 use ITEM_ID/ITEM_DESC and VALIDITY codes 3/4 for valid quotes. Open Government Licence v3.0. Month links are read from the page; each month file is kept 30 days.
// Shop codes are anonymous; they are not returned.
export const onsPriceQuotes:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const PAGE='https://www.ons.gov.uk/economy/inflationandpriceindices/datasets/consumerpriceindicescpiandretailpricesindexrpiitemindicesandpricequotes';
const REGION:Record<string,string>={'2':'London','3':'South East','4':'South West','5':'East Anglia','6':'East Midlands','7':'West Midlands','8':'Yorkshire and the Humber','9':'North West','10':'North','11':'Wales','12':'Scotland','13':'Northern Ireland'};
type Q={item:string;id:string;price:number;region:string;shopType:string;sale:boolean};
const months=new Map<string,{at:number;rows:Q[]}>();
let linkMemo:{at:number;m:Map<string,string>}|null=null;
const links=async(http:any):Promise<Map<string,string>>=>{if(linkMemo&&Date.now()-linkMemo.at<12*3600_000)return linkMemo.m;const t:string=await http.text(PAGE,{cacheMs:24*3600_000,timeoutMs:60_000});const m=new Map<string,string>();
 for(const x of t.matchAll(/href="(\/file\?uri=[^"]*\/upload-pricequotes(\d{6})\.csv)"/g))if(!m.has(x[2]))m.set(x[2],'https://www.ons.gov.uk'+x[1].replace(/&amp;/g,'&'));
 if(m.size<12)throw Error('ONS price quotes page lists only '+m.size+' monthly files.');linkMemo={at:Date.now(),m};return m;};
const load=async(http:any,ym:string):Promise<Q[]>=>{const hit=months.get(ym);if(hit&&Date.now()-hit.at<12*3600_000)return hit.rows;const L=await links(http);const u=L.get(ym);if(!u)throw Error('No ONS price quotes file for '+ym+'. Months available: '+[...L.keys()].sort()[0]+' to '+[...L.keys()].sort().pop()+' (not every month is linked).');
 const d=await import('@/app/raw/dump');const p=await d.dumpFile(u,{maxAgeHours:30*24,maxMB:60,key:'ons-pricequotes-'+ym+'.csv'});const rows:Q[]=[];
 for await(const x of d.records(p)){if(!/^(true|3|4)$/i.test(String(x.VALIDITY||'').trim()))continue;const price=Number(x.PRICE);if(!(price>0))continue;const item=String(x.CS_DESC??x.ITEM_DESC??'').replace(/\s+/g,' ').trim();if(!item)continue;
  rows.push({item,id:String(x.CS_ID??x.ITEM_ID??''),price,region:REGION[String(x.REGION||'').trim()]||String(x.REGION||''),shopType:x.SHOP_TYPE==='1'?'multiple':x.SHOP_TYPE==='2'?'independent':'other',sale:String(x.INDICATOR_BOX||'').trim()==='S'});}
 if(rows.length<20000)throw Error('ONS price quotes '+ym+' parsed to only '+rows.length+' valid quotes.');months.set(ym,{at:Date.now(),rows});return rows;};
const latest=async(http:any)=>[...(await links(http)).keys()].sort().pop()!;
const q=(s:number[],p:number)=>{if(!s.length)return null;const i=(s.length-1)*p;const lo=Math.floor(i),hi=Math.ceil(i);return Math.round((s[lo]+(s[hi]-s[lo])*(i-lo))*100)/100;};
const stats=(rows:Q[])=>{const m=new Map<string,{id:string;p:number[];sale:number}>();for(const r of rows){const o=m.get(r.item)||{id:r.id,p:[],sale:0};o.p.push(r.price);if(r.sale)o.sale++;m.set(r.item,o);}
 return new Map([...m.entries()].map(([k,o])=>{const s=o.p.sort((a,b)=>a-b);return [k,{id:o.id,quotes:s.length,median:q(s,0.5)!,p10:q(s,0.1),p90:q(s,0.9),min:s[0],max:s[s.length-1],saleShare:Math.round(o.sale/s.length*1000)/10}];}));};
const monthP=opt(str('Month YYYYMM (default the latest published).',6,/^\d{6}$/));
const match=(item:string,t?:string)=>!t||t.toLowerCase().split(/\s+/).every(w=>item.toLowerCase().includes(w));
return {id:'ons_price_quotes',name:'UK consumer price quotes (ONS)',description:'The individual shop prices the UK Office for National Statistics collects every month for the CPI and RPI (about 90,000 quotes for about 400 items: bread, milk, beer, wine, petrol, haircuts, TVs, clothing, restaurant meals…), monthly since 2018: median, spread and sale share per item, regional prices and price changes between months.',tools:[
 rpTool('items','Items of one month with their median shop price, spread (10th-90th percentile), number of quotes and share on sale.',{month:monthP,query:opt(str('Words in the item description, e.g. "wine", "white sliced loaf".',60)),region:opt(str('Only quotes from this region, e.g. "London", "Scotland".',40)),sort:opt(oneOf(['price','quotes','name'],'Order (default price, highest first).')),count:opt(int('How many (default 100).',1,1000))},
  async(a,{http})=>{const ym=a.month||await latest(http);let r=await load(http,ym);if(a.region){const t=a.region.toLowerCase();r=r.filter(x=>x.region.toLowerCase()===t);}r=r.filter(x=>match(x.item,a.query));
   const s=[...stats(r).entries()];const o=a.sort||'price';s.sort((p,q)=>o==='name'?p[0].localeCompare(q[0]):o==='quotes'?q[1].quotes-p[1].quotes:q[1].median-p[1].median);
   return {source:'Office for National Statistics, consumer price quotes '+ym,month:ym,total:s.length,rows:s.slice(0,a.count||100).map(([k,v],i)=>({rank:i+1,item:k,itemId:v.id,medianPrice:v.median,p10Price:v.p10,p90Price:v.p90,minPrice:v.min,maxPrice:v.max,quotes:v.quotes,saleSharePct:v.saleShare}))};}),
 rpTool('changes','Items ranked by the change in median price between two months (default the latest against the same month a year before).',{month:monthP,against:opt(str('Earlier month YYYYMM (default 12 months before).',6,/^\d{6}$/)),query:opt(str('Words in the item description.',60)),order:opt(oneOf(['rise','fall'],'Biggest rises (default) or biggest falls first.')),minQuotes:opt(int('Only items with at least this many quotes in both months (default 30).',1,10000)),count:opt(int('How many (default 50).',1,1000))},
  async(a,{http})=>{const ym=a.month||await latest(http);const y=Number(ym.slice(0,4)),mo=ym.slice(4);const ag=a.against||String(y-1)+mo;
   const [now,then]=await Promise.all([load(http,ym),load(http,ag)]);const A1=stats(now.filter(x=>match(x.item,a.query))),B1=stats(then.filter(x=>match(x.item,a.query)));const mq=a.minQuotes||30;const out=[];
   for(const [k,v] of A1){const w=B1.get(k);if(!w||v.quotes<mq||w.quotes<mq)continue;out.push({item:k,medianNow:v.median,medianBefore:w.median,changePct:Math.round((v.median/w.median-1)*1000)/10,quotesNow:v.quotes,quotesBefore:w.quotes});}
   out.sort((p,q)=>a.order==='fall'?p.changePct-q.changePct:q.changePct-p.changePct);
   return {source:'Office for National Statistics, consumer price quotes '+ag+' and '+ym,month:ym,against:ag,total:out.length,rows:out.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 rpTool('regions','One item\'s median price by region (and multiple vs independent shops) in one month.',{item:str('Words in the item description (all must match), e.g. "pint lager".',60),month:monthP},
  async(a,{http})=>{const ym=a.month||await latest(http);const r=(await load(http,ym)).filter(x=>match(x.item,a.item));if(!r.length)return {source:'Office for National Statistics',month:ym,rows:[]};
   const items=[...new Set(r.map(x=>x.item))];const m=new Map<string,number[]>();for(const x of r){for(const k of [x.region,'Shop type: '+x.shopType]){const l=m.get(k)||[];l.push(x.price);m.set(k,l);}}
   const all=r.map(x=>x.price).sort((p,q)=>p-q);
   return {source:'Office for National Statistics, consumer price quotes '+ym,month:ym,items:items.slice(0,10),ukMedian:q(all,0.5),rows:[...m.entries()].map(([k,l])=>{const s=l.sort((p,q)=>p-q);return {area:k,medianPrice:q(s,0.5),p10Price:q(s,0.1),p90Price:q(s,0.9),quotes:s.length};}).sort((p,q)=>(q.medianPrice||0)-(p.medianPrice||0))};}),
 rpTool('months','The monthly files published (newest first).',{},
  async(a,{http})=>{const L=await links(http);return {source:'Office for National Statistics',rows:[...L.entries()].sort((p,q)=>q[0].localeCompare(p[0])).map(([k,u])=>({month:k,url:u}))};}),
]};
})();
