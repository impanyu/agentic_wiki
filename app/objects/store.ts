import type {EntityDb} from '@/app/entity-db/client';
import {SYSTEM_CLASSES} from '@/app/framework/system-classes';
// The object model. Everything the platform holds is an object of a class; a class is its fields (data), its actions
// (what can be done to its objects) and the messages its changes send. One set of general actions serves every class:
//   get · list · create · update · delete · history · restore
// A class is its fields and its actions, nothing else: what it sends and listens to are fields of the class object,
// and an approval is a yes/no field of the object that another layer fills in.
// A class's own actions are programs attached to it: the platform's operations (app/jobs/programs.ts, each named
// "<class>.<action>") and jobs an agent wrote and attached (jobs.on_kind + jobs.action) — a job is the method an agent
// can write. An action acts on the whole class (like a static method) or on one object ({id}).
// A job script calls every one of them the same way: <class>.<action>({…}) — city.list({where: …}), source.check({}),
// class.create({data: …}), message.send({topic: …}).
// Classes are objects too, of the class "class": an agent adds a class by creating one, and gets the general actions
// on it at once. Each class belongs to a layer: that layer writes it, the layers above read it.
// Every write names a reason and leaves a change record (object_changes: which fields, from what to what, who, why),
// kept as the class says (full, limited, none); restore puts an object back to an earlier version.
export type Layer='source'|'data'|'refine'|'present'|'audit'|'work';
export const LAYERS:Layer[]=['source','data','refine','present','audit','work'];
export type FieldType='text'|'number'|'date'|'flag'|'list'|'json'|'ref';
const TYPES:FieldType[]=['text','number','date','flag','list','json','ref'];
export type Field={key:string;type:FieldType;means?:string;required?:boolean;unique?:boolean;ref?:string;column?:string;by?:string;needed_for?:string[]};
export type History='full'|'limited'|'none';
export type Kind={name:string;layer:Layer;title:string;means:string;origin:'platform'|'agent';fields:Field[];history:History;
 table?:{name:string;key:string[];filter?:Record<string,string>};layerField?:string;writable:boolean};
// Who is acting: the layers it writes, the layers it reads, and its name for the change record.
export type Caller={writes:string[];sees:string[];by:string};
type Row=Record<string,unknown>;
const NAME=/^[a-z][a-z0-9_]{1,39}$/,ID=/^[A-Za-z0-9][A-Za-z0-9_.:\-]{0,119}$/;
const LIMITED_VERSIONS=20;

// ───────────── the platform's own classes ─────────────
// Where each of the framework's system classes sits: its layer and what identifies a record.
const PLACE:Record<string,{layer:Layer;key:string[];filter?:Record<string,string>;as?:string}>={
 class:{layer:'data',key:['type'],as:'domain_class'},field:{layer:'data',key:['type','key'],as:'domain_field'},measure:{layer:'data',key:['key','version']},mapping:{layer:'data',key:['source','type','column_name']},
 source:{layer:'source',key:['url'],as:'source_profile'},dataset:{layer:'source',key:['id']},file:{layer:'data',key:['key']},
 recipe:{layer:'data',key:['id']},run:{layer:'work',key:['id'],as:'agent_run'},task:{layer:'work',key:['id']},method:{layer:'refine',key:['id']},
 check:{layer:'audit',key:['id']},issue:{layer:'audit',key:['id']},
 page:{layer:'present',key:['slug']},api:{layer:'present',key:['name'],filter:{kind:'api'}},page_class:{layer:'present',key:['name'],filter:{kind:'page_class'}},translation:{layer:'present',key:['lang','hash']},
 question:{layer:'present',key:['id']},report:{layer:'present',key:['id']},
};
const sysType=(t:string):FieldType=>t==='number'?'number':t==='date'?'date':t==='flag'?'flag':t==='json'?'json':t==='list'?'list':'text';
const fl=(key:string,type:FieldType,means:string,more:Partial<Field>={}):Field=>({key,type,means,...more});
const PLATFORM:Record<string,Kind>={};
for(const [name,p] of Object.entries(PLACE)){
 const c=SYSTEM_CLASSES[name];if(!c||c.storage.engine!=='postgres')continue;
 const fields:Field[]=c.fields.map(f=>({key:f.key,type:sysType(f.type),means:f.means,...(f.column?{column:f.column}:{}),...(f.level==='required'?{required:true}:{})}));
 for(const k of p.key)if(!fields.some(f=>(f.column||f.key)===k))fields.unshift({key:k,type:'text',means:'Identifies the record.'});
 PLATFORM[p.as||name]={name:p.as||name,layer:p.layer,title:c.label,means:c.means,origin:'platform',fields,history:'none',table:{name:c.storage.table,key:p.key,...(p.filter?{filter:p.filter}:{})},writable:false};
}
Object.assign(PLATFORM,{
 source:{name:'source',layer:'source',title:'Source',means:'A studied outside source: its specification (operations, parameters, licence) and what its last check found.',origin:'platform',history:'none',writable:false,
  table:{name:'raw_sources',key:['id']},fields:[fl('id','text','The source id.'),fl('spec','json','Its specification.'),fl('problems','list','What its last check found.')]},
 entity:{name:'entity',layer:'data',title:'Entity',means:'A thing in the world the data layer stores, a member of a domain class.',origin:'platform',history:'none',writable:false,
  table:{name:'entities',key:['id']},fields:[fl('id','text','The entity id.'),fl('type','text','Its domain class.'),fl('name','text','Its name.'),fl('description','text','What it is.'),fl('attributes','json','Its attribute values.'),fl('status','text','Its status.'),fl('updated_at','date','Last change.')]},
 value:{name:'value',layer:'data',title:'Value',means:'One measured value of an entity: measure, period, source.',origin:'platform',history:'none',writable:false,
  table:{name:'observations',key:['entity_id','metric']},fields:[fl('entity_id','text','The entity.'),fl('metric','text','The measure.'),fl('value','number','The value.'),fl('period','text','The period it holds for.'),fl('source','text','Where it came from.'),fl('retrieved_at','date','When it was fetched.')]},
 topic:{name:'topic',layer:'present',title:'Site map node',means:'A node of the site map: a directory page and what sits under it.',origin:'platform',history:'none',writable:false,
  table:{name:'topics',key:['id']},fields:[fl('id','text','The node id.'),fl('parent_id','text','Its parent node.'),fl('slug','text','Its address.'),fl('name','text','Its name.'),fl('description','text','Its description.'),fl('status','text','Its status.')]},
 job:{name:'job',layer:'work',layerField:'layer',title:'Job',means:'A stored script of tool calls with triggers (a timer, a message, by hand). Attached to a class (on_kind + action) it is that class\'s own action, called as <class>.<action>({id, …}).',origin:'platform',history:'full',writable:true,
  table:{name:'jobs',key:['id']},fields:[fl('id','text','"<layer>.<name>".',{required:true}),fl('layer','text','The layer it belongs to.'),fl('title','text','What it does.'),fl('description','text','More about it.'),
   fl('script','text','The job script.',{required:true}),fl('triggers','json','When it runs: [{"every":"1h"}], [{"on":"topic"}], [] = by hand or as an action.'),fl('status','text','active or paused.'),
   fl('on_kind','text','The class it is an action of, if any.'),fl('action','text','The action\'s name on that class.'),fl('owner','text','platform, project, or the agent that wrote it.'),
   fl('last_run_at','date','Last run.'),fl('last_status','text','How the last run ended.')]},
 job_run:{name:'job_run',layer:'work',title:'Job run',means:'One run of a job, with its report.',origin:'platform',history:'none',writable:false,
  table:{name:'job_runs',key:['id']},fields:[fl('id','text','The run.'),fl('job_id','text','The job.'),fl('trigger','text','timer, message or manual.'),fl('status','text','ok, failed, stopped, interrupted, running.'),fl('report','json','The report.'),fl('started_at','date','Start.'),fl('finished_at','date','End.')]},
 message:{name:'message',layer:'work',title:'Message',means:'A message that was published (the log of the router).',origin:'platform',history:'none',writable:false,
  table:{name:'platform_events',key:['id']},fields:[fl('id','number','Its number.'),fl('name','text','Its topic.'),fl('payload','json','Its content.'),fl('at','date','When.')]},
 change:{name:'change',layer:'work',title:'Change record',means:'One change to one object: which fields, from what to what, who, why. Written by the platform only.',origin:'platform',history:'none',writable:false,
  table:{name:'object_changes',key:['n']},fields:[fl('n','number','Its number.'),fl('kind','text','The class.'),fl('object_id','text','The object.'),fl('version','number','The version this change made.'),
   fl('action','text','create, update, delete or restore.'),fl('changes','json','Per field: from, to.'),fl('by','text','Who.'),fl('reason','text','Why.'),fl('at','date','When.')]},
} satisfies Record<string,Kind>);
// The class of classes.
const META:Kind={name:'class',layer:'work',layerField:'layer',title:'Class',means:'A class of objects: its layer, its fields, how much history it keeps. Create one to add a class; its objects get the general actions at once.',origin:'platform',history:'full',writable:true,
 fields:[fl('name','text','The class name (lowercase, underscores).',{required:true}),fl('layer','text','The layer that owns it: '+LAYERS.join(', ')+'.',{required:true}),fl('title','text','Its name for people.'),
  fl('means','text','What its objects are and what belongs in it (its scope).'),fl('fields','json','[{key, type: text|number|date|flag|list|json|ref, means, required, unique, ref: "<class>" for type ref}]. A yes/no field another layer fills in (an approval, say): {key: "approved", type: "flag", by: "<the layer that writes it>", means, needed_for: ["<action>", …]} — only that layer sets it (<class>.update), it is cleared when the object changes, and the platform refuses an action in needed_for on an object where it is not true. A layer may add such a field of its own to any class it reads; only that layer changes or removes it.',{required:true}),
  fl('history','text','full, limited (the last '+LIMITED_VERSIONS+' versions; default) or none.'),
  fl('emits','json','The messages it sends besides the automatic <class>.changed: [{topic: "<class>.<event>", means}]. A job may only send declared messages.'),
  fl('subscribes','json','The messages it listens to: [{on: "<topic>", do: "<action of this class>"}]. A message says which class, what happened and which objects (a list). Messages of one topic are merged while they wait; the action then runs once and gets {ids: [the objects named], message}; it decides what to do about them. {settle: "30s"} waits for a burst to end; {paused: true}; [{on, agent: true}] hands the message to the agents of its layer instead.')]};

