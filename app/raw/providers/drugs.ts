import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Studied 2026-12-03 (live calls): ChEMBL web services (www.ebi.ac.uk/chembl/api/data, EMBL-EBI, CC BY-SA 3.0).
// molecule.json?max_phase=4 (about 4,200 approved drugs, up to 1,000 per page), mechanism.json?max_phase=4 (about 3,800
// mechanism records) and target.json (target names). EBI robots.txt asks for 10 seconds between requests; responses
// are cached for a week (ChEMBL releases a few times a year).

const dgTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const chembl:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const B='https://www.ebi.ac.uk/chembl/api/data/';
const WEEK=7*24*3600_000;
const ATC:Record<string,string>={A:'Alimentary tract and metabolism',B:'Blood and blood forming organs',C:'Cardiovascular system',D:'Dermatologicals',G:'Genito-urinary system and sex hormones',H:'Systemic hormonal preparations',J:'Anti-infectives for systemic use',L:'Antineoplastic and immunomodulating agents',M:'Musculo-skeletal system',N:'Nervous system',P:'Antiparasitic products, insecticides and repellents',R:'Respiratory system',S:'Sensory organs',V:'Various'};
type Drug={id:string;name:string;type:string;firstApproval:number|null;atc:string[];oral:boolean;parenteral:boolean;topical:boolean;blackBox:boolean;withdrawn:boolean;naturalProduct:boolean;firstInClass:boolean;stem:string|null;formula:string|null;mw:number|null;alogp:number|null;ro5:number|null};
let memo:{at:number;rows:Drug[]}|null=null,mech:{at:number;rows:any[];targets:Map<string,any>}|null=null;
const pages=async(http:any,path:string,key:string,only:string)=>{const out:any[]=[];for(let off=0;off<20000;off+=1000){const r=await http.json(B+path+(path.includes('?')?'&':'?')+'limit=1000&offset='+off+'&only='+only,{cacheMs:WEEK,timeoutMs:120_000});out.push(...(r[key]||[]));if(!r.page_meta?.next)break;}return out;};
const num=(v:any)=>v==null||v===''?null:Number(v);
const load=async(http:any):Promise<Drug[]>=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo.rows;
 const m=await pages(http,'molecule.json?max_phase=4','molecules','molecule_chembl_id,pref_name,first_approval,molecule_type,oral,parenteral,topical,black_box_warning,withdrawn_flag,natural_product,first_in_class,atc_classifications,molecule_properties,usan_stem_definition');
 const rows=m.filter(x=>x.pref_name).map((x:any)=>({id:x.molecule_chembl_id,name:String(x.pref_name),type:x.molecule_type||'',firstApproval:x.first_approval??null,atc:x.atc_classifications||[],oral:!!x.oral,parenteral:!!x.parenteral,topical:!!x.topical,blackBox:x.black_box_warning===1,withdrawn:!!x.withdrawn_flag,naturalProduct:x.natural_product===1,firstInClass:x.first_in_class===1,stem:x.usan_stem_definition??null,formula:x.molecule_properties?.full_molformula??null,mw:num(x.molecule_properties?.full_mwt),alogp:num(x.molecule_properties?.alogp),ro5:x.molecule_properties?.num_ro5_violations??null}));
 if(rows.length<3000)throw Error('ChEMBL returned only '+rows.length+' approved drugs.');memo={at:Date.now(),rows};return rows;};
const loadMech=async(http:any)=>{if(mech&&Date.now()-mech.at<12*3600_000)return mech;
 const rows=await pages(http,'mechanism.json?max_phase=4','mechanisms','molecule_chembl_id,parent_molecule_chembl_id,mechanism_of_action,action_type,target_chembl_id');
 const ids=[...new Set(rows.map(x=>x.target_chembl_id).filter(Boolean))];const targets=new Map<string,any>();
 for(let i=0;i<ids.length;i+=200){const r=await http.json(B+'target.json?limit=1000&only=target_chembl_id,pref_name,target_type,organism&target_chembl_id__in='+ids.slice(i,i+200).join(','),{cacheMs:WEEK,timeoutMs:120_000});for(const t of r.targets||[])targets.set(t.target_chembl_id,t);}
 mech={at:Date.now(),rows,targets};return mech;};
