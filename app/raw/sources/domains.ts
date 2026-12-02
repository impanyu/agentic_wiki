import type {SourceSpec} from '../spec';
// Domain databases, studied 2026-12-02 (live calls). Implementation: app/raw/providers/domains.ts.
const cc0={licence:'CC0 / public domain',use:'Free reuse.'};

export const gleifSpec:SourceSpec={
 id:'gleif',name:'GLEIF (Legal Entity Identifiers)',publisher:'Global Legal Entity Identifier Foundation (data from accredited LEI issuers)',firstHand:true,homepage:'https://www.gleif.org',docs:'https://www.gleif.org/en/lei-data/gleif-api',
 terms:{licence:'CC0',use:'Free reuse, commercial included.'},access:{auth:'none',rateLimit:'60 requests a minute.'},
 updates:'Golden copy three times a day.',coverage:'2.9M+ legal entities in 230+ jurisdictions: companies, funds, banks, public bodies; parent relationships.',
 operations:{
  search:{means:'Entities by legal name (full text) and optionally country.',params:{name:{type:'string',means:'Legal name or part.',required:true,example:'Siemens'},country:{type:'string',means:'Legal address country (ISO2).',example:'DE'},count:{type:'integer',means:'How many (default 20, up to 200).'}},
   returns:{shape:'records',fields:[{name:'lei',means:'LEI (20 characters)',type:'id'},{name:'name',means:'Legal name',type:'string'},{name:'country',means:'Legal address country (ISO2)',type:'string'},{name:'jurisdiction',means:'Jurisdiction of incorporation',type:'string'},{name:'city',means:'Legal address city',type:'string'},{name:'hqCountry',means:'Headquarters country',type:'string'},{name:'legalForm',means:'ISO 20275 entity legal form code',type:'id'},{name:'category',means:'GENERAL, FUND, BRANCH, SOLE_PROPRIETOR…',type:'string'},{name:'status',means:'ACTIVE or INACTIVE',type:'string'},{name:'created',means:'Entity creation date',type:'date'},{name:'registeredAs',means:'Business register number',type:'id'},{name:'registrationStatus',means:'LEI status (ISSUED, LAPSED…)',type:'string'}]},
   examples:[{args:{name:'Toyota Motor',country:'JP'},finds:'Toyota Motor Corporation and its Japanese entities.'}],pitfalls:['Group companies share names: pick the parent with entity, not the first match.']},
  entity:{means:'One entity with its direct and ultimate parents.',params:{lei:{type:'string',means:'LEI.',required:true,example:'5299004MG7BJU2QS6Q75'}},
   returns:{shape:'record',fields:[{name:'name',means:'Legal name',type:'string'},{name:'directParent',means:'Direct accounting parent (or null)',type:'object'},{name:'ultimateParent',means:'Ultimate parent (or null)',type:'object'}]},
   examples:[{args:{lei:'5299004MG7BJU2QS6Q75'},finds:'Siemens Energy AG and its parents.'}]},
 },
 check:{operation:'search',args:{name:'Siemens',count:3},expect:{minRows:1,fields:['lei','name']}},
};
export const openfdaSpec:SourceSpec={
 id:'openfda',name:'openFDA',publisher:'US Food and Drug Administration',firstHand:true,homepage:'https://open.fda.gov',docs:'https://open.fda.gov/apis/',
 terms:cc0,access:{auth:'none',rateLimit:'Without a key: 240 a minute, 1,000 a day per IP.'},
 updates:'Weekly to quarterly per dataset.',coverage:'US: drug adverse event reports (FAERS, 20M+), labels, Drugs@FDA approvals, NDC, recalls; device events, recalls, 510(k); food recalls and events.',country:'US',
 operations:{
  search:{means:'Records of a dataset matching an openFDA query.',params:{endpoint:{type:'string',means:'Dataset.',values:['drug/event','drug/label','drug/enforcement','drug/ndc','drug/drugsfda','device/event','device/recall','device/510k','food/enforcement','food/event'],required:true},query:{type:'string',means:'openFDA search syntax.',example:'openfda.brand_name:"ozempic"'},count:{type:'integer',means:'How many (default 20, up to 100).'}},
   returns:{shape:'records',fields:[{name:'(record)',means:'The dataset\'s documented record (nested; see the field reference at open.fda.gov)',type:'object'}]},
   examples:[{args:{endpoint:'drug/drugsfda',query:'openfda.brand_name:"ozempic"'},finds:'Ozempic\'s application and submissions.'}]},
  count:{means:'Top values of a field with their record counts.',params:{endpoint:{type:'string',means:'Dataset.',values:['drug/event','drug/label','drug/enforcement','drug/ndc','drug/drugsfda','device/event','device/recall','device/510k','food/enforcement','food/event'],required:true},field:{type:'string',means:'Field (".exact" for whole values).',required:true,example:'patient.drug.medicinalproduct.exact'},query:{type:'string',means:'Search to count within.'},count:{type:'integer',means:'How many values (default 100, up to 1000).'}},
   returns:{shape:'records',fields:[{name:'value',means:'Field value',type:'string'},{name:'count',means:'Number of records',type:'number'}]},
   examples:[{args:{endpoint:'drug/event',field:'patient.drug.medicinalproduct.exact',count:20},finds:'The 20 drugs with the most adverse event reports.'}],pitfalls:['Report counts are not incidence: they follow sales and reporting habits.']},
 },
 check:{operation:'count',args:{endpoint:'drug/event',field:'patient.drug.medicinalproduct.exact',count:5},expect:{minRows:5,fields:['value','count']}},
};
export const clinicaltrialsSpec:SourceSpec={
 id:'clinicaltrials',name:'ClinicalTrials.gov',publisher:'US National Library of Medicine (records submitted by sponsors)',firstHand:true,homepage:'https://clinicaltrials.gov',docs:'https://clinicaltrials.gov/data-api/api',
 terms:{licence:'Public domain (US government work); records as submitted by sponsors',use:'Free reuse.'},access:{auth:'none',rateLimit:'About 50 requests a minute.'},
 updates:'Daily.',coverage:'500,000+ clinical studies in 220+ countries since 2000.',
 operations:{
  studies:{means:'Studies matching a condition, intervention, sponsor or words, with key facts.',params:{condition:{type:'string',means:'Condition.',example:'obesity'},intervention:{type:'string',means:'Drug or intervention.',example:'semaglutide'},sponsor:{type:'string',means:'Sponsor.',example:'Novo Nordisk'},query:{type:'string',means:'Other words.'},status:{type:'string',means:'Overall status(es), comma-separated.',example:'RECRUITING'},count:{type:'integer',means:'How many (default 100, up to 1000).'}},
   returns:{shape:'records',fields:[{name:'nct',means:'NCT id',type:'id'},{name:'title',means:'Brief title',type:'string'},{name:'status',means:'Overall status',type:'string'},{name:'start',means:'Start date',type:'date'},{name:'completion',means:'(Expected) completion date',type:'date'},{name:'sponsor',means:'Lead sponsor',type:'string'},{name:'sponsorClass',means:'INDUSTRY, NIH, OTHER…',type:'string'},{name:'phases',means:'Phases',type:'string'},{name:'type',means:'INTERVENTIONAL or OBSERVATIONAL',type:'string'},{name:'enrolment',means:'Enrolment (actual or anticipated)',type:'number',unit:'participants'},{name:'conditions',means:'Conditions',type:'string'},{name:'interventions',means:'Interventions',type:'string'},{name:'countries',means:'Countries of the sites',type:'string'}]},
   examples:[{args:{sponsor:'Novo Nordisk',status:'RECRUITING'},finds:'Novo Nordisk\'s recruiting trials.'}]},
 },
 check:{operation:'studies',args:{condition:'diabetes',count:3},expect:{minRows:3,fields:['nct','title']}},
};
export const pubchemSpec:SourceSpec={
 id:'pubchem',name:'PubChem',publisher:'US National Center for Biotechnology Information (NIH)',firstHand:true,homepage:'https://pubchem.ncbi.nlm.nih.gov',docs:'https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest',
 terms:{licence:'Public domain (NCBI); deposited data keep their depositors\' terms',use:'Free reuse.'},access:{auth:'none',rateLimit:'5 requests a second, 400 a minute.'},
 updates:'Continuous.',coverage:'119M compounds: identifiers and computed properties; the periodic table.',
 operations:{
  compounds:{means:'Computed properties of compounds by name, CID or InChIKey.',params:{by:{type:'string',means:'Identifier type.',values:['name','cid','inchikey'],required:true},ids:{type:'string',means:'Identifiers, comma-separated.',required:true,example:'caffeine'}},
   returns:{shape:'records',fields:[{name:'cid',means:'PubChem CID',type:'id'},{name:'formula',means:'Molecular formula',type:'string'},{name:'molecularWeight',means:'Molecular weight',type:'number',unit:'g/mol'},{name:'exactMass',means:'Monoisotopic mass',type:'number',unit:'Da'},{name:'iupacName',means:'IUPAC name',type:'string'},{name:'smiles',means:'SMILES',type:'string'},{name:'inchiKey',means:'InChIKey',type:'id'},{name:'xlogp',means:'Computed logP',type:'number'},{name:'tpsa',means:'Topological polar surface area',type:'number',unit:'Å²'},{name:'hBondDonors',means:'H-bond donors',type:'number'},{name:'hBondAcceptors',means:'H-bond acceptors',type:'number'},{name:'rotatableBonds',means:'Rotatable bonds',type:'number'},{name:'heavyAtoms',means:'Heavy atoms',type:'number'},{name:'complexity',means:'Complexity',type:'number'},{name:'charge',means:'Formal charge',type:'number'}]},
   examples:[{args:{by:'name',ids:'caffeine'},finds:'Caffeine: CID 2519, C8H10N4O2, 194.19 g/mol.'}],pitfalls:['A name can match several compounds (salts, isomers): check the CID.']},
  elements:{means:'The 118 chemical elements with their properties.',params:{},
   returns:{shape:'records',fields:[{name:'number',means:'Atomic number',type:'number'},{name:'symbol',means:'Symbol',type:'id'},{name:'name',means:'Name',type:'string'},{name:'atomicWeight',means:'Standard atomic weight',type:'number',unit:'u'},{name:'electronConfiguration',means:'Electron configuration',type:'string'},{name:'electronegativity',means:'Pauling electronegativity',type:'number'},{name:'atomicRadiusPm',means:'Atomic radius',type:'number',unit:'pm'},{name:'ionizationEnergyEv',means:'First ionization energy',type:'number',unit:'eV'},{name:'electronAffinityEv',means:'Electron affinity',type:'number',unit:'eV'},{name:'oxidationStates',means:'Oxidation states',type:'string'},{name:'state',means:'Standard state',type:'string'},{name:'meltingPointK',means:'Melting point',type:'number',unit:'K'},{name:'boilingPointK',means:'Boiling point',type:'number',unit:'K'},{name:'densityGcm3',means:'Density',type:'number',unit:'g/cm³'},{name:'block',means:'Group block (Alkali metal, Noble gas…)',type:'string'},{name:'discovered',means:'Year discovered (or Ancient)',type:'string'}]},
   examples:[{args:{},finds:'Hydrogen to oganesson with their properties.'}]},
 },
 check:{operation:'compounds',args:{by:'name',ids:'caffeine'},expect:{minRows:1,fields:['cid','molecularWeight']}},
};
export const nobelSpec:SourceSpec={
 id:'nobel',name:'Nobel Prize',publisher:'Nobel Prize Outreach AB',firstHand:true,homepage:'https://www.nobelprize.org',docs:'https://www.nobelprize.org/about/developer-zone-2/',
 terms:cc0,access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Each October.',coverage:'Every prize and laureate since 1901 (1,000+ laureates).',
 operations:{
  laureates:{means:'Laureates with each prize, by category and years.',params:{category:{type:'string',means:'Category.',values:['physics','chemistry','medicine','literature','peace','economics']},fromYear:{type:'integer',means:'From year.'},toYear:{type:'integer',means:'To year.'}},
   returns:{shape:'records',fields:[{name:'id',means:'Laureate id',type:'id'},{name:'name',means:'Known name',type:'string'},{name:'kind',means:'person or organization',type:'string'},{name:'gender',means:'Gender',type:'string'},{name:'born',means:'Birth (or founding) date',type:'date'},{name:'birthCountry',means:'Birth country (today\'s name)',type:'string'},{name:'year',means:'Award year',type:'number'},{name:'category',means:'Category',type:'string'},{name:'share',means:'Share of the prize (1, 1/2, 1/3, 1/4)',type:'string'},{name:'motivation',means:'Motivation',type:'string'},{name:'affiliation',means:'Affiliation at the award',type:'string'},{name:'wikidata',means:'Wikidata id',type:'id'}]},
   examples:[{args:{category:'physics',fromYear:2020},finds:'Physics laureates since 2020.'}]},
 },
 check:{operation:'laureates',args:{category:'physics',fromYear:2020,toYear:2022},expect:{minRows:5,fields:['name','year']}},
};
export const launchesSpec:SourceSpec={
 id:'launches',name:'Launch Library 2 (space launches)',publisher:'The Space Devs',firstHand:false,copyOf:'Launch providers\' and space agencies\' announcements, compiled by The Space Devs',homepage:'https://thespacedevs.com',docs:'https://ll.thespacedevs.com/docs/',
 terms:{licence:'Free use with attribution (The Space Devs terms)',use:'Reuse with attribution.'},access:{auth:'none',rateLimit:'15 calls an hour without a key: cache answers.'},
 updates:'Continuous.',coverage:'Every orbital launch attempt since 1957 (7,600+) and upcoming launches.',
 operations:{
  launches:{means:'Past or upcoming launches by provider, rocket or year.',params:{when:{type:'string',means:'Past or upcoming.',values:['previous','upcoming'],required:true},provider:{type:'string',means:'Launch provider.',example:'SpaceX'},rocket:{type:'string',means:'Rocket name (contains).',example:'Falcon 9'},year:{type:'integer',means:'Year.'},count:{type:'integer',means:'How many (default 100, up to 100).'}},
   returns:{shape:'records',fields:[{name:'id',means:'Launch id',type:'id'},{name:'name',means:'Rocket | mission',type:'string'},{name:'date',means:'Launch time (UTC)',type:'date'},{name:'status',means:'Success, Failure, Partial Failure, Go, TBD…',type:'string'},{name:'provider',means:'Launch service provider',type:'string'},{name:'rocket',means:'Rocket',type:'string'},{name:'mission',means:'Mission',type:'string'},{name:'orbit',means:'Target orbit',type:'string'},{name:'pad',means:'Pad',type:'string'},{name:'country',means:'Pad country (ISO3)',type:'string'}]},
   examples:[{args:{when:'previous',year:2025},finds:'The year\'s launches (page through with count).'}],pitfalls:['15 calls an hour: one call returns at most 100 launches.']},
 },
 check:{operation:'launches',args:{when:'previous',count:3},expect:{minRows:3,fields:['name','date']}},
};
export const celestrakSpec:SourceSpec={
 id:'celestrak',name:'CelesTrak satellite catalog (SATCAT)',publisher:'CelesTrak (T.S. Kelso), from the US Space Force catalog',firstHand:false,copyOf:'US Space Force (18th/19th Space Defense Squadron) space-track.org catalog',homepage:'https://celestrak.org/satcat/',docs:'https://celestrak.org/satcat/satcat-format.php',
 terms:{licence:'Free use with attribution',use:'Reuse with attribution to CelesTrak.'},access:{auth:'none',rateLimit:'The file is read once a day.'},
 updates:'Daily.',coverage:'~65,000 catalogued objects since 1957: payloads, rocket bodies, debris.',
 operations:{
  objects:{means:'Catalogued objects filtered by owner, type, status or name.',params:{owner:{type:'string',means:'Owner code.',example:'US'},type:{type:'string',means:'Object type.',values:['PAY','R/B','DEB','UNK']},active:{type:'boolean',means:'Only objects still in orbit.'},name:{type:'string',means:'Words in the name.',example:'STARLINK'},count:{type:'integer',means:'How many (default 1000, up to 20000).'}},
   returns:{shape:'records',fields:[{name:'name',means:'Object name',type:'string'},{name:'intlId',means:'International designator',type:'id'},{name:'norad',means:'NORAD catalog number',type:'id'},{name:'type',means:'PAY, R/B, DEB, UNK',type:'string'},{name:'status',means:'Operational status code (+ operational, - non-operational…)',type:'string'},{name:'owner',means:'Owner code',type:'string'},{name:'launched',means:'Launch date',type:'date'},{name:'site',means:'Launch site code',type:'string'},{name:'decayed',means:'Decay date',type:'date'},{name:'periodMin',means:'Orbital period',type:'number',unit:'min'},{name:'inclination',means:'Inclination',type:'number',unit:'degree'},{name:'apogeeKm',means:'Apogee',type:'number',unit:'km'},{name:'perigeeKm',means:'Perigee',type:'number',unit:'km'},{name:'orbitType',means:'ORB, LAN, IMP, DOC…',type:'string'}]},
   examples:[{args:{owner:'PRC',type:'PAY',active:true},finds:'Chinese payloads in orbit.'}]},
 },
 check:{operation:'objects',args:{type:'PAY',count:5},expect:{minRows:5,fields:['name','launched']}},
};
export const powerplantsSpec:SourceSpec={
 id:'powerplants',name:'Global Power Plant Database (WRI)',publisher:'World Resources Institute',firstHand:false,copyOf:'National power-plant registries and utility reports compiled by WRI',homepage:'https://datasets.wri.org/dataset/globalpowerplantdatabase',docs:'https://github.com/wri/global-power-plant-database',
 terms:{licence:'CC BY 4.0',use:'Free reuse with attribution.'},access:{auth:'none',rateLimit:'One file, read monthly.'},
 updates:'Final release 1.3.0 (2021): no longer updated.',coverage:'~35,000 plants in 167 countries (about 85% of world capacity in 2019).',
 operations:{
  plants:{means:'Power plants by country and fuel, largest first.',params:{country:{type:'string',means:'ISO3 code.',example:'CHN'},fuel:{type:'string',means:'Primary fuel.',example:'Hydro'},minMW:{type:'integer',means:'Minimum capacity.'},count:{type:'integer',means:'How many (default 500).'}},
   returns:{shape:'records',fields:[{name:'id',means:'GPPD id',type:'id'},{name:'name',means:'Plant',type:'string'},{name:'country',means:'ISO3',type:'string'},{name:'countryName',means:'Country',type:'string'},{name:'capacityMW',means:'Capacity',type:'number',unit:'MW'},{name:'fuel',means:'Primary fuel',type:'string'},{name:'otherFuel',means:'Secondary fuel',type:'string'},{name:'commissioned',means:'Commissioning year (capacity-weighted)',type:'number'},{name:'owner',means:'Owner',type:'string'},{name:'lat',means:'Latitude',type:'number'},{name:'lon',means:'Longitude',type:'number'},{name:'generationGWh2019',means:'Reported 2019 generation, else WRI\'s 2017 estimate',type:'number',unit:'GWh'},{name:'source',means:'Data source',type:'string'}]},
   examples:[{args:{fuel:'Nuclear',count:20},finds:'The 20 largest nuclear plants (as of 2021).'}],pitfalls:['Frozen in 2021: newer plants are missing; use it as a starting list and verify capacity with current sources.']},
 },
 check:{operation:'plants',args:{country:'CHN',fuel:'Hydro',count:3},expect:{minRows:3,fields:['name','capacityMW']}},
};
export const volcanoesSpec:SourceSpec={
 id:'volcanoes',name:'Smithsonian Global Volcanism Program',publisher:'Smithsonian Institution, Global Volcanism Program',firstHand:true,homepage:'https://volcano.si.edu',docs:'https://volcano.si.edu/database/webservices.cfm',
 terms:{licence:'Free use with citation (Global Volcanism Program, Volcanoes of the World)',use:'Reuse with citation.'},access:{auth:'none',rateLimit:'Not stated.'},
 updates:'Database versions a few times a year.',coverage:'~1,300 Holocene volcanoes worldwide.',
 operations:{
  volcanoes:{means:'Holocene volcanoes, optionally of one country, highest first.',params:{country:{type:'string',means:'Country as GVP writes it.',example:'Japan'},count:{type:'integer',means:'How many (default all).'}},
   returns:{shape:'records',fields:[{name:'number',means:'GVP volcano number',type:'id'},{name:'name',means:'Volcano',type:'string'},{name:'country',means:'Country',type:'string'},{name:'region',means:'Volcanic region',type:'string'},{name:'type',means:'Primary volcano type',type:'string'},{name:'elevationM',means:'Summit elevation',type:'number',unit:'m'},{name:'lastEruptionYear',means:'Last known eruption year (negative = BCE)',type:'number'},{name:'evidence',means:'Evidence category',type:'string'},{name:'tectonicSetting',means:'Tectonic setting',type:'string'},{name:'rock',means:'Major rock type',type:'string'},{name:'lat',means:'Latitude',type:'number'},{name:'lon',means:'Longitude',type:'number'}]},
   examples:[{args:{country:'Japan'},finds:'Japan\'s volcanoes, Fujisan (3,776 m) first.'}],pitfalls:['Volcanoes on borders are listed as "Chile-Argentina" and similar.']},
 },
 check:{operation:'volcanoes',args:{country:'Japan',count:3},expect:{minRows:3,fields:['name','elevationM']}},
};
