import type {ClassPack} from '../platform/application';
// The class library: classes of the data layer that come ready with the platform, by what exists in the world — a
// country, an airport, a volcano — not by where the data happens to come from. Each is a class written in the
// platform's language and the feeds that fill it from the source library: one class may be fed by several sources,
// each filling the fields it knows, and one source may feed several classes.
//
//   install({packs: classLibrary()})          (install is the platform's, application.ts)
//
// Nothing is in a platform until an administrator brings a class in (class.install): its definition, the sources it
// needs, and its feeds, which the platform's own job then runs when they are due.
const W=(field:string,indicator:string,year?:string)=>({id:'country-'+field.replace(/_/g,'-'),source:'worldbank',operation:'indicator',params:{indicator},key:'iso3',create:false,map:{[field]:'value',...(year?{[year]:'year'}:{})},every:'30d',note:'World Bank indicator '+indicator+', the latest value of each country.'});
export const PACKS:ClassPack[]=[
 {id:'country',title:'Countries',means:'The countries of the world with their codes, region, people, land and economy.',needs:['countries','worldbank'],
  definition:`class country {
  @layer data
  @means "A country or territory, as the World Bank lists them. Its id is its ISO 3166-1 alpha-3 code."
  name: text, required, searchable "Its English name"
  iso2: text, indexed "ISO 3166-1 alpha-2 code"
  iso3: text, indexed "ISO 3166-1 alpha-3 code"
  region: text, indexed "World Bank region"
  flag: text "Address of a picture of its flag"
  population: number "People, latest estimate"
  area_km2: number "Surface area, square kilometres"
  gdp_usd: number "Gross domestic product, current US dollars"
  gdp_year: number "The year of gdp_usd"
  gdp_per_person_usd: number "Gross domestic product per person, current US dollars"
  gdp_growth_pct: number "Growth of gross domestic product in a year, per cent"
  inflation_pct: number "Consumer prices, change in a year, per cent"
  unemployment_pct: number "Unemployed, per cent of the labour force (ILO estimate)"
  life_expectancy: number "Life expectancy at birth, years"
  fertility: number "Births per woman"
  urban_pct: number "People living in towns and cities, per cent"
  internet_users_pct: number "People using the internet, per cent"
  electricity_access_pct: number "People with electricity, per cent"
  co2_tonnes_per_person: number "Carbon dioxide emitted per person, tonnes a year"
  forest_pct: number "Land under forest, per cent"
  military_spending_pct_gdp: number "Military spending, per cent of gross domestic product"
  health_spending_pct_gdp: number "Health spending, per cent of gross domestic product"
  education_spending_pct_gdp: number "Government spending on education, per cent of gross domestic product"
}`,
  feeds:[
   {id:'country-list',source:'countries',operation:'list',key:'iso3',map:{area_km2:'areaKm2'},every:'30d',note:'Makes the countries: names, codes, region, people, land, flag.'},
   W('gdp_usd','NY.GDP.MKTP.CD','gdp_year'),W('gdp_per_person_usd','NY.GDP.PCAP.CD'),W('gdp_growth_pct','NY.GDP.MKTP.KD.ZG'),W('inflation_pct','FP.CPI.TOTL.ZG'),W('unemployment_pct','SL.UEM.TOTL.ZS'),
   W('life_expectancy','SP.DYN.LE00.IN'),W('fertility','SP.DYN.TFRT.IN'),W('urban_pct','SP.URB.TOTL.IN.ZS'),W('internet_users_pct','IT.NET.USER.ZS'),W('electricity_access_pct','EG.ELC.ACCS.ZS'),
   W('co2_tonnes_per_person','EN.GHG.CO2.PC.CE.AR5'),W('forest_pct','AG.LND.FRST.ZS'),W('military_spending_pct_gdp','MS.MIL.XPND.GD.ZS'),W('health_spending_pct_gdp','SH.XPD.CHEX.GD.ZS'),W('education_spending_pct_gdp','SE.XPD.TOTL.GD.ZS')]},
 {id:'airport',title:'Airports',means:'Airports with airline service or of some size: where they are, their codes, their runways\' country.',needs:['ourairports'],with:['country'],
  definition:`class airport {
  @layer data
  @means "An airport. Its id is its OurAirports identifier (its ICAO code when it has one)."
  name: text, required, searchable "Its name"
  kind: text, indexed "large_airport, medium_airport, small_airport, heliport, seaplane_base or balloonport"
  country: ref country "The country it is in"
  region: text, indexed "ISO 3166-2 region"
  city: text, searchable "The city it serves"
  iata: text, indexed "IATA code"
  icao: text, indexed "ICAO code"
  lat: number "Latitude, degrees"
  lon: number "Longitude, degrees"
  elevation_ft: number "Field elevation, feet"
  scheduled_service: flag "Airlines fly here on a timetable"
  wikipedia: text "Its Wikipedia article"
}`,
  feeds:[{id:'airport-list',source:'ourairports',operation:'airports',params:{types:['large_airport','medium_airport'],count:6000},key:'ident',
   map:{kind:'type',city:'municipality',elevation_ft:'elevationFt',scheduled_service:'scheduledService'},refs:{country:{by:'iso2'}},every:'30d',note:'Large and medium airports of the world.'}]},
 {id:'city',title:'Cities',means:'Cities of 100,000 people and more.',needs:['geonames'],with:['country'],
  definition:`class city {
  @layer data
  @means "A city. Its id is its GeoNames id."
  name: text, required, searchable "Its name, in Latin letters"
  country: ref country "The country it is in"
  population: number "People (the census year varies)"
  kind: text, indexed "PPLC a capital, PPLA the seat of a first-order division, PPL a populated place …"
}`,
  feeds:[{id:'city-list',source:'geonames',operation:'cities',params:{minPopulation:100000,count:6000},key:'geonameid',map:{kind:'featureCode'},refs:{country:{by:'iso2'}},every:'90d',note:'Cities of 100,000 people and more.'}]},
 {id:'volcano',title:'Volcanoes',means:'Volcanoes active in the last ten thousand years.',needs:['volcanoes'],
  definition:`class volcano {
  @layer data
  @means "A volcano that erupted in the Holocene. Its id is its Global Volcanism Program number."
  name: text, required, searchable "Its name"
  country: text, indexed "The country, as the Global Volcanism Program writes it"
  region: text, indexed "Volcanic region"
  kind: text, indexed "Primary type: stratovolcano, shield, caldera …"
  elevation_m: number "Summit elevation, metres"
  last_eruption_year: number "Last known eruption (negative: before the common era)"
  evidence: text "How the last eruption is known"
  tectonic_setting: text "Tectonic setting"
  rock: text "Major rock type"
  lat: number "Latitude, degrees"
  lon: number "Longitude, degrees"
}`,
  feeds:[{id:'volcano-list',source:'volcanoes',operation:'volcanoes',key:'number',map:{kind:'type',elevation_m:'elevationM',last_eruption_year:'lastEruptionYear',tectonic_setting:'tectonicSetting'},every:'90d'}]},
 {id:'power_plant',title:'Power plants',means:'Power plants of the world of 100 megawatts and more.',needs:['powerplants'],with:['country'],
  definition:`class power_plant {
  @layer data
  @means "A power plant. Its id is its Global Power Plant Database id."
  name: text, required, searchable "Its name"
  country: ref country "The country it is in"
  capacity_mw: number "Electrical capacity, megawatts"
  fuel: text, indexed "Primary fuel"
  other_fuel: text "Secondary fuel"
  commissioned: number "The year it started (weighted by capacity)"
  owner: text, searchable "Who owns it"
  generation_gwh: number "Generation in a year, gigawatt hours (reported 2019, else an estimate for 2017)"
  lat: number "Latitude, degrees"
  lon: number "Longitude, degrees"
}`,
  feeds:[{id:'power-plant-list',source:'powerplants',operation:'plants',params:{minMW:100,count:12000},key:'id',map:{capacity_mw:'capacityMW',other_fuel:'otherFuel',generation_gwh:'generationGWh2019'},refs:{country:{by:'iso3'}},every:'180d'}]},
 {id:'heritage_site',title:'World Heritage sites',means:'The properties on UNESCO\'s World Heritage List.',needs:['unesco'],
  definition:`class heritage_site {
  @layer data
  @means "A property on the World Heritage List. Its id is UNESCO's number for it."
  name: text, required, searchable "Its English name"
  category: text, indexed "Cultural, Natural or Mixed"
  inscribed: number "The year it was inscribed"
  area_hectares: number "Area of the property, hectares"
  in_danger: flag "On the List of World Heritage in Danger now"
  countries: list "The states it lies in"
  lat: number "Latitude, degrees"
  lon: number "Longitude, degrees"
}`,
  feeds:[{id:'heritage-site-list',source:'unesco',operation:'heritage_sites',params:{count:1300},key:'id',map:{area_hectares:'areaHectares',in_danger:'inDanger'},every:'90d'}]},
 {id:'exoplanet',title:'Exoplanets',means:'Confirmed planets around other stars.',needs:['exoplanets'],
  definition:`class exoplanet {
  @layer data
  @means "A confirmed planet outside the solar system. Its id is its name."
  mass_earths: number "Mass (or least mass), Earth masses"
  radius_earths: number "Radius, Earth radii"
  period_days: number "Time of one orbit, days"
  distance_parsec: number "Distance from the Sun, parsecs"
  discovered: number, indexed "The year it was discovered"
}`,
  feeds:[{id:'exoplanet-list',source:'exoplanets',operation:'planets',params:{order:'disc_year',desc:'yes',count:8000},key:'pl_name',map:{mass_earths:'pl_bmasse',radius_earths:'pl_rade',period_days:'pl_orbper',distance_parsec:'sy_dist',discovered:'disc_year'},every:'30d'}]},
];
export function classLibrary():Record<string,ClassPack>{return Object.fromEntries(PACKS.map(p=>[p.id,p]));}