const route=(d:Drug)=>[d.oral?'oral':'',d.parenteral?'parenteral':'',d.topical?'topical':''].filter(Boolean).join(', ');
const out=(d:Drug,i:number)=>({rank:i+1,drug:d.name,chemblId:d.id,type:d.type,firstApproval:d.firstApproval,atcCodes:d.atc.join(', ')||null,atcGroup:d.atc[0]?ATC[d.atc[0][0]]||null:null,routes:route(d)||null,firstInClass:d.firstInClass?'yes':'no',blackBoxWarning:d.blackBox?'yes':'no',withdrawn:d.withdrawn?'yes':'no',naturalProduct:d.naturalProduct?'yes':'no',stem:d.stem,formula:d.formula,molecularWeight:d.mw,url:'https://www.ebi.ac.uk/chembl/explore/compound/'+d.id});
return {id:'chembl',name:'ChEMBL approved drugs',description:'ChEMBL, the European Bioinformatics Institute\'s curated database of drugs and bioactive molecules: about 4,200 approved drugs with year of first approval, molecule type (small molecule, antibody, protein…), ATC therapeutic classes, routes, first-in-class, boxed warnings, withdrawals and chemistry, plus each drug\'s mechanism of action and molecular targets.',tools:[
 dgTool('drugs','Approved drugs, newest approvals first or by name, filtered by therapeutic group, type, text or flags.',{query:opt(str('Text in the drug name or stem meaning (e.g. mab, statin, kinase).',60)),atc:opt(str('ATC code prefix (e.g. L01 antineoplastics, C10 lipid modifying, N06A antidepressants, J05 antivirals).',10)),type:opt(oneOf(['Small molecule','Antibody','Protein','Oligonucleotide','Oligosaccharide','Enzyme','Cell','Gene','Unknown'],'Molecule type.')),since:opt(int('First approved in or after this year.',1900,2100)),until:opt(int('First approved in or before this year.',1900,2100)),flag:opt(oneOf(['firstInClass','blackBox','withdrawn','naturalProduct'],'Only drugs with this flag.')),order:opt(oneOf(['newest','oldest','name','weight'],'Order (default newest first approval).')),count:opt(int('How many (default 50, up to 4500).',1,4500))},
  async(a,{http})=>{let r=await load(http);if(a.query){const t=a.query.toLowerCase();r=r.filter(d=>(d.name+' '+(d.stem||'')).toLowerCase().includes(t));}if(a.atc){const t=a.atc.toUpperCase();r=r.filter(d=>d.atc.some(c=>c.startsWith(t)));}if(a.type)r=r.filter(d=>d.type===a.type);
   if(a.since)r=r.filter(d=>(d.firstApproval??0)>=a.since);if(a.until)r=r.filter(d=>d.firstApproval!=null&&d.firstApproval<=a.until);if(a.flag){const f=a.flag;r=r.filter(d=>f==='firstInClass'?d.firstInClass:f==='blackBox'?d.blackBox:f==='withdrawn'?d.withdrawn:d.naturalProduct);}
   const o=a.order||'newest';r=[...r].sort((x,z)=>o==='name'?x.name.localeCompare(z.name):o==='weight'?(z.mw??-1)-(x.mw??-1):o==='oldest'?(x.firstApproval??9999)-(z.firstApproval??9999):(z.firstApproval??0)-(x.firstApproval??0)||x.name.localeCompare(z.name));
   return {source:'ChEMBL approved drugs (EMBL-EBI)',rows:r.slice(0,a.count||50).map(out)};}),
 dgTool('approvals_by_year','Number of drugs first approved each year, split by molecule type.',{since:opt(int('From this year (default 1980).',1900,2100))},
  async(a,{http})=>{const m=new Map<number,{n:number;small:number;bio:number;first:number}>();for(const d of await load(http)){if(d.firstApproval==null||d.firstApproval<(a.since||1980))continue;const o=m.get(d.firstApproval)||{n:0,small:0,bio:0,first:0};o.n++;if(d.type==='Small molecule')o.small++;else o.bio++;if(d.firstInClass)o.first++;m.set(d.firstApproval,o);}
   return {source:'ChEMBL approved drugs, by year of first approval',rows:[...m.entries()].sort((x,z)=>x[0]-z[0]).map(([y,o])=>({year:y,drugs:o.n,smallMolecules:o.small,otherTypes:o.bio,firstInClass:o.first}))};}),
 dgTool('atc_groups','Therapeutic groups (ATC level 1 or 2) ranked by number of approved drugs.',{level:opt(int('ATC level 1 (default) or 2 (e.g. L01).',1,2))},
  async(a,{http})=>{const lv=a.level===2?3:1;const m=new Map<string,number>();for(const d of await load(http))for(const c of new Set(d.atc.map(c=>c.slice(0,lv))))m.set(c,(m.get(c)||0)+1);
   return {source:'ChEMBL approved drugs by ATC class',rows:[...m.entries()].sort((x,z)=>z[1]-x[1]).map(([c,n],i)=>({rank:i+1,atc:c,group:ATC[c[0]]||null,drugs:n}))};}),
 dgTool('mechanisms','Mechanisms of action and targets of one drug.',{drug:str('Drug name or ChEMBL id (e.g. imatinib, semaglutide, CHEMBL941).',60)},
  async(a,{http})=>{const t=a.drug.trim().toUpperCase();const d=(await load(http)).find(x=>x.id===t||x.name===t)||(await load(http)).find(x=>x.name.includes(t));if(!d)throw Error('No approved drug in ChEMBL matches '+a.drug);
   const mm=await loadMech(http);const r=mm.rows.filter(x=>x.molecule_chembl_id===d.id||x.parent_molecule_chembl_id===d.id);
   return {source:'ChEMBL mechanisms, '+d.name+' ('+d.id+')',rows:r.map(x=>{const tg=mm.targets.get(x.target_chembl_id);return {drug:d.name,mechanism:x.mechanism_of_action,actionType:x.action_type,target:tg?.pref_name??null,targetId:x.target_chembl_id??null,targetType:tg?.target_type??null,organism:tg?.organism??null};})};}),
 dgTool('targets','Molecular targets ranked by the number of approved drugs acting on them.',{organism:opt(str('Organism (default Homo sapiens; "any" for all).',40)),count:opt(int('How many (default 50).',1,1000))},
  async(a,{http})=>{const mm=await loadMech(http);const names=new Map((await load(http)).map(d=>[d.id,d.name]));const org=(a.organism||'Homo sapiens').toLowerCase();const m=new Map<string,Set<string>>();
   for(const x of mm.rows){if(!x.target_chembl_id)continue;const tg=mm.targets.get(x.target_chembl_id);if(org!=='any'&&String(tg?.organism||'').toLowerCase()!==org)continue;const s=m.get(x.target_chembl_id)||new Set<string>();s.add(x.parent_molecule_chembl_id||x.molecule_chembl_id);m.set(x.target_chembl_id,s);}
   return {source:'ChEMBL mechanisms of approved drugs',rows:[...m.entries()].sort((x,z)=>z[1].size-x[1].size).slice(0,a.count||50).map(([id,s],i)=>{const tg=mm.targets.get(id);return {rank:i+1,target:tg?.pref_name??id,targetId:id,targetType:tg?.target_type??null,organism:tg?.organism??null,approvedDrugs:s.size,examples:[...s].slice(0,5).map(k=>names.get(k)||k).join(', ')};})};}),
]};
})();