export async function kindOf(db:EntityDb,name:string):Promise<Kind|null>{
 if(name==='class')return META;if(PLATFORM[name])return PLATFORM[name];
 const r=(await db.query<Row>('select name, layer, title, means, fields, history from object_kinds where name=$1',[name])).rows[0];
 return r?{name:String(r.name),layer:r.layer as Layer,title:String(r.title),means:String(r.means),origin:'agent',fields:(r.fields as Field[])||[],history:r.history as History,writable:true}:null;
}
export async function allKinds(db:EntityDb):Promise<Kind[]>{
 const own=(await db.query<Row>('select name, layer, title, means, fields, history from object_kinds order by name')).rows
  .map(r=>({name:String(r.name),layer:r.layer as Layer,title:String(r.title),means:String(r.means),origin:'agent' as const,fields:(r.fields as Field[])||[],history:r.history as History,writable:true}));
 return [META,...Object.values(PLATFORM),...own];
}
const classOf=(tool:string)=>tool.split('.')[0],actionOf=(tool:string)=>tool.split('.').slice(1).join('.');
async function need(db:EntityDb,name:unknown):Promise<Kind>{
 const k=await kindOf(db,String(name||''));if(!k)throw new Error('No class "'+String(name||'')+'". class.list({}) lists the classes.');return k;
}
const sees=(c:Caller,layer:string)=>c.sees.includes(layer);
function mayRead(c:Caller,k:Kind){if(!k.layerField&&!sees(c,k.layer))throw new Error('Class "'+k.name+'" belongs to the '+k.layer+' layer, which is above yours; ask that layer with a message.');}
function mayWrite(c:Caller,k:Kind,layer:string){
 if(!k.writable)throw new Error('Objects of class "'+k.name+'" are written by the platform\'s own programs'+(k.name==='change'?'':' and that class\'s own actions (class.get({id: "'+k.name+'"}) lists them)')+', not by create, update or delete.');
 if(!c.writes.includes(layer))throw new Error('Class "'+k.name+'"'+(k.layerField?' object':'')+' belongs to the '+layer+' layer; you write '+c.writes.join(' and ')+'. Ask that layer with a message (message.send).');
}

