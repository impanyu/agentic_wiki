import type {Operation,OwnJob} from './application';import type {Value} from './language/interpreter';
// The platform's own native methods: what its language cannot do for itself and every application needs. An
// application adds its own (platform/application.ts); everything else is written in the platform's language.
const n=(v:Value|undefined,d:number,max=1e9)=>{const x=Number(v);return Number.isFinite(x)&&x>0?Math.min(max,x):d;};
export const PLATFORM_OPERATIONS:Record<string,Operation>={
 // The one way to ask for anything: send a message. Routing decides who gets it — the agents of the layer that does
 // that kind of work (one of them takes it), and any job listening to the topic. A job that sends on a timer is how an
 // agent is woken at set times; one that sends on another message is how it is woken when something happens.
 'task.cleanup':{layer:'work',title:'Drop the old runs of jobs and old messages nobody received; take messages nobody read in time out of the queues',
  run:async(db,a)=>{const days=n(a.days,14,365);
   const r=await db.query<{n:number}>(`with d as (delete from work_tasks where position('.' in pool)>0 and status in ('done','failed','cancelled') and finished_at < now() - $1::float8 * interval '1 day' returning 1) select count(*)::int n from d`,[days]);
   const e=await db.query<{n:number}>(`with d as (delete from messages m where m.at < now() - $1::float8 * interval '1 day' and not exists (select 1 from work_tasks w where w.messages @> to_jsonb(m.id)) returning 1) select count(*)::int n from d`,[Math.min(days,7)]);
   return {runs:r.rows[0]?.n??0,messages_dropped:e.rows[0]?.n??0,expired:(await (await import('./jobs')).expireMessages(db)).expired,...(await (await import('./application').then(m=>m.installed())).hooks.cleanUp?.(db)||{})};}},
 'task.undo':{layer:'work',open:true,id:'required',args:'{id, reason, dry?}',title:'Undo everything one task changed ({id, reason}): each object goes back to how it was before the task (one it made is removed); an object changed again since is left and reported; {dry: true} only says what would happen',
  run:async(db,a,by)=>(await import('./objects')).undoTask(db,by||{writes:[],sees:[],by:'?'},{id:a.id as string,reason:a.reason as string,dry:a.dry===true})},
 'change.back_to':{layer:'work',args:'{at, reason, dry?}',title:'Put all the stored data back to how it was at a moment ({at: "-2h" or a date, reason}): undoes, newest first, every change recorded since, in the data tables and in the classes agents made; {dry: true} only counts what would be undone. The data tables go back up to 90 days',
  run:async(db,a,by)=>(await import('./objects')).backTo(db,by||{writes:[],sees:[],by:'?'},{at:a.at,reason:a.reason as string,dry:a.dry===true})},
 'class.define':{layer:'work',open:true,args:'{source, reason}',title:'Define classes and jobs in the platform\'s language: class <name> [extends <class>] { fields, methods } and job <layer>.<name> [on <message>] [every <period>] { script }; each is made, or brought up to what the text says',
  run:async(db,a,by)=>(await import('./objects')).define(db,by||{writes:[],sees:[],by:'?'},{source:a.source,reason:a.reason})},
 'class.library':{layer:'data',open:true,args:'{q?}',title:'The classes the installed library offers ready-made ({q} finds by words), and which of them are here',run:async(db,a,by)=>(await import('./packs')).library(db,by||{writes:[],sees:[],by:'?'},a)},
 'class.install':{layer:'work',args:'{ids?, all?, feeds?, renew?, reason?}',title:'Bring classes of the library here ({ids: ["…"]}): the sources they need, the class, and the feeds that fill it ({feeds: "off"} leaves them off). A class already here is left as it is and only what is missing is added; {renew: true} brings it back to what the library says',run:async(db,a,by)=>(await import('./packs')).install(db,by||{writes:[],sees:[],by:'?'},a)},
 'agent.work':{layer:'work',id:'optional',args:'{id?, limit?}',title:'Have agents take work from their queues now ({id}: one agent; {limit}: pieces each, default 3); each piece is worked to its end by scripts the agent writes, run as the agent',run:async(db,a)=>(await import('./agent')).work(db,a)},
 'message.map':{layer:'work',open:true,title:'Who listens to what: every notice jobs wait for (a class\'s changes, the platform\'s own), which jobs, and what does not connect',
  run:async db=>(await import('./objects')).messageMap(db)},
 'job.run':{layer:'work',open:true,id:'required',title:'Run a job of your layer now ({id, args?}) and return its report',
  run:async(db,a,by)=>{const m=await import('./jobs');const job=await m.getJob(db,String(a.id||''));if(!job)throw new Error('No job "'+String(a.id||'')+'". job.list({}) lists the jobs.');
   if(by&&!by.writes.includes(job.layer))throw new Error('Job "'+job.id+'" belongs to the '+job.layer+' layer; you write '+by.writes.join(' and ')+'. Ask that layer with a request.');
   const args=(a.args&&typeof a.args==='object'&&!Array.isArray(a.args)?a.args:{}) as Record<string,Value>;
   return (await m.runJob(db,job,{trigger:'manual',args:{trigger:'manual',message:null,...args},by:by?.by||'job'}))||{running:true,note:'The job is already running; task.list({where: {pool: "'+job.id+'"}, sort: "-started_at"}) shows its runs.'};}},
 'message.send':{layer:'work',open:true,title:'Send a message ({topic, to?, target, body, priority}): published to every subscriber of the topic, or to one layer when {to} names it',
  run:async(db,a,c)=>{if(String(a.to||'')==='admin'&&!c?.writes.includes('work'))throw new Error('Only the manager (the work layer) writes to the administrators. Tell the manager what you found and it decides: emit request({to: "work", about: "<an object>", body: {…}}).');
   return (await import('./jobs')).send(db,{topic:String(a.topic||''),to:a.to?String(a.to):undefined,target:a.target===undefined?'':String(a.target),priority:a.priority===undefined?undefined:n(a.priority,50,100),
   body:(a.body&&typeof a.body==='object'&&!Array.isArray(a.body)?a.body:{}) as Record<string,unknown>,from:String(a.from||'job'),chain:Number(a.chain)||0,notWithinDays:Number(a.notWithinDays)||0});}},

 'resource.check':{layer:'work',id:'optional',args:'{id?}',title:'Read again what the platform runs on (one resource by {id}, or all): what it is, whether it answers, how full it is',
  run:async(db,a)=>(await import('./resources')).check(db,{id:a.id?String(a.id):undefined})},
 'source.ask':{layer:'io_in',open:true,id:'required',args:'{id, operation, params?, limit?, connection?}',title:'Ask a source ({id, operation, params}; {connection} for one asked with a user\'s own account): the rows it gives now, their columns, where they came from and under what licence; nothing is stored by asking',
  run:async(db,a,by)=>(await import('./sources')).ask(db,by||{writes:[],sees:[],by:'?'},a)},
 'connection.connect':{layer:'io_in',open:true,personal:true,args:'{source, secret, settings?, user?, note?}',title:'Connect your own account at a source that is asked per user ({source, secret: the key or token it gave you, settings: {"shop": "…"} where its address needs one}); the key is kept sealed and never shown again',run:async(db,a,by)=>(await import('./connections')).connect(db,by||{writes:[],sees:[],by:'?'},a)},
 'connection.begin':{layer:'io_in',open:true,personal:true,args:'{source, settings?}',title:'Connect your own account at a source by signing in there ({source}): gives the address to visit; you are sent back and the connection is made',run:async(db,a,by)=>(await import('./connections')).begin(db,by||{writes:[],sees:[],by:'?'},a)},
 'connection.disconnect':{layer:'io_in',open:true,personal:true,id:'required',args:'{id}',title:'End a connection ({id}): its key is thrown away; what was taken in stays its user\'s',run:async(db,a,by)=>(await import('./connections')).disconnect(db,by||{writes:[],sees:[],by:'?'},a)},
 'connection.mine':{layer:'io_in',open:true,personal:true,title:'Your own connections (an administrator sees everyone\'s); never the keys',run:async(db,a,by)=>(await import('./connections')).mine(db,by||{writes:[],sees:[],by:'?'})},
 'source.check':{layer:'io_in',open:true,id:'required',args:'{id, connection?}',title:'Is a source still as described ({id}): each operation that needs no parameter is asked once',
  run:async(db,a,by)=>(await import('./sources')).check(db,by||{writes:[],sees:[],by:'?'},a)},
 'source.library':{layer:'io_in',open:true,args:'{q?, limit?}',title:'The sources the installed library offers ({q} finds by words), and which of them are here',run:async(db,a,by)=>(await import('./sources')).library(db,by||{writes:[],sees:[],by:'?'},a)},
 'source.install':{layer:'io_in',args:'{ids?, all?, status?, reason?}',title:'Bring sources of the library here ({ids: ["…"]} or {all: true}), or up to date when the library changed',run:async(db,a,by)=>(await import('./sources')).install(db,by||{writes:[],sees:[],by:'?'},a)},
 'feed.run':{layer:'data',id:'required',args:'{id, dry?, reason?}',title:'Run a feed now ({id}): ask its source and take the rows into its class — made, changed where they differ, left when the same; {dry: true} only counts',
  run:async(db,a,by)=>(await import('./feeds')).run(db,by||{writes:[],sees:[],by:'?'},a)},
 'feed.due':{layer:'data',args:'{limit?}',title:'Run the feeds whose time has come, oldest first',run:async(db,a,by)=>(await import('./feeds')).runDue(db,by||{writes:[],sees:[],by:'?'},a)},
 'feed.state':{layer:'data',open:true,id:'optional',args:'{id?}',title:'When each feed last ran and what came of it',run:async(db,a)=>(await import('./feeds')).state(db,a)},
 'file.inspect':{layer:'io_in',open:true,id:'required',args:'{id, class?}',title:'What a file holds ({id}): its columns with their types, the column that names each row, and a class definition written from them to read and change; then <class>.import({file, reason}) takes the rows in',
  run:async(db,a,by)=>(await import('./import')).inspect(db,by||{writes:[],sees:[],by:'?'},a)},
 'class.embed':{layer:'data',args:'{class?, limit?}',title:'Bring up to date the vectors of the fields marked semantic (one class, or all): only what changed is read again; nothing is done when no model serves embed',
  run:async(db,a,by)=>(await import('./find')).embedPending(db,by||{writes:[],sees:[],by:'?'},a)},
 // Models as tools: one question, an answer in a fixed form; they decide nothing and change nothing (platform/models.ts).
 'model.extract':{layer:'work',open:true,args:'{text, fields: [{key, type?, means?}], about?}',title:'Read a text and give the values of named fields found in it ({text, fields}): only those fields come back, each held to its type, with the model that gave them; what the text does not say is listed as missing',
  run:async(db,a,by)=>(await import('./models')).extract(db,by||{writes:[],sees:[],by:'?'},a as never)},
 'model.embed':{layer:'work',open:true,args:'{texts}',title:'Numbers that stand for the meaning of each text ({texts}), for finding what is near in meaning',
  run:async(db,a,by)=>(await import('./models')).embed(db,by||{writes:[],sees:[],by:'?'},a as never)},
 'model.served':{layer:'work',open:true,title:'Which purposes (extract, see, embed, think) have a model now',run:async db=>(await import('./models')).served(db)},
 'model.usage':{layer:'work',args:'{days?}',title:'How much each model was used, per day, purpose and caller',run:async(db,a)=>(await import('./models')).usage(db,{days:Number(a.days)||undefined})},
 // Keys: how a user proves who it is. Given out and taken back by the manager only; a key is shown once.
 'user.issue_key':{layer:'work',id:'required',args:'{id, note?}',title:'Make a new key for a user ({id}): returned once, only its hash is kept',
  run:async(db,a,by)=>({key:await (await import('./access')).issueKey(db,by||{writes:[],sees:[],by:'?'},String(a.id||''),String(a.note||''))})},
 'user.revoke_keys':{layer:'work',id:'required',args:'{id}',title:'Take back every key of a user ({id})',
  run:async(db,a,by)=>({revoked:await (await import('./access')).revokeKeys(db,by||{writes:[],sees:[],by:'?'},String(a.id||''))})},
};
// The jobs the platform itself brings: what keeps it in order with no one looking.
export const PLATFORM_JOBS:OwnJob[]=[
 {id:'data.feeds',layer:'data',title:'Every 15 minutes: run the feeds whose time has come; tell the data layer when one keeps failing',triggers:[{every:'15m'}],
  script:'const r = feed.due({})\nif (len(r.failed) > 0) { message.send({to: "data", topic: "request", about: r.failed[0], body: {title: "A feed failed", feeds: r.failed}}) }\nreturn r'},
 {id:'data.vectors',layer:'data',title:'Every 15 minutes: bring up to date the vectors of what is found by meaning',triggers:[{every:'15m'}],script:'return class.embed({})'},
 {id:'work.resources',layer:'work',title:'Hourly: read again what the platform runs on, and tell the administrators when something does not answer',triggers:[{every:'1h'}],
  script:'const r = resource.check({})\nif (len(r.unreachable) > 0) { message.send({to: "admin", topic: "request", about: r.unreachable[0], body: {title: "A resource does not answer", resources: r.unreachable}}) }\nreturn r'},
];
