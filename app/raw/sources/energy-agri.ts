import type {SourceSpec} from '../spec';
// Electricity and agriculture, studied 2026-12-02 (live calls). Implementation: app/raw/providers/energy-agri.ts.

const SOURCES=['Total generation','Demand','Net imports','Clean','Fossil','Renewables','Wind and solar','Hydro, bioenergy and other renewables','Solar','Wind','Hydro','Nuclear','Coal','Gas','Bioenergy','Other fossil','Other renewables'];
const emberRow=[{name:'area',means:'Country or region',type:'string' as const},{name:'iso3',means:'ISO3 (countries)',type:'id' as const},{name:'type',means:'country or region',type:'string' as const},{name:'year',means:'Year',type:'number' as const},{name:'source',means:'Electricity source',type:'string' as const},{name:'generationTwh',means:'Generation',type:'number' as const,unit:'TWh'},{name:'sharePct',means:'Share of generation',type:'number' as const,unit:'%'},{name:'capacityGw',means:'Installed capacity',type:'number' as const,unit:'GW'},{name:'emissionsMt',means:'Emissions',type:'number' as const,unit:'MtCO2e'},{name:'intensityG',means:'Emissions intensity',type:'number' as const,unit:'gCO2e/kWh'},{name:'changePct',means:'Generation change on the year before',type:'number' as const,unit:'%'},{name:'continent',means:'Continent',type:'string' as const}];
export const emberSpec:SourceSpec={
 id:'ember',name:'Ember electricity data',publisher:'Ember (energy think tank)',firstHand:true,homepage:'https://ember-energy.org/data/yearly-electricity-data/',docs:'https://ember-energy.org/data/yearly-electricity-data/',
 terms:{licence:'CC BY 4.0',use:'Free reuse with attribution.',attribution:'Ember'},access:{auth:'none'},
 updates:'Yearly release, revised monthly as countries report.',coverage:'215 countries and regions, 2000 to last year (the latest year covers ~95 countries).',
 operations:{
  ranking:{means:'Countries (or regions) ranked by a metric of one source in a year.',params:{source:{type:'string',means:'Source.',values:SOURCES,required:true},metric:{type:'string',means:'Metric.',values:['generation','share','capacity','emissions','intensity','change'],required:true},year:{type:'integer',means:'Year.',required:true,example:'2024'},regions:{type:'boolean',means:'Regions instead of countries.'}},
   returns:{shape:'records',fields:emberRow},examples:[{args:{source:'Solar',metric:'share',year:2024},finds:'Countries by solar share.'}],pitfalls:['The latest year covers fewer countries (estimates come in through the year): use the year before for a full ranking.','Capacity is only given for some sources and countries.']},
  mix:{means:'One country\'s electricity by source over the years.',params:{area:{type:'string',means:'Country or region name as Ember writes it, or ISO3.',required:true,example:'DEU'},from:{type:'integer',means:'From year.'}},
   returns:{shape:'records',fields:emberRow},examples:[{args:{area:'DEU',from:2025},finds:'Germany 2025: wind 27%, solar 18%.'}]},
 },
 check:{operation:'mix',args:{area:'DEU',from:2024},expect:{minRows:10,fields:['source','generationTwh']}},
};
const psdRow=[{name:'country',means:'Country (or European Union)',type:'string' as const},{name:'countryCode',means:'USDA country code',type:'id' as const},{name:'commodity',means:'Commodity',type:'string' as const},{name:'attribute',means:'Attribute',type:'string' as const},{name:'marketYear',means:'Marketing year',type:'number' as const},{name:'value',means:'Value',type:'number' as const},{name:'unit',means:'Unit (1000 MT, 1000 HA, MT/HA, 1000 HEAD…)',type:'string' as const}];
export const usdaPsdSpec:SourceSpec={
 id:'usda_psd',name:'USDA PSD (Production, Supply and Distribution)',publisher:'USDA Foreign Agricultural Service',firstHand:true,homepage:'https://apps.fas.usda.gov/psdonline/',docs:'https://apps.fas.usda.gov/psdonline/app/index.html#/app/downloads',
 terms:{licence:'US government work (public domain)',use:'Free reuse.'},access:{auth:'none',notes:'One zipped CSV (~200 MB unpacked), read weekly and streamed.'},
 updates:'Monthly (with the WASDE report).',coverage:'~65 commodities (grains, oilseeds, cotton, sugar, coffee, meat, dairy, fruit…) for ~200 countries, marketing years 1960 to next year (forecasts).',
 operations:{
  ranking:{means:'Countries ranked by one attribute of a commodity in a marketing year.',params:{commodity:{type:'string',means:'Commodity as USDA writes it.',required:true,example:'Wheat'},attribute:{type:'string',means:'Attribute (Production, Exports, Imports, Domestic Consumption, Ending Stocks, Area Harvested, Yield…).',required:true,example:'Production'},year:{type:'integer',means:'Marketing year.',required:true,example:'2025'}},
   returns:{shape:'records',fields:psdRow},examples:[{args:{commodity:'Wheat',attribute:'Production',year:2025},finds:'EU 145 Mt, China 140 Mt.'}],pitfalls:['The European Union is one row (not its member states).','The current and next marketing years are estimates and forecasts revised monthly.','Names must match exactly: use commodities.']},
  series:{means:'One country\'s balance sheet of a commodity over the years.',params:{commodity:{type:'string',means:'Commodity.',required:true,example:'Oilseed, Soybean'},country:{type:'string',means:'Country as USDA writes it.',required:true,example:'Brazil'},from:{type:'integer',means:'From marketing year.'}},
   returns:{shape:'records',fields:psdRow},examples:[{args:{commodity:'Oilseed, Soybean',country:'Brazil',from:2020},finds:'Brazil\'s soybean area, production, exports, stocks.'}]},
  commodities:{means:'Every commodity with its attributes and years.',params:{},
   returns:{shape:'records',fields:[{name:'commodity',means:'Commodity',type:'string'},{name:'attributes',means:'Attributes',type:'string'},{name:'from',means:'First marketing year',type:'number'},{name:'to',means:'Last marketing year',type:'number'}]},
   examples:[{args:{},finds:'Almonds to Wheat.'}]},
 },
 check:{operation:'ranking',args:{commodity:'Wheat',attribute:'Production',year:2024},expect:{minRows:50,fields:['country','value']}},
};
const faoRow=[{name:'area',means:'Country or region',type:'string' as const},{name:'m49',means:'UN M49 code',type:'id' as const},{name:'item',means:'Item',type:'string' as const},{name:'element',means:'Element',type:'string' as const},{name:'year',means:'Year',type:'number' as const},{name:'value',means:'Value',type:'number' as const},{name:'unit',means:'Unit (t, ha, kg/ha, An…)',type:'string' as const},{name:'flag',means:'FAO flag (A official, E estimated, I imputed…)',type:'string' as const}];
export const faostatSpec:SourceSpec={
 id:'faostat',name:'FAOSTAT crops and livestock',publisher:'FAO (UN Food and Agriculture Organization)',firstHand:true,homepage:'https://www.fao.org/faostat/en/#data/QCL',docs:'https://www.fao.org/faostat/en/#data/QCL',
 terms:{licence:'CC BY 4.0',use:'Free reuse with attribution.',attribution:'FAO. FAOSTAT. Crops and livestock products.'},access:{auth:'none',notes:'The bulk zip (~34 MB; 545 MB CSV) is read monthly and streamed; the FAOSTAT query API needs an account.'},
 updates:'Yearly (December), with revisions.',coverage:'~280 crops and livestock products for ~245 countries and regions, 1961 to two years ago.',
 operations:{
  ranking:{means:'Countries ranked by an element of one item in a year.',params:{item:{type:'string',means:'Item as FAO writes it.',required:true,example:'Maize (corn)'},element:{type:'string',means:'Element (Production, Area harvested, Yield, Stocks, Producing Animals/Slaughtered, Milk Animals, Laying, Yield/Carcass Weight).',required:true,example:'Production'},year:{type:'integer',means:'Year.',required:true,example:'2023'},regions:{type:'boolean',means:'World, continents and groups instead of countries.'}},
   returns:{shape:'records',fields:faoRow},examples:[{args:{item:'Maize (corn)',element:'Production',year:2023},finds:'USA 390 Mt, China 289 Mt.'}],pitfalls:['China appears as "China, mainland", "China, Taiwan Province of", "China, Hong Kong SAR"; the "China" total is treated as a region.','Imputed values (flag I or E) are FAO estimates, not reported figures.','Names must match exactly: use items.']},
  series:{means:'One area\'s figures of an item over the years.',params:{item:{type:'string',means:'Item.',required:true,example:'Wheat'},area:{type:'string',means:'Area as FAO writes it.',required:true,example:'World'},element:{type:'string',means:'Only this element.'}},
   returns:{shape:'records',fields:faoRow},examples:[{args:{item:'Wheat',area:'World',element:'Production'},finds:'World wheat since 1961.'}]},
  items:{means:'Every item as written in the data, with its CPC code, elements and years.',params:{},
   returns:{shape:'records',fields:[{name:'item',means:'Item',type:'string'},{name:'cpc',means:'CPC code',type:'id'},{name:'elements',means:'Elements',type:'string'},{name:'from',means:'First year',type:'number'},{name:'to',means:'Last year',type:'number'}]},
   examples:[{args:{},finds:'~280 items.'}]},
 },
 check:{operation:'ranking',args:{item:'Wheat',element:'Production',year:2022},expect:{minRows:50,fields:['area','value']}},
};
export const epaGhgrpSpec:SourceSpec={
 id:'epa_ghgrp',name:'EPA Greenhouse Gas Reporting Program',publisher:'US Environmental Protection Agency',firstHand:true,homepage:'https://www.epa.gov/ghgreporting',docs:'https://www.epa.gov/enviro/envirofacts-data-service-api',
 terms:{licence:'US government work (public domain)',use:'Free reuse.'},access:{auth:'none',notes:'Envirofacts tables PUB_FACTS_SECTOR_GHG_EMISSION, PUB_DIM_FACILITY, PUB_DIM_SECTOR; a year is read whole and joined here.'},
 updates:'Yearly (each autumn for the year before last).',coverage:'~8,000 US facilities emitting 25,000+ t CO2e a year, and ~1,000 suppliers of fuels and industrial gases, 2010 onwards.',
 operations:{
  facilities:{means:'Facilities ranked by reported direct emissions in a year (or suppliers by the emissions of what they supply).',params:{year:{type:'integer',means:'Reporting year.',required:true,example:'2023'},suppliers:{type:'boolean',means:'Rank suppliers instead of direct emitters.'},state:{type:'string',means:'State.',example:'TX'},sector:{type:'string',means:'Sector name contains.',example:'Power Plants'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'facilityId',means:'GHGRP facility id',type:'id'},{name:'name',means:'Facility',type:'string'},{name:'state',means:'State',type:'string'},{name:'city',means:'City',type:'string'},{name:'sectors',means:'Sectors reported',type:'string'},{name:'co2eTonnes',means:'Emissions',type:'number',unit:'t CO2e'},{name:'parentCompany',means:'Parent companies with shares',type:'string'},{name:'naics',means:'NAICS code',type:'id'},{name:'lat',means:'Latitude',type:'number'},{name:'lon',means:'Longitude',type:'number'},{name:'year',means:'Year',type:'number'}]},
   examples:[{args:{year:2023},finds:'Coal plants James H Miller Jr (16.6 Mt) and Labadie lead.'}],pitfalls:['Supplier emissions are those of the products when burned elsewhere: never add them to direct emissions.','Small emitters (<25,000 t) and most farms are not covered.']},
 },
 check:{operation:'facilities',args:{year:2022,count:5},expect:{minRows:5,fields:['name','co2eTonnes']}},
};
export const noaaFisheriesSpec:SourceSpec={
 id:'noaa_fisheries',name:'NOAA Fisheries One Stop Shop (commercial landings)',publisher:'NOAA Fisheries (National Marine Fisheries Service), Office of Science and Technology',firstHand:true,homepage:'https://www.fisheries.noaa.gov/foss',docs:'https://www.fisheries.noaa.gov/national/sustainable-fisheries/commercial-fisheries-landings',
 terms:{licence:'US federal government data (public domain)',use:'Free to reuse.',attribution:'NOAA Fisheries, Fisheries One Stop Shop'},access:{auth:'none',notes:'Oracle REST (ORDS) endpoint with a JSON q filter; range operators like $gte are refused by the host firewall, so years are filtered locally.'},
 updates:'Yearly, about a year after the year.',coverage:'Commercial landings of ~1,000 species groups in every coastal state and the Great Lakes since 1950: pounds and dockside value; rows that would reveal a single business are confidential (blank).',
 operations:{
  species:{means:'Species ranked.',params:{year:{type:'integer',means:'Year.',required:true},state:{type:'string',means:'State (upper case).'},by:{type:'string',means:'Value or weight.',values:['dollars','pounds']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'species',means:'Species (NOAA name, e.g. LOBSTER, AMERICAN)',type:'string'},{name:'scientificName',means:'Scientific name',type:'string'},{name:'dollars',means:'Dockside value',type:'number',unit:'USD'},{name:'pounds',means:'Landed weight',type:'number',unit:'lb'},{name:'dollarsPerPound',means:'Value per pound',type:'number',unit:'USD/lb'},{name:'states',means:'States reporting',type:'number'}]},
   examples:[{args:{year:2023},finds:'American lobster ($635M) then walleye pollock.'}],pitfalls:['Confidential rows are left out, so state and species totals can be low.','Weights are round weight for fish, meat weight for some shellfish (per NOAA conventions).']},
  states:{means:'States ranked.',params:{year:{type:'integer',means:'Year.',required:true},species:{type:'string',means:'Species word.'},by:{type:'string',means:'Value or weight.'}},
   returns:{shape:'records',fields:[{name:'state',means:'State',type:'string'},{name:'region',means:'Region',type:'string'},{name:'dollars',means:'Value',type:'number',unit:'USD'},{name:'pounds',means:'Weight',type:'number',unit:'lb'},{name:'confidentialRows',means:'Confidential rows left out',type:'number'}]},examples:[{args:{year:2023},finds:'Alaska ($1.6B) then Maine.'}]},
  history:{means:'Yearly landings of a species group.',params:{species:{type:'string',means:'Species word.',required:true},from:{type:'integer',means:'From year.'}},
   returns:{shape:'series',fields:[{name:'year',means:'Year',type:'number'},{name:'dollars',means:'Value',type:'number',unit:'USD'},{name:'pounds',means:'Weight',type:'number',unit:'lb'}]},examples:[{args:{species:'LOBSTER',from:2020},finds:'The 2021 record (~$985M).'}]},
 },
 check:{operation:'species',args:{year:2023,count:20},expect:{minRows:20,fields:['species','dollars']}},
};