// ───────────── reading ─────────────
const qi=(s:string)=>'"'+s.replace(/"/g,'')+'"';
const colTypes=new Map<string,Map<string,string>>();
async function columns(db:EntityDb,table:string){
 let m=colTypes.get(table);
 if(!m){m=new Map((await db.query<{c:string;t:string}>(`select column_name c, udt_name t from information_schema.columns where table_schema='public' and table_name=$1`,[table])).rows.map(r=>[r.c,r.t]));if(m.size)colTypes.set(table,m);}
 return m;
}
const CASTS=new Set(['text','uuid','int2','int4','int8','float4','float8','numeric','bool','timestamptz','timestamp','date']);
// The fields of a generic object that are columns of their own.
const OWN:Field[]=[fl('id','text','The object id.'),fl('version','number','Its version.'),fl('created_at','date','When created.'),fl('updated_at','date','Last change.'),fl('updated_by','text','Who changed it last.')];
type Ctx={k:Kind;cols:Map<string,string>|null;params:unknown[];checked?:Mark[]};
function fieldOf(x:Ctx,key:string):{f:Field;sql:string;cast:string}{
 const k=x.k;
 // A yes/no field another layer fills in: true while it was set on the object as it is now.
 const m=x.checked?.find(m=>m.name===key);
 if(m){const t=k.table?qi(k.table.name):'objects';
  const id=k.table?(k.table.key.length>1?`concat_ws('|', ${k.table.key.map(c=>t+'.'+qi(c)+'::text').join(', ')})`:`${t}.${qi(k.table.key[0])}::text`):'objects.id';
  const fresh=k.table?(x.cols?.has('updated_at')?` and m.at >= ${t}."updated_at"`:''):' and m.version = objects.version';
  return {f:asField(m),sql:`exists(select 1 from object_marks m where m.kind = '${k.name}' and m.object_id = ${id} and m.mark = '${key}'${fresh})`,cast:'bool'};}
 if(k.table){
  const f=k.fields.find(f=>f.key===key);const col=f&&(f.column||f.key);const t=col&&x.cols?.get(col);
  if(!f||!t)throw new Error('Class "'+k.name+'" has no field "'+key+'". Its fields: '+k.fields.filter(f=>x.cols?.has(f.column||f.key)).map(f=>f.key).join(', ')+'.');
  return {f,sql:qi(col!),cast:CASTS.has(t)?t:''};
 }
 const own=OWN.find(f=>f.key===key);if(own)return {f:own,sql:qi(key),cast:own.type==='number'?'int4':own.type==='date'?'timestamptz':'text'};
 const f=k.fields.find(f=>f.key===key);if(!f)throw new Error('Class "'+k.name+'" has no field "'+key+'". Its fields: id, '+k.fields.map(f=>f.key).join(', ')+'.');
 const j=`data->'${key}'`,t=`data->>'${key}'`;
 return f.type==='number'?{f,sql:`(case when jsonb_typeof(${j})='number' then (${t})::float8 end)`,cast:'float8'}:f.type==='flag'?{f,sql:`(case when jsonb_typeof(${j})='boolean' then (${t})::boolean end)`,cast:'bool'}
  :f.type==='list'||f.type==='json'?{f,sql:j,cast:''}:{f,sql:t,cast:'text'};
}
export const GENERAL=['get','list','create','update','delete','history','restore'];
const OPS_=['eq','ne','gt','gte','lt','lte','in','contains','prefix','empty'];
function cond(x:Ctx,where:unknown):string{
 if(where===undefined||where===null)return 'true';
 if(typeof where!=='object'||Array.isArray(where))throw new Error('where is an object: {field: value} or {field: {gt: 5}}; operators: '+OPS_.join(', ')+'; {or: [{…}, {…}]} for alternatives.');
 const parts:string[]=[];const p=(v:unknown)=>{x.params.push(v);return '$'+x.params.length;};
 for(const [key,raw] of Object.entries(where as Row)){
  if(key==='or'){if(!Array.isArray(raw)||!raw.length)throw new Error('or is a list of conditions.');parts.push('('+raw.map(w=>cond(x,w)).join(' or ')+')');continue;}
  const {f,sql,cast}=fieldOf(x,key);
  const ops:Row=raw!==null&&typeof raw==='object'&&!Array.isArray(raw)?raw as Row:{eq:raw};
  for(const [op,v] of Object.entries(ops)){
   const complex=f.type==='json'||f.type==='list';
   if(op==='empty'){const e=complex&&!x.k.table?`(${sql} is null or ${sql} in ('null'::jsonb,'[]'::jsonb,'{}'::jsonb))`:cast==='text'||!cast?`(${sql} is null or ${sql}::text = '')`:`${sql} is null`;parts.push(v?e:'not '+e);continue;}
   if(op==='contains'&&f.type==='list'&&!x.k.table){parts.push(`${sql} @> ${p(JSON.stringify([v]))}::jsonb`);continue;}
   if(complex)throw new Error('Field "'+key+'" is a '+f.type+': it can be tested with empty'+(f.type==='list'&&!x.k.table?' and contains':'')+' only.');
   const val=(v:unknown)=>cast?`${p(f.type==='date'&&!x.k.table?isoDate(v,key):v)}::${cast}`:`${p(String(v))}::text`;const lhs=cast?sql:sql+'::text';
   if(op==='eq'||op==='ne'){parts.push(v===null?`${sql} is ${op==='eq'?'':'not '}null`:op==='eq'?`${lhs} = ${val(v)}`:`${lhs} is distinct from ${val(v)}`);continue;}
   if(op==='in'){if(!Array.isArray(v)||!v.length||v.length>500)throw new Error('in takes a list of 1 to 500 values.');parts.push(`${lhs} in (${v.map(val).join(', ')})`);continue;}
   if(op==='gt'||op==='gte'||op==='lt'||op==='lte'){parts.push(`${lhs} ${({gt:'>',gte:'>=',lt:'<',lte:'<='})[op]} ${val(v)}`);continue;}
   if(op==='contains'||op==='prefix'){parts.push(`${sql}::text ilike ${p((op==='contains'?'%':'')+String(v).replace(/[\\%_]/g,m=>'\\'+m)+'%')}`);continue;}
   throw new Error('Unknown operator "'+op+'" on "'+key+'". Operators: '+OPS_.join(', ')+'.');
  }
 }
 return parts.length?parts.join(' and '):'true';
}
function isoDate(v:unknown,key:string):string{const d=new Date(String(v));if(!v||Number.isNaN(d.getTime()))throw new Error('"'+key+'" is a date (for example 2026-01-31 or 2026-01-31T12:00:00Z).');return d.toISOString();}
async function ctxOf(db:EntityDb,k:Kind):Promise<Ctx&{from:string;base:string}>{
 const checked=await checkedFields(db,k);
 if(k.table){const cols=await columns(db,k.table.name);const params:unknown[]=[];
  const base=Object.entries(k.table.filter||{}).map(([c,v])=>{params.push(v);return `${qi(c)} = $${params.length}`;}).join(' and ')||'true';
  return {k,cols,params,checked,from:qi(k.table.name),base};}
 return {k,cols:null,params:[k.name],checked,from:'objects',base:'kind = $1'};
}
const idOf=(k:Kind,r:Row)=>k.table?k.table.key.map(c=>String(r[c]??'')).join('|'):String(r.id);
const iso=(v:unknown)=>v instanceof Date?v.toISOString():v;
function shape(k:Kind,r:Row,only?:string[]):Row{
 if(k.table){const o:Row={id:idOf(k,r)};for(const f of k.fields){const c=f.column||f.key;if(c in r&&(!only||only.includes(f.key)))o[f.key]=iso(r[c]);}return o;}
 const data=(r.data as Row)||{};const o:Row={id:r.id,version:r.version,updated_at:iso(r.updated_at),updated_by:r.updated_by};
 for(const f of k.fields)if(f.key in data&&(!only||only.includes(f.key)))o[f.key]=data[f.key];
 return o;
}
function keyCond(x:Ctx,id:string):string{
 const k=x.k;if(!k.table){x.params.push(id);return 'id = $'+x.params.length;}
 const parts=k.table.key.length>1?id.split('|'):[id];if(parts.length!==k.table.key.length)throw new Error('An id of class "'+k.name+'" is '+k.table.key.join('|')+'.');
 return k.table.key.map((c,i)=>{const t=x.cols?.get(c)||'text';x.params.push(parts[i]);return CASTS.has(t)?`${qi(c)} = $${x.params.length}::${t}`:`${qi(c)}::text = $${x.params.length}`;}).join(' and ');
}
async function readOne(db:EntityDb,k:Kind,id:string):Promise<Row|null>{
 const x=await ctxOf(db,k);const where=keyCond(x,id);
 try{return (await db.query<Row>(`select * from ${x.from} where ${x.base} and ${where} limit 1`,x.params)).rows[0]||null;}
 catch(e){if(/invalid input syntax/.test(String((e as Error).message)))return null;throw e;}
}

// A class as its users see it: fields, what may be done, its own actions.
export async function describe(db:EntityDb,c:Caller,a:{name?:string}):Promise<unknown>{
 const {OPS}=await import('@/app/jobs/programs');
 const jobs=(await db.query<{id:string;on_kind:string;action:string;title:string;layer:string}>(`select id, on_kind, action, title, layer from jobs where on_kind is not null and action is not null`)).rows;
 const actions=(name:string)=>[
  ...Object.entries(OPS).filter(([op])=>classOf(op)===name).map(([op,o])=>({action:actionOf(op),does:o.title,on:o.id==='required'?'one object ({id})':o.id==='optional'?'one object ({id}) or the whole class':'the whole class',by:'platform',layer:o.layer})),
  ...jobs.filter(j=>j.on_kind===name).map(j=>({action:j.action,does:j.title,on:'one object ({id}) or the whole class',by:'job '+j.id,layer:j.layer}))];
 if(!a.name){
  const kinds=(await allKinds(db)).filter(k=>k.layerField||sees(c,k.layer));
  return {classes:kinds.map(k=>({class:k.name,layer:k.layerField?'(each object names its layer)':k.layer,is:k.title,means:k.means.slice(0,160),by:k.origin,actions:actions(k.name).map(x=>x.action)})),
   general:'On every class: get, list, history; on classes you write: create, update, delete, restore; plus each class\'s own actions. In a job script: <class>.<action>({…}), for example city.list({where: {…}}) or source.check({}). class.get({id: "<class>"}) gives a class\'s fields and actions.',
   you:{write:c.writes,read:c.sees}};
 }
 const k=await need(db,a.name);mayRead(c,k);
 const n=k.table?null:k.name==='class'?null:Number((await db.query<{n:number}>('select count(*)::int n from objects where kind=$1',[k.name])).rows[0]?.n||0);
 return {class:k.name,layer:k.layerField?'each object names its layer ('+k.layerField+')':k.layer,is:k.title,means:k.means,by:k.origin,
  fields:[...(k.table||k.name==='class'?[]:[{key:'id',type:'text',means:'The object id (given at create, or assigned).'}]),...k.fields.map(f=>({key:f.key,type:f.type,...(f.ref?{ref:f.ref}:{}),...(f.required?{required:true}:{}),...(f.unique?{unique:true}:{}),means:f.means||''})),...(await checkedFields(db,k)).map(asField)],
  general:{read:['get','list','history'],write:k.writable?(k.layerField||c.writes.includes(k.layer)?['create','update','delete','restore']:[]):[]},
  history:k.history,...(n===null?{}:{objects:n}),...(await wiring(db,k)),actions:actions(k.name).map(x=>({...x,call:k.name+'.'+x.action+'({…})'})),
  call:'In a job script: '+k.name+'.list({where: {…}}), '+k.name+'.get({id: "…"})'+(k.writable?', '+k.name+'.create({id: "…", data: {…}, reason: "…"}), '+k.name+'.update({id, data, reason}), '+k.name+'.delete({id, reason}), '+k.name+'.restore({id, version, reason})':'')+', '+k.name+'.history({id}).'};
}
export async function get(db:EntityDb,c:Caller,a:{class?:string;id?:string}):Promise<unknown>{
 const k=await need(db,a.class);mayRead(c,k);const id=String(a.id??'');
 if(k.name==='class')return describe(db,c,{name:id});
 const r=await readOne(db,k,id);if(!r||(k.layerField&&!sees(c,String((k.table?r:(r.data as Row)||{})[k.layerField]))))return null;
 return {...shape(k,r),...((await checkedOf(db,k,[r])).get(idOf(k,r))||{})};
}
// What a class sends and what it listens to.
async function wiring(db:EntityDb,k:Kind){
 const w=await readWiring(db,k.name);
 return {emits:[...(k.writable?[{topic:k.name+'.changed',means:'An object was created, updated or deleted (target: its id).',by:'platform'}]:[]),
  ...(w.marks.length?[{topic:k.name+'.marked',means:'A field another layer fills in was set on an object (target: its id; the field and its value are in the message).',by:'platform'}]:[]),
  ...Object.entries(PLATFORM_MESSAGES).filter(([,m])=>m.class===k.name).map(([topic,m])=>({topic,means:m.means,by:'platform'})),...w.emits.map(e=>({...e,by:'declared'}))],subscribes:w.subscribes};
}
// The whole wiring: every message, who sends it, who listens — and what does not connect.
export async function messageMap(db:EntityDb):Promise<unknown>{
 const rows=(await db.query<{name:string;emits:Emit[];subscribes:Sub[]}>('select name, emits, subscribes from class_wiring')).rows;
 const jobs=(await db.query<{id:string;triggers:{on?:string}[];description:string}>(`select id, triggers, description from jobs where status='active' and triggers::text like '%"on"%'`)).rows.filter(j=>!j.description.startsWith('Kept by class'));
 const topics=new Map<string,{sent_by:string;means:string;listeners:Row[]}>();
 const at=(t:string)=>{if(!topics.has(t))topics.set(t,{sent_by:'',means:'',listeners:[]});return topics.get(t)!;};
 for(const [t,m] of Object.entries(PLATFORM_MESSAGES))Object.assign(at(t),{sent_by:m.class+' (platform)',means:m.means});
 for(const r of rows)for(const e of r.emits)Object.assign(at(e.topic),{sent_by:r.name,means:e.means});
 for(const r of rows)for(const x of r.subscribes)at(x.on).listeners.push({class:r.name,...(x.agent?{agent:true}:{do:x.do}),...(x.paused?{paused:true}:{})});
 for(const j of jobs)for(const t of j.triggers)if(t.on)at(t.on).listeners.push({job:j.id});
 const problems:string[]=[];
 for(const [t,v] of topics){
  if(!v.sent_by&&t.endsWith('.marked')&&await kindOf(db,t.slice(0,-7)))Object.assign(v,{sent_by:t.slice(0,-7)+' (automatic)',means:'A field another layer fills in was set on an object.'});
  if(!v.sent_by){if(t.endsWith('.changed')&&await kindOf(db,t.slice(0,-8)))Object.assign(v,{sent_by:t.slice(0,-8)+' (automatic)',means:'An object was created, updated or deleted.'});
   else if(!t.endsWith('.*'))problems.push('"'+t+'" is listened to but no class sends it.');}
  if(!v.listeners.length&&!PLATFORM_MESSAGES[t])problems.push('"'+t+'" is declared but nothing listens to it.');
 }
 return {messages:[...topics.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([topic,v])=>({topic,...v})),problems};
}
const AGG=['count','sum','avg','min','max'];
export type ListArgs={class?:string;where?:unknown;q?:string;sort?:unknown;limit?:number;offset?:number;fields?:unknown;count?:boolean;group?:unknown;agg?:unknown};
export async function list(db:EntityDb,c:Caller,a:ListArgs):Promise<unknown>{
 const k=await need(db,a.class);mayRead(c,k);
 if(k.name==='class'){const w=(a.where||{}) as Row;const all=((await describe(db,c,{})) as {classes:Row[]}).classes;
  const rows=all.filter(r=>(!w.layer||r.layer===w.layer)&&(!w.by||r.by===w.by)&&(!a.q||(String(r.class)+' '+String(r.is)+' '+String(r.means)).toLowerCase().includes(String(a.q).toLowerCase())));return {rows,total:rows.length};}
 const x=await ctxOf(db,k);const conds=[x.base,cond(x,a.where)];
 if(k.layerField){x.params.push(c.sees);conds.push(`${fieldOf(x,k.layerField).sql} = any($${x.params.length}::text[])`);}
 if(a.q&&String(a.q).trim()){const texts=k.fields.filter(f=>f.type==='text'&&(!k.table||x.cols?.has(f.column||f.key)));
  if(!texts.length)throw new Error('Class "'+k.name+'" has no text field to search with q.');
  x.params.push('%'+String(a.q).trim().replace(/[\\%_]/g,m=>'\\'+m)+'%');const n=x.params.length;
  conds.push('('+[...(k.table?[]:['id']),...texts.map(f=>fieldOf(x,f.key).sql)].map(s=>`${s}::text ilike $${n}`).join(' or ')+')');}
 const where=conds.join(' and ');
 const names=(v:unknown,what:string):string[]=>{if(v===undefined||v===null)return [];if(!Array.isArray(v)||v.some(s=>typeof s!=='string'))throw new Error(what+' is a list of field names.');return v as string[];};
 const group=names(a.group,'group');
 if(group.length||a.agg){
  const sel:string[]=[];const gs=group.map(g=>{const s=fieldOf(x,g).sql;sel.push(`${s} as ${qi(g)}`);return s;});
  const agg=(a.agg&&typeof a.agg==='object'&&!Array.isArray(a.agg)?a.agg:{n:'count'}) as Record<string,unknown>;
  for(const [as,spec] of Object.entries(agg)){
   if(!NAME.test(as)&&as!=='n')throw new Error('agg names are lowercase words: {total: "sum:population"}.');
   const [fn,field]=String(spec).split(':');if(!AGG.includes(fn))throw new Error('agg is {name: "count"} or {name: "sum:field"}; functions: '+AGG.join(', ')+'.');
   if(fn==='count'&&!field){sel.push(`count(*)::int as ${qi(as)}`);continue;}
   const f=fieldOf(x,field||'');if((fn==='sum'||fn==='avg')&&f.f.type!=='number')throw new Error(fn+' needs a number field; "'+field+'" is '+f.f.type+'.');
   sel.push(fn==='count'?`count(${f.sql})::int as ${qi(as)}`:fn==='sum'||fn==='avg'?`${fn}(${f.sql})::float8 as ${qi(as)}`:`${fn}(${f.sql}) as ${qi(as)}`);
  }
  const lim=Math.min(500,Math.max(1,Number(a.limit)||100));
  const rows=(await db.query<Row>(`select ${sel.join(', ')} from ${x.from} where ${where}${gs.length?' group by '+gs.join(', ')+' order by '+gs.join(', '):''} limit ${lim}`,x.params)).rows;
  return {rows:rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,iso(v)])))};
 }
 const sort=names(typeof a.sort==='string'?[a.sort]:a.sort,'sort').map(s=>{const desc=s.startsWith('-');const f=fieldOf(x,desc?s.slice(1):s);
  if(f.f.type==='json'||f.f.type==='list')throw new Error('Cannot sort by "'+s+'" (a '+f.f.type+').');return f.sql+(desc?' desc nulls last':' asc nulls last');});
 const order=sort.length?sort.join(', '):k.table?k.table.key.map(qi).join(', '):'updated_at desc';
 const only=names(a.fields,'fields');for(const f of only)if(f!=='id')fieldOf(x,f);
 const lim=Math.min(500,Math.max(1,Number(a.limit)||50)),offs=Math.max(0,Math.floor(Number(a.offset)||0));
 const raw=(await db.query<Row>(`select * from ${x.from} where ${where} order by ${order} limit ${lim} offset ${offs}`,x.params)).rows;const set=await checkedOf(db,k,raw);
 const rows=raw.map(r=>({...shape(k,r,only.length?only:undefined),...Object.fromEntries(Object.entries(set.get(idOf(k,r))||{}).filter(([f])=>!only.length||only.includes(f)))}));
 const out:Row={rows};if(rows.length===lim)out.more='offset: '+(offs+lim);
 if(a.count)out.total=Number((await db.query<{n:number}>(`select count(*)::int n from ${x.from} where ${where}`,x.params)).rows[0]?.n||0);
 return out;
}

