import type {SourceSpec} from '../spec';
// FDIC BankFind, studied 2026-12-01 (api.fdic.gov/banks; live calls). Implementation: app/raw/providers/fdic.ts.
export const fdicSpec:SourceSpec={
 id:'fdic',name:'FDIC BankFind',publisher:'Federal Deposit Insurance Corporation (US)',firstHand:true,
 homepage:'https://banks.data.fdic.gov',docs:'https://banks.data.fdic.gov/docs/',
 terms:{licence:'US government work (public domain)',use:'Any use.',attribution:'FDIC BankFind Suite'},
 access:{auth:'none',rateLimit:'No published limit; up to 10,000 rows a call.',notes:'Filters use Elasticsearch syntax (ACTIVE:1 AND STALP:NE); other endpoints: /financials (quarterly call reports), /locations (branches), /history.'},
 updates:'Quarterly financials (REPDTE, about two months after quarter end); structure changes daily.',
 coverage:'All FDIC-insured US banks and savings institutions: ~4,200 active, ~27,000 historic.',
 operations:{
  institutions:{means:'US banks by total assets (or another field), in a state or nationwide.',
   params:{state:{type:'string',means:'Two-letter state.',example:'NE'},includeInactive:{type:'boolean',means:'Include closed and merged banks.'},filter:{type:'string',means:'Extra FDIC filter.'},
    fields:{type:'list',means:'Fields.'},sort:{type:'string',means:'Sort field, descending.',example:'DEP'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',fields:[{name:'NAME',means:'Institution name',type:'string'},{name:'CERT',means:'FDIC certificate number',type:'id'},{name:'ASSET',means:'Total assets (converted from thousands)',unit:'USD',type:'number'},
    {name:'DEP',means:'Total deposits',unit:'USD',type:'number'},{name:'NETINC',means:'Net income, year to date',unit:'USD',type:'number'},{name:'OFFICES',means:'Number of offices',type:'number'},
    {name:'ESTYMD',means:'Established (MM/DD/YYYY)',type:'date'},{name:'REPDTE',means:'Report date of the financials',type:'date'},{name:'STALP',means:'State',type:'string'}]},
   examples:[{args:{count:100},finds:'The 100 largest US banks by assets.'}],
   pitfalls:['The API gives money in thousands of dollars; the tool converts ASSET, DEP, NETINC, EQ, LNLSNET to dollars.','A bank is the chartered entity, not the holding company (JPMorgan Chase Bank, N.A. vs JPMorgan Chase & Co.).','NETINC is year to date: compare at the same REPDTE.']},
 },
 check:{operation:'institutions',args:{count:5},expect:{minRows:5,fields:['NAME','CERT','ASSET','DEP']}},
};
