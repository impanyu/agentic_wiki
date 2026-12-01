import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Pantheon (MIT Media Lab / Datawheel), studied 2026-11-30: api.pantheon.world is a PostgREST service over the
// Pantheon 2025 dataset — filters and order run at the source, so a recipe asks for exactly the people it needs.
// Helpers are scoped to this source (source files are also bundled together, where top-level names must not clash).
export const pantheon:ProviderDef=(()=>{
const API='https://api.pantheon.world';
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const enc=(v:string)=>encodeURIComponent(v);
return {id:'pantheon',name:'Pantheon',description:'Famous people of all times (~90,000 with a Wikipedia article in 15+ languages): Historical Popularity Index, languages, page views, occupation, birth and death place and year, Wikidata id.',tools:[
 tool('people','People filtered and ordered at the source: by occupation, birth country, gender and birth years, ordered by Historical Popularity Index (hpi), languages (l) or non-English page views. Rows carry the Wikidata id.',
  {occupation:opt(str('Occupation in Pantheon\'s upper-case list (see occupations), e.g. "PHYSICIST", "SOCCER PLAYER".',60,/^[A-Z][A-Z &-]+$/)),
   country:opt(str('Birth country as Pantheon writes it, e.g. "United Kingdom", "Türkiye".',80)),
   gender:opt(oneOf(['M','F'],'Gender.')),
   bornFrom:opt(int('Born in or after this year (negative for BCE).',-4000,2100)),bornTo:opt(int('Born in or before this year.',-4000,2100)),
   sort:opt(oneOf(['hpi','l','non_en_page_views'],'Order, descending; default hpi.')),
   count:opt(int('How many (default 100, up to 50,000; fetched 1,000 a page).',1,50000))},
  async(a,{http})=>{
   const f:string[]=[];
   if(a.occupation)f.push('occupation=eq.'+enc(a.occupation));if(a.country)f.push('bplace_country=eq.'+enc(a.country));if(a.gender)f.push('gender=eq.'+a.gender);
   if(a.bornFrom!=null)f.push('birthyear=gte.'+a.bornFrom);if(a.bornTo!=null)f.push('birthyear=lte.'+a.bornTo);
   const want=a.count||100,sort=a.sort||'hpi',rows:any[]=[];
   for(let off=0;rows.length<want;off+=1000){
    const lim=Math.min(1000,want-rows.length);
    const page=await http.json(API+'/person_ranks?select=id,name,hpi,l,non_en_page_views,occupation,bplace_country,bplace_name,birthyear,deathyear,gender,rank&'+f.join('&')+'&order='+sort+'.desc.nullslast&limit='+lim+'&offset='+off) as any[];
    if(!Array.isArray(page)||!page.length)break;rows.push(...page);if(page.length<lim)break;
   }
   // Wikidata ids from the person table, 200 at a time.
   const wd=new Map<number,string>();
   for(let i=0;i<rows.length;i+=200){const ids=rows.slice(i,i+200).map(r=>r.id).join(',');
    const got=await http.json(API+'/person?select=id,wd_id&id=in.('+ids+')') as {id:number;wd_id:string}[];for(const g of got||[])wd.set(g.id,g.wd_id);}
   return {title:'Pantheon people'+(a.occupation?' · '+a.occupation:'')+(a.country?' · '+a.country:''),source:'Pantheon 2025 (api.pantheon.world)',
    rows:rows.map(r=>({pantheonId:r.id,name:r.name,wikidata:wd.get(r.id)||null,hpi:r.hpi,languages:r.l,nonEnPageViews:r.non_en_page_views,occupation:r.occupation,
     birthCountry:r.bplace_country,birthPlace:r.bplace_name,birthYear:r.birthyear,deathYear:r.deathyear,gender:r.gender,rank:r.rank}))};
  }),
 tool('occupations','Pantheon\'s occupations with their industry and domain and how many people each holds.',{},async(_a,{http})=>{
  const r=await http.json(API+'/occupation?select=occupation,industry,domain,num_born&order=num_born.desc') as any[];
  return {rows:(r||[]).map(x=>({occupation:x.occupation,industry:x.industry,domain:x.domain,people:x.num_born}))};
 }),
]};
})();