// ───────────── writing ─────────────
// How each writable class is stored: read the current state, save a new one, remove it.
type Store={read(db:EntityDb,id:string):Promise<Row|null>;save(db:EntityDb,id:string,data:Row,cur:Row|null,by:string,version:number):Promise<void>;remove(db:EntityDb,id:string):Promise<void>;layer?(data:Row):string};
const genericStore=(k:Kind):Store=>({
 ...(k.layerField?{layer:(d:Row)=>String(d[k.layerField!]||'')}:{}),
 read:async(db,id)=>{const r=(await db.query<Row>('select data, version from objects where kind=$1 and id=$2',[k.name,id])).rows[0];return r?{...(r.data as Row),__version:r.version}:null;},
 save:async(db,id,data,cur,by,version)=>{
  if(!cur){await db.query(`insert into objects(kind,id,data,version,created_by,updated_by) values ($1,$2,$3::jsonb,$4,$5,$5)`,[k.name,id,JSON.stringify(data),version,by]);return;}
  const r=await db.query(`update objects set data=$3::jsonb, version=$4, updated_by=$5, updated_at=now() where kind=$1 and id=$2 and version=$6 returning id`,[k.name,id,JSON.stringify(data),version,by,cur.__version]);
  if(!r.rows.length)throw new Error('"'+id+'" was changed by someone else at the same moment; read it again and retry.');},
 remove:async(db,id)=>{await db.query('delete from objects where kind=$1 and id=$2',[k.name,id]);},
});
const classStore:Store={
 read:async(db,id)=>{const w=await readWiring(db,id);const wiring={...(w.emits.length?{emits:w.emits}:{}),...(w.subscribes.length?{subscribes:w.subscribes}:{})};const extra=w.marks.map(asField);
  const p=id==='class'?META:PLATFORM[id];if(p)return {name:id,layer:p.layerField?'work':p.layer,title:p.title,means:p.means,fields:[...p.fields,...extra],history:p.history,...wiring};
  const r=(await db.query<Row>('select layer, title, means, fields, history from object_kinds where name=$1',[id])).rows[0];return r?{name:id,...r,fields:[...((r.fields as Field[])||[]),...extra],...wiring}:null;},
 layer:d=>String(d.layer||''),
 save:async(db,id,data,cur,by)=>{
  if(!NAME.test(id))throw new Error('A class name is 2 to 40 lowercase letters, digits or underscores, starting with a letter.');
  const own=id==='class'?META:PLATFORM[id];
  if(own){ // One of the platform's own classes: only what it listens to and sends can be changed.
   const marks=checkedIn(data.fields,id,own.fields.map(f=>f.key));
   for(const f of ['layer','title','means','history'])if(!same(data[f],cur?.[f]))throw new Error('"'+id+'" is one of the platform\'s own classes: only what it listens to and sends (subscribes, emits) and the fields another layer fills in (by) can be changed.');
   if(!same(plain(data.fields),plain(cur?.fields)))throw new Error('"'+id+'" is one of the platform\'s own classes: its own fields stay as they are; send them unchanged and add only fields with by.');
   await saveWiring(db,own,data.emits,data.subscribes,by,marks);return;}
  if(!LAYERS.includes(data.layer as Layer))throw new Error('layer is one of '+LAYERS.join(', ')+'.');
  if(cur&&cur.layer!==data.layer)throw new Error('A class does not move to another layer.');
  const history=String(data.history||'limited');if(!['full','limited','none'].includes(history))throw new Error('history is full, limited or none.');
  const all=data.fields;if(!Array.isArray(all))throw new Error('fields is a list of 1 to 150 fields: [{key, type, means}].');
  const fields=(all as Row[]).filter(f=>!isChecked(f));if(!fields.length||fields.length>150)throw new Error('fields is a list of 1 to 150 fields: [{key, type, means}].');
  const seen=new Set<string>();const clean:Field[]=[];
  for(const raw of fields as Row[]){
   if(raw?.needed_for!==undefined&&raw?.needed_for!==null)throw new Error('Field "'+String(raw?.key||'')+'": needed_for belongs to a yes/no field that names who fills it in (by: "<layer>").');
   const key=String(raw?.key||''),type=String(raw?.type||'text') as FieldType;
   if(!NAME.test(key)||OWN.some(o=>o.key===key))throw new Error('Field key "'+key+'": 2 to 40 lowercase letters, digits or underscores, and not one of id, version, created_at, updated_at, updated_by.');
   if(seen.has(key))throw new Error('Field "'+key+'" is named twice.');seen.add(key);
   if(!TYPES.includes(type))throw new Error('Field "'+key+'": type is one of '+TYPES.join(', ')+'.');
   if(type==='ref'){const to=String(raw.ref||'');if(to!==id&&!await kindOf(db,to))throw new Error('Field "'+key+'" is a ref: name the class it points to with ref (no class "'+to+'").');}
   if(raw.unique&&(type==='json'||type==='list'))throw new Error('Field "'+key+'": a '+type+' cannot be unique.');
   clean.push({key,type,means:String(raw.means||'').slice(0,500),...(raw.required?{required:true}:{}),...(raw.unique?{unique:true}:{}),...(type==='ref'?{ref:String(raw.ref)}:{})});
  }
  if(cur){const n=Number((await db.query<{n:number}>('select count(*)::int n from objects where kind=$1',[id])).rows[0]?.n||0);
   if(n)for(const old of ((cur.fields as Field[])||[]).filter(f=>!f.by)){const now=clean.find(f=>f.key===old.key);
    if(!now)throw new Error('Field "'+old.key+'" cannot be removed while the class has objects ('+n+').');
    if(now.type!==old.type)throw new Error('Field "'+old.key+'" cannot change type while the class has objects ('+n+').');}
   if(n)for(const f of clean)if(f.required&&!((cur.fields as Field[])||[]).some(o=>o.key===f.key&&o.required))throw new Error('Field "'+f.key+'" cannot become required while the class has objects ('+n+'): add it as optional and fill it first.');}
  await db.query(`insert into object_kinds(name,layer,title,means,fields,history,owner,updated_by) values ($1,$2,$3,$4,$5::jsonb,$6,$7,$7)
   on conflict (name) do update set title=excluded.title, means=excluded.means, fields=excluded.fields, history=excluded.history, updated_by=excluded.updated_by, updated_at=now()`,
   [id,data.layer,String(data.title||id).slice(0,120),String(data.means||'').slice(0,4000),JSON.stringify(clean),history,by]);
  // A new class whose wiring is refused is not left behind half-made.
  try{await saveWiring(db,{name:id,layer:data.layer as Layer,title:'',means:'',origin:'agent',fields:clean,history:history as History,writable:true},data.emits,data.subscribes,by,checkedIn(all,id,clean.map(f=>f.key)));}
  catch(e){if(!cur)await db.query('delete from object_kinds where name=$1',[id]);throw e;}},
 remove:async(db,id)=>{if(id==='class'||PLATFORM[id])throw new Error('"'+id+'" is one of the platform\'s own classes.');const n=Number((await db.query<{n:number}>('select count(*)::int n from objects where kind=$1',[id])).rows[0]?.n||0);
  if(n)throw new Error('Class "'+id+'" still has '+n+' objects; delete them first.');
  await db.query('delete from jobs where description=$1',[keptBy(id)]);await db.query('delete from class_wiring where name=$1',[id]);await db.query('delete from object_kinds where name=$1',[id]);},
};
const JOB_FIELDS=['layer','title','description','script','triggers','status','on_kind','action'];
const jobStore:Store={
 read:async(db,id)=>{const r=(await db.query<Row>('select layer, title, description, script, triggers, status, on_kind, action, owner from jobs where id=$1',[id])).rows[0];return r||null;},
 layer:d=>String(d.layer||''),
 save:async(db,id,data,cur,by)=>{
  const onKind=data.on_kind?String(data.on_kind):null,action=data.action?String(data.action):null;
  if(!!onKind!==!!action)throw new Error('An action job names both on_kind (the class) and action (its name on that class).');
  if(onKind){if(!await kindOf(db,onKind))throw new Error('on_kind: no class "'+onKind+'".');if(!NAME.test(action!))throw new Error('action is a lowercase name, for example refresh.');
   const {OPS}=await import('@/app/jobs/programs');if(GENERAL.includes(action!)||Object.keys(OPS).includes(onKind+'.'+action))throw new Error('Class "'+onKind+'" already has an action "'+action+'" of the platform.');
   if((await db.query('select 1 from jobs where on_kind=$1 and action=$2 and id<>$3',[onKind,action,id])).rows.length)throw new Error('Class "'+onKind+'" already has an action "'+action+'".');}
  const {setJob}=await import('@/app/jobs/store');
  const r=await setJob(db,{id,layer:String(data.layer||''),title:String(data.title||''),description:String(data.description||''),script:String(data.script||''),triggers:data.triggers??[],status:String(data.status||'active'),by});
  if(!r.ok)throw new Error('The job was not saved. '+(r.problems||[]).join(' '));
  await db.query('update jobs set on_kind=$2, action=$3 where id=$1',[id,onKind,action]);void cur;},
 remove:async(db,id)=>{const r=await db.query(`delete from jobs where id=$1 and owner not in ('platform','project') returning id`,[id]);
  if(!r.rows.length)throw new Error('"'+id+'" is one of the platform\'s own jobs: pause it (status: "paused") instead of deleting it.');},
};
// The messages the platform itself sends.
export const PLATFORM_MESSAGES:Record<string,{class:string;means:string}>={
 'data.changed':{class:'domain_class',means:'A domain class got new data (target: the class).'},
 'job.done':{class:'job',means:'A job run ended well.'},'job.failed':{class:'job',means:'A job run failed or stopped itself.'},
 'task.done':{class:'task',means:'An agent finished a task.'},'task.failed':{class:'task',means:'An agent\'s task failed.'}};
