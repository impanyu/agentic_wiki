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
