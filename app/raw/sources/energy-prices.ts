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

export const energyChartsSpec:SourceSpec={
 id:'energy_charts',name:'Energy-Charts (European electricity prices and generation)',publisher:'Fraunhofer Institute for Solar Energy Systems ISE',firstHand:false,copyOf:'ENTSO-E Transparency Platform, Bundesnetzagentur SMARD and power exchanges',homepage:'https://www.energy-charts.info',docs:'https://api.energy-charts.info/',
 terms:{licence:'Per response: mostly CC BY 4.0; some zones\' prices private and internal use only',use:'Each response names its licence; the prices tool marks each zone.',attribution:'Energy-Charts (Fraunhofer ISE) and the data originators named in each response'},access:{auth:'none',notes:'api.energy-charts.info /price?bzn=&start=&end=, /public_power?country=&start=&end=, /ren_share_daily_avg?country=&year=. Answers 429 to bursts: host interval 2.5 s, past periods cached 30 days.'},
 updates:'Live (15-minute data, prices for the next day after the auction).',coverage:'Day-ahead prices for about 40 European bidding zones since 2015; net public electricity generation by source and load for European countries; daily renewable share of load.',
 operations:{
  prices:{means:'Bidding zones by average day-ahead price over a period.',params:{from:{type:'string',means:'Start date.'},to:{type:'string',means:'End date.'},zones:{type:'list',means:'Zones.'},order:{type:'string',means:'highest or lowest.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'zone',means:'Bidding zone',type:'id'},{name:'averagePrice',means:'Average price EUR/MWh',type:'number'},{name:'minPrice',means:'Lowest price',type:'number'},{name:'maxPrice',means:'Highest price',type:'number'},{name:'negativeSharePercent',means:'Share of intervals with negative prices',type:'number'},{name:'intervals',means:'Price intervals',type:'number'},{name:'licence',means:'Licence of this zone\'s prices',type:'string'}]},
   examples:[{args:{zones:['DE-LU','FR','PL','ES'],from:'2026-11-01',to:'2026-11-30'},finds:'Germany-Luxembourg and Poland about 237 EUR/MWh in November 2026.'}],pitfalls:['A simple average of intervals, not weighted by volume.','All zones take one request each, so a full ranking takes about two minutes the first time.']},
  price_history:{means:'Daily average price of one zone.',params:{zone:{type:'string',means:'Zone.',required:true},from:{type:'string',means:'Start.'},to:{type:'string',means:'End.'}},returns:{shape:'series',fields:[{name:'date',means:'Day (Central European time)',type:'date'},{name:'averagePrice',means:'Average EUR/MWh',type:'number'},{name:'minPrice',means:'Lowest',type:'number'},{name:'maxPrice',means:'Highest',type:'number'}]},
   examples:[{args:{zone:'DE-LU'},finds:'Daily German prices.'}],pitfalls:[]},
  generation_mix:{means:'Generation by source for a country and period.',params:{country:{type:'string',means:'Country code.',required:true},from:{type:'string',means:'Start.'},to:{type:'string',means:'End.'}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'source',means:'Source',type:'string'},{name:'gwh',means:'Energy GWh',type:'number'},{name:'sharePercent',means:'Share of generation',type:'number'}]},
   examples:[{args:{country:'fr',from:'2026-11-01',to:'2026-11-07'},finds:'Nuclear about two thirds of French generation.'}],pitfalls:['Public net generation only (excludes industrial self-generation).']},
  renewable_share:{means:'Daily renewable share of load for a year.',params:{country:{type:'string',means:'Country code.',required:true},year:{type:'integer',means:'Year.'}},returns:{shape:'series',fields:[{name:'date',means:'Day',type:'date'},{name:'renewableSharePercent',means:'Renewable generation as a share of load (can exceed 100 when exporting)',type:'number'}]},
   examples:[{args:{country:'de'},finds:'German daily renewable share this year.'}],pitfalls:[]},
 },
 check:{operation:'prices',args:{zones:['DE-LU','FR','ES']},expect:{minRows:3,fields:['zone','averagePrice']}},
};

