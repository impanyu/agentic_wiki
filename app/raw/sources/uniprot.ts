import type {SourceSpec} from '../spec';
// UniProt, studied 2026-12-01 (rest.uniprot.org; live calls). Implementation: app/raw/providers/uniprot.ts.
export const uniprotSpec:SourceSpec={
 id:'uniprot',name:'UniProt',publisher:'UniProt Consortium (EMBL-EBI, SIB, PIR)',firstHand:true,
 homepage:'https://www.uniprot.org',docs:'https://www.uniprot.org/help/api_queries',
 terms:{licence:'CC BY 4.0',use:'Any use with attribution.',attribution:'UniProt Consortium'},
 access:{auth:'none',rateLimit:'No published limit; be gentle (pages of 500, cursor paging).',notes:'Query language: field:value with AND/OR, ranges [a TO b]; reviewed:true = Swiss-Prot. Return fields chosen by name (rest.uniprot.org/configure/uniprotkb/result-fields).'},
 updates:'Every 8 weeks (release in X-UniProt-Release header).',
 coverage:'~570,000 reviewed (Swiss-Prot) and ~250 M unreviewed (TrEMBL) protein entries across all organisms.',
 operations:{
  search:{means:'Proteins matching a query with chosen fields: the longest human proteins, every reviewed protein of a gene family.',
   params:{query:{type:'string',means:'UniProt query.',example:'reviewed:true AND organism_id:9606',required:true},fields:{type:'list',means:'Return fields.',example:'accession,protein_name,length'},
    sort:{type:'string',means:'Field and direction.',example:'length desc'},count:{type:'integer',means:'How many (up to 50,000).'}},
   returns:{shape:'records',paging:'cursor, 500 a page',fields:[{name:'Entry',means:'UniProt accession',type:'id'},{name:'Entry Name',means:'Mnemonic name (TITIN_HUMAN)',type:'string'},{name:'Protein names',means:'Recommended and alternative names',type:'string'},
    {name:'Gene Names (primary)',means:'Primary gene name',type:'string'},{name:'Organism',means:'Organism',type:'string'},{name:'Length',means:'Sequence length',unit:'amino acids',type:'number'},{name:'Mass',means:'Molecular mass',unit:'Da',type:'number'}]},
   examples:[{args:{query:'reviewed:true AND organism_id:9606',sort:'length desc',count:100},finds:'The 100 longest human proteins (titin first).'}],
   pitfalls:['Columns are named by their display label (Entry, Length), not the field name asked.','Unreviewed entries are automatic predictions: rank with reviewed:true unless asked otherwise.','Length is in amino acids, mass in daltons.']},
 },
 check:{operation:'search',args:{query:'accession:P69905 OR accession:P68871',count:5},expect:{minRows:2,fields:['Entry','Length','Organism']}},
};