// FDA Orange Book (studied 2026-12-03): "Approved Drug Products with Therapeutic Equivalence Evaluations" data files,
// www.fda.gov/media/76860/download (zip, about 1 MB, monthly): products.txt, patent.txt, exclusivity.txt, '~'-separated.
export const orangeBook:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const URL='https://www.fda.gov/media/76860/download?attachment';
type Prod={ingredient:string;form:string;trade:string;applicant:string;applicantFull:string;strength:string;type:string;appl:string;product:string;te:string|null;approved:string|null;rld:boolean;rs:boolean;market:string};
let memo:{at:number;prods:Prod[];patents:Map<string,{last:string;n:number;subst:boolean}>;excl:Map<string,string>}|null=null;
const MON:Record<string,string>={Jan:'01',Feb:'02',Mar:'03',Apr:'04',May:'05',Jun:'06',Jul:'07',Aug:'08',Sep:'09',Oct:'10',Nov:'11',Dec:'12'};
const iso=(s?:string|null)=>{const m=/([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/.exec(s||'');return m?m[3]+'-'+MON[m[1]]+'-'+m[2].padStart(2,'0'):null;};
const load=async()=>{if(memo&&Date.now()-memo.at<12*3600_000)return memo;
 const d=await import('@/app/raw/dump');const path=await d.dumpFile(URL,{maxAgeHours:7*24,maxMB:50,key:'fda-orange-book.zip'});const o={sep:'~',quote:'\u0000'};
 const prods:Prod[]=[];for await(const r of d.records(path,{...o,zipEntry:'products.txt'}))prods.push({ingredient:r.Ingredient||'',form:r['DF;Route']||'',trade:r.Trade_Name||'',applicant:r.Applicant||'',applicantFull:r.Applicant_Full_Name||'',strength:r.Strength||'',type:r.Appl_Type||'',appl:r.Appl_No||'',product:r.Product_No||'',te:r.TE_Code,approved:iso(r.Approval_Date),rld:r.RLD==='Yes',rs:r.RS==='Yes',market:r.Type||''});
 const pset=new Map<string,Set<string>>();const patents=new Map<string,{last:string;n:number;subst:boolean}>();for await(const r of d.records(path,{...o,zipEntry:'patent.txt'})){if(r.Delist_Flag==='Y')continue;const k=(r.Appl_Type||'')+(r.Appl_No||'');const e=iso(r.Patent_Expire_Date_Text);if(!e)continue;const p=patents.get(k)||{last:'',n:0,subst:false};const ps=pset.get(k)||new Set<string>();ps.add(String(r.Patent_No));pset.set(k,ps);p.n=ps.size;if(e>p.last)p.last=e;if(r.Drug_Substance_Flag==='Y')p.subst=true;patents.set(k,p);}
 const excl=new Map<string,string>();for await(const r of d.records(path,{...o,zipEntry:'exclusivity.txt'})){const k=(r.Appl_Type||'')+(r.Appl_No||'');const e=iso(r.Exclusivity_Date);if(e&&e>(excl.get(k)||''))excl.set(k,e);}
 if(prods.length<20000)throw Error('Orange Book parsed to only '+prods.length+' products.');memo={at:Date.now(),prods,patents,excl};return memo;};
const key=(p:Prod)=>p.ingredient+'|'+p.form;
const generics=(prods:Prod[])=>{const m=new Map<string,Set<string>>();for(const p of prods)if(p.type==='A'&&p.market!=='DISCN'){const s=m.get(key(p))||new Set<string>();s.add(p.applicant);m.set(key(p),s);}return m;};
return {id:'fda_orange_book',name:'FDA Orange Book (approved drug products, patents and exclusivity)',description:'The US Food and Drug Administration\'s Orange Book: every approved prescription and over-the-counter drug product (about 49,000) with trade name, active ingredient, dosage form and route, strength, maker, application type (brand NDA or generic ANDA), approval date and therapeutic-equivalence code, plus the patents and marketing exclusivities protecting brand drugs and when they expire.',tools:[
 dgTool('patent_expiries','Brand drugs by when their last listed patent or exclusivity expires (upcoming loss of protection), with the number of generic makers already approved.',{from:opt(str('Expiring on or after this date YYYY-MM-DD (default today).',10)),until:opt(str('Expiring on or before this date YYYY-MM-DD.',10)),query:opt(str('Text in trade name or ingredient.',60)),count:opt(int('How many (default 50, up to 2000).',1,2000))},
  async(a)=>{const {prods,patents,excl}=await load();const g=generics(prods);const from=a.from||new Date().toISOString().slice(0,10);const seen=new Map<string,any>();
   const apps=new Map<string,Prod[]>();for(const p of prods){if(p.type!=='N'||p.market==='DISCN')continue;const k=p.type+p.appl;const l=apps.get(k)||[];l.push(p);apps.set(k,l);}
   for(const [k,ps] of apps){if(!ps.some(p=>p.rld))continue;const pt=patents.get(k);const ex=excl.get(k)||null;const last=[pt?.last||'',ex||''].sort().pop()||'';if(!last||last<from||(a.until&&last>a.until))continue;const p=ps[0];
    const brands=[...new Set(ps.map(x=>x.trade))].join(', '),forms=[...new Set(ps.map(x=>x.form))];
    if(a.query){const t=a.query.toLowerCase();if(!(brands+' '+p.ingredient).toLowerCase().includes(t))continue;}
    seen.set(k,{brand:brands,ingredient:p.ingredient,form:forms.join('; '),company:p.applicantFull||p.applicant,application:'NDA '+p.appl,firstApproved:ps.map(x=>x.approved).filter(Boolean).sort()[0]||null,listedPatents:pt?.n||0,lastPatentExpiry:pt?.last||null,compoundPatent:pt?.subst?'yes':'no',lastExclusivityExpiry:ex,protectedUntil:last,genericMakersApproved:Math.max(0,...forms.map(f=>g.get(p.ingredient+'|'+f)?.size||0))});}
   const r=[...seen.values()].sort((x,z)=>x.protectedUntil.localeCompare(z.protectedUntil));
   return {source:'FDA Orange Book (patents and exclusivity as listed by the brand makers)',rows:r.slice(0,a.count||50).map((x,i)=>({rank:i+1,...x}))};}),
 dgTool('products','Approved drug products matching a trade name or ingredient.',{query:str('Trade name or active ingredient (e.g. ozempic, atorvastatin).',60),market:opt(oneOf(['RX','OTC','DISCN','all'],'Marketing status (default RX and OTC).')),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a)=>{const {prods}=await load();const t=a.query.toLowerCase();const r=prods.filter(p=>(p.trade+' '+p.ingredient).toLowerCase().includes(t)&&(a.market==='all'?true:a.market?p.market===a.market:p.market!=='DISCN')).sort((x,z)=>Number(z.rld)-Number(x.rld)||String(x.approved||'').localeCompare(String(z.approved||'')));
   return {source:'FDA Orange Book products',rows:r.slice(0,a.count||100).map(p=>({tradeName:p.trade,ingredient:p.ingredient,form:p.form,strength:p.strength,company:p.applicantFull||p.applicant,application:(p.type==='N'?'NDA ':'ANDA ')+p.appl,referenceDrug:p.rld?'yes':'no',teCode:p.te,approved:p.approved,market:p.market}))};}),
 dgTool('generic_competition','Ingredients (with form and route) ranked by the number of companies with approved, marketed generics.',{query:opt(str('Text in the ingredient.',60)),count:opt(int('How many (default 50, up to 2000).',1,2000))},
  async(a)=>{const {prods}=await load();let r=[...generics(prods).entries()];if(a.query){const t=a.query.toLowerCase();r=r.filter(([k])=>k.toLowerCase().includes(t));}
   return {source:'FDA Orange Book (marketed ANDA products)',rows:r.sort((x,z)=>z[1].size-x[1].size).slice(0,a.count||50).map(([k,s],i)=>({rank:i+1,ingredient:k.split('|')[0],form:k.split('|')[1],genericMakers:s.size}))};}),
 dgTool('companies','Companies ranked by approved marketed products (brand and generic).',{kind:opt(oneOf(['all','brand','generic'],'Count all (default), brand (NDA) or generic (ANDA) products.')),count:opt(int('How many (default 50).',1,1000))},
  async(a)=>{const {prods}=await load();const m=new Map<string,{n:number;nda:number;anda:number;ingr:Set<string>}>();for(const p of prods){if(p.market==='DISCN')continue;if(a.kind==='brand'&&p.type!=='N')continue;if(a.kind==='generic'&&p.type!=='A')continue;const c=p.applicantFull||p.applicant;const o=m.get(c)||{n:0,nda:0,anda:0,ingr:new Set<string>()};o.n++;if(p.type==='N')o.nda++;else o.anda++;o.ingr.add(p.ingredient);m.set(c,o);}
   return {source:'FDA Orange Book (marketed products, each strength counted)',rows:[...m.entries()].sort((x,z)=>z[1].n-x[1].n).slice(0,a.count||50).map(([c,o],i)=>({rank:i+1,company:c,products:o.n,brandProducts:o.nda,genericProducts:o.anda,ingredients:o.ingr.size}))};}),
]};
})();
