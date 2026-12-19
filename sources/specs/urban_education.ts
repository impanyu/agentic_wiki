import type {SourceSpec} from '../spec';
// Urban Institute Education Data Portal, studied 2026-12-01 (educationdata.urban.org/api/v1; live calls). Implementation: app/raw/providers/open-data.ts (urbanEducation).
export const urbanEducationSpec:SourceSpec={
 id:'urban_education',name:'Urban Institute Education Data Portal',publisher:'Urban Institute (harmonised redistribution)',firstHand:false,
 copyOf:'Harmonised copies of US federal education data: IPEDS (NCES, the original for colleges), College Scorecard (Department of Education), Common Core of Data (NCES). Values match the originals; variable names and codes are Urban\'s.',
 homepage:'https://educationdata.urban.org',docs:'https://educationdata.urban.org/documentation/',
 terms:{licence:'ODC Attribution License (ODC-By)',use:'Any use with attribution to the Urban Institute and the original source.',attribution:'Urban Institute Education Data Portal; data from NCES IPEDS'},
 access:{auth:'none',rateLimit:'No published limit; pages of 10,000 with a next link.'},
 updates:'Months after each NCES release; years lag the original by up to a year.',
 coverage:'Every US postsecondary institution in IPEDS (~6,500 a year, 1980 onward) and K-12 schools and districts.',
 operations:{
  college:{means:'An IPEDS table for one year, for a state or one institution: admissions, enrolment, graduation rates, finance, staff.',
   params:{table:{type:'string',means:'Table path.',example:'ipeds/admissions-enrollment',required:true},year:{type:'integer',means:'Year.',required:true,example:'2022'},fips:{type:'integer',means:'State FIPS.',example:'31'},unitid:{type:'integer',means:'UNITID.'},count:{type:'integer',means:'How many.'}},
   returns:{shape:'records',paging:'next link, 10,000 a page',fields:[{name:'unitid',means:'IPEDS UNITID',type:'id'},{name:'year',means:'Year',type:'number'},{name:'(columns)',means:'Table columns (number_applied, number_admitted, …); codes such as sex 1/2/99 are explained in the documentation',type:'object'}]},
   examples:[{args:{table:'ipeds/directory',year:2022,fips:31},finds:'Every Nebraska institution in IPEDS 2022.'}],
   pitfalls:['Many tables have one row per institution per breakdown (sex, race, level): filter the total code (99) before ranking.','-1/-2/-3 are missing-value codes.','Years are academic or fiscal per table.']},
 },
 check:{operation:'college',args:{table:'ipeds/directory',year:2022,unitid:181464},expect:{minRows:1,fields:['unitid','inst_name']}},
};
