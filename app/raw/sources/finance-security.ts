import type {SourceSpec} from '../spec';
// Crypto finance and software security, studied 2026-12-02 (live calls). Implementation: app/raw/providers/finance-security.ts.

export const defillamaSpec:SourceSpec={
 id:'defillama',name:'DefiLlama',publisher:'DefiLlama (open-source DeFi dashboard)',firstHand:true,homepage:'https://defillama.com',docs:'https://api-docs.defillama.com',
 terms:{licence:'Open API, free use with attribution',use:'Facts with attribution.',attribution:'DefiLlama'},access:{auth:'none',rateLimit:'Not stated; ~2 requests per second is safe.'},
 updates:'TVL hourly; fees and volumes daily.',coverage:'9,000+ DeFi protocols and centralised exchanges\' proof-of-reserves on 400+ chains; 2,000+ protocols\' fees and revenue; 475 stablecoins.',
 operations:{
  protocols:{means:'Protocols ranked by total value locked, optionally of a category or on a chain (then the TVL on that chain).',params:{category:{type:'string',means:'Category (Lending, Dexs, Liquid Staking, CEX, Bridge, Yield, RWA…).',example:'Lending'},chain:{type:'string',means:'Chain name.',example:'Solana'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'name',means:'Protocol',type:'string'},{name:'slug',means:'DefiLlama id',type:'id'},{name:'category',means:'Category',type:'string'},{name:'tvlUsd',means:'Total value locked (on the chain when given)',type:'number',unit:'USD'},{name:'change1dPct',means:'TVL change over 1 day',type:'number',unit:'%'},{name:'change7dPct',means:'TVL change over 7 days',type:'number',unit:'%'},{name:'chains',means:'Number of chains',type:'number'},{name:'symbol',means:'Token',type:'string'},{name:'listed',means:'Listed on DefiLlama',type:'date'},{name:'url',means:'Website',type:'url'},{name:'twitter',means:'X handle',type:'string'}]},
   examples:[{args:{category:'Lending'},finds:'Aave V3 first ($14.7B).'}],pitfalls:['Category CEX holds exchanges\' proof-of-reserves wallets, not DeFi: leave it out for DeFi rankings.','TVL double-counts liquid-staking tokens deposited in lending protocols.']},
  chains:{means:'Every chain by TVL.',params:{},
   returns:{shape:'records',fields:[{name:'chain',means:'Chain',type:'string'},{name:'tvlUsd',means:'TVL',type:'number',unit:'USD'},{name:'token',means:'Native token',type:'string'},{name:'chainId',means:'EVM chain id',type:'id'},{name:'coingecko',means:'CoinGecko id',type:'id'}]},
   examples:[{args:{},finds:'Ethereum first, then Solana.'}]},
  revenue:{means:'Protocols ranked by fees, revenue or DEX volume over a period.',params:{of:{type:'string',means:'What.',values:['fees','revenue','dexs'],required:true},period:{type:'string',means:'Period.',values:['24h','7d','30d','1y']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'name',means:'Protocol',type:'string'},{name:'slug',means:'DefiLlama id',type:'id'},{name:'category',means:'Category',type:'string'},{name:'valueUsd',means:'Fees, revenue or volume in the period',type:'number',unit:'USD'},{name:'period',means:'Period',type:'string'},{name:'chains',means:'Chains',type:'string'}]},
   examples:[{args:{of:'revenue'},finds:'Tether and Circle lead 30-day revenue.'}],pitfalls:['Fees are what users pay; revenue is what the protocol keeps.']},
  stablecoins:{means:'Stablecoins by circulating supply.',params:{},
   returns:{shape:'records',fields:[{name:'name',means:'Stablecoin',type:'string'},{name:'symbol',means:'Symbol',type:'string'},{name:'peg',means:'Peg (peggedUSD, peggedEUR…)',type:'string'},{name:'mechanism',means:'fiat-backed, crypto-backed, algorithmic',type:'string'},{name:'circulating',means:'Circulating supply in peg units',type:'number'},{name:'circulatingMonthAgo',means:'A month ago',type:'number'},{name:'chains',means:'Chains',type:'number'},{name:'price',means:'Price',type:'number',unit:'USD'}]},
   examples:[{args:{},finds:'USDT ~$173B, USDC ~$69B.'}]},
 },
 check:{operation:'chains',args:{},expect:{minRows:50,fields:['chain','tvlUsd']}},
};
export const nvdSpec:SourceSpec={
 id:'nvd',name:'NVD (National Vulnerability Database)',publisher:'NIST (US National Institute of Standards and Technology)',firstHand:true,homepage:'https://nvd.nist.gov',docs:'https://nvd.nist.gov/developers/vulnerabilities',
 terms:{licence:'US government work (public domain)',use:'Free reuse.',attribution:'This product uses the NVD API but is not endorsed or certified by the NVD.'},access:{auth:'none',rateLimit:'5 requests per 30 seconds without a key.'},
 updates:'Continuously.',coverage:'Every published CVE since 1999 (300,000+).',
 operations:{
  cves:{means:'CVEs by keyword, CVSS v3 severity, publication window or id.',params:{keyword:{type:'string',means:'Words in the description.',example:'openssl'},cve:{type:'string',means:'CVE id.',example:'CVE-2021-44228'},severity:{type:'string',means:'Severity.',values:['LOW','MEDIUM','HIGH','CRITICAL']},from:{type:'string',means:'Published from (YYYY-MM-DD).'},to:{type:'string',means:'Published until (window ≤120 days).'},count:{type:'integer',means:'How many (up to 2000).'}},
   returns:{shape:'records',fields:[{name:'cve',means:'CVE id',type:'id'},{name:'published',means:'Published',type:'date'},{name:'status',means:'NVD analysis status',type:'string'},{name:'severity',means:'CVSS severity',type:'string'},{name:'score',means:'CVSS base score (0–10)',type:'number'},{name:'cwe',means:'Weakness ids',type:'string'},{name:'description',means:'Description (first 500 characters)',type:'string'},{name:'knownExploited',means:'In CISA\'s exploited catalogue',type:'string'}]},
   examples:[{args:{cve:'CVE-2021-44228'},finds:'Log4Shell, score 10.'}],pitfalls:['Results come oldest first; use a date window for recent ones.','Many recent CVEs are "Deferred" or awaiting analysis: no NVD score yet (the score shown may be the reporter\'s).','A window longer than 120 days is refused; to is capped at from+119 days.']},
 },
 check:{operation:'cves',args:{cve:'CVE-2021-44228'},expect:{minRows:1,fields:['cve','score']}},
};
export const cisaKevSpec:SourceSpec={
 id:'cisa_kev',name:'CISA Known Exploited Vulnerabilities',publisher:'CISA (US Cybersecurity and Infrastructure Security Agency)',firstHand:true,homepage:'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',docs:'https://www.cisa.gov/known-exploited-vulnerabilities',
 terms:{licence:'US government work (public domain)',use:'Free reuse.'},access:{auth:'none'},
 updates:'Several times a week.',coverage:'Every vulnerability CISA has evidence of being exploited in the wild (~1,500 since 2021).',
 operations:{
  vulnerabilities:{means:'Entries newest first, optionally of a vendor or added since a date.',params:{vendor:{type:'string',means:'Vendor contains.',example:'Microsoft'},since:{type:'string',means:'Added since YYYY-MM-DD.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'cve',means:'CVE id',type:'id'},{name:'vendor',means:'Vendor',type:'string'},{name:'product',means:'Product',type:'string'},{name:'name',means:'Vulnerability name',type:'string'},{name:'added',means:'Added to the catalogue',type:'date'},{name:'due',means:'Federal remediation due date',type:'date'},{name:'ransomware',means:'Known use in ransomware campaigns',type:'string'},{name:'cwes',means:'Weakness ids',type:'string'}]},
   examples:[{args:{vendor:'Apple'},finds:'Apple\'s exploited vulnerabilities, newest first.'}]},
  vendors:{means:'Vendors or products ranked by exploited vulnerabilities.',params:{by:{type:'string',means:'Count by.',values:['vendor','product']}},
   returns:{shape:'records',fields:[{name:'vendor',means:'Vendor (or product when by=product)',type:'string'},{name:'exploited',means:'Exploited vulnerabilities',type:'number'},{name:'usedByRansomware',means:'Of them used by ransomware',type:'number'},{name:'lastAdded',means:'Latest addition',type:'date'}]},
   examples:[{args:{},finds:'Microsoft ~390, then Cisco, Apple.'}],pitfalls:['Counts reflect what is deployed widely and watched by CISA, not how insecure a vendor is.']},
 },
 check:{operation:'vendors',args:{},expect:{minRows:50,fields:['vendor','exploited']}},
};
export const sipriSpec:SourceSpec={
 id:'sipri',name:'SIPRI Military Expenditure Database',publisher:'Stockholm International Peace Research Institute',firstHand:true,homepage:'https://www.sipri.org/databases/milex',docs:'https://www.sipri.org/databases/milex/sources-and-methods',
 terms:{licence:'Free to use with citation (SIPRI terms); commercial redistribution needs SIPRI\'s permission',use:'Facts with citation; do not resell the dataset.',attribution:'SIPRI Military Expenditure Database'},
 access:{auth:'none',notes:'One Excel workbook per yearly release (name changes; the link is read from the database page), read monthly.'},
 updates:'Yearly (April), with the previous year added.',coverage:'170+ countries since 1949 (per capita and share of government spending since 1988).',
 operations:{
  ranking:{means:'Every country\'s military spending for a year, highest first.',params:{measure:{type:'string',means:'Measure.',values:['constant_usd','current_usd','share_gdp','per_capita','share_govt'],required:true},year:{type:'integer',means:'Year.',required:true}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'country',means:'Country as SIPRI names it',type:'string'},{name:'year',means:'Year',type:'number'},{name:'value',means:'Value in the unit',type:'number'},{name:'unit',means:'Unit (USD millions at constant or current prices, % of GDP, % of government spending, USD per person)',type:'string'}]},
   examples:[{args:{measure:'constant_usd',year:2025},finds:'United States ($929 bn), China ($335 bn)…'}],
   pitfalls:['China, Russia, Saudi Arabia and others are SIPRI estimates, not official budgets.','Use constant_usd for trends and current_usd for one year\'s comparison; the base year of constant prices moves with each release.','Countries with missing data are absent, not zero.']},
  series:{means:'A country\'s spending over the years.',params:{measure:{type:'string',means:'Measure.',required:true},country:{type:'string',means:'Country as SIPRI names it.',required:true,example:'United States of America'},from:{type:'integer',means:'From year.'}},
   returns:{shape:'records',fields:[{name:'year',means:'Year',type:'number'},{name:'value',means:'Value',type:'number'}]},examples:[{args:{measure:'current_usd',country:'China',from:2020},finds:'China\'s spending since 2020.'}]},
 },
 check:{operation:'ranking',args:{measure:'share_gdp',year:2024},expect:{minRows:50,fields:['country','value']}},
};
export const bankOfCanadaSpec:SourceSpec={
 id:'bank_of_canada',name:'Bank of Canada Valet',publisher:'Bank of Canada',firstHand:true,homepage:'https://www.bankofcanada.ca/rates/',docs:'https://www.bankofcanada.ca/valet/docs',
 terms:{licence:'Bank of Canada terms of use (free reuse with attribution)',use:'Reuse with attribution.',attribution:'Bank of Canada'},access:{auth:'none'},
 updates:'Daily (exchange rates around 16:30 ET) to monthly.',coverage:'16,000+ series: daily exchange rates of ~25 currencies against CAD, policy rate, money-market and bond yields, BCPI commodity prices, monetary aggregates, banking statistics, surveys.',
 operations:{
  series:{means:'Series matching words.',params:{query:{type:'string',means:'Words.',required:true,example:'exchange rate euro'},count:{type:'integer',means:'How many.'}},returns:{shape:'records',fields:[{name:'series',means:'Series id',type:'id'},{name:'label',means:'Label',type:'string'},{name:'description',means:'Description',type:'string'}]},examples:[{args:{query:'USD/CAD'},finds:'FXUSDCAD.'}]},
  groups:{means:'Series groups matching words.',params:{query:{type:'string',means:'Words.'}},returns:{shape:'records',fields:[{name:'group',means:'Group id',type:'id'},{name:'label',means:'Label',type:'string'}]},examples:[{args:{query:'exchange rates'},finds:'FX_RATES_DAILY and others.'}]},
  observations:{means:'Observations of series or a group.',params:{series:{type:'list',means:'Series ids.'},group:{type:'string',means:'Group id.'},from:{type:'string',means:'Start date.'},to:{type:'string',means:'End date.'},recent:{type:'integer',means:'Latest n observations.'}},
   returns:{shape:'records',fields:[{name:'series',means:'Series id',type:'id'},{name:'label',means:'Label',type:'string'},{name:'date',means:'Date or period',type:'string'},{name:'value',means:'Value',type:'number'},{name:'unit',means:'Unit',type:'string'}]},
   examples:[{args:{series:['FXUSDCAD'],recent:5},finds:'The last five USD/CAD daily rates.'}],pitfalls:['Exchange rates are the Bank\'s single daily average rate (since 2017), not market closing quotes.']},
 },
 check:{operation:'observations',args:{series:['FXUSDCAD'],recent:20},expect:{minRows:10,fields:['date','value']}},
};
