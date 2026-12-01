import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// UniProt, studied 2026-12-01: rest.uniprot.org/uniprotkb/search with the UniProt query language, chosen return fields
// (TSV) and cursor paging (the Link header names the next page). Reviewed entries = Swiss-Prot. CC BY 4.0.
export const uniprot:ProviderDef=(()=>{
const {str,int,list,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const DEFAULT=['accession','id','protein_name','gene_primary','organism_name','organism_id','length','mass','annotation_score','xref_pdb'];
return {id:'uniprot',name:'UniProt',description:'Protein sequences and annotation (UniProtKB: 570,000 reviewed Swiss-Prot entries, 250 M unreviewed): names, genes, organism, length, mass, function, structures.',tools:[
 tool('search','Proteins matching a UniProt query, with chosen fields: e.g. "reviewed:true AND organism_id:9606" (human Swiss-Prot), "length:[5000 TO *]", "gene:BRCA1".',
  {query:str('UniProt query.',500),fields:opt(list('Return fields (default '+DEFAULT.join(', ')+'), see rest.uniprot.org/configure/uniprotkb/result-fields.',40,40)),
   sort:opt(str('e.g. "length desc", "annotation_score desc".',60,/^[a-z_]+ (asc|desc)$/)),count:opt(int('How many (default 500, up to 50,000).',1,50000))},
  async(a,{http})=>{
   if(!http.raw)throw Error('raw transport unavailable');
   const want=a.count||500;const p=new URLSearchParams({query:a.query,format:'tsv',fields:(a.fields||DEFAULT).join(','),size:String(Math.min(500,want))});if(a.sort)p.set('sort',a.sort);
   let url:string|null='https://rest.uniprot.org/uniprotkb/search?'+p;const rows:Record<string,unknown>[]=[];let head:string[]|null=null;let total=0;
   while(url&&rows.length<want){
    const r=await http.raw(url,{cacheMs:24*3600_000});const text=new TextDecoder().decode(r.bytes);total=Number(r.headers['x-total-results']||0);
    const lines=text.split('\n').filter(Boolean);const h=lines.shift()!.split('\t');head=head||h;
    for(const l of lines){const f=l.split('\t');rows.push(Object.fromEntries(head.map((k,i)=>[k,/^\d+(\.\d+)?$/.test(f[i]||'')?Number(f[i]):(f[i]||null)])));}
    const link=String(r.headers['link']||'');const m=link.match(/<([^>]+)>;\s*rel="next"/);url=m?m[1]:null;
   }
   return {title:'UniProt: '+a.query,source:'UniProtKB REST API',total,rows:rows.slice(0,want)};
  }),
]};
})();