const TOPIC=/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
export async function topicKnown(db:EntityDb,topic:string):Promise<boolean>{
 if(PLATFORM_MESSAGES[topic])return true;
 if(topic.endsWith('.changed')&&await kindOf(db,topic.slice(0,-8)))return true;
 if(topic.endsWith('.marked')&&await kindOf(db,topic.slice(0,-7)))return true;
 return !!(await db.query(`select 1 from class_wiring where emits @> $1::jsonb limit 1`,[JSON.stringify([{topic}])])).rows.length;
}
// A yes/no field another layer fills in (kept as a "mark" on the object's version): its name, the layer that writes it,
// the actions that need it to be true.
export type Mark={name:string;by:string;means:string;needed_for:string[]};
const isChecked=(f:Row|Field|null|undefined)=>!!f&&(f as Row).by!==undefined&&(f as Row).by!==null&&(f as Row).by!=='';
const asField=(m:Mark):Field=>({key:m.name,type:'flag',means:m.means,by:m.by,...(m.needed_for?.length?{needed_for:m.needed_for}:{})});
// The fields of a class that are its own, as comparable text.
const plain=(v:unknown)=>Array.isArray(v)?(v as Row[]).filter(f=>!isChecked(f)).map(f=>[f?.key,f?.type||'text',f?.means||'',!!f?.required,!!f?.unique,f?.ref||''].join('|')):[];
function checkedIn(fields:unknown,cls:string,taken:string[]=[]):Mark[]{
 if(!Array.isArray(fields))return [];const out:Mark[]=[];
 for(const m of (fields as Row[]).filter(isChecked)){const name=String(m.key||''),by=String(m.by);
  if(!NAME.test(name)||OWN.some(o=>o.key===name))throw new Error('Field key "'+name+'": 2 to 40 lowercase letters, digits or underscores, for example approved.');
  if(!LAYERS.includes(by as Layer))throw new Error('Field "'+name+'": by is the layer that fills it in ('+LAYERS.join(', ')+').');
  if(String(m.type||'flag')!=='flag')throw new Error('Field "'+name+'" is filled in by another layer (by): it is a yes/no field (type: "flag").');
  if(out.some(x=>x.name===name)||taken.includes(name))throw new Error('Field "'+name+'" is named twice.');
  const nf=m.needed_for===undefined||m.needed_for===null?[]:m.needed_for;if(!Array.isArray(nf)||nf.some(a=>typeof a!=='string'||!NAME.test(a)))throw new Error('Field "'+name+'": needed_for is a list of action names of class "'+cls+'".');
  out.push({name,by,means:String(m.means||'').slice(0,500),needed_for:nf as string[]});}
 if(out.length>20)throw new Error('A class has at most 20 fields filled in by other layers.');
 return out;
}
async function checkedFields(db:EntityDb,k:Kind):Promise<Mark[]>{return k.name==='class'?[]:(await readWiring(db,k.name)).marks;}
type Emit={topic:string;means:string};type Sub={on:string;do?:string;agent?:boolean;settle?:string;paused?:boolean};
const keptBy=(cls:string)=>'Kept by class "'+cls+'": change what the class listens to (class.update, subscribes), not this job.';
// What a class sends and listens to, checked; each thing it listens to gets a queue (a job the platform keeps).
async function saveWiring(db:EntityDb,cls:Kind,emitsIn:unknown,subsIn:unknown,by:string,marks:Mark[]=[]):Promise<void>{
 const emits:Emit[]=[],subs:Sub[]=[];
 if(emitsIn!==undefined&&emitsIn!==null){if(!Array.isArray(emitsIn)||emitsIn.length>50)throw new Error('emits is a list of up to 50 messages: [{topic: "'+cls.name+'.<event>", means}].');
  for(const e of emitsIn as Row[]){const topic=String(e?.topic||'');
   if(!TOPIC.test(topic)||topic.split('.')[0]!==cls.name)throw new Error('A message of class "'+cls.name+'" has a topic "'+cls.name+'.<event>" (got "'+topic+'").');
   if(PLATFORM_MESSAGES[topic]||topic.endsWith('.changed'))throw new Error('"'+topic+'" is sent by the platform itself; leave it out.');
   if(emits.some(x=>x.topic===topic))throw new Error('"'+topic+'" is named twice.');emits.push({topic,means:String(e.means||'').slice(0,500)});}}
 if(subsIn!==undefined&&subsIn!==null){if(!Array.isArray(subsIn)||subsIn.length>50)throw new Error('subscribes is a list of up to 50: [{on: "<topic>", do: "<action>"}] or [{on, agent: true}].');
  if((subsIn as unknown[]).length&&cls.layerField)throw new Error('Class "'+cls.name+'" has no layer of its own; a job with a trigger listens instead.');
  for(const x of subsIn as Row[]){const on=String(x?.on||''),action=String(x?.do||''),agent=x?.agent===true;
   if(!TOPIC.test(on))throw new Error('on is a message topic "<class>.<event>", for example city.changed (got "'+on+'").');
   if(agent===!!action)throw new Error('Listening to "'+on+'": name either do (an action of class "'+cls.name+'") or agent: true.');
   if(subs.some(y=>y.on===on&&(y.do||'')===action))throw new Error('"'+on+'" → '+(action||'agent')+' is named twice.');
   subs.push({on,...(agent?{agent:true}:{do:action}),...(x.settle?{settle:String(x.settle)}:{}),...(x.paused?{paused:true}:{})});}}
 const {setJob}=await import('@/app/jobs/store');const ids:string[]=[];
 for(const x of subs){
  const id=cls.layer+'.on_'+cls.name+'_'+x.on.replace('.','_')+'_'+(x.agent?'agent':x.do);ids.push(id);const call=cls.name+'.'+x.do;
  const script=x.agent?`let sent = 0\nfor (t of args.message.targets) { message.send({topic: "${x.on}", to: "${cls.layer}", target: t, body: {about: "${cls.name}", merged: args.message.merged}})\nsent = sent + 1 }\nreturn {sent: sent}\n`
   :`return ${call}({ids: args.message.targets, message: args.message})\n`;
  const r=await setJob(db,{id,layer:cls.layer,title:'When '+x.on+': '+(x.agent?'the '+cls.layer+' agents':call),description:keptBy(cls.name),script,triggers:[{on:x.on,merge:'topic',max:50,...(x.settle?{settle:x.settle}:{})}],status:x.paused?'paused':'active',by});
  if(!r.ok)throw new Error('Listening to "'+x.on+'" was not saved. '+(r.problems||[]).join(' '));
 }
 await db.query('delete from jobs where description=$1 and not (id = any($2::text[]))',[keptBy(cls.name),ids]);
 await db.query('delete from object_marks where kind=$1 and not (mark = any($2::text[]))',[cls.name,marks.map(m=>m.name)]);
 await db.query(`insert into class_wiring(name,emits,subscribes,marks) values ($1,$2::jsonb,$3::jsonb,$4::jsonb) on conflict (name) do update set emits=excluded.emits, subscribes=excluded.subscribes, marks=excluded.marks`,[cls.name,JSON.stringify(emits),JSON.stringify(subs),JSON.stringify(marks)]);
}
async function readWiring(db:EntityDb,name:string):Promise<{emits:Emit[];subscribes:Sub[];marks:Mark[]}>{
 const r=(await db.query<{emits:Emit[];subscribes:Sub[];marks:Mark[]}>('select emits, subscribes, marks from class_wiring where name=$1',[name])).rows[0];return {emits:r?.emits||[],subscribes:r?.subscribes||[],marks:r?.marks||[]};
}
const storeOf=(k:Kind):Store=>k.name==='class'?classStore:k.name==='job'?jobStore:genericStore(k);
const writableFields=(k:Kind)=>k.name==='job'?k.fields.filter(f=>JOB_FIELDS.includes(f.key)):k.fields;

