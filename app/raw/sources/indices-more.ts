import type {SourceSpec} from '../spec';
// Studied 2026-12-03 (live page). Implementation: app/raw/providers/indices-more.ts.

export const freedomHouseSpec:SourceSpec={
 id:'freedom_house',name:'Freedom House scores',publisher:'Freedom House',firstHand:true,homepage:'https://freedomhouse.org/countries/freedom-world/scores',docs:'https://freedomhouse.org/reports/freedom-world/freedom-world-research-methodology',
 terms:{licence:'Freedom House content; no open licence stated',use:'Scores are published openly for citation; cite Freedom House. Check with Freedom House before reselling the scores.',attribution:'Freedom House, Freedom in the World / Freedom on the Net'},access:{auth:'none',notes:'One HTML table at freedomhouse.org/country/scores, read at most daily.'},
 updates:'Yearly (Freedom in the World each February or March; Freedom on the Net each autumn).',coverage:'About 195 countries and 15 territories scored 0 to 100 on political rights (0 to 40) and civil liberties (0 to 60), with status and change; internet freedom scores 0 to 100 with three sub-scores for the countries Freedom on the Net covers.',
 operations:{
  freedom_in_the_world:{means:'Countries ranked by freedom score.',params:{status:{type:'string',means:'Status.',values:['Free','Partly Free','Not Free']},change:{type:'string',means:'Latest change.',values:['improved','declined','no change']},includeTerritories:{type:'boolean',means:'Include territories.'},order:{type:'string',means:'Order.',values:['most','least']},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'country',means:'Country or territory',type:'string'},{name:'territory',means:'Territory rather than country',type:'string'},{name:'freedomScore',means:'Total score 0 to 100',type:'number'},{name:'status',means:'Free, Partly Free or Not Free',type:'string'},{name:'change',means:'Change in the latest edition',type:'string'},{name:'politicalRights',means:'Political rights 0 to 40',type:'number'},{name:'civilLiberties',means:'Civil liberties 0 to 60',type:'number'}]},
   examples:[{args:{count:5},finds:'Finland 100, New Zealand 99.'}],pitfalls:['Political rights can be negative (down to -4) for deliberate demographic change.','Only the latest edition; earlier years are not in this table.']},
  freedom_on_the_net:{means:'Countries ranked by internet freedom.',params:{order:{type:'string',means:'Order.',values:['most','least']}},
   returns:{shape:'records',fields:[{name:'rank',means:'Rank',type:'number'},{name:'country',means:'Country',type:'string'},{name:'internetFreedomScore',means:'Score 0 to 100',type:'number'},{name:'status',means:'Status',type:'string'},{name:'obstaclesToAccess',means:'Obstacles to access 0 to 25',type:'number'},{name:'limitsOnContent',means:'Limits on content 0 to 35',type:'number'},{name:'violationsOfUserRights',means:'Violations of user rights 0 to 40',type:'number'}]},
   examples:[{args:{order:'least'},finds:'China and Iran at 9.'}],pitfalls:['Covers only a few dozen countries.']},
  country:{means:'One country\'s scores.',params:{country:{type:'string',means:'Name.',required:true}},returns:{shape:'records',fields:[{name:'country',means:'Country',type:'string'},{name:'freedomScore',means:'Score',type:'number'},{name:'internetFreedomScore',means:'Internet score',type:'number'}]},
   examples:[{args:{country:'India'},finds:'62, Partly Free; internet 50.'}],pitfalls:[]},
 },
 check:{operation:'freedom_in_the_world',args:{},expect:{minRows:180,fields:['country','freedomScore']}},
};
