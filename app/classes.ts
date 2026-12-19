import type {Field,FieldType,Kind} from '@/platform/classes';import type {Layer} from '@/platform/layers';
import {SYSTEM_CLASSES} from '@/app/framework/system-classes';
// This application's native classes: the tables it had before the object model, read as classes (installed into the
// platform by app/application.ts). Their objects live in their own tables; most are read-only through the object model.
// Where each of the framework's system classes sits: its layer and what identifies a record.
const PLACE:Record<string,{layer:Layer;key:string[];filter?:Record<string,string>;as?:string}>={
 class:{layer:'data',key:['type'],as:'domain_class'},field:{layer:'data',key:['type','key'],as:'domain_field'},measure:{layer:'data',key:['key','version']},mapping:{layer:'data',key:['source','type','column_name']},
 source:{layer:'io_in',key:['url'],as:'source_profile'},dataset:{layer:'io_in',key:['id']},file:{layer:'data',key:['key']},
 recipe:{layer:'data',key:['id']},run:{layer:'work',key:['id'],as:'agent_run'},task:{layer:'work',key:['id']},method:{layer:'refine',key:['id']},
 check:{layer:'audit',key:['id']},issue:{layer:'audit',key:['id']},
 page:{layer:'io_out',key:['slug']},api:{layer:'io_out',key:['name'],filter:{kind:'api'}},page_class:{layer:'io_out',key:['name'],filter:{kind:'page_class'}},translation:{layer:'io_out',key:['lang','hash']},
 question:{layer:'io_out',key:['id']},report:{layer:'io_out',key:['id']},
};
const sysType=(t:string):FieldType=>t==='number'?'number':t==='date'?'date':t==='flag'?'flag':t==='json'?'json':t==='list'?'list':'text';
const fl=(key:string,type:FieldType,means:string,more:Partial<Field>={}):Field=>({key,type,means,...more});
export const APP_CLASSES:Record<string,Kind>={};
for(const [name,p] of Object.entries(PLACE)){
 const c=SYSTEM_CLASSES[name];if(!c||c.storage.engine!=='postgres')continue;
 const fields:Field[]=c.fields.map(f=>({key:f.key,type:sysType(f.type),means:f.means,...(f.column?{column:f.column}:{}),...(f.level==='required'?{required:true}:{})}));
 for(const k of p.key)if(!fields.some(f=>(f.column||f.key)===k))fields.unshift({key:k,type:'text',means:'Identifies the record.'});
 APP_CLASSES[p.as||name]={name:p.as||name,layer:p.layer,title:c.label,means:c.means,origin:'platform',fields,history:'none',table:{name:c.storage.table,key:p.key,...(p.filter?{filter:p.filter}:{})},writable:false};
}
Object.assign(APP_CLASSES,{
 source:{name:'source',layer:'io_in',title:'Source',means:'A studied outside source: its specification (operations, parameters, licence) and what its last check found.',origin:'platform',history:'none',writable:false,
  table:{name:'raw_sources',key:['id']},fields:[fl('id','text','The source id.'),fl('spec','json','Its specification.'),fl('problems','list','What its last check found.')]},
 entity:{name:'entity',layer:'data',title:'Entity',means:'A thing in the world the data layer stores, a member of a domain class.',origin:'platform',history:'none',writable:false,
  table:{name:'entities',key:['id']},fields:[fl('id','text','The entity id.'),fl('type','text','Its domain class.'),fl('name','text','Its name.'),fl('description','text','What it is.'),fl('attributes','json','Its attribute values.'),fl('status','text','Its status.'),fl('updated_at','date','Last change.')]},
 value:{name:'value',layer:'data',title:'Value',means:'One measured value of an entity: measure, period, source.',origin:'platform',history:'none',writable:false,
  table:{name:'observations',key:['entity_id','metric']},fields:[fl('entity_id','text','The entity.'),fl('metric','text','The measure.'),fl('value','number','The value.'),fl('period','text','The period it holds for.'),fl('source','text','Where it came from.'),fl('retrieved_at','date','When it was fetched.')]},
 topic:{name:'topic',layer:'io_out',title:'Site map node',means:'A node of the site map: a directory page and what sits under it.',origin:'platform',history:'none',writable:false,
  table:{name:'topics',key:['id']},fields:[fl('id','text','The node id.'),fl('parent_id','text','Its parent node.'),fl('slug','text','Its address.'),fl('name','text','Its name.'),fl('description','text','Its description.'),fl('status','text','Its status.')]},
 decision:{name:'decision',layer:'work',title:'Decision of a topic',means:'How a conflict between a topic\'s brief, the platform\'s rules and the data was settled: what was in conflict, what was decided, why and by whom. A reviewer judges against them; the manager\'s rulings are decisions too. All are kept; written through the tools that record one.',origin:'platform',history:'none',writable:false,
  table:{name:'topic_decisions',key:['n']},fields:[fl('n','number','Its number.'),fl('topic_id','text','The topic.'),fl('at','date','When.'),fl('by','text','Who decided.'),fl('conflict','text','What was in conflict.'),fl('decision','text','What was decided.'),fl('why','text','Why.')]},
} satisfies Record<string,Kind>);
