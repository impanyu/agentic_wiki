import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/cloud.ts.

export const azurePricesSpec:SourceSpec={
 id:'azure_prices',name:'Azure retail prices',publisher:'Microsoft',firstHand:true,homepage:'https://azure.microsoft.com/pricing/',docs:'https://learn.microsoft.com/rest/api/cost-management/retail-prices/azure-retail-prices',
 terms:{licence:'Public price list published by Microsoft for programmatic use',use:'Prices are list prices; cite Microsoft Azure.',attribution:'Microsoft Azure Retail Prices API'},access:{auth:'none',notes:'prices.azure.com/api/retail/prices with OData $filter; about ten requests a minute; cached a day.'},
 updates:'Continuously as Microsoft changes prices.',coverage:'Pay-as-you-go retail list prices in US dollars for every Azure service, product, size and meter in every region, including virtual machines (on-demand, spot, low priority; Linux and Windows).',
 operations:{
  vm_prices:{means:'Virtual machine sizes in one region by price.',params:{region:{type:'string',means:'Region name.'},os:{type:'string',means:'Operating system.',values:['linux','windows']},kind:{type:'string',means:'Pricing kind.',values:['on-demand','spot','low priority']},query:{type:'string',means:'Size or series text.'},order:{type:'string',means:'Order.',values:['cheapest','priciest']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'vm',means:'Size name',type:'id'},{name:'meter',means:'Meter',type:'string'},{name:'series',means:'Series',type:'string'},{name:'os',means:'Operating system',type:'string'},{name:'kind',means:'Pricing kind',type:'string'},{name:'region',means:'Region',type:'id'},{name:'location',means:'Location',type:'string'},{name:'pricePerHourUsd',means:'Price per hour',type:'number'},{name:'pricePerMonthUsd',means:'Price for 730 hours',type:'number'},{name:'since',means:'Price effective since',type:'date'}]},
   examples:[{args:{count:3},finds:'Standard_B1ls at about $0.005 an hour in East US.'}],pitfalls:['List prices only: no reservations, savings plans or negotiated discounts.','The API has no vCPU or memory columns; sizes must be read from their names.']},
  vm_regions:{means:'One size across regions.',params:{vm:{type:'string',means:'Size name.',required:true},os:{type:'string',means:'Operating system.',values:['linux','windows']},kind:{type:'string',means:'Pricing kind.',values:['on-demand','spot','low priority']}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'region',means:'Region',type:'id'},{name:'location',means:'Location',type:'string'},{name:'pricePerHourUsd',means:'Price per hour',type:'number'}]},
   examples:[{args:{vm:'Standard_D2s_v5'},finds:'$0.096 an hour in the cheapest US regions.'}],pitfalls:[]},
  service_prices:{means:'Any service\'s meters and prices in a region.',params:{service:{type:'string',means:'Service name.',required:true},region:{type:'string',means:'Region or global.'},query:{type:'string',means:'Product, size or meter text.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'product',means:'Product',type:'string'},{name:'sku',means:'Sku',type:'string'},{name:'meter',means:'Meter',type:'string'},{name:'unit',means:'Unit',type:'string'},{name:'priceUsd',means:'Price per unit',type:'number'},{name:'tierMinimumUnits',means:'Tier starts at units',type:'number'},{name:'region',means:'Region',type:'id'},{name:'since',means:'Effective since',type:'date'}]},
   examples:[{args:{service:'Storage',query:'Hot LRS Data Stored'},finds:'Hot LRS blob storage about $0.021 per GB-month.'}],pitfalls:['Service names are case-sensitive and must match Azure\'s list.','Tiered meters appear once per tier.']},
 },
 check:{operation:'vm_regions',args:{vm:'Standard_D2s_v5'},expect:{minRows:20,fields:['region','pricePerHourUsd']}},
};
