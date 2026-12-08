import {sandboxSchema} from './sandbox-contracts';
import {env} from '@/server/runtime';
import {chartSchema,validateChartData} from './chart-contracts';
import {getComponent} from './registry';
import {formSchema} from './contracts';
import type {AnswerPage} from '@/app/page-types';
// A saved page's presentation parts (its main chart with data, a form, a sandboxed panel) are loaded with the page.
export async function hydrateComponents(page:AnswerPage,userId:string){
 const config=page.dynamic;if(!config?.components)return page;
 const front=await getComponent(config.components.frontend,{userId},'frontend_template');
 const f=JSON.parse(front.payload);
 if(config.template==='page-program-v1'){if(f.kind!=='registered'||f.implementation!=='page-view-v1')throw Error('INVALID_TEMPLATE');return page;}
 else if(config.template==='google-drive-folders-v1'){if(f.kind!=='registered'||f.implementation!=='google-drive-folders-v1')throw new Error('INVALID_TEMPLATE');config.driveLabels=f.labels;}
 else if(config.template==='component-sandbox-v1')config.sandbox=sandboxSchema.parse(f);
 else if(config.template==='component-chart-v1'){
  config.chart=chartSchema.parse(f);if(!config.components.data)throw new Error('MISSING_CHART_DATA');
  const data=JSON.parse((await getComponent(config.components.data,{userId},'data')).payload);
  if(typeof data.location!=='string'||!data.location.startsWith('r2://FILES/datasets/'))throw new Error('INVALID_CHART_DATA');
  const file=await (env as unknown as {FILES:R2Bucket}).FILES.get(data.location.slice('r2://FILES/'.length));
  if(!file||file.size>256000)throw new Error('CHART_DATA_UNAVAILABLE');config.dataset=validateChartData(config.chart,await file.json());
 }else if(config.template==='component-form-v1')config.form=formSchema.parse(f);
 else if(f.kind!=='registered'||f.implementation!=='unit-converter-v1')throw new Error('INVALID_TEMPLATE');
 // Only safe presentation is sent to the browser. Backend definitions and credentials stay server-side.
 return page;
}