export const pinkSheetSpec:SourceSpec={
 id:'pink_sheet',name:'World Bank commodity prices (Pink Sheet)',publisher:'World Bank (Prospects Group)',firstHand:false,copyOf:'Exchanges and trade publications named in the workbook (Bloomberg, Platts, LME and others), compiled by the World Bank',homepage:'https://www.worldbank.org/en/research/commodity-markets',docs:'https://www.worldbank.org/en/research/commodity-markets',
 terms:{licence:'CC BY 4.0',use:'Free to use with attribution.',attribution:'World Bank Commodity Price Data (The Pink Sheet)'},access:{auth:'none',notes:'CMO-Historical-Data-Monthly.xlsx; its thedocs.worldbank.org address changes every release and is read from the commodity-markets page; workbook read at most daily.'},
 updates:'Monthly (early in the month).',coverage:'About 70 monthly commodity price series in nominal US dollars since January 1960: energy (crude oil, coal, natural gas), beverages, oils and meals, grains, other food, raw materials, fertilizers, metals and precious metals.',
 operations:{
  latest:{means:'Every commodity\'s latest price and changes.',params:{order:{type:'string',means:'Order.',values:['yearChange','monthChange','name']}},returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'commodity',means:'Commodity',type:'string'},{name:'unit',means:'Unit',type:'string'},{name:'month',means:'Latest month',type:'string'},{name:'price',means:'Price',type:'number'},{name:'monthChangePercent',means:'Change over one month',type:'number'},{name:'yearChangePercent',means:'Change over twelve months',type:'number'},{name:'fiveYearChangePercent',means:'Change over five years',type:'number'}]},
   examples:[{args:{},finds:'European natural gas up about 170% on a year (November 2026).'}],pitfalls:['Nominal dollars, not adjusted for inflation.','A few series are indices (2010=100).']},
  history:{means:'Monthly or yearly prices of one commodity.',params:{commodity:{type:'string',means:'Commodity name.',required:true},from:{type:'integer',means:'From year.'},yearly:{type:'boolean',means:'Yearly averages.'}},returns:{shape:'series',fields:[{name:'month',means:'Month',type:'string'},{name:'year',means:'Year (yearly)',type:'number'},{name:'price',means:'Price',type:'number'},{name:'months',means:'Months averaged',type:'number'}]},
   examples:[{args:{commodity:'gold',from:2024,yearly:true},finds:'Gold averaged about $2,390 an ounce in 2024 and $3,440 in 2025.'}],pitfalls:['Series definitions changed over time (see the workbook description sheet).']},
 },
 check:{operation:'latest',args:{},expect:{minRows:50,fields:['commodity','price']}},
};