// One value of one field, checked and normalized.
async function value(db:EntityDb,k:Kind,f:Field,v:unknown):Promise<unknown>{
 const bad=(what:string)=>new Error('"'+f.key+'" of class "'+k.name+'" is '+what+'.');
 switch(f.type){
  case 'text':if(typeof v!=='string')throw bad('text');if(v.length>20000)throw bad('text of at most 20,000 characters');return v;
  case 'number':if(typeof v!=='number'||!Number.isFinite(v))throw bad('a number');return v;
  case 'flag':if(typeof v!=='boolean')throw bad('true or false');return v;
  case 'date':return isoDate(v,f.key);
  case 'list':if(!Array.isArray(v)||v.length>1000||v.some(x=>x!==null&&typeof x==='object'))throw bad('a list of up to 1,000 texts or numbers');return v;
  case 'json':if(v===null||typeof v!=='object')throw bad('an object or a list');if(JSON.stringify(v).length>100_000)throw bad('at most 100 KB');return v;
  case 'ref':{if(typeof v!=='string'||!v)throw bad('the id of a "'+f.ref+'" object');const to=await kindOf(db,f.ref||'');
   if(!to||!(to.name==='class'?await kindOf(db,v):await readOne(db,to,v)))throw new Error('"'+f.key+'": no '+f.ref+' "'+v+'".');return v;}
 }
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a??null)===JSON.stringify(b??null);
async function record(db:EntityDb,k:Kind,id:string,version:number,action:string,changes:Row,by:string,reason:string){
 if(k.history==='none')return;
 await db.query(`insert into object_changes(kind,object_id,version,action,changes,by,reason) values ($1,$2,$3,$4,$5::jsonb,$6,$7)`,[k.name,id,version,action,JSON.stringify(changes),by,reason.slice(0,1000)]);
}
async function nextVersion(db:EntityDb,k:Kind,id:string,cur:Row|null):Promise<number>{
 if(cur&&typeof cur.__version==='number')return cur.__version+1;
 return Number((await db.query<{v:number}>('select coalesce(max(version),0)::int v from object_changes where kind=$1 and object_id=$2',[k.name,id])).rows[0]?.v||0)+1;
}
async function announce(db:EntityDb,k:Kind,id:string,action:string,by:string){
 try{const {emit}=await import('@/app/jobs/store');await emit(db,k.name+'.changed',{target:id,action,from:by},40);}catch(e){console.error('[objects] message not sent',(e as Error).message);}
}
const reasonOf=(r:unknown)=>{const s=String(r||'').trim();if(s.length<3)throw new Error('Every change names its reason: reason: "why this change".');return s;};
// The full new state of an object from a patch (null removes a field), checked against the class.
async function merged(db:EntityDb,k:Kind,id:string,cur:Row|null,patch:Row):Promise<Row>{
 const fields=writableFields(k);const out:Row={};
 for(const f of fields)if(cur&&cur[f.key]!==undefined&&cur[f.key]!==null)out[f.key]=cur[f.key];
 for(const [key,v] of Object.entries(patch)){
  if(key==='id'||(k.name==='class'&&key==='name'))continue;
  const f=fields.find(f=>f.key===key);if(!f)throw new Error('Class "'+k.name+'" has no field "'+key+'" to write. Its fields: '+fields.map(f=>f.key).join(', ')+'.');
  if(v===null||v===undefined){delete out[key];continue;}
  out[key]=k.table||k.name==='class'?v:await value(db,k,f,v);
 }
 if(k.name==='class')out.name=id;
 for(const f of fields)if(f.required&&f.key!=='id'&&(out[f.key]===undefined||out[f.key]===''))throw new Error('"'+f.key+'" is required for class "'+k.name+'"'+(f.means?' ('+f.means+')':'')+'.');
 if(!k.table&&k.name!=='class')for(const f of fields)if(f.unique&&out[f.key]!==undefined&&!same(out[f.key],cur?.[f.key])){
  const hit=(await db.query<{id:string}>(`select id from objects where kind=$1 and data->$2 = $3::jsonb and id<>$4 limit 1`,[k.name,f.key,JSON.stringify(out[f.key]),id])).rows[0];
  if(hit)throw new Error('"'+f.key+'" must be unique in class "'+k.name+'": "'+hit.id+'" already has this value.');}
 return out;
}
async function put(db:EntityDb,c:Caller,k:Kind,id:string,patch:Row,reason:string,mode:'create'|'update'|'save'|'restore'):Promise<Row>{
 if(!k.writable)mayWrite(c,k,k.layer);
 const st=storeOf(k);const cur=await st.read(db,id);
 if(mode==='create'&&cur)throw new Error('Class "'+k.name+'" already has "'+id+'"; use update to change it.');
 if(mode==='update'&&!cur)throw new Error('No '+k.name+' "'+id+'"; use create to add it.');
 if(k.name==='job'&&!cur&&!patch.layer)patch={...patch,layer:id.split('.')[0]};
 const layer=st.layer?String((cur?st.layer(cur):'')||st.layer(patch)):k.layer;
 // A layer may add its own yes/no field to any class it reads, and only that layer changes or removes it.
 let own=true;
 if(k.name==='class'&&cur&&'fields' in patch){const old=checkedIn(cur.fields,id),now=checkedIn(patch.fields,id);
  const gone=old.filter(o=>!now.some(n=>same(n,o))),added=now.filter(n=>!old.some(o=>same(n,o)));
  for(const m of gone)if(!c.writes.includes(m.by))throw new Error('Field "'+m.name+'" of class "'+id+'" belongs to the '+m.by+' layer: only that layer changes or removes it.');
  if(Object.keys(patch).every(x=>x==='fields')&&same(plain(patch.fields),plain(cur.fields))&&[...gone,...added].every(m=>c.writes.includes(m.by))&&sees(c,layer))own=false;}
 if(own)mayWrite(c,k,layer);
 const next=await merged(db,k,id,cur,patch);
 const changes:Row={};for(const f of writableFields(k))if(!same(cur?.[f.key],next[f.key]))changes[f.key]=cur?{from:cur[f.key]??null,to:next[f.key]??null}:{to:next[f.key]??null};
 if(cur&&!Object.keys(changes).length)return {id,unchanged:true};
 const version=await nextVersion(db,k,id,cur);
 await st.save(db,id,next,cur,c.by,version);
 const action=mode==='restore'?'restore':cur?'update':'create';
 await record(db,k,id,version,action,changes,c.by,reason);await announce(db,k,id,action,c.by);
 return {id,version,[cur?'changed':'created']:cur?Object.keys(changes):true};
}
// One write: the object's own fields go through put (its layer writes them); a yes/no field of another layer is set by that layer.
async function write(db:EntityDb,c:Caller,k:Kind,id:string,d:Row,reason:string,mode:'create'|'update'|'save'):Promise<Row>{
 const defs=await checkedFields(db,k);const mine=Object.keys(d).filter(x=>defs.some(m=>m.name===x));
 if(!mine.length){if(mode==='update')await gate(db,k,'update',id);return put(db,c,k,id,d,reason,mode);}
 mayRead(c,k);
 for(const x of mine){const def=defs.find(m=>m.name===x)!;if(typeof d[x]!=='boolean'&&d[x]!==null)throw new Error('"'+x+'" of class "'+k.name+'" is true or false.');
  if(!c.writes.includes(def.by))throw new Error('"'+x+'" of class "'+k.name+'" is filled in by the '+def.by+' layer; you write '+c.writes.join(' and ')+'.');}
 const rest=Object.fromEntries(Object.entries(d).filter(([x])=>!mine.includes(x)));let out:Row={id};
 if(Object.keys(rest).length||mode==='create'){if(mode==='update')await gate(db,k,'update',id);out=await put(db,c,k,id,rest,reason,mode);}
 return {...out,...await setChecked(db,c,k,id,Object.fromEntries(mine.map(x=>[x,d[x]===true])),reason)};
}
const dataOf=(v:unknown,what='data'):Row=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new Error(what+' is an object of field values: {name: "…", population: 5}.');return v as Row;};
const newId=()=>globalThis.crypto.randomUUID();
const checkId=(k:Kind,id:string)=>{if(k.name!=='class'&&k.name!=='job'&&!ID.test(id))throw new Error('An id is up to 120 letters, digits, and . _ : - characters.');return id;};
export async function create(db:EntityDb,c:Caller,a:{class?:string;id?:string;data?:unknown;items?:unknown;reason?:string}):Promise<unknown>{
 const k=await need(db,a.class);const reason=reasonOf(a.reason);
 if(Array.isArray(a.items)){
  if(a.items.length>500)throw new Error('At most 500 items in one call.');const done:Row[]=[],failed:Row[]=[];
  for(const [i,it] of (a.items as Row[]).entries()){try{const d=dataOf(it?.data??it,'each item');const id=checkId(k,String(it?.id||d.id||d.name||newId()));done.push(await write(db,c,k,id,d,reason,'create'));}
   catch(e){failed.push({item:i,error:String((e as Error).message)});}}
  return {created:done.length,ids:done.map(d=>d.id).slice(0,100),failed};
 }
 const d=dataOf(a.data);const id=checkId(k,String(a.id||d.id||(k.name==='class'?d.name:'')||(k.table?'':newId())));
 if(!id)throw new Error('Name the id of the new '+k.name+'.');
 return write(db,c,k,id,d,reason,'create');
}
export async function update(db:EntityDb,c:Caller,a:{class?:string;id?:string;data?:unknown;reason?:string}):Promise<unknown>{
 const k=await need(db,a.class);return write(db,c,k,String(a.id||''),dataOf(a.data),reasonOf(a.reason),'update');
}
// Create or change, whichever applies.
export async function save(db:EntityDb,c:Caller,a:{class?:string;id?:string;data?:unknown;reason?:string}):Promise<Row>{
 const k=await need(db,a.class);return write(db,c,k,checkId(k,String(a.id||'')),dataOf(a.data),reasonOf(a.reason),'save');
}
export async function remove(db:EntityDb,c:Caller,a:{class?:string;id?:string;reason?:string}):Promise<unknown>{
 const k=await need(db,a.class);const reason=reasonOf(a.reason);const id=String(a.id||'');const st=storeOf(k);
 if(!k.writable)mayWrite(c,k,k.layer);
 const cur=await st.read(db,id);if(!cur)throw new Error('No '+k.name+' "'+id+'".');
 mayWrite(c,k,st.layer?st.layer(cur):k.layer);await gate(db,k,'delete',id);
 const version=await nextVersion(db,k,id,cur);await st.remove(db,id);
 const changes:Row={};for(const f of writableFields(k))if(cur[f.key]!==undefined&&cur[f.key]!==null)changes[f.key]={from:cur[f.key],to:null};
 await record(db,k,id,version,'delete',changes,c.by,reason);await announce(db,k,id,'delete',c.by);
 return {id,deleted:true};
}

