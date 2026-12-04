import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): Azure Retail Prices API prices.azure.com/api/retail/prices (Microsoft, documented,
// no key). OData $filter on serviceName, armRegionName, armSkuName, priceType, contains(); 1,000 items per page with
// NextPageLink; contains(...) eq false narrows by operating system and spot meters. About ten requests a minute are
// allowed (x-ms-ratelimit-remaining-retailprices-requests), so requests are spaced six seconds apart. Spot and Low Priority meters are told apart by meterName; Windows by productName.

const clTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const azurePrices:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://prices.azure.com/api/retail/prices';
const q=(s:string)=>"'"+s.replace(/'/g,"''")+"'";
const fetchAll=async(http:any,filter:string,maxPages=15)=>{const out:any[]=[];let u:string|null=B+'?$filter='+encodeURIComponent(filter);for(let p=0;u&&p<maxPages;p++){const r:any=await http.json(u,{cacheMs:24*3600_000,timeoutMs:90_000});out.push(...(r.Items||[]));u=r.NextPageLink||null;}return out;};
const kindOf=(x:any)=>/ Spot$/.test(x.meterName)?'spot':/ Low Priority$/.test(x.meterName)?'low priority':'on-demand';
const osOf=(x:any)=>/Windows/.test(x.productName)?'windows':'linux';
const narrow=(os:string,kind:string)=>" and contains(productName,'Windows') eq "+(os==='windows')+" and contains(meterName,'Spot') eq "+(kind==='spot')+" and contains(meterName,'Low Priority') eq "+(kind==='low priority');
const vm=(x:any)=>({vm:x.armSkuName,meter:x.meterName,series:String(x.productName).replace(/^Virtual Machines /,'').replace(/ Windows$/,''),os:osOf(x),kind:kindOf(x),region:x.armRegionName,location:x.location,pricePerHourUsd:x.retailPrice,pricePerMonthUsd:Math.round(x.retailPrice*730*100)/100,since:String(x.effectiveStartDate||'').slice(0,10)});
return {id:'azure_prices',name:'Azure retail prices',description:'Microsoft Azure\'s public retail price list (pay-as-you-go list prices in US dollars) for every service, meter and region, with virtual machine prices by size, operating system and on-demand or spot pricing.',tools:[
 clTool('vm_prices','Virtual machine sizes in one region, cheapest first (or most expensive), by operating system and pricing kind.',{region:opt(str('Azure region name (default eastus; e.g. westeurope, japaneast, centralindia).',40)),os:opt(oneOf(['linux','windows'],'Operating system (default linux).')),kind:opt(oneOf(['on-demand','spot','low priority'],'Pricing (default on-demand).')),query:opt(str('Text in the size or series (e.g. D2s, NC, E-series v5, GPU size names).',40)),order:opt(oneOf(['cheapest','priciest'],'Order (default cheapest).')),count:opt(int('How many (default 50, up to 2000).',1,2000))},
  async(a,{http})=>{const reg=(a.region||'eastus').toLowerCase();const items=await fetchAll(http,"serviceName eq 'Virtual Machines' and priceType eq 'Consumption' and armRegionName eq "+q(reg)+narrow(a.os||'linux',a.kind||'on-demand'),6);if(!items.length)throw Error('No Azure VM prices for region '+reg+'.');
   let r=items.filter(x=>x.retailPrice>0&&x.unitOfMeasure==='1 Hour'&&osOf(x)===(a.os||'linux')&&kindOf(x)===(a.kind||'on-demand'));if(a.query){const t=a.query.toLowerCase().replace(/[\s_-]/g,'');r=r.filter(x=>(x.armSkuName+x.productName+x.meterName).toLowerCase().replace(/[\s_-]/g,'').includes(t));}
   r.sort((x,z)=>(a.order==='priciest'?-1:1)*(x.retailPrice-z.retailPrice));return {source:'Azure Retail Prices API, '+reg,rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,...vm(x)}))};}),
 clTool('vm_regions','One virtual machine size\'s price in every region, cheapest first.',{vm:str('Size name (e.g. Standard_D2s_v5, Standard_NC24ads_A100_v4).',60),os:opt(oneOf(['linux','windows'],'Operating system (default linux).')),kind:opt(oneOf(['on-demand','spot','low priority'],'Pricing (default on-demand).'))},
  async(a,{http})=>{const sku=a.vm.startsWith('Standard_')||a.vm.startsWith('Basic_')?a.vm:'Standard_'+a.vm;const items=await fetchAll(http,"serviceName eq 'Virtual Machines' and priceType eq 'Consumption' and armSkuName eq "+q(sku)+narrow(a.os||'linux',a.kind||'on-demand'),2);if(!items.length)throw Error('No Azure prices for '+sku+'.');
   const r=items.filter(x=>x.retailPrice>0&&x.unitOfMeasure==='1 Hour'&&osOf(x)===(a.os||'linux')&&kindOf(x)===(a.kind||'on-demand')).sort((x,z)=>x.retailPrice-z.retailPrice);
   return {source:'Azure Retail Prices API, '+sku,rows:r.map((x,i)=>({rank:i+1,...vm(x)}))};}),
 clTool('service_prices','List prices of any Azure service in a region, optionally matching text in the product, size or meter.',{service:str('Service name as Azure lists it (e.g. Storage, Azure Cosmos DB, SQL Database, Bandwidth, Azure OpenAI, Azure Kubernetes Service, Functions).',60),region:opt(str('Region (default eastus; "global" for global meters).',40)),query:opt(str('Text in product, size or meter name.',60)),count:opt(int('How many (default 100, up to 3000).',1,3000))},
  async(a,{http})=>{const reg=(a.region||'eastus').toLowerCase();const items=await fetchAll(http,"serviceName eq "+q(a.service)+" and priceType eq 'Consumption' and armRegionName eq "+q(reg==='global'?'':reg),5);
   let r=items;if(a.query){const t=a.query.toLowerCase();r=r.filter(x=>(x.productName+' '+x.skuName+' '+x.meterName).toLowerCase().includes(t));}
   if(!r.length)throw Error('No Azure prices for '+a.service+' in '+reg+(a.query?' matching '+a.query:'')+'. Service names are case-sensitive, e.g. "Storage", "Azure Cosmos DB".');
   return {source:'Azure Retail Prices API, '+a.service+', '+reg,rows:r.slice(0,a.count||100).map(x=>({product:x.productName,sku:x.skuName,meter:x.meterName,unit:x.unitOfMeasure,priceUsd:x.retailPrice,tierMinimumUnits:x.tierMinimumUnits,region:x.armRegionName||'global',since:String(x.effectiveStartDate||'').slice(0,10)}))};}),
]};
})();
