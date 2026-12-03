import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live calls). Implementation: app/raw/providers/energy-prices.ts.

export const euOilBulletinSpec:SourceSpec={
 id:'eu_oil_bulletin',name:'EU Weekly Oil Bulletin (fuel prices by country)',publisher:'European Commission, DG Energy',firstHand:true,homepage:'https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en',docs:'https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en',
 terms:{licence:'European Commission reuse policy (CC BY 4.0)',use:'Reuse authorised with acknowledgement of the source.',attribution:'European Commission, Weekly Oil Bulletin'},access:{auth:'none',notes:'Price history workbook energy.ec.europa.eu/document/download/906e60ca-8b6a-44e7-8589-652854d2fd3f_en (about 4.5 MB, updated weekly), sheets "Prices with taxes" and "Prices wo taxes"; read at most daily.'},
 updates:'Weekly (Monday prices, published mid-week).',coverage:'Consumer prices of Euro-super 95 petrol, automotive diesel, heating gas oil and LPG in the 27 EU countries every week since 2005, with and without duties and taxes, plus EU and euro-area weighted averages; prices in euros per 1,000 litres converted here to euros per litre.',
 operations:{
  prices:{means:'Countries ranked by fuel price in one week.',params:{fuel:{type:'string',means:'Fuel.',values:['petrol','diesel','heating_oil','lpg']},date:{type:'string',means:'Week on or before YYYY-MM-DD.'},order:{type:'string',means:'Order.',values:['highest','lowest']}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank (averages unranked)',type:'number'},{name:'country',means:'Country',type:'string'},{name:'code',means:'Country code (EL is Greece)',type:'id'},{name:'pricePerLitre',means:'Price with taxes, euros per litre',type:'number'},{name:'priceBeforeTaxes',means:'Price without duties and taxes',type:'number'},{name:'taxSharePercent',means:'Share of duties and taxes in the price',type:'number'}]},
   examples:[{args:{},finds:'Denmark and the Netherlands have the dearest petrol (about 2.1 to 2.3 euros a litre at the end of November 2026).'}],pitfalls:['Non-euro prices are converted at the bulletin\'s weekly exchange rate.','Prices are national averages reported by each country.']},
  history:{means:'Weekly or monthly prices for one country or the EU average.',params:{country:{type:'string',means:'Country code or name.'},fuel:{type:'string',means:'Fuel.',values:['petrol','diesel','heating_oil','lpg']},since:{type:'string',means:'From YYYY-MM-DD.'},monthly:{type:'boolean',means:'Monthly averages.'}},
   returns:{shape:'series',fields:[{name:'date',means:'Week',type:'date'},{name:'month',means:'Month (monthly)',type:'string'},{name:'pricePerLitre',means:'Price with taxes',type:'number'},{name:'priceBeforeTaxes',means:'Price without taxes',type:'number'}]},
   examples:[{args:{country:'Germany',monthly:true,since:'2026-01-01'},finds:'German petrol about 1.79 euros a litre in January 2026.'}],pitfalls:['Some countries miss some weeks.']},
 },
 check:{operation:'prices',args:{},expect:{minRows:25,fields:['country','pricePerLitre']}},
};
