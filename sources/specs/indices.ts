import type {SourceSpec} from '../spec';
// Country indices, studied 2026-12-02 (live downloads). Implementation: app/raw/providers/indices.ts.

export const undpHdrSpec:SourceSpec={
 id:'undp_hdr',name:'UNDP Human Development Report data',publisher:'United Nations Development Programme, Human Development Report Office',firstHand:true,homepage:'https://hdr.undp.org/data-center',docs:'https://hdr.undp.org/data-center/documentation-and-downloads',
 terms:{licence:'CC BY 3.0 IGO',use:'Free reuse with attribution.',attribution:'UNDP Human Development Report Office'},access:{auth:'none',notes:'One composite-indices time-series CSV per report edition (link read from the downloads page), read monthly.'},
 updates:'Yearly (each report revises the whole series back to 1990).',coverage:'193 countries, 1990 to the report\'s data year; aggregates (regions, groups) excluded.',
 operations:{
  ranking:{means:'Countries ranked by an indicator for a year.',params:{indicator:{type:'string',means:'Indicator.',values:['hdi','le','eys','mys','gnipc','ihdi','gdi','gii','phdi','co2_prod','mmr','abr','coef_ineq','pop_total'],required:true},year:{type:'integer',means:'Year (default the latest).'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank (best first; lower-is-better indicators ascending)',type:'number'},{name:'country',means:'Country',type:'string'},{name:'iso3',means:'ISO3',type:'id'},{name:'group',means:'Human development group',type:'string'},{name:'year',means:'Year',type:'number'},{name:'value',means:'Indicator value',type:'number'}]},
   examples:[{args:{indicator:'hdi'},finds:'Iceland (0.975), Norway…'}],pitfalls:['Each edition revises the past: compare years only within one edition, never across reports.','Our ranks are recomputed from values; the report\'s official HDI rank breaks ties at more decimals.','gnipc is in constant 2021 PPP dollars.']},
  series:{means:'One country\'s indicator over the years.',params:{indicator:{type:'string',means:'Indicator.',required:true},country:{type:'string',means:'Name or ISO3.',required:true}},returns:{shape:'records',fields:[{name:'year',means:'Year',type:'number'},{name:'value',means:'Value',type:'number'}]},examples:[{args:{indicator:'le',country:'CHN'},finds:'China\'s life expectancy since 1990.'}]},
 },
 check:{operation:'ranking',args:{indicator:'hdi'},expect:{minRows:150,fields:['country','value']}},
};
export const tiCpiSpec:SourceSpec={
 id:'ti_cpi',name:'Corruption Perceptions Index (Transparency International)',publisher:'Transparency International',firstHand:true,homepage:'https://www.transparency.org/en/cpi',docs:'https://www.transparency.org/en/cpi/latest/methodology',
 terms:{licence:'CC BY-ND 4.0',use:'Scores may be shown and cited with attribution; do not publish altered versions of the index.',attribution:'Corruption Perceptions Index by Transparency International, CC BY-ND 4.0'},access:{auth:'none',notes:'One results workbook per edition (its "CPI Historical" sheet holds every year since 2012), read monthly.'},
 updates:'Yearly (late January / February).',coverage:'180 countries and territories since 2012 (scores before 2012 used another scale).',
 operations:{
  ranking:{means:'Every country\'s score for a year, cleanest first.',params:{year:{type:'integer',means:'Year (default the latest).'}},
   returns:{shape:'records',fields:[{name:'country',means:'Country / territory',type:'string'},{name:'iso3',means:'ISO3',type:'id'},{name:'year',means:'Year',type:'number'},{name:'region',means:'TI region code',type:'string'},{name:'score',means:'CPI score (0 highly corrupt – 100 very clean)',type:'number'},{name:'rank',means:'Official rank',type:'number'},{name:'sources',means:'Number of source surveys',type:'number'},{name:'standardError',means:'Standard error',type:'number'},{name:'lowerCi',means:'Lower 90% confidence bound',type:'number'},{name:'upperCi',means:'Upper 90% confidence bound',type:'number'}]},
   examples:[{args:{},finds:'Denmark (89), Finland (88)…'}],pitfalls:['A perception index of the public sector built from expert surveys, not a measure of actual corruption.','Differences of a few points are often within the confidence interval.']},
  series:{means:'One country\'s scores since 2012.',params:{country:{type:'string',means:'Name as TI writes it, or ISO3.',required:true}},returns:{shape:'records',fields:[{name:'year',means:'Year',type:'number'},{name:'score',means:'Score',type:'number'},{name:'rank',means:'Rank',type:'number'}]},examples:[{args:{country:'USA'},finds:'US scores since 2012.'}]},
 },
 check:{operation:'ranking',args:{},expect:{minRows:150,fields:['country','score']}},
};
export const rsfIndexSpec:SourceSpec={
 id:'rsf_index',name:'World Press Freedom Index (RSF)',publisher:'Reporters Without Borders (Reporters sans frontières)',firstHand:true,homepage:'https://rsf.org/en/index',docs:'https://rsf.org/en/methodology-used-compiling-world-press-freedom-index',
 terms:{licence:'Published openly by RSF; reuse with credit',use:'Facts with attribution.',attribution:'RSF World Press Freedom Index'},access:{auth:'none',notes:'One semicolon-separated CSV per year (decimal commas; older files in Latin-1).'},
 updates:'Yearly (early May, around World Press Freedom Day).',coverage:'180 countries and territories, files for 2013 onwards.',
 operations:{
  ranking:{means:'The ranking of one year.',params:{year:{type:'integer',means:'Year.',required:true}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'country',means:'Country',type:'string'},{name:'iso3',means:'ISO3',type:'id'},{name:'score',means:'Score (0–100, higher is freer)',type:'number'},{name:'political',means:'Political context sub-score (2022+)',type:'number'},{name:'economic',means:'Economic context (2022+)',type:'number'},{name:'legal',means:'Legal framework (2022+)',type:'number'},{name:'social',means:'Sociocultural context (2022+)',type:'number'},{name:'safety',means:'Safety (2022+)',type:'number'},{name:'zone',means:'RSF region',type:'string'}]},
   examples:[{args:{year:2026},finds:'Norway first.'}],pitfalls:['The 2022 method change breaks comparability: compare scores only within 2013–2021 or within 2022 onwards.','Ranks shift when other countries move: prefer scores for trends.']},
 },
 check:{operation:'ranking',args:{year:2025},expect:{minRows:150,fields:['country','score']}},
};
export const happinessSpec:SourceSpec={
 id:'world_happiness',name:'World Happiness Report',publisher:'Wellbeing Research Centre (University of Oxford), Gallup, UN SDSN',firstHand:false,copyOf:'Gallup World Poll (life evaluations)',homepage:'https://worldhappiness.report',docs:'https://worldhappiness.report/data-sharing/',
 terms:{licence:'Report data shared for reuse with citation',use:'Facts with attribution; the underlying Gallup microdata are proprietary.',attribution:'World Happiness Report (Helliwell et al.), data from the Gallup World Poll'},access:{auth:'none',notes:'The Figure 2.1 workbook of the latest edition (link read from the data-sharing page), read monthly.'},
 updates:'Yearly (March 20).',coverage:'~140 countries a year, 2011 onwards (three-year averages).',
 operations:{
  ranking:{means:'Countries ranked by life evaluation for a year.',params:{year:{type:'integer',means:'Year (default the latest).'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'country',means:'Country',type:'string'},{name:'lifeEvaluation',means:'Average life evaluation (Cantril ladder 0–10, 3-year average)',type:'number'},{name:'lower',means:'Lower 95% bound',type:'number'},{name:'upper',means:'Upper 95% bound',type:'number'},{name:'gdp',means:'Part explained by GDP per capita',type:'number'},{name:'socialSupport',means:'Explained by social support',type:'number'},{name:'healthyLife',means:'Explained by healthy life expectancy',type:'number'},{name:'freedom',means:'Explained by freedom',type:'number'},{name:'generosity',means:'Explained by generosity',type:'number'},{name:'corruption',means:'Explained by perceived corruption',type:'number'},{name:'residual',means:'Dystopia + residual',type:'number'}]},
   examples:[{args:{},finds:'Finland (7.76) first.'}],pitfalls:['Year N averages the surveys of N-2 to N and is published in the following year\'s report.','The "explained by" parts explain the gap to a hypothetical Dystopia, not a country\'s happiness causes.','Explanation columns exist only for the latest year.']},
  series:{means:'One country\'s life evaluation over the years.',params:{country:{type:'string',means:'Country.',required:true}},returns:{shape:'records',fields:[{name:'year',means:'Year',type:'number'},{name:'lifeEvaluation',means:'Life evaluation',type:'number'},{name:'rank',means:'Rank',type:'number'}]},examples:[{args:{country:'China'},finds:'China since 2011.'}]},
 },
 check:{operation:'ranking',args:{},expect:{minRows:100,fields:['country','lifeEvaluation']}},
};
export const bigMacSpec:SourceSpec={
 id:'big_mac',name:'The Economist Big Mac Index',publisher:'The Economist',firstHand:true,homepage:'https://www.economist.com/big-mac-index',docs:'https://github.com/TheEconomist/big-mac-data',
 terms:{licence:'Data published openly on GitHub by The Economist',use:'Facts with attribution.',attribution:'The Economist Big Mac Index'},access:{auth:'none',notes:'One CSV of every release (output-data/big-mac-full-index.csv).'},
 updates:'Twice a year (January and July).',coverage:'~55 countries (the euro area as one) since 2000; GDP-adjusted values since 2011.',
 operations:{
  ranking:{means:'Countries by Big Mac dollar price or valuation for a release.',params:{by:{type:'string',means:'Order.',values:['dollarPrice','vsUsd','vsUsdGdpAdjusted']},date:{type:'string',means:'Release date.',example:'2026-07-01'}},
   returns:{shape:'records',fields:[{name:'country',means:'Country',type:'string'},{name:'iso3',means:'ISO3',type:'id'},{name:'date',means:'Release',type:'date'},{name:'currency',means:'Currency',type:'string'},{name:'localPrice',means:'Price in local currency',type:'number'},{name:'exchangeRate',means:'Local currency per USD',type:'number'},{name:'dollarPrice',means:'Price in US dollars',type:'number',unit:'USD'},{name:'vsUsdPct',means:'Raw over(+)/under(−) valuation against the dollar',type:'number',unit:'%'},{name:'vsUsdGdpAdjustedPct',means:'GDP-adjusted valuation',type:'number',unit:'%'}]},
   examples:[{args:{},finds:'Switzerland ($9.04) most expensive.'}],pitfalls:['A light-hearted purchasing-power guide, not a formal exchange-rate model.','The US row is the reference (0%).']},
  series:{means:'One country over the releases.',params:{country:{type:'string',means:'Name or ISO3.',required:true}},returns:{shape:'records',fields:[{name:'date',means:'Release',type:'date'},{name:'dollarPrice',means:'USD price',type:'number'}]},examples:[{args:{country:'CHN'},finds:'China since 2000.'}]},
 },
 check:{operation:'ranking',args:{},expect:{minRows:30,fields:['country','dollarPrice']}},
};
export const sdgIndexSpec:SourceSpec={
 id:'sdg_index',name:'SDG Index (Sustainable Development Report)',publisher:'UN Sustainable Development Solutions Network (SDSN)',firstHand:true,homepage:'https://dashboards.sdgindex.org',docs:'https://dashboards.sdgindex.org/downloads',
 terms:{licence:'CC BY 4.0 (SDR database)',use:'Free reuse with attribution.',attribution:'Sachs et al., Sustainable Development Report, SDSN'},access:{auth:'none',notes:'One database workbook per edition (~9 MB), read monthly.'},
 updates:'Yearly (June).',coverage:'~190 UN member states scored; ~167 ranked (enough data); back-dated index from 2000.',
 operations:{
  ranking:{means:'Countries by SDG Index score.',params:{year:{type:'integer',means:'Back-dated year (default the latest report).'}},
   returns:{shape:'records',fields:[{name:'country',means:'Country',type:'string'},{name:'iso3',means:'ISO3',type:'id'},{name:'score',means:'SDG Index score (0–100, 100 = all goals met)',type:'number'},{name:'officialRank',means:'Official rank (latest report only)',type:'number'},{name:'spillovers',means:'International spillovers score (0–100, higher = fewer negative spillovers)',type:'number'},{name:'region',means:'SDR region',type:'string'}]},
   examples:[{args:{},finds:'Finland (87.4) first.'}],pitfalls:['Unranked countries (too much missing data) have scores but no official rank.','Back-dated scores are recomputed with the current method: do not compare with older reports.']},
  series:{means:'One country\'s back-dated score.',params:{country:{type:'string',means:'Name or ISO3.',required:true}},returns:{shape:'records',fields:[{name:'year',means:'Year',type:'number'},{name:'score',means:'Score',type:'number'}]},examples:[{args:{country:'CHN'},finds:'China since 2000.'}]},
 },
 check:{operation:'ranking',args:{},expect:{minRows:150,fields:['country','score']}},
};
export const ghiSpec:SourceSpec={
 id:'ghi',name:'Global Hunger Index',publisher:'Welthungerhilfe and Concern Worldwide (with IFHV Bochum)',firstHand:true,homepage:'https://www.globalhungerindex.org',docs:'https://www.globalhungerindex.org/about.html',
 terms:{licence:'Published openly for reuse with citation',use:'Facts with attribution.',attribution:'Global Hunger Index (Welthungerhilfe, Concern Worldwide)'},access:{auth:'none',notes:'One workbook per edition, read monthly.'},
 updates:'Yearly (October).',coverage:'~130 low- and middle-income countries with data (high-income countries are not scored).',
 operations:{
  ranking:{means:'Countries by GHI score for a reference year, least hunger first.',params:{year:{type:'integer',means:'Reference year (2000, 2006, 2012, 2018 or the edition year).'}},
   returns:{shape:'records',fields:[{name:'country',means:'Country',type:'string'},{name:'year',means:'Reference year',type:'number'},{name:'dataPeriod',means:'Years the data come from',type:'string'},{name:'score',means:'GHI score (0 none – 100), or "<5"',type:'string'},{name:'severity',means:'Severity band (low <10, moderate, serious, alarming, extremely alarming ≥50)',type:'string'}]},
   examples:[{args:{},finds:'Countries below 5 first; Somalia, Yemen… last.'}],pitfalls:['Scores under 5 are published only as "<5" and ranked together.','Each edition recomputes all reference years: compare within one edition.','Countries without enough data are absent, not hunger-free.']},
 },
 check:{operation:'ranking',args:{},expect:{minRows:80,fields:['country','score']}},
};
export const ndGainSpec:SourceSpec={
 id:'nd_gain',name:'ND-GAIN Country Index',publisher:'University of Notre Dame Global Adaptation Initiative',firstHand:true,homepage:'https://gain.nd.edu/our-work/country-index/',docs:'https://gain.nd.edu/our-work/country-index/methodology/',
 terms:{licence:'Free to use with citation (ND-GAIN terms)',use:'Facts with attribution.',attribution:'University of Notre Dame Global Adaptation Initiative (ND-GAIN)'},access:{auth:'none',notes:'One zip of CSVs per edition, read monthly.'},
 updates:'Yearly.',coverage:'~185 countries, 1995 to two years before the edition.',
 operations:{
  ranking:{means:'Countries by ND-GAIN score, vulnerability or readiness for a year.',params:{measure:{type:'string',means:'Measure.',values:['gain','vulnerability','readiness'],required:true},year:{type:'integer',means:'Year (default the latest).'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank (best first)',type:'number'},{name:'country',means:'Country',type:'string'},{name:'iso3',means:'ISO3',type:'id'},{name:'year',means:'Year',type:'number'},{name:'value',means:'Score (gain 0–100; vulnerability and readiness 0–1)',type:'number'}]},
   examples:[{args:{measure:'gain'},finds:'Norway (71.8) first.'}],pitfalls:['Vulnerability: lower is better; ranks here put the least vulnerable first.','Each edition revises the whole series.']},
  series:{means:'One country over the years.',params:{measure:{type:'string',means:'Measure.',required:true},country:{type:'string',means:'Name or ISO3.',required:true}},returns:{shape:'records',fields:[{name:'year',means:'Year',type:'number'},{name:'value',means:'Score',type:'number'}]},examples:[{args:{measure:'gain',country:'IND'},finds:'India since 1995.'}]},
 },
 check:{operation:'ranking',args:{measure:'gain'},expect:{minRows:150,fields:['country','value']}},
};
export const fsiSpec:SourceSpec={
 id:'fsi',name:'Fragile States Index',publisher:'The Fund for Peace',firstHand:true,homepage:'https://fragilestatesindex.org',docs:'https://fragilestatesindex.org/methodology/',
 terms:{licence:'Free to use with attribution (Fund for Peace)',use:'Reuse with attribution; FFP asks that scores not be altered.',attribution:'The Fund for Peace, Fragile States Index'},access:{auth:'none',notes:'One .xlsx per year linked from the Excel page (2006–2023 at the time of study).'},
 updates:'Yearly (spring).',coverage:'178–179 countries; 12 indicators scored 0–10 (total 0–120), from content analysis, quantitative data and expert review.',
 operations:{
  ranking:{means:'Countries ranked by total or one indicator.',params:{year:{type:'integer',means:'Year.',required:true},by:{type:'string',means:'Total or indicator.',values:['total','security','factionalizedElites','groupGrievance','economy','inequality','brainDrain','legitimacy','publicServices','humanRights','demographicPressures','refugees','externalIntervention']},order:{type:'string',means:'Most fragile (high) or most stable (low) first.',values:['high','low']}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank in this ordering',type:'number'},{name:'country',means:'Country',type:'string'},{name:'score',means:'Score of the chosen measure (indicators 0–10)',type:'number'},{name:'total',means:'Total score 0–120',type:'number'},{name:'officialRank',means:'FFP\'s own rank (1 = most fragile)',type:'number'}]},
   examples:[{args:{year:2023},finds:'Somalia (111.9), Yemen, South Sudan first.'},{args:{year:2023,order:'low'},finds:'Norway (14.5) and Iceland most stable.'}],pitfalls:['Higher means more fragile — the opposite of most indices.','Scores are relative judgements; FFP revises methods, so compare trends within FFP\'s own notes.']},
 },
 check:{operation:'ranking',args:{year:2023},expect:{minRows:150,fields:['country','score']}},
};
