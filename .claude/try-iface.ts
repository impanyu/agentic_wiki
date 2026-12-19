import {studiedSpec,checkArgs,describeStudied} from '@/app/raw/interface';
const t=async(id:string,op:string,a:any)=>{const s=await studiedSpec(id);if(!s)return console.log(id,'NO SPEC');try{console.log(id,op,'→',JSON.stringify(checkArgs(s,op,a)));}catch(e){console.log(id,op,'✗',(e as Error).message);}};
await t('portal:data.gov.uk','search',{query:'school',count:'5'});
await t('portal:data.gov.uk','search',{query:'school',portal:'evil.com'});
await t('ckan','dataset',{portal:'https://data.gov.uk'});
await t('worldbank','indicator',{bogus:1});
await t('openalex','nope',{});
await t('private:notion','call',{tool:'search'});
const d=describeStudied((await studiedSpec('portal:data.gov.uk'))!);console.log(JSON.stringify(d).slice(0,500));
