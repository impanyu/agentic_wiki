import type {SourceSpec} from '../spec';
// ENERGY STAR, studied 2026-12-01 (data.energystar.gov Socrata SODA API and catalog; live calls). Implementation: app/raw/providers/open-data.ts (energystar).
export const energystarSpec:SourceSpec={
 id:'energystar',name:'ENERGY STAR certified products',publisher:'US Environmental Protection Agency (ENERGY STAR program; values certified by accredited labs)',firstHand:true,
 homepage:'https://www.energystar.gov/productfinder',docs:'https://dev.socrata.com/docs/endpoints',
 terms:{licence:'US government work (public domain)',use:'Any use; do not imply EPA endorsement of a ranking.',attribution:'US EPA ENERGY STAR'},
 access:{auth:'none',rateLimit:'Throttled per address without an app token; pages of 1,000.',notes:'Each product category is its own dataset (id like rxdj-2c88); column names differ per category: read them from datasets.'},
 updates:'Daily as products are certified or delisted.',
 coverage:'~50 certified product categories (computers, displays, TVs, heat pumps, washers, dryers, dehumidifiers, refrigerators, lighting…).',
 operations:{
  datasets:{means:'The product categories with their dataset ids and columns.',params:{query:{type:'string',means:'Words in the name.',example:'dehumidifiers'}},
   returns:{shape:'records',fields:[{name:'id',means:'Dataset id',type:'id'},{name:'name',means:'Category name',type:'string'},{name:'columns',means:'Column labels (with units)',type:'list'}]},
   examples:[{args:{query:'televisions'},finds:'The certified TVs dataset id.'}]},
  products:{means:'Certified models of a category, filtered and ordered at the source: the most efficient dehumidifiers, every LG TV.',
   params:{dataset:{type:'string',means:'Dataset id.',required:true,example:'mgiu-hu4z'},where:{type:'string',means:'SoQL where.'},order:{type:'string',means:'SoQL order.'},select:{type:'string',means:'Columns.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',paging:'1,000 a page',fields:[{name:'brand_name',means:'Brand',type:'string'},{name:'model_number',means:'Model number',type:'id'},{name:'(measures)',means:'Category-specific measured values; the unit is in the column label (kWh/year, pints/day)',type:'object'}]},
   examples:[{args:{dataset:'mgiu-hu4z',order:'annual_energy_consumption_kwh_year ASC',count:50},finds:'Dehumidifiers using the least energy.'}],
   pitfalls:['Column API names are snake_case versions of the labels; units live only in the labels (datasets).','A model family may appear as several rows (model numbers per market).','Only certified products: absence is not inefficiency.']},
 },
 check:{operation:'datasets',args:{query:'computers'},expect:{minRows:1,fields:['id','name']}},
};