export const faoFoodPriceIndexSpec:SourceSpec={
 id:'fao_food_price_index',name:'FAO Food Price Index',publisher:'Food and Agriculture Organization of the United Nations',firstHand:true,homepage:'https://www.fao.org/worldfoodsituation/foodpricesindex/en/',docs:'https://www.fao.org/worldfoodsituation/foodpricesindex/en/',
 terms:{licence:'CC BY-NC-SA 3.0 IGO (FAO statistical data)',use:'Non-commercial reuse with attribution and share-alike unless FAO grants otherwise.',attribution:'FAO Food Price Index'},access:{auth:'none',notes:'www.fao.org/media/docs/worldfoodsituationlibraries/wfs-library/food_price_indices_data.csv (title lines, then Date,Food Price Index,Meat,Dairy,Cereals,Oils,Sugar).'},
 updates:'Monthly (first Friday of the month).',coverage:'Monthly since January 1990, 2014-2016=100: the FAO Food Price Index and the meat, dairy, cereals, vegetable oils and sugar price indices.',
 operations:{
  latest:{means:'Latest month of each index.',params:{},returns:{shape:'records',fields:[{name:'index',means:'Index',type:'string'},{name:'month',means:'Month',type:'string'},{name:'value',means:'Value (2014-2016=100)',type:'number'},{name:'monthChangePercent',means:'Change over one month',type:'number'},{name:'yearChangePercent',means:'Change over twelve months',type:'number'},{name:'recordHigh',means:'Highest value since 1990',type:'number'},{name:'recordMonth',means:'Month of the record',type:'string'}]},
   examples:[{args:{},finds:'Vegetable oils near 199, far above the other sub-indices (late 2026).'}],pitfalls:['Nominal index; FAO also publishes a real (deflated) version.','Recent months are revised.']},
  history:{means:'Monthly or yearly values.',params:{index:{type:'string',means:'Index name.'},from:{type:'integer',means:'From year.'},yearly:{type:'boolean',means:'Yearly averages.'}},returns:{shape:'series',fields:[{name:'month',means:'Month',type:'string'},{name:'year',means:'Year (yearly)',type:'number'},{name:'value',means:'Value',type:'number'},{name:'months',means:'Months averaged',type:'number'}]},
   examples:[{args:{yearly:true},finds:'Peak in 2022 after the invasion of Ukraine.'}],pitfalls:[]},
 },
 check:{operation:'latest',args:{},expect:{minRows:6,fields:['index','value']}},
};

export const freddiePmmsSpec:SourceSpec={
 id:'freddie_pmms',name:'Freddie Mac mortgage rates (PMMS)',publisher:'Freddie Mac (Federal Home Loan Mortgage Corporation)',firstHand:true,homepage:'https://www.freddiemac.com/pmms',docs:'https://www.freddiemac.com/pmms/about-pmms',
 terms:{licence:'Freddie Mac content; free to use with attribution',use:'Cite Freddie Mac Primary Mortgage Market Survey.',attribution:'Freddie Mac Primary Mortgage Market Survey'},access:{auth:'none',notes:'www.freddiemac.com/pmms/docs/PMMS_history.csv (weekly, about 100 KB).'},
 updates:'Weekly (Thursdays).',coverage:'Average US conventional conforming mortgage rates each week: 30-year fixed since April 1971, 15-year fixed since 1991, 5/1 ARM 2005 to 2022, with points.',
 operations:{
  latest:{means:'Latest rates with changes and records.',params:{},returns:{shape:'records',fields:[{name:'loan',means:'Loan type',type:'string'},{name:'date',means:'Week',type:'date'},{name:'ratePercent',means:'Average rate',type:'number'},{name:'weekChange',means:'Change on the week (points)',type:'number'},{name:'yearAgo',means:'Rate a year earlier',type:'number'},{name:'recordHigh',means:'Highest rate',type:'number'},{name:'recordHighDate',means:'Its week',type:'date'},{name:'recordLow',means:'Lowest rate',type:'number'},{name:'recordLowDate',means:'Its week',type:'date'}]},
   examples:[{args:{},finds:'30-year fixed 7.21% in the week of 3 December 2026; record 18.63% in 1981, low 2.65% in 2021.'}],pitfalls:['The 5/1 ARM series ended in 2022.']},
  history:{means:'Rates by week, month or year.',params:{loan:{type:'string',means:'Loan.',values:['30y','15y','5/1arm']},from:{type:'integer',means:'From year.'},period:{type:'string',means:'Period.',values:['week','month','year']}},returns:{shape:'series',fields:[{name:'date',means:'Week',type:'date'},{name:'month',means:'Month',type:'string'},{name:'year',means:'Year',type:'string'},{name:'ratePercent',means:'Rate',type:'number'},{name:'weeks',means:'Weeks averaged',type:'number'}]},
   examples:[{args:{period:'year',from:2015},finds:'Yearly 30-year averages since 2015.'}],pitfalls:[]},
 },
 check:{operation:'latest',args:{},expect:{minRows:2,fields:['loan','ratePercent']}},
};