// ───────────── history ─────────────
export async function history(db:EntityDb,c:Caller,a:{class?:string;id?:string;limit?:number}):Promise<unknown>{
 const k=await need(db,a.class);mayRead(c,k);
 if(k.history==='none')return {history:'none',note:'Class "'+k.name+'" keeps no history.'};
 const rows=(await db.query<Row>(`select version, action, changes, by, reason, at from object_changes where kind=$1 and object_id=$2 order by version desc limit $3`,[k.name,String(a.id||''),Math.min(200,Math.max(1,Number(a.limit)||20))])).rows;
 const cut=(v:unknown)=>{const s=JSON.stringify(v??null);return s.length>600?s.slice(0,600)+'… ('+s.length+' characters)':v;};
 return {class:k.name,id:a.id,kept:k.history==='limited'?'the last '+LIMITED_VERSIONS+' versions':'every version',
  versions:rows.map(r=>({version:r.version,action:r.action,by:r.by,reason:r.reason,at:iso(r.at),changes:Object.fromEntries(Object.entries((r.changes as Record<string,{from?:unknown;to?:unknown}>)||{}).map(([f,x])=>[f,{...('from' in x?{from:cut(x.from)}:{}),to:cut(x.to)}]))}))};
}
// Put an object back to how it was at a version: undo every later change, as one new change.
export async function restore(db:EntityDb,c:Caller,a:{class?:string;id?:string;version?:number;reason?:string}):Promise<unknown>{
 const k=await need(db,a.class);const reason=reasonOf(a.reason);const id=String(a.id||''),to=Math.floor(Number(a.version));
 if(k.history==='none')throw new Error('Class "'+k.name+'" keeps no history to restore from.');
 if(!(to>=1))throw new Error('version: the version to go back to (history lists them).');
 const st=storeOf(k);if(!k.writable)mayWrite(c,k,k.layer);const cur=await st.read(db,id);
 const later=(await db.query<Row>(`select version, changes from object_changes where kind=$1 and object_id=$2 and version > $3 and action <> 'mark' order by version desc`,[k.name,id,to])).rows;
 const at=(await db.query('select 1 from object_changes where kind=$1 and object_id=$2 and version=$3',[k.name,id,to])).rows.length;
 if(!at)throw new Error('Version '+to+' of '+k.name+' "'+id+'" is not kept (history lists the versions kept).');
 if(!later.length)return {id,unchanged:true,note:'Version '+to+' is the current one.'};
 const state:Row={};for(const f of writableFields(k))if(cur&&cur[f.key]!==undefined)state[f.key]=cur[f.key];
 for(const r of later)for(const [f,x] of Object.entries((r.changes as Record<string,{from?:unknown}>)||{}))state[f]=x.from??null;
 return put(db,c,k,id,state,reason+' (back to version '+to+')','restore');
}
// Old change records of classes that keep a limited history.
export async function pruneHistory(db:EntityDb):Promise<number>{
 const full=(await allKinds(db)).filter(k=>k.history==='full').map(k=>k.name);
 const r=await db.query<{n:number}>(`with d as (delete from object_changes c using (select kind, object_id, max(version) m from object_changes where not (kind = any($1::text[])) group by 1,2) x
  where c.kind=x.kind and c.object_id=x.object_id and c.version <= x.m - $2 returning 1) select count(*)::int n from d`,[full,LIMITED_VERSIONS]);
 return Number(r.rows[0]?.n||0);
}

// ───────────── what an action needs before it may run ─────────────
// A class may have yes/no fields that another layer fills in (an approval by the audit layer, say). Such a field is
// set on the object as it is at that moment: when the object changes it is no longer true. An action the field lists
// in needed_for is refused by the platform on an object where it is not true — there is no way round it short of
// changing the class, which only the field's own layer may do.
async function checkedOf(db:EntityDb,k:Kind,rows:Row[]):Promise<Map<string,Record<string,boolean>>>{
 const out=new Map<string,Record<string,boolean>>();const defs=await checkedFields(db,k);if(!defs.length||!rows.length)return out;
 const by=new Map(rows.map(r=>[idOf(k,r),r]));for(const id of by.keys())out.set(id,Object.fromEntries(defs.map(m=>[m.name,false])));
 const set=(await db.query<Row>('select object_id, mark, version, at from object_marks where kind=$1 and object_id = any($2::text[])',[k.name,[...by.keys()]])).rows;
 for(const m of set){const r=by.get(String(m.object_id))!;const o=out.get(String(m.object_id))!;if(!(String(m.mark) in o))continue;
  o[String(m.mark)]=k.table?!(r.updated_at instanceof Date)||r.updated_at.getTime()<=new Date(String(m.at)).getTime():Number(r.version)===Number(m.version);}
 return out;
}
async function gate(db:EntityDb,k:Kind,action:string,id?:string):Promise<void>{
 const needed=(await checkedFields(db,k)).filter(m=>m.needed_for.includes(action));if(!needed.length)return;
 if(!id)throw new Error(k.name+'.'+action+' needs "'+needed[0].name+'" to be true on the object it acts on: name its id.');
 const r=await readOne(db,k,id);const has=r?(await checkedOf(db,k,[r])).get(idOf(k,r))||{}:{};
 for(const m of needed)if(!has[m.name])throw new Error(k.name+'.'+action+' is refused: "'+m.name+'" is not true on '+k.name+' "'+id+'"'+(m.means?' ('+m.means+')':'')+' — it is cleared whenever the object changes. The '+m.by+' layer sets it: '+k.name+'.update({id, data: {'+m.name+': true}, reason}).');
}
async function setChecked(db:EntityDb,c:Caller,k:Kind,id:string,values:Record<string,boolean>,reason:string):Promise<Row>{
 const r=await readOne(db,k,id);if(!r)throw new Error('No '+k.name+' "'+id+'".');const oid=idOf(k,r);const version=k.table?0:Number(r.version)||0;
 const before=(await checkedOf(db,k,[r])).get(oid)||{};const changes:Row={};
 for(const [name,v] of Object.entries(values)){
  if(v)await db.query(`insert into object_marks(kind,object_id,mark,version,by,reason) values ($1,$2,$3,$4,$5,$6) on conflict (kind,object_id,mark) do update set version=excluded.version, by=excluded.by, reason=excluded.reason, at=now()`,[k.name,oid,name,version,c.by,reason.slice(0,1000)]);
  else await db.query('delete from object_marks where kind=$1 and object_id=$2 and mark=$3',[k.name,oid,name]);
  changes[name]={from:!!before[name],to:v};
  try{const {emit}=await import('@/app/jobs/store');await emit(db,k.name+'.marked',{target:oid,field:name,value:v,from:c.by},50);}catch(e){console.error('[objects] message not sent',(e as Error).message);}
 }
 await record(db,k,oid,version,'mark',changes,c.by,reason);
 return {id:oid,set:Object.keys(values)};
}

// An action given a list of objects (a message's): it gets the ones it may act on; with none, it is refused.
async function gated(db:EntityDb,k:Kind,action:string,args:Row,id?:string):Promise<Row>{
 if(id||!Array.isArray(args.ids)){await gate(db,k,action,id);return args;}
 const needed=(await checkedFields(db,k)).filter(m=>m.needed_for.includes(action));if(!needed.length)return args;
 const ok:string[]=[],no:string[]=[];
 for(const x of (args.ids as unknown[]).map(String)){try{await gate(db,k,action,x);ok.push(x);}catch{no.push(x);}}
 if(!ok.length)throw new Error(k.name+'.'+action+' is refused: "'+needed.map(m=>m.name).join('", "')+'" is not true on any of the '+no.length+' objects named.');
 return {...args,ids:ok,...(no.length?{refused:no}:{})};
}

// ───────────── a class's own actions ─────────────
export async function act(db:EntityDb,c:Caller,a:{class?:string;action?:string;id?:string;args?:unknown}):Promise<unknown>{
 const k=await need(db,a.class);mayRead(c,k);const action=String(a.action||'');let args=(a.args&&typeof a.args==='object'&&!Array.isArray(a.args)?a.args:{}) as Row;
 const {OPS,toolsFor}=await import('@/app/jobs/programs');
 const opName=k.name+'.'+action;const op=OPS[opName]?[opName,OPS[opName]] as const:null;
 if(op){
  if(op[1].id==='required'&&!a.id)throw new Error(opName+' acts on one object: name its id.');
  args=await gated(db,k,action,args,a.id);
  if(!c.writes.some(l=>toolsFor(l as Layer).includes(op[0])))throw new Error('Action "'+action+'" of class "'+k.name+'" belongs to the '+op[1].layer+' layer, above yours; ask that layer with a message (message.send).');
  return op[1].run(db,{...args,...(a.id?{id:String(a.id)}:{})} as never,c);
 }
 const j=(await db.query<{id:string}>('select id from jobs where on_kind=$1 and action=$2',[k.name,action])).rows[0];
 if(!j)throw new Error('Class "'+k.name+'" has no action "'+action+'". obj.class({name: "'+k.name+'"}) lists its actions.');
 args=await gated(db,k,action,args,a.id);
 const {getJob,runJob}=await import('@/app/jobs/store');const job=(await getJob(db,j.id))!;
 if(!c.writes.includes(job.layer))throw new Error('Action "'+action+'" of class "'+k.name+'" is run by the '+job.layer+' layer; ask it with a message (message.send).');
 const object=a.id?await get(db,c,{class:k.name,id:String(a.id)}):null;
 // The object may not exist yet (an action that makes it): the script gets object: null and decides.
 const r=await runJob(db,job,{trigger:'manual',args:JSON.parse(JSON.stringify({trigger:'action',message:null,class:k.name,id:a.id?String(a.id):null,object,...args})),by:c.by});
 if(!r)return {running:true,note:'The action is already running.'};
 if(!r.ok)throw new Error('Action "'+action+'" '+(r.stopped?'stopped: '+r.stopped.reason:'failed at line '+(r.error?.line??'?')+': '+(r.error?.message??'')));
 return r.returned??null;
}

// ───────────── one way to call everything ─────────────
// A job script (and anything else) calls "<class>.<action>": a platform operation, a general action, or a job attached
// to the class.
export async function callTool(db:EntityDb,c:Caller,tool:string,args:Row):Promise<unknown>{
 const {OPS}=await import('@/app/jobs/programs');const op=OPS[tool];
 if(tool==='message.send'){const t=String(args.topic||'');const {KINDS}=await import('@/app/work/kinds');
  if(!KINDS[t]&&!await topicKnown(db,t))throw new Error('"'+t+'" is not a declared message. Declare it on the class that sends it: class.update({id: "<class>", data: {emits: [{topic: "'+(TOPIC.test(t)?t:'<class>.<event>')+'", means: "…"}]}, reason: "…"}).');}
 const cls=classOf(tool),action=actionOf(tool);
 if(op){const k=await kindOf(db,cls);if(k)args=await gated(db,k,action,args,args.id===undefined||args.id===null?undefined:String(args.id));return op.run(db,args as never,c);}
 switch(action){
  case 'get':return get(db,c,{...args,class:cls});
  case 'list':return list(db,c,{...args,class:cls});
  case 'create':return create(db,c,{...args,class:cls});
  case 'update':return update(db,c,{...args,class:cls});
  case 'delete':return remove(db,c,{...args,class:cls});
  case 'history':return history(db,c,{...args,class:cls});
  case 'restore':return restore(db,c,{...args,class:cls});
 }
 const {id,...rest}=args;return act(db,c,{class:cls,action,id:id===undefined||id===null?undefined:String(id),args:rest});
}
// Every name a job script of a layer may call: the platform's operations open to the layer, the general actions on
// the classes it reads (the writing ones on those it writes), and the jobs attached to classes as actions.
export async function scriptTools(db:EntityDb,layer:Layer):Promise<string[]>{
 const {toolsFor,callerFor}=await import('@/app/jobs/programs');const c=callerFor(layer,'');const out=new Set(toolsFor(layer));
 for(const k of await allKinds(db)){
  if(!k.layerField&&!sees(c,k.layer))continue;
  for(const v of ['get','list','history'])out.add(k.name+'.'+v);
  if((await checkedFields(db,k)).some(m=>c.writes.includes(m.by)))out.add(k.name+'.update');
  if(k.writable&&(k.layerField||c.writes.includes(k.layer)))for(const v of ['create','update','delete','restore'])out.add(k.name+'.'+v);
 }
 for(const j of (await db.query<{on_kind:string;action:string;layer:string}>('select on_kind, action, layer from jobs where on_kind is not null and action is not null')).rows)if(c.writes.includes(j.layer))out.add(j.on_kind+'.'+j.action);
 return [...out];
}
