import type {Db as EntityDb} from './db';
import {installed,operationsFor} from './application';import {callerFor} from './layers';
// The object model. Everything the platform holds is an object of a class; a class is its fields (data), its actions
// (what can be done to its objects) and the messages its changes send. One set of general actions serves every class:
//   get · list · create · update · delete · history · restore
// Message-driven: the message queue is what holds the parts together. A message ("<class>.<event>", about an object)
// is sent by the platform on every write ("<class>.changed") or by hand (message.send); jobs — objects too — listen
// with their triggers. An approval is a yes/no field of the object that another layer fills in.
// A class's own actions are the platform's operations (operations.ts and what an application installs, each named "<class>.<action>") and the
// methods written in the class (its methods: scripts in the platform's language). A method is synchronous: it runs
// at once inside the caller's run and returns its value; it acts on one object ({id}) or, static, on the whole class.
// A job is a different thing: an asynchronous program of a layer, started by a timer, a message or by hand.
// A job script calls every one of them the same way: <class>.<action>({…}) — city.list({where: …}), resource.check({}),
// class.create({data: …}), message.send({topic: …}).
// Classes are objects too, of the class "class": an agent adds a class by creating one, and gets the general actions
// on it at once. Each class belongs to a layer: that layer writes it, the layers above read it.
// Every write names a reason and leaves a change record (object_changes: which fields, from what to what, who, why),
// kept for good unless the class says none. A record holds what each changed field was before; the task that made the
// change; when. From these: an object's history, a class as it was at any moment (get and list with at), and going
// back — one object to a version or a moment, a whole class to a moment, everything one task changed.
export {LAYERS,type Layer,type Caller} from './layers';export type {FieldType,Field,History,Kind} from './classes';
import {LAYERS,type Layer,type Caller} from './layers';import type {FieldType,Field,History,Kind} from './classes';
const TYPES:FieldType[]=['text','number','date','flag','list','json','ref'];
// Who is acting: the layers it writes, the layers it reads, and its name for the change record.
// user: the call is made for an outside user, at the platform's exit: it reads what that user may read and changes
// what that user may write. seen: what this run has read so far — whatever it writes is readable by no more than that.
// readonly: the layer that called a method of another layer's class — inside it nothing is written.
type Row=Record<string,unknown>;
// Who may read an object: a list of users, or null for everyone. What comes of several objects is readable by those
// who may read all of them.
type Names=string[]|null;
const namesOf=(v:unknown):Names=>Array.isArray(v)?v.map(String):null;
const meet=(a:Names,b:Names):Names=>a===null?b:b===null?a:a.filter(x=>b.includes(x));
const within=(want:Names,have:Names)=>have===null||(want!==null&&want.every(x=>have.includes(x)));
const saw=(c:Caller,rows:(Row|null)[])=>{if(c.seen)for(const r of rows)if(r&&Array.isArray(r.readers))c.seen.readers=meet(c.seen.readers,namesOf(r.readers));};
const mayUserRead=(c:Caller,r:Row)=>!c.user||!Array.isArray(r.readers)||r.readers.map(String).includes(c.user);
function listOf(v:unknown,what:string):Names{
 if(v===null||v==='everyone')return null;
 if(!Array.isArray(v)||v.length>1000||v.some(x=>typeof x!=='string'||!x||x.length>120))throw new Error(what+' is a list of user ids'+(what==='readers'?', or "everyone"':'')+'.');
 return [...new Set(v as string[])];
}
const NAME=/^[a-z][a-z0-9_]{1,39}$/,ID=/^[A-Za-z0-9][A-Za-z0-9_.:\-]{0,119}$/;

// ───────────── the platform's own classes ─────────────
const fl=(key:string,type:FieldType,means:string,more:Partial<Field>={}):Field=>({key,type,means,...more});
// The classes the platform itself is made of. An application's own classes are installed (platform/application.ts).
const PLATFORM:Record<string,Kind>={
 // The agents: who works in which layer and which messages wake them. An administrative class, kept by the manager.
 layer:{name:'layer',layer:'work',title:'Layer',means:'A layer of the platform: what it is for, what it writes, the agent that works in it. Every layer reads every layer. Kept by the platform.',origin:'platform',history:'none',writable:false,
  fields:[fl('does','text','What the layer is for.'),fl('writes','text','What it may write: its own layer, or every layer.'),fl('agent','text','The agent that works in it.')]},
 agent:{name:'agent',layer:'work',title:'Agent',means:'An agent of the platform: the layers it works in, what it is there for, and the messages it listens to. A message it listens to is put in its queue when it is sent. Kept by the work (manager) layer.',origin:'platform',history:'full',writable:true,
  fields:[fl('works_in','list','The layers it works in: it writes these and reads every layer.',{required:true}),fl('does','text','What it is there for.'),
   fl('listens','list','The messages it listens to, for example ["city.changed", "page.reviewed"]: named messages of classes its layers can read.'),fl('status','text','active or paused: a paused agent takes no work and gets no messages.'),fl('workers','number','How many pieces of work it does at the same time (1 to 4; default 1).')]},
 // The people and programs that use the platform from outside. Kept by the manager; a user's keys are not objects
 // (platform/access.ts keeps them, hashed).
 user:{name:'user',layer:'work',title:'User',means:'A person or program that uses the platform: its name and its role. admin: works in every layer, like the manager. A layer\'s name (io_in, data, refine, io_out, audit): works in that layer. member: comes in from outside and gets what it may read. Kept by the work (manager) layer.',origin:'platform',history:'full',writable:true,
  fields:[fl('name','text','Who it is.',{required:true}),fl('role','text','admin, member, or the layer it works in.',{required:true}),fl('status','text','active or suspended: a suspended user is refused.')]},
 // Where data comes from outside (platform/sources.ts), and how a class is filled from it (platform/feeds.ts).
 source:{name:'source',layer:'io_in',title:'Source',means:'A place outside that data is asked from: its address, the licence its data may be used under, and its operations — each a described way of asking it for a table. A source only knows how to be asked (source.ask); which class its rows become is said by a feed, in the data layer. trial: asked freely, feeds take 200 rows at a time; on: needs its licence said; off: not asked.',origin:'platform',history:'full',writable:true,
  fields:[fl('title','text','What it is, a few words.',{searchable:true}),fl('base','text','The address its operations start from, https://… — an address only, no key in it.',{required:true}),fl('licence','text','Under what terms its data may be used; needed to turn it on.'),fl('terms','text','What its terms allow, in a sentence.'),fl('publisher','text','Who publishes it.',{searchable:true}),fl('docs','text','Where it is documented (a link).'),fl('coverage','text','What it covers.',{searchable:true}),fl('updates','text','How often it changes.'),fl('first_hand','flag','The publisher\'s own data (not a copy of another source).'),fl('copy_of','text','The source it copies, when it is a copy.'),fl('check','json','A small real call and what it must give: {"operation": "…", "args": {…}, "expect": {"minRows": 1, "fields": ["…"]}}.'),
   fl('status','text','trial, on or off.'),fl('per_user','flag','Yes: it holds what belongs to a user and is asked with that user\'s own key, through a connection (connection.connect); the address may name a setting of the account, https://{shop}.example.com.'),fl('sign_in','json','For a source asked per user that is connected by signing in there (OAuth 2): {"authorize": "https://…", "token": "https://…", "scopes": ["…"], "client_id": "NAME_OF_THE_KEY", "client_secret": "NAME_OF_THE_KEY"} — the names of keys kept where the platform is started.'),fl('key_name','text','The name of the key it needs; the value is kept where the process is started.'),fl('key_in','text','Where the key goes: "header:Authorization Bearer", "header:X-Api-Key", "query:api_key".'),
   fl('pace_ms','number','The least time between two requests to it, in milliseconds (default 1000).'),fl('fresh_s','number','How long an answer is used again before asking anew, in seconds (default 300).'),
   fl('operations','json','{"<name>": {"path": "/things/{id}", "params": [{"name": "id", "required": true, "means": "…"}], "rows": "data.items", "format": "json|csv|jsonl", "means": "What it gives"}}'),fl('note','text','What to know about it.')]},
 connection:{name:'connection',layer:'io_in',title:'Connection',means:'A user\'s own account at a source that is asked per user (their shop, their drive): whose it is and since when. Its key is kept sealed and never shown. Made by connection.connect({source, secret}), ended by connection.disconnect({id}); what is asked through it is that user\'s alone to read.',origin:'platform',history:'full',writable:true,
  fields:[fl('source','ref','The source the account is at.',{required:true,ref:'source'}),fl('user','text','Whose account it is.',{required:true}),fl('settings','json','Plain names of the account the address needs: {"shop": "my-shop"}.'),fl('status','text','on, or off: ended.'),fl('connected_at','date','When the key was last given.'),fl('note','text','What to know about it.')]},
 feed:{name:'feed',layer:'data',title:'Feed',means:'How a class gets data from a source: which operation is asked, with what parameters, which column is which field (map: field ← column), which column names the object (key), and how often. A class may have several feeds; running one makes the objects not there, changes those that differ and leaves the rest (feed.run), and every change says the source it came from.',origin:'platform',history:'full',writable:true,
  fields:[fl('class','text','The class it fills.',{required:true}),fl('source','ref','The source it asks.',{required:true,ref:'source'}),fl('operation','text','Which of the source\'s operations.',{required:true}),fl('params','json','The parameters it asks with: {"year": 2026}.'),
   fl('map','json','Field ← column, where the names differ: {"name": "title"}.'),fl('key','text','The column that names each object; found by itself when one column is filled and different in every row.'),fl('match','text','When the source names things otherwise: the field the key column is matched against (the objects must be there).'),fl('create','flag','No: it only adds to objects that are there (another feed makes them).'),fl('connection','ref','For a source asked per user: whose account is asked. What it takes in is that user\'s alone to read, and each object is named after them.',{ref:'connection'}),fl('refs','json','A ref the source gives by a code: {"country": {"by": "iso2"}} finds the country whose iso2 is the value.'),fl('every','text','How often it runs: "30m", "6h", "1d"; left out, it runs by hand.'),fl('status','text','on, or off: it does not run by itself (feed.run still runs it by hand).'),fl('note','text','What to know about it.')]},
 // A relation said in so many words (platform/find.ts): two objects of any classes and how they are related. A ref
 // field says a relation a class always has; a link says one nobody foresaw. Both are found the same way (related).
 link:{name:'link',layer:'data',title:'Link',means:'A relation between two objects, said in so many words: from "<class>:<id>" to "<class>:<id>", and how they are related (rel). Use a ref field for a relation every object of a class has; a link for one nobody foresaw. <class>.related({id}) finds both.',origin:'platform',history:'full',writable:true,
  fields:[fl('from','text','The object it starts from, "<class>:<id>".',{required:true}),fl('to','text','The object it points to, "<class>:<id>".',{required:true}),fl('rel','text','How they are related, a lowercase word: fits, supplied_by, same_as …'),fl('note','text','Why, or where it is said.')]},
 // A file someone sent (platform/import.ts): its bytes are in the file store, this object names them.
 file:{name:'file',layer:'io_in',title:'File',means:'A file that came in: its name, the key of its bytes in the file store, its size, and what kind of table it holds if any. The way in keeps it; the data layer decides what it becomes (file.inspect, then <class>.import).',origin:'platform',history:'full',writable:true,
  fields:[fl('name','text','The file\'s name as it was sent.',{required:true}),fl('key','text','The key of its bytes in the file store (the hash of its content).',{required:true}),fl('size','number','Its size in bytes.'),fl('format','text','csv, json or jsonl when it holds a table.'),fl('rows','number','How many rows it holds, when it holds a table.'),fl('note','text','What it is, in a few words.')]},
 // What the platform runs on (platform/resources.ts): the database, the file store, the models, the connections to outside.
 resource:{name:'resource',layer:'work',title:'Resource',means:'Something the platform runs on: a database, a file store, a model, a connection to outside — what it is, where it is, what it can do, how full it is, and whether it is used. The platform writes down what it actually runs on and reads it again on a timer; an administrator decides status, limit and note. A resource never holds a secret: it names the key it needs. Kept by the work (manager) layer.',origin:'platform',history:'full',writable:true,
  fields:[fl('kind','text','database, files, model or connection.',{required:true}),fl('provider','text','What provides it, for example PostgreSQL or a folder on a disk.'),fl('where','text','Where it is — the place only, never a name and password.'),
   fl('can','list','What it can do, for example relational, keyword search, vector search.'),fl('status','text','on or off. One that holds what is in use cannot be turned off: its content is moved first.'),fl('limit','json','The most it may hold or spend, for example {"bytes": 50000000000} or {"per_day_usd": 10}.'),
   fl('sign_in','json','For a source asked per user that is connected by signing in there (OAuth 2): {"authorize": "https://…", "token": "https://…", "scopes": ["…"], "client_id": "NAME_OF_THE_KEY", "client_secret": "NAME_OF_THE_KEY"} — the names of keys kept where the platform is started.'),fl('key_name','text','The name of the key it needs; the value is kept where the process is started.'),fl('serves','list','For a model: what it is used for — extract, see, embed, think. The models serving a purpose are tried in their order.'),fl('settings','json','For a model: {"model": "<its name at that address>", "order": 1}.'),fl('reading','json','The last reading: reachable, used, a problem if there was one.'),fl('checked_at','date','When it was last read.'),fl('note','text','An administrator\'s note.')]},
 // The administrators' pages the manager keeps: each is a tab of the admin page, drawn by the platform from its blocks.
 admin_page:{name:'admin_page',layer:'io_out',title:'Administrators\' page',means:'A page for the administrators only. It is a page like any other, so the presentation layer keeps it; what differs is who may open it: only a signed-in administrator, checked by the platform. A title and blocks, each block one read of a class (a list, or counts by group) shown as a table. The platform draws it as a tab of the admin page, reading as the administrator who opens it. The manager, who keeps the administrative data these pages show, asks for a page or a change by a message to the presentation layer.',origin:'platform',history:'full',writable:true,
  fields:[fl('title','text','The tab\'s name, a few words.',{required:true}),fl('means','text','What an administrator learns here, one sentence shown under the title.'),fl('order','number','Where the tab sits among the manager\'s pages (smaller first).'),
   fl('blocks','json','The page\'s parts, 1 to 12: [{"title":"Queued more than a day","class":"task","where":{"status":"queued","created_at":{"lt":"-1d"}},"fields":["kind","pool","target","created_at"],"sort":"created_at","limit":50}] or with counts: {"title":"Finished this week by agent","class":"task","where":{"status":"done","created_at":{"gt":"-7d"}},"group":["pool"],"agg":{"n":"count"}}. where, fields, sort, limit, group and agg are those of list; a date may be given as "-1d", "-6h", "-30m" (that long ago). Each block is tried when the page is saved.',{required:true})]},
 job:{name:'job',layer:'work',layerField:'layer',title:'Job',means:'An asynchronous program of a layer: a stored script started by a timer, a message or by hand; each run leaves a report. (What a class\'s objects can do is a method, written in the class.)',origin:'platform',history:'full',writable:true,
  table:{name:'jobs',key:['id']},fields:[fl('id','text','"<layer>.<name>".',{required:true}),fl('layer','text','The layer it belongs to.'),fl('title','text','What it does.'),fl('description','text','More about it.'),
   fl('script','text','The job script.',{required:true}),fl('triggers','json','When it runs: [{"every":"1h"}], [{"on":"topic"}], [] = by hand or as an action.'),fl('status','text','active or paused.'),
   fl('owner','text','platform, project, or the agent that wrote it.'),
   fl('last_run_at','date','Last run.'),fl('last_status','text','How the last run ended.')]},
 task:{name:'task',layer:'work',title:'Piece of work',means:'One piece of work in a queue: what it is, about which object, who asked, how it ended. Every recipient has one queue: an agent, a job (pool is the job\'s id; each of its runs is one piece of work, its result the run\'s report) or the administrators ("admin"). A request, a message listened to, a timer that came due and a run by hand each become one. Written by the platform.',origin:'platform',history:'none',writable:false,
  table:{name:'work_tasks',key:['id']},fields:[fl('id','text','The piece of work.'),fl('kind','text','What kind of work (message: a request or a message listened to; timer and manual: a job started by its timer or by hand).'),fl('pool','text','Whose queue it is in: an agent, a job (layer.name) or admin.'),fl('target','text','The object it is about.'),fl('priority','number','0 to 100.'),
   fl('status','text','queued, running, done, failed, returned or cancelled (also: a run cut off by a restart, a message that expired).'),fl('payload','json','What was asked.'),fl('messages','json','The numbers of the messages that caused it (message.get); several when they were merged while it waited.'),fl('requested_by','text','Who asked.'),fl('result','json','What the agent returned; for a job, the run\'s report (ok, returned, error, stopped, log).'),fl('created_at','date','Asked.'),fl('started_at','date','Started.'),fl('finished_at','date','Ended.')]},
 message:{name:'message',layer:'work',title:'Message',means:'What was sent, once per sending: who sent it, its topic, the object it is about, its content. The router turns it into a task in the queue of each recipient (none when nobody listens); a task names the messages that caused it. Written by the platform when something is sent (message.send, a request, a timer, a change, a result).',origin:'platform',history:'none',writable:false,
  table:{name:'messages',key:['id']},fields:[fl('id','number','Its number.'),fl('topic','text','Its topic.'),fl('about','text','The object it is about.'),{...fl('from','text','Who sent it.'),column:'sender'},fl('body','json','Its content.'),fl('priority','number','0 to 100.'),fl('at','date','When.')]},
 change:{name:'change',layer:'work',title:'Change record',means:'One change to one object: which fields, from what to what, who, why. Written by the platform only.',origin:'platform',history:'none',writable:false,
  table:{name:'object_changes',key:['n']},fields:[fl('n','number','Its number.'),fl('kind','text','The class.'),fl('object_id','text','The object.'),fl('version','number','The version this change made.'),
   fl('action','text','create, update, delete or restore.'),fl('changes','json','Per field: from, to.'),fl('by','text','Who.'),fl('reason','text','Why.'),fl('at','date','When.')]},
};
// The class of classes.
const META:Kind={name:'class',layer:'work',layerField:'layer',title:'Class',means:'A class of objects: its layer, its fields, how much history it keeps. Create one to add a class; its objects get the general actions at once.',origin:'platform',history:'full',writable:true,
 fields:[fl('name','text','The class name (lowercase, underscores).',{required:true}),fl('layer','text','The layer that owns it: '+LAYERS.join(', ')+'.',{required:true}),fl('title','text','Its name for people.'),
  fl('means','text','What its objects are and what belongs in it (its scope).'),fl('fields','json','[{key, type: text|number|date|flag|list|json|ref, means, required, unique, ref: "<class>" for type ref}]. A yes/no field another layer fills in (an approval, say): {key: "approved", type: "flag", by: "<the layer that writes it>", means, needed_for: ["<action>", …]} — only that layer sets it (<class>.update), it is cleared when the object changes, and the platform refuses an action in needed_for on an object where it is not true. A layer may add such a field of its own to any class it reads; only that layer changes or removes it.',{required:true}),
  fl('history','text','full (every change is kept; default) or none.'),
  fl('extends','text','The class it extends, if any: it has that class\'s fields and methods too, and adds its own (a method of the same name replaces the inherited one). Set when the class is made.'),
  fl('methods','json','Its methods: [{name: "scale", means: "…", script: "<script>", static: false}]. Called as <class>.scale({id, …}): the script runs at once and its return value is the result. It gets args.id, args.this (the object\'s fields; null when there is no such object) and the other arguments; static: true is a method of the whole class (no id). A method runs with the rights of its class\'s layer, and every layer that can read the class may call it — it is how a class lets others act on its objects.')]};

const ownKind=(r:Row):Kind=>({name:String(r.name),layer:r.layer as Layer,title:String(r.title),means:String(r.means),origin:r.origin==='platform'?'platform':'agent',fields:(r.fields as Field[])||[],history:r.history as History,
 ...(r.storage?{table:r.storage as Kind['table']}:{}),...(r.layer_field?{layerField:String(r.layer_field)}:{}),writable:r.writable!==false,...(r.parent?{parent:String(r.parent)}:{})});
const KIND_COLS='name, layer, title, means, fields, history, parent, origin, storage, writable, layer_field';
// Every class is a row of the class table. The platform's own are written there when a process first reads a class
// (from the definitions beside their native methods, above), and only when they differ from what is there.
let seeded:Promise<void>|null=null;
const seed=(db:EntityDb):Promise<void>=>seeded??=(async()=>{let seq=0;const own=[META,...Object.values(PLATFORM),...Object.values((await installed()).classes)];
 for(const k of own)await db.query(`insert into object_kinds(name,layer,title,means,fields,history,owner,updated_by,origin,storage,writable,layer_field,seq)
   values ($1,$2,$3,$4,$5::jsonb,$6,'platform','platform','platform',$7::jsonb,$8,$9,$10)
   on conflict (name) do update set layer=excluded.layer, title=excluded.title, means=excluded.means, fields=excluded.fields, history=excluded.history, origin='platform', storage=excluded.storage, writable=excluded.writable, layer_field=excluded.layer_field, seq=excluded.seq, parent=null, updated_at=now()
   where (object_kinds.layer, object_kinds.title, object_kinds.means, object_kinds.fields, object_kinds.history, object_kinds.origin, object_kinds.storage, object_kinds.writable, object_kinds.layer_field, object_kinds.seq)
    is distinct from (excluded.layer, excluded.title, excluded.means, excluded.fields, excluded.history, 'platform', excluded.storage, excluded.writable, excluded.layer_field, excluded.seq)`,
  [k.name,k.layer,k.title,k.means,JSON.stringify(k.fields),k.history,k.table?JSON.stringify(k.table):null,k.writable,k.layerField||null,++seq]);
 // A platform class the code no longer has is no longer a class.
 await db.query(`delete from object_kinds where origin='platform' and not (name = any($1::text[]))`,[own.map(k=>k.name)]);
})().catch(e=>{seeded=null;throw e;});
// One of the platform's own classes, or null.
const platformKind=async(db:EntityDb,name:string):Promise<Kind|null>=>{const k=await kindOf(db,name);return k&&k.origin==='platform'?k:null;};
// A class that extends another has the other's fields too (its own come after; a class extends one class).
const withParent=(k:Kind,p:Kind|null|undefined):Kind=>p?{...k,fields:[...p.fields.filter(f=>!k.fields.some(x=>x.key===f.key)),...k.fields]}:k;
export async function kindOf(db:EntityDb,name:string,depth=0):Promise<Kind|null>{
 await seed(db);
 const r=(await db.query<Row>('select '+KIND_COLS+' from object_kinds where name=$1',[name])).rows[0];if(!r)return null;
 const k=ownKind(r);return k.parent&&depth<5?withParent(k,await kindOf(db,k.parent,depth+1)):k;
}
export async function allKinds(db:EntityDb):Promise<Kind[]>{
 await seed(db);
 const rows=(await db.query<Row>('select '+KIND_COLS+" from object_kinds order by (origin<>'platform'), seq, name")).rows.map(ownKind);
 const own=rows.filter(k=>k.origin==='agent');
 const by=new Map<string,Kind>(rows.map(k=>[k.name,k]));
 const full=(k:Kind,d=0):Kind=>k.parent&&d<5&&by.get(k.parent)?withParent(k,full(by.get(k.parent)!,d+1)):k;
 return [...rows.filter(k=>k.origin==='platform'),...own.map(k=>full(k))];
}
const classOf=(tool:string)=>tool.split('.')[0],actionOf=(tool:string)=>tool.split('.').slice(1).join('.');
async function need(db:EntityDb,name:unknown):Promise<Kind>{
 const k=await kindOf(db,String(name||''));if(!k)throw new Error('No class "'+String(name||'')+'". class.list({}) lists the classes.');return k;
}
// A layer reads what it reaches: itself and the data layer (layers.ts seenFrom).
const sees=(c:Caller,layer:string)=>c.sees.includes(layer);
const noReach=(layer:string,c:Caller)=>'The '+layer+' layer is not reached from '+(c.writes.join(' and ')||'outside')+': layers meet only in the data layer. Read what you need from the data layer, or ask that layer with a message.'; // the same words as app/jobs/programs.ts noReach
function mayRead(c:Caller,k:Kind){if(!k.layerField&&!sees(c,k.layer))throw new Error('Class "'+k.name+'": '+noReach(k.layer,c));}
// Another layer's things are read, not written: a method called from another layer runs without writing.
function noWrite(c:Caller){if(c.readonly)throw new Error('This was called from the '+c.readonly+' layer, which reads this layer and does not write it: a method that writes is not called from another layer. Send a message and let this layer act on it.');}
function mayWrite(c:Caller,k:Kind,layer:string){
 noWrite(c);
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
export const GENERAL=['get','list','create','update','delete','history','restore','import','related'];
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
   const val=(v:unknown)=>cast?`${p(f.type==='date'?ago(v)??(x.k.table?v:isoDate(v,key)):v)}::${cast}`:`${p(String(v))}::text`;const lhs=cast?sql:sql+'::text';
   if(op==='eq'||op==='ne'){parts.push(v===null?`${sql} is ${op==='eq'?'':'not '}null`:op==='eq'?`${lhs} = ${val(v)}`:`${lhs} is distinct from ${val(v)}`);continue;}
   if(op==='in'){if(!Array.isArray(v)||!v.length||v.length>500)throw new Error('in takes a list of 1 to 500 values.');parts.push(`${lhs} in (${v.map(val).join(', ')})`);continue;}
   if(op==='gt'||op==='gte'||op==='lt'||op==='lte'){parts.push(`${lhs} ${({gt:'>',gte:'>=',lt:'<',lte:'<='})[op]} ${val(v)}`);continue;}
   if(op==='contains'||op==='prefix'){parts.push(`${sql}::text ilike ${p((op==='contains'?'%':'')+String(v).replace(/[\\%_]/g,m=>'\\'+m)+'%')}`);continue;}
   throw new Error('Unknown operator "'+op+'" on "'+key+'". Operators: '+OPS_.join(', ')+'.');
  }
 }
 return parts.length?parts.join(' and '):'true';
}
// A date may be said as a time ago: "-1d", "-6h", "-30m".
function ago(v:unknown):string|null{const m=/^-(\d{1,4})(m|h|d)$/.exec(String(v??''));return m?new Date(Date.now()-Number(m[1])*({m:60_000,h:3600_000,d:86400_000})[m[2] as 'm'|'h'|'d']).toISOString():null;}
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
 const data=(r.data as Row)||{};const o:Row={id:r.id,version:r.version,updated_at:iso(r.updated_at),updated_by:r.updated_by,...(Array.isArray(r.readers)?{readers:r.readers}:{}),...(Array.isArray(r.writers)&&r.writers.length?{writers:r.writers}:{})};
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
 const {operations:OPS}=await installed();
 const methods=await allMethods(db);
 const actions=(name:string)=>[
  ...Object.entries(OPS).filter(([op])=>classOf(op)===name).map(([op,o])=>({action:actionOf(op),does:o.title,on:o.id==='required'?'one object ({id})':o.id==='optional'?'one object ({id}) or the whole class':'the whole class',by:'platform',layer:o.layer})),
  ...(methods.get(name)||[]).map(m=>({action:m.name,does:m.means,on:m.static?'the whole class':'one object ({id})',by:'method'}))];
 if(!a.name){
  const kinds=(await allKinds(db)).filter(k=>k.layerField||sees(c,k.layer));
  return {messages:MESSAGE_KINDS,
   classes:kinds.map(k=>({class:k.name,layer:k.layerField?'(each object names its layer)':k.layer,is:k.title,means:k.means.slice(0,160),by:k.origin,actions:actions(k.name).map(x=>x.action)})),
   general:'On every class: get, list, history; on classes you write: create, update, delete, restore; plus each class\'s own actions. The past: get and list take at ("-1d" or a date) and give the class as it was then; restore({id, version}) or restore({id, at}) puts one object back, restore({at}) without id the whole class, task.undo({id}) everything one task changed. In a job script: <class>.<action>({…}), for example city.list({where: {…}}) or source.check({}). class.get({id: "<class>"}) gives a class\'s fields and actions.',
   you:{write:c.writes,read:c.sees}};
 }
 const k=await need(db,a.name);mayRead(c,k);
 const n=k.table?null:k.name==='class'?null:Number((await db.query<{n:number}>('select count(*)::int n from objects where kind=$1',[k.name])).rows[0]?.n||0);
 return {class:k.name,layer:k.layerField?'each object names its layer ('+k.layerField+')':k.layer,is:k.title,means:k.means,by:k.origin,
  fields:[...(k.table||k.name==='class'?[]:[{key:'id',type:'text',means:'The object id (given at create, or assigned).'}]),...k.fields.map(f=>({key:f.key,type:f.type,...(f.ref?{ref:f.ref}:{}),...(f.required?{required:true}:{}),...(f.unique?{unique:true}:{}),...(f.indexed?{indexed:true}:{}),...(f.searchable?{searchable:true}:{}),...(f.semantic?{semantic:true}:{}),means:f.means||''})),...(await checkedFields(db,k)).map(asField)],
  general:{read:['get','list','history','related'],write:k.writable?(k.layerField||c.writes.includes(k.layer)?['create','update','delete','restore','import']:[]):[]},
  history:k.history,...(n===null?{}:{objects:n}),...(await listeners(db,k)),actions:actions(k.name).map(x=>({...x,call:k.name+'.'+x.action+'({…})'})),
  call:'In a job script: '+k.name+'.list({where: {…}}), '+k.name+'.get({id: "…"})'+(k.writable?', '+k.name+'.create({id: "…", data: {…}, reason: "…"}), '+k.name+'.update({id, data, reason}), '+k.name+'.delete({id, reason}), '+k.name+'.restore({id, version, reason})':'')+', '+k.name+'.history({id}).'};
}
export async function get(db:EntityDb,c:Caller,a:{class?:string;id?:string;at?:unknown}):Promise<unknown>{
 const k=await need(db,a.class);mayRead(c,k);const id=String(a.id??'');
 if(a.at!==undefined&&a.at!==null){const x=await ctxOf(db,k);const t=asOf(x,k,c,a.at);x.params.push(id);
  const r=(await db.query<Row>(`select * from ${x.from} where id = $${x.params.length}`,x.params)).rows[0];if(!r)return null;
  const o=shape(k,r);delete o.version;delete o.updated_at;delete o.updated_by;return {...o,as_at:t};}
 if(k.name==='class')return describe(db,c,{name:id});
 const r=await readOne(db,k,id);if(!r||(k.layerField&&!sees(c,String((k.table?r:(r.data as Row)||{})[k.layerField]))))return null;
 if(!mayUserRead(c,r))return null;saw(c,[r]);
 return {...shape(k,r),...((await checkedOf(db,k,[r])).get(idOf(k,r))||{})};
}
// Every change to an object of a class is announced as "<class>.changed"; the jobs that listen to it.
const onOf=async(db:EntityDb)=>(await db.query<{id:string;triggers:{on?:string}[]}>(`select id, triggers from jobs where status='active' and triggers::text like '%"on"%'`)).rows;
async function listeners(db:EntityDb,k:Kind){
 const on=await onOf(db);const who=(t:string)=>on.filter(j=>j.triggers.some(x=>x.on===t)).map(j=>j.id);
 return {messages:[{message:k.name+'.changed',means:'An object was created, updated or deleted.',sent:'by the platform, on every write',listened_to_by:who(k.name+'.changed')},
   ],
  listening:'A job listens with triggers [{"on": "<message>"}]: it runs once for a burst and gets the objects in args.message.targets.'};
}
// The whole wiring: every message, who sends it, which jobs listen — and what does not connect.
export async function messageMap(db:EntityDb):Promise<unknown>{
 const topics=new Map<string,{sent_by:string;means:string;listeners:string[]}>();
 const at=(t:string)=>{if(!topics.has(t))topics.set(t,{sent_by:'',means:'',listeners:[]});return topics.get(t)!;};
 const FIXED=await fixedMessages();for(const [t,m] of Object.entries(FIXED))Object.assign(at(t),{sent_by:m.class+' (platform)',means:m.means});
 for(const j of await onOf(db))for(const t of j.triggers)if(t.on)at(t.on).listeners.push(j.id);
 const {workKinds:KINDS}=await installed();const problems:string[]=[],unheard:string[]=[];
 for(const [t,v] of topics){
  if(!v.sent_by){
   if(t.endsWith('.changed')&&await kindOf(db,t.slice(0,-8)))Object.assign(v,{sent_by:t.slice(0,-8)+' (every write)',means:'An object was created, updated or deleted.'});
   else if(KINDS[t])Object.assign(v,{sent_by:'whoever asks for this work',means:'A kind of work.'});
   else if(!t.endsWith('.*'))problems.push('"'+t+'" is listened to but cannot be sent: there is no such kind of message.');}
  if(v.sent_by&&!v.listeners.length&&!FIXED[t])unheard.push(t);}
 return {messages:[...topics.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([topic,v])=>({topic,...v})),problems,unheard};
}
const AGG=['count','sum','avg','min','max'];
export type ListArgs={class?:string;at?:unknown;where?:unknown;q?:string;near?:string;sort?:unknown;limit?:number;offset?:number;fields?:unknown;count?:boolean;group?:unknown;agg?:unknown};
export async function list(db:EntityDb,c:Caller,a:ListArgs):Promise<unknown>{
 const k=await need(db,a.class);mayRead(c,k);
 if(k.name==='class'){const w=(a.where||{}) as Row;const all=((await describe(db,c,{})) as {classes:Row[]}).classes;
  const rows=all.filter(r=>(!w.layer||r.layer===w.layer)&&(!w.by||r.by===w.by)&&(!a.q||(String(r.class)+' '+String(r.is)+' '+String(r.means)).toLowerCase().includes(String(a.q).toLowerCase())));return {rows,total:rows.length};}
 const x=await ctxOf(db,k);const asAt=a.at!==undefined&&a.at!==null?asOf(x,k,c,a.at):null;const conds=[x.base,cond(x,a.where)];
 if(c.user&&!k.table){x.params.push(c.user);conds.push(`(readers is null or readers ? $${x.params.length})`);}
 if(k.layerField){x.params.push(c.sees);conds.push(`${fieldOf(x,k.layerField).sql} = any($${x.params.length}::text[])`);}
 // Found by words: a class with fields marked searchable is asked through its word index (every word, the last by its
 // start), best match first; any other class by looking for the text inside its text fields.
 let rank='';const find=await import('./find');const words=a.q&&!k.table&&k.name!=='class'&&find.isSearchable(k.fields)?find.wordsOf(String(a.q)):null;
 if(words){x.params.push(words);const n=x.params.length;conds.push(`exists (select 1 from object_search s where s.kind = objects.kind and s.id = objects.id and s.tsv @@ to_tsquery('simple', $${n}))`);
  rank=`(select ts_rank(s.tsv, to_tsquery('simple', $${n})) from object_search s where s.kind = objects.kind and s.id = objects.id) desc`;}
 // Found by meaning: nearest first, among the objects that have a vector; with no model to read the question, by its words.
 let nearNote='';
 if(a.near&&String(a.near).trim()&&!k.table&&k.name!=='class'){
  if(!k.fields.some(f=>f.semantic))throw new Error('Class "'+k.name+'" has no field marked semantic to be found by meaning.');
  const vec=await find.queryVector(db,c,String(a.near));
  if(vec){x.params.push(vec);const n=x.params.length;conds.push('exists (select 1 from object_vectors v where v.kind = objects.kind and v.id = objects.id)');
   rank=`(select ${find.NEAR_SQL('$'+n)} from object_vectors v where v.kind = objects.kind and v.id = objects.id) desc nulls last`;}
  else{nearNote='No model serves "embed": found by the words instead.';const w=find.wordsOf(String(a.near));
   if(w&&find.isSearchable(k.fields)){x.params.push(w.replace(/ & /g,' | '));const n=x.params.length;conds.push(`exists (select 1 from object_search s where s.kind = objects.kind and s.id = objects.id and s.tsv @@ to_tsquery('simple', $${n}))`);
    rank=`(select ts_rank(s.tsv, to_tsquery('simple', $${n})) from object_search s where s.kind = objects.kind and s.id = objects.id) desc`;}
   else if(!a.q)(a as ListArgs).q=String(a.near);}
 }
 if(!words&&a.q&&String(a.q).trim()){const texts=k.fields.filter(f=>f.type==='text'&&(!k.table||x.cols?.has(f.column||f.key)));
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
  if(c.seen&&!k.table)saw(c,(await db.query<Row>(`select distinct readers from objects where ${where} and readers is not null limit 500`,x.params)).rows);
  const rows=(await db.query<Row>(`select ${sel.join(', ')} from ${x.from} where ${where}${gs.length?' group by '+gs.join(', ')+' order by '+gs.join(', '):''} limit ${lim}`,x.params)).rows;
  return {rows:rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,iso(v)])))};
 }
 const sort=names(typeof a.sort==='string'?[a.sort]:a.sort,'sort').map(s=>{const desc=s.startsWith('-');const f=fieldOf(x,desc?s.slice(1):s);
  if(f.f.type==='json'||f.f.type==='list')throw new Error('Cannot sort by "'+s+'" (a '+f.f.type+').');return f.sql+(desc?' desc nulls last':' asc nulls last');});
 const order=sort.length?sort.join(', '):rank?rank+', updated_at desc':k.table?k.table.key.map(qi).join(', '):'updated_at desc';
 const only=names(a.fields,'fields');for(const f of only)if(f!=='id')fieldOf(x,f);
 const lim=Math.min(500,Math.max(1,Number(a.limit)||50)),offs=Math.max(0,Math.floor(Number(a.offset)||0));
 const raw=(await db.query<Row>(`select * from ${x.from} where ${where} order by ${order} limit ${lim} offset ${offs}`,x.params)).rows;const set=await checkedOf(db,k,raw);saw(c,raw);
 const rows=raw.map(r=>({...shape(k,r,only.length?only:undefined),...Object.fromEntries(Object.entries(set.get(idOf(k,r))||{}).filter(([f])=>!only.length||only.includes(f)))}));
 const out:Row={rows};if(nearNote)out.note=nearNote;if(asAt){out.as_at=asAt;for(const r of rows){delete r.version;delete r.updated_at;delete r.updated_by;}}if(rows.length===lim)out.more='offset: '+(offs+lim);
 if(a.count)out.total=Number((await db.query<{n:number}>(`select count(*)::int n from ${x.from} where ${where}`,x.params)).rows[0]?.n||0);
 return out;
}

// ───────────── writing ─────────────
// How each writable class is stored: read the current state, save a new one, remove it.
type Acl={readers:Names;writers:string[]};
type Store={read(db:EntityDb,id:string):Promise<Row|null>;save(db:EntityDb,id:string,data:Row,cur:Row|null,by:string,version:number,acl?:Acl):Promise<void>;remove(db:EntityDb,id:string):Promise<void>;layer?(data:Row):string};
const genericStore=(k:Kind):Store=>({
 ...(k.layerField?{layer:(d:Row)=>String(d[k.layerField!]||'')}:{}),
 read:async(db,id)=>{const r=(await db.query<Row>('select data, version, readers, writers from objects where kind=$1 and id=$2',[k.name,id])).rows[0];return r?{...(r.data as Row),__version:r.version,__readers:r.readers,__writers:r.writers}:null;},
 save:async(db,id,data,cur,by,version,acl)=>{
  const rd=acl&&acl.readers!==null?JSON.stringify(acl.readers):null,wr=JSON.stringify(acl?.writers||[]);
  if(!cur){await db.query(`insert into objects(kind,id,data,version,created_by,updated_by,readers,writers) values ($1,$2,$3::jsonb,$4,$5,$5,$6::jsonb,$7::jsonb)`,[k.name,id,JSON.stringify(data),version,by,rd,wr]);return;}
  const r=await db.query(`update objects set data=$3::jsonb, version=$4, updated_by=$5, updated_at=now(), readers=$7::jsonb, writers=$8::jsonb where kind=$1 and id=$2 and version=$6 returning id`,[k.name,id,JSON.stringify(data),version,by,cur.__version,rd,wr]);
  if(!r.rows.length)throw new Error('"'+id+'" was changed by someone else at the same moment; read it again and retry.');},
 remove:async(db,id)=>{await db.query('delete from objects where kind=$1 and id=$2',[k.name,id]);},
});
const classStore:Store={
 read:async(db,id)=>{const ms=await readMethods(db,id);const wiring={...(ms.length?{methods:ms}:{})};const extra=(await readChecked(db,id)).map(asField);
  const p=await platformKind(db,id);if(p)return {name:id,layer:p.layerField?'work':p.layer,title:p.title,means:p.means,fields:[...p.fields,...extra],history:p.history,...wiring};
  const r=(await db.query<Row>('select layer, title, means, fields, history, parent as "extends" from object_kinds where name=$1',[id])).rows[0];if(r&&!r.extends)delete r.extends;return r?{name:id,...r,fields:[...((r.fields as Field[])||[]),...extra],...wiring}:null;},
 layer:d=>String(d.layer||''),
 save:async(db,id,data,cur,by)=>{
  if(!NAME.test(id))throw new Error('A class name is 2 to 40 lowercase letters, digits or underscores, starting with a letter.');
  const own=await platformKind(db,id);
  if(own){ // One of the platform's own classes: only what it listens to and sends can be changed.
   const marks=checkedIn(data.fields,id,own.fields.map(f=>f.key));void by;
   for(const f of ['layer','title','means','history'])if(!same(data[f],cur?.[f]))throw new Error('"'+id+'" is one of the platform\'s own classes: only its methods and the yes/no fields another layer fills in (by) can be added or changed.');
   if(!same(plain(data.fields),plain(cur?.fields)))throw new Error('"'+id+'" is one of the platform\'s own classes: its own fields stay as they are; send them unchanged and add only fields with by.');
   await saveChecked(db,id,marks,await methodsIn(db,own,data.methods));return;}
  if(!LAYERS.includes(data.layer as Layer))throw new Error('layer is one of '+LAYERS.join(', ')+'.');
  if(cur&&cur.layer!==data.layer)throw new Error('A class does not move to another layer.');
  const history=String(data.history||'full')==='none'?'none':'full';if(data.history&&!['full','limited','none'].includes(String(data.history)))throw new Error('history is full or none.');
  const parent=data.extends?String(data.extends):null;
  if(cur&&String(cur.extends||'')!==String(parent||''))throw new Error('What a class extends is set when it is made and does not change.');
  const pk=parent?await kindOf(db,parent):null;
  if(parent){
   if(!pk||pk.layerField||parent===id)throw new Error('extends: no class "'+parent+'" to extend.');
   if(pk.origin==='platform')throw new Error('"'+parent+'" is one of the platform\'s own classes and is not extended.'+(parent==='message'?' The kinds of message are fixed: class.list({}) lists them.':''));
   if(!callerFor(data.layer as Layer,'').sees.includes(pk.layer))throw new Error('Class "'+parent+'" belongs to the '+pk.layer+' layer, which the '+String(data.layer)+' layer cannot read: it cannot be extended from there.');}
  const all=data.fields;if(!Array.isArray(all))throw new Error('fields is a list of 1 to 150 fields: [{key, type, means}].');
  const fields=(all as Row[]).filter(f=>!isChecked(f));if((!fields.length&&!pk)||fields.length>150)throw new Error('fields is a list of 1 to 150 fields: [{key, type, means}].');
  const seen=new Set<string>();const clean:Field[]=[];
  for(const raw of fields as Row[]){
   if(raw?.needed_for!==undefined&&raw?.needed_for!==null)throw new Error('Field "'+String(raw?.key||'')+'": needed_for belongs to a yes/no field that names who fills it in (by: "<layer>").');
   const key=String(raw?.key||''),type=String(raw?.type||'text') as FieldType;
   if(!NAME.test(key)||OWN.some(o=>o.key===key))throw new Error('Field key "'+key+'": 2 to 40 lowercase letters, digits or underscores, and not one of id, version, created_at, updated_at, updated_by.');
   if(seen.has(key))throw new Error('Field "'+key+'" is named twice.');seen.add(key);
   if(pk?.fields.some(f=>f.key===key))throw new Error('Field "'+key+'" comes from "'+parent+'", the class this one extends; leave it out.');
   if(!TYPES.includes(type))throw new Error('Field "'+key+'": type is one of '+TYPES.join(', ')+'.');
   if(type==='ref'){const to=String(raw.ref||'');if(to!==id&&!await kindOf(db,to))throw new Error('Field "'+key+'" is a ref: name the class it points to with ref (no class "'+to+'").');}
   if(raw.unique&&(type==='json'||type==='list'))throw new Error('Field "'+key+'": a '+type+' cannot be unique.');
   if(raw.indexed&&(type==='json'||type==='list'))throw new Error('Field "'+key+'": a '+type+' cannot be indexed (indexed is for what is filtered and sorted by).');
   if((raw.searchable||raw.semantic)&&type!=='text'&&type!=='list')throw new Error('Field "'+key+'": searchable and semantic are for texts (and lists of words).');
   clean.push({key,type,means:String(raw.means||'').slice(0,500),...(raw.required?{required:true}:{}),...(raw.unique?{unique:true}:{}),...(raw.indexed?{indexed:true}:{}),...(raw.searchable?{searchable:true}:{}),...(raw.semantic?{semantic:true}:{}),...(type==='ref'?{ref:String(raw.ref)}:{})});
  }
  if(cur){const n=Number((await db.query<{n:number}>('select count(*)::int n from objects where kind=$1',[id])).rows[0]?.n||0);
   if(n)for(const old of ((cur.fields as Field[])||[]).filter(f=>!f.by)){const now=clean.find(f=>f.key===old.key);
    if(!now)throw new Error('Field "'+old.key+'" cannot be removed while the class has objects ('+n+').');
    if(now.type!==old.type)throw new Error('Field "'+old.key+'" cannot change type while the class has objects ('+n+').');}
   if(n)for(const f of clean)if(f.required&&!((cur.fields as Field[])||[]).some(o=>o.key===f.key&&o.required))throw new Error('Field "'+f.key+'" cannot become required while the class has objects ('+n+'): add it as optional and fill it first.');}
  await db.query(`insert into object_kinds(name,layer,title,means,fields,history,owner,updated_by,parent) values ($1,$2,$3,$4,$5::jsonb,$6,$7,$7,$8)
   on conflict (name) do update set title=excluded.title, means=excluded.means, fields=excluded.fields, history=excluded.history, updated_by=excluded.updated_by, updated_at=now()`,
   [id,data.layer,String(data.title||id).slice(0,120),String(data.means||'').slice(0,4000),JSON.stringify(clean),history,by,parent]);
  await (await import('./find')).fieldsChanged(db,id,((cur?.fields as Field[])||[]),clean);
  // A new class whose methods are refused is not left behind half-made.
  try{await saveChecked(db,id,checkedIn(all,id,clean.map(f=>f.key)),await methodsIn(db,{name:id,layer:data.layer as Layer,title:'',means:'',origin:'agent',fields:clean,history:history as History,writable:true,...(parent?{parent}:{})},data.methods));}
  catch(e){if(!cur)await db.query('delete from object_kinds where name=$1',[id]);throw e;}void by;},
 remove:async(db,id)=>{if(await platformKind(db,id))throw new Error('"'+id+'" is one of the platform\'s own classes.');
  const kids=(await db.query<{name:string}>('select name from object_kinds where parent=$1',[id])).rows;if(kids.length)throw new Error('Class "'+id+'" is extended by '+kids.map(k=>k.name).join(', ')+'; delete those first.');const n=Number((await db.query<{n:number}>('select count(*)::int n from objects where kind=$1',[id])).rows[0]?.n||0);
  if(n)throw new Error('Class "'+id+'" still has '+n+' objects; delete them first.');
  const heard=[...(await db.query<{id:string}>(`select id from jobs where exists (select 1 from jsonb_array_elements(triggers) t where t->>'on' in ($1,$2))`,[id,id+'.changed'])).rows.map(r=>'job '+r.id),
   ...(await db.query<{id:string}>(`select id from objects where kind='agent' and (data->'listens' ? $1 or data->'listens' ? $2)`,[id,id+'.changed'])).rows.map(r=>'agent '+r.id)];
  if(heard.length)throw new Error('Class "'+id+'" is listened to by '+heard.join(', ')+'; take it out of what they listen to first.');
  {const find=await import('./find');await find.fieldsChanged(db,id,await find.fieldsOf(db,id),[]);}
  await db.query('delete from object_marks where kind=$1',[id]);await db.query('delete from class_wiring where name=$1',[id]);await db.query('delete from object_kinds where name=$1',[id]);},
};
const JOB_FIELDS=['layer','title','description','script','triggers','status'];
const jobStore:Store={
 read:async(db,id)=>{const r=(await db.query<Row>('select layer, title, description, script, triggers, status, owner from jobs where id=$1',[id])).rows[0];return r||null;},
 layer:d=>String(d.layer||''),
 save:async(db,id,data,cur,by)=>{
  for(const t of (Array.isArray(data.triggers)?data.triggers:[]) as {on?:string}[])if(t?.on)await mayListen(db,String(data.layer||''),String(t.on));
  const {setJob}=await import('./jobs');
  const r=await setJob(db,{id,layer:String(data.layer||''),title:String(data.title||''),description:String(data.description||''),script:String(data.script||''),triggers:data.triggers??[],status:String(data.status||'active'),by});
  if(!r.ok)throw new Error('The job was not saved. '+(r.problems||[]).join(' '));
  void cur;},
 remove:async(db,id)=>{const r=await db.query(`delete from jobs where id=$1 and owner not in ('platform','project') returning id`,[id]);
  if(!r.rows.length)throw new Error('"'+id+'" is one of the platform\'s own jobs: pause it (status: "paused") instead of deleting it.');},
};
// The messages the platform itself sends; an application's own programs may send more (installed).
const fixedMessages=async():Promise<Record<string,{class:string;means:string}>>=>({...PLATFORM_MESSAGES,...(await installed()).messages});
export const PLATFORM_MESSAGES:Record<string,{class:string;means:string}>={
 'job.done':{class:'job',means:'A job run ended well.'},'job.failed':{class:'job',means:'A job run failed or stopped itself.'},
 'task.done':{class:'task',means:'An agent finished a task.'},'task.failed':{class:'task',means:'An agent\'s task failed.'}};
const TOPIC=/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
export async function topicKnown(db:EntityDb,topic:string):Promise<boolean>{
 if((await fixedMessages())[topic])return true;
 if(!TOPIC.test(topic))return false;const [cls,ev]=topic.split('.');return ev==='changed'&&!!await kindOf(db,cls);
}
// A yes/no field another layer fills in (kept as a "mark" on the object's version): its name, the layer that writes it,
// the actions that need it to be true.
export type Mark={name:string;by:string;means:string;needed_for:string[]};
const isChecked=(f:Row|Field|null|undefined)=>!!f&&(f as Row).by!==undefined&&(f as Row).by!==null&&(f as Row).by!=='';
const asField=(m:Mark):Field=>({key:m.name,type:'flag',means:m.means,by:m.by,...(m.needed_for?.length?{needed_for:m.needed_for}:{})});
// The fields of a class that are its own, as comparable text.
const plain=(v:unknown)=>Array.isArray(v)?(v as Row[]).filter(f=>!isChecked(f)).map(f=>[f?.key,f?.type||'text',f?.means||'',!!f?.required,!!f?.unique,!!f?.indexed,!!f?.searchable,!!f?.semantic,f?.ref||''].join('|')):[];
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
async function checkedFields(db:EntityDb,k:Kind):Promise<Mark[]>{return k.name==='class'?[]:readChecked(db,k.name);}
async function saveChecked(db:EntityDb,name:string,marks:Mark[],methods:Method[]):Promise<void>{
 await db.query('delete from object_marks where kind=$1 and not (mark = any($2::text[]))',[name,marks.map(m=>m.name)]);
 await db.query(`insert into class_wiring(name,marks,methods) values ($1,$2::jsonb,$3::jsonb) on conflict (name) do update set marks=excluded.marks, methods=excluded.methods`,[name,JSON.stringify(marks),JSON.stringify(methods)]);
}
// A class's methods: scripts in the platform's language, checked like a job's script against what the class's layer may call.
type Method={name:string;means:string;script:string;static?:boolean;params?:string[]};
// A method's parameters in order: as declared, or read from the first line of a method saved before they were kept.
const paramsOf=(m:Method):string[]=>m.params||[...((/^((?:let \w+ = args\.\w+; )*)let this = args\.this; /.exec(m.script)||[])[1]||'').matchAll(/let (\w+) = /g)].map(x=>x[1]);
// The parameters of "<class>.<method>", for a script that gives its arguments by position.
export async function methodParams(db:EntityDb,tool:string):Promise<string[]|null>{
 const k=await kindOf(db,classOf(tool));if(!k)return null;const m=(await methodsOf(db,k)).find(x=>x.name===actionOf(tool));const p=m?paramsOf(m):[];return p.length?p:null;
}
async function methodsIn(db:EntityDb,k:Kind,v:unknown):Promise<Method[]>{
 if(v===undefined||v===null)return [];if(!Array.isArray(v)||v.length>50)throw new Error('methods is a list of up to 50: [{name, means, script, static}].');
 if((v as unknown[]).length&&k.layerField)throw new Error('Class "'+k.name+'" takes no methods.');
 const {operations:OPS}=await installed();const {check}=await import('./language/interpreter');const out:Method[]=[];
 for(const m of v as Row[]){const name=String(m?.name||''),script=String(m?.script||'');
  if(!NAME.test(name))throw new Error('A method name is a lowercase word, for example scale.');
  if(GENERAL.includes(name)||OPS[k.name+'.'+name])throw new Error('Class "'+k.name+'" already has "'+name+'" from the platform.');
  if(out.some(x=>x.name===name))throw new Error('Method "'+name+'" is named twice.');
  if(!script.trim()||script.length>20000)throw new Error('Method "'+name+'": script is its program (up to 20,000 characters).');
  const params=Array.isArray(m.params)?(m.params as unknown[]).map(String).filter(p=>NAME.test(p)||/^[a-z]$/.test(p)).slice(0,20):[];
  out.push({name,means:String(m.means||'').slice(0,500),script,...(m.static===true?{static:true}:{}),...(params.length?{params}:{})});}
 if(out.length){const pk=k.parent?await kindOf(db,k.parent):null;
  const tools=[...await scriptTools(db,k.layer),...GENERAL.map(g=>k.name+'.'+g),...out.map(m=>k.name+'.'+m.name),...(pk?(await methodsOf(db,pk)).map(m=>k.name+'.'+m.name):[])];
  for(const m of out){const c=check(selfIs(m.script,k.name),tools);if(!c.ok)throw new Error('Method "'+m.name+'" of class "'+k.name+'": '+c.problems.join(' '));}}
 return out;
}
async function readMethods(db:EntityDb,name:string):Promise<Method[]>{return (await db.query<{methods:Method[]}>('select methods from class_wiring where name=$1',[name])).rows[0]?.methods||[];}
// In a method, self is the class it was called on (so an inherited method acts on the inheriting class).
const selfIs=(script:string,cls:string)=>script.replace(/\bself\./g,cls+'.');
// A class's methods: its own, then those of the class it extends that it does not replace.
async function methodsOf(db:EntityDb,k:Kind,depth=0):Promise<Method[]>{
 const own=await readMethods(db,k.name);const p=k.parent&&depth<5?await kindOf(db,k.parent):null;
 return p?[...own,...(await methodsOf(db,p,depth+1)).filter(m=>!own.some(x=>x.name===m.name))]:own;
}
async function allMethods(db:EntityDb):Promise<Map<string,Method[]>>{
 const own=new Map((await db.query<{name:string;methods:Method[]}>(`select name, methods from class_wiring where methods <> '[]'::jsonb`)).rows.map(r=>[r.name,r.methods]));
 const kinds=await allKinds(db);const by=new Map(kinds.map(k=>[k.name,k]));const out=new Map<string,Method[]>();
 const of=(name:string,d=0):Method[]=>{const mine=own.get(name)||[];const p=by.get(name)?.parent;return p&&d<5?[...mine,...of(p,d+1).filter(m=>!mine.some(x=>x.name===m.name))]:mine;};
 for(const k of kinds){const ms=of(k.name);if(ms.length)out.set(k.name,ms);}
 return out;
}

// The messages a class names: what its objects can send besides "<class>.changed".
// The kinds of message are fixed; nobody defines new ones. Three are sent by the platform (inside its own methods):
// changed, done/failed, and the timers. One is sent by hand: a request to another layer. Whatever else should be
// announced is a change: set a field, or create an object that records it — its "changed" is the message.
export const MESSAGE_KINDS=[
 {message:'changed',sent:'by the platform, on every write of an object',listen:'triggers [{"on": "<class>.changed", "action": "create|update|delete" (optional), "field": "<a field that changed>" (optional)}]; in the language: on changed where class = city and action = create and field = population',carries:'target (the object), action, fields (the ones that changed), from'},
 {message:'done / failed',sent:'by the platform, when a job run or an agent\'s piece of work ends',listen:'triggers [{"on": "job.done"}], "job.failed", "task.done", "task.failed"',carries:'job or task, and its result'},
 {message:'timer',sent:'by the platform\'s clock',listen:'triggers [{"every": "15m"}]; in the language: every 15m',carries:'nothing'},
 {message:'request',sent:'by hand, from a method or a job: emit request({to: "<layer>", kind: "<a kind of work, optional>", about: "<an object, optional>", body: {…}}) — the same as message.send',listen:'it goes into the queue of the agents of the layer it is sent to. to: "admin" is the queue of the people who administer the platform, shown on the admin page; only the manager (work layer) may write to it, and what an administrator answers comes back to the manager as a request',carries:'kind, about, body'}];
async function messageOf(db:EntityDb,t:string):Promise<Kind|null>{
 const {workKinds:KINDS}=await installed();if(KINDS[t]||(await fixedMessages())[t]||t==='request')return null;
 const [cls,ev]=t.split('.');const k=TOPIC.test(t)?await kindOf(db,cls):null;
 const fixed='The kinds of message are fixed: "<class>.changed" (every write of a class), job.done, job.failed, task.done, task.failed, the timers, and a request to another layer (emit request({to, …})).';
 if(!k)throw new Error('There is no message "'+t+'"'+(TOPIC.test(t)?' (there is no class "'+cls+'")':'')+'. '+fixed);
 if(ev!=='changed')throw new Error('There is no message "'+t+'". '+fixed+' To announce something else, change a field or create an object that records it, and listen to that class\'s "changed".');
 return k;
}
// emit request({to, kind, about, body}): ask another layer (its agents) for something.
async function sendRequest(db:EntityDb,c:Caller,a:Row):Promise<unknown>{
 noWrite(c);if(c.user)throw new Error('Requests are sent by the layers of the platform, not by an outside user.');
 const {operations:OPS,workKinds:KINDS}=await installed();const kind=a.kind?String(a.kind):'';
 if(kind&&!KINDS[kind])throw new Error('kind: a kind of work the agents know ('+Object.keys(KINDS).slice(0,12).join(', ')+', …), or leave it out and say what you ask in body.');
 if(!a.to&&!kind)throw new Error('A request names the layer it goes to: emit request({to: "data", about: "<an object>", body: {…}}).');
 const m:Row={topic:kind||'request',target:a.about===undefined?'':String(a.about),body:a.body??{},from:c.by};if(a.to)m.to=String(a.to);if(a.priority!==undefined)m.priority=a.priority;
 return OPS['message.send'].run(db,m as never,c);
}
// An agent object: one per agent the platform runs; what it listens to must be something its layers can hear.
// An administrators' page: its blocks are reads of classes, each tried once before the page is kept.
const BLOCK_KEYS=['title','class','where','fields','sort','limit','group','agg'];
export type AdminBlock={title:string;class:string;where?:unknown;fields?:string[];sort?:unknown;limit?:number;group?:string[];agg?:unknown};
async function checkAdminPage(db:EntityDb,a:Row):Promise<void>{
 const bs=a.blocks;if(!Array.isArray(bs)||!bs.length||bs.length>12)throw new Error('blocks is a list of 1 to 12 parts: [{"title": …, "class": …, "where": …, "fields": […], "sort": …, "limit": …}].');
 for(const [i,b] of bs.entries()){const at='blocks['+i+']';
  if(!b||typeof b!=='object'||Array.isArray(b))throw new Error(at+' is an object.');
  const bad=Object.keys(b).filter(k=>!BLOCK_KEYS.includes(k));if(bad.length)throw new Error(at+': unknown '+bad.join(', ')+'. A block has: '+BLOCK_KEYS.join(', ')+'.');
  const r=b as Row;if(!String(r.title||'').trim()||!String(r.class||'').trim())throw new Error(at+' needs a title and a class.');
  try{await list(db,{writes:[],sees:LAYERS,by:'check'},{...(r as ListArgs),limit:1});}catch(e){throw new Error(at+' ("'+String(r.title)+'") cannot be read: '+(e as Error).message);}
 }
}
async function checkAgent(db:EntityDb,id:string,a:Row,isNew:boolean):Promise<void>{
 void isNew;if(!NAME.test(id))throw new Error('An agent\'s id is a lowercase word, for example translator.');
 if(a.workers!==undefined&&a.workers!==null&&!(Number.isInteger(a.workers)&&Number(a.workers)>=1&&Number(a.workers)<=4))throw new Error('workers is 1 to 4.');
 const layers=(a.works_in as unknown[]||[]).map(String);if(!layers.length||layers.some(l=>!LAYERS.includes(l as Layer)))throw new Error('works_in is a list of layers: '+LAYERS.join(', ')+'.');
 if(a.status!==undefined&&!['active','paused'].includes(String(a.status)))throw new Error('status is active or paused.');
 for(const t of ((a.listens as unknown[])||[]).map(String)){let last:unknown=null,ok=false;
  for(const l of layers){try{await mayListen(db,l,t);ok=true;break;}catch(e){last=e;}}
  if(!ok)throw last;}
}
async function maySend(db:EntityDb,c:Caller,t:string):Promise<void>{
 void c;const k=await messageOf(db,t);
 if(k)throw new Error('"'+t+'" is sent by the platform when an object of class "'+k.name+'" is written.');
 if((await fixedMessages())[t])throw new Error('"'+t+'" is sent by the platform.');
}
// Every layer reads every layer, so any layer may listen to any message that exists.
async function mayListen(db:EntityDb,layer:string,t:string):Promise<void>{void layer;if(t.endsWith('.*'))return;await messageOf(db,t);}
async function readChecked(db:EntityDb,name:string):Promise<Mark[]>{
 return (await db.query<{marks:Mark[]}>('select marks from class_wiring where name=$1',[name])).rows[0]?.marks||[];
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
// Equal whatever the order of the keys (stored values come back with their keys in another order).
const canon=(v:unknown):unknown=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'&&!(v instanceof Date)?Object.fromEntries(Object.keys(v as Row).sort().map(k=>[k,canon((v as Row)[k])])):v;
const same=(a:unknown,b:unknown)=>JSON.stringify(canon(a??null))===JSON.stringify(canon(b??null));
async function record(db:EntityDb,k:Kind,id:string,version:number,action:string,changes:Row,by:string,reason:string,task?:string){
 if(k.history==='none')return;
 await db.query(`insert into object_changes(kind,object_id,version,action,changes,by,reason,task) values ($1,$2,$3,$4,$5::jsonb,$6,$7,$8)`,[k.name,id,version,action,JSON.stringify(changes),by,reason.slice(0,1000),task||null]);
}
async function nextVersion(db:EntityDb,k:Kind,id:string,cur:Row|null):Promise<number>{
 if(cur&&typeof cur.__version==='number')return cur.__version+1;
 return Number((await db.query<{v:number}>('select coalesce(max(version),0)::int v from object_changes where kind=$1 and object_id=$2',[k.name,id])).rows[0]?.v||0)+1;
}
async function announce(db:EntityDb,k:Kind,id:string,action:string,by:string,fields?:string[]){
 try{const {emit}=await import('./jobs');await emit(db,k.name+'.changed',{target:id,action,from:by,...(fields?{fields}:{})},40);}catch(e){console.error('[objects] message not sent',(e as Error).message);}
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
// Who may read and write the object after this write. An outside user changes only what they may write, and only they
// widen who may read it; the platform's own programs and agents can only narrow it, and what a run has read narrows
// what it writes.
function aclFor(c:Caller,k:Kind,cur:Row|null,want:{readers?:unknown;writers?:unknown}):Acl{
 const had:Acl=cur?{readers:namesOf(cur.__readers),writers:(namesOf(cur.__writers)||[])}:{readers:c.user?[c.user]:null,writers:c.user?[c.user]:[]};
 if(c.user&&cur&&!had.writers.includes(c.user))throw new Error('This '+k.name+' is not yours to change: you are not among those who may write it.');
 let readers=had.readers,writers=had.writers;
 if(want.readers!==undefined){const r=listOf(want.readers,'readers');
  if(!within(r,had.readers)&&!c.user)throw new Error('Only the owner of this '+k.name+' lets more users read it; a program or an agent can only narrow who may read.');readers=r;}
 if(want.writers!==undefined){const w=listOf(want.writers,'writers')||[];
  if(cur&&!c.user&&!within(w,had.writers))throw new Error('Only the owner of this '+k.name+' lets more users write it.');writers=w;}
 return {readers:meet(readers,c.seen?.readers??null),writers};
}
async function put(db:EntityDb,c:Caller,k:Kind,id:string,patch:Row,reason:string,mode:'create'|'update'|'save'|'restore',want:{readers?:unknown;writers?:unknown}={}):Promise<Row>{
 noWrite(c);
 if(c.user&&(k.table||k.name==='class'||k.name==='job'))throw new Error('An outside user writes data objects only, not '+k.name+'.');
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
 if(k.name==='agent')await checkAgent(db,id,next,!cur);
 if(k.name==='admin_page')await checkAdminPage(db,next);
 if(k.name==='resource')await (await import('./resources')).checkResource(id,next,cur);
 if(k.name==='link')await (await import('./find')).checkLink(db,next);
 if(k.name==='source')await (await import('./sources')).checkSource(id,next);
 if(k.name==='connection')(await import('./connections')).checkConnection(c);
 if(k.name==='feed')await (await import('./feeds')).checkFeed(db,c,next);
 const changes:Row={};for(const f of writableFields(k))if(!same(cur?.[f.key],next[f.key]))changes[f.key]=cur?{from:cur[f.key]??null}:{};
 const generic=!k.table&&k.name!=='class';const acl=generic?aclFor(c,k,cur,want):undefined;
 if(acl){const was={readers:cur?namesOf(cur.__readers):null,writers:cur?(namesOf(cur.__writers)||[]):[]};
  if(!same(was.readers,acl.readers))changes['(readers)']={from:was.readers??'everyone',to:acl.readers??'everyone'};
  if(!same(was.writers,acl.writers))changes['(writers)']={from:was.writers,to:acl.writers};}
 if(cur&&!Object.keys(changes).length)return {id,unchanged:true};
 const version=await nextVersion(db,k,id,cur);
 await st.save(db,id,next,cur,c.by,version,acl);
 const action=mode==='restore'?'restore':cur?'update':'create';
 await record(db,k,id,version,action,changes,c.by,reason,c.task);await announce(db,k,id,action,c.by,Object.keys(changes).filter(x=>!x.startsWith('(')));
 return {id,version,[cur?'changed':'created']:cur?Object.keys(changes):true,...(acl&&acl.readers!==null?{readers:acl.readers}:{})};
}
// One write: the object's own fields go through put (its layer writes them); a yes/no field of another layer is set by that layer.
async function write(db:EntityDb,c:Caller,k:Kind,id:string,d:Row,reason:string,mode:'create'|'update'|'save',want:{readers?:unknown;writers?:unknown}={}):Promise<Row>{
 const defs=await checkedFields(db,k);const mine=Object.keys(d).filter(x=>defs.some(m=>m.name===x));
 if(!mine.length){if(mode==='update')await gate(db,k,'update',id);return put(db,c,k,id,d,reason,mode,want);}
 mayRead(c,k);
 for(const x of mine){const def=defs.find(m=>m.name===x)!;if(typeof d[x]!=='boolean'&&d[x]!==null)throw new Error('"'+x+'" of class "'+k.name+'" is true or false.');
  if(!c.writes.includes(def.by))throw new Error('"'+x+'" of class "'+k.name+'" is filled in by the '+def.by+' layer; you write '+c.writes.join(' and ')+'.');}
 const rest=Object.fromEntries(Object.entries(d).filter(([x])=>!mine.includes(x)));let out:Row={id};
 if(c.user)throw new Error('"'+mine[0]+'" is filled in by a layer of the platform, not by an outside user.');
 if(Object.keys(rest).length||mode==='create'||want.readers!==undefined||want.writers!==undefined){if(mode==='update')await gate(db,k,'update',id);out=await put(db,c,k,id,rest,reason,mode,want);}
 return {...out,...await setChecked(db,c,k,id,Object.fromEntries(mine.map(x=>[x,d[x]===true])),reason)};
}
const dataOf=(v:unknown,what='data'):Row=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new Error(what+' is an object of field values: {name: "…", population: 5}.');return v as Row;};
const newId=()=>globalThis.crypto.randomUUID();
const checkId=(k:Kind,id:string)=>{if(k.name!=='class'&&k.name!=='job'&&!ID.test(id))throw new Error('An id is up to 120 letters, digits, and . _ : - characters.');return id;};
const wantOf=(a:{readers?:unknown;writers?:unknown})=>({...(a.readers!==undefined?{readers:a.readers}:{}),...(a.writers!==undefined?{writers:a.writers}:{})});
export async function create(db:EntityDb,c:Caller,a:{class?:string;id?:string;data?:unknown;items?:unknown;reason?:string;readers?:unknown;writers?:unknown}):Promise<unknown>{
 const k=await need(db,a.class);const reason=reasonOf(a.reason);const want=wantOf(a);
 if(Array.isArray(a.items)){
  if(a.items.length>500)throw new Error('At most 500 items in one call.');const done:Row[]=[],failed:Row[]=[];
  for(const [i,it] of (a.items as Row[]).entries()){try{const d=dataOf(it?.data??it,'each item');const id=checkId(k,String(it?.id||d.id||d.name||newId()));done.push(await write(db,c,k,id,d,reason,'create',want));}
   catch(e){failed.push({item:i,error:String((e as Error).message)});}}
  return {created:done.length,ids:done.map(d=>d.id).slice(0,100),failed};
 }
 const d=dataOf(a.data);const id=checkId(k,String(a.id||d.id||(k.name==='class'?d.name:'')||(k.table?'':newId())));
 if(!id)throw new Error('Name the id of the new '+k.name+'.');
 return write(db,c,k,id,d,reason,'create',want);
}
export async function update(db:EntityDb,c:Caller,a:{class?:string;id?:string;data?:unknown;reason?:string;readers?:unknown;writers?:unknown}):Promise<unknown>{
 const k=await need(db,a.class);const want=wantOf(a);return write(db,c,k,String(a.id||''),a.data===undefined&&Object.keys(want).length?{}:dataOf(a.data),reasonOf(a.reason),'update',want);
}
// Create or change, whichever applies.
export async function save(db:EntityDb,c:Caller,a:{class?:string;id?:string;data?:unknown;reason?:string}):Promise<Row>{
 const k=await need(db,a.class);return write(db,c,k,checkId(k,String(a.id||'')),dataOf(a.data),reasonOf(a.reason),'save');
}
export async function remove(db:EntityDb,c:Caller,a:{class?:string;id?:string;reason?:string}):Promise<unknown>{
 const k=await need(db,a.class);const reason=reasonOf(a.reason);const id=String(a.id||'');const st=storeOf(k);
 if(!k.writable)mayWrite(c,k,k.layer);
 const cur=await st.read(db,id);if(!cur)throw new Error('No '+k.name+' "'+id+'".');
 if(c.user&&(k.table||k.name==='class'||!(namesOf(cur.__writers)||[]).includes(c.user)))throw new Error('This '+k.name+' is not yours to delete.');
 mayWrite(c,k,st.layer?st.layer(cur):k.layer);await gate(db,k,'delete',id);
 const version=await nextVersion(db,k,id,cur);await st.remove(db,id);
 const changes:Row={};for(const f of writableFields(k))if(cur[f.key]!==undefined&&cur[f.key]!==null)changes[f.key]={from:cur[f.key]};
 await record(db,k,id,version,'delete',changes,c.by,reason,c.task);await announce(db,k,id,'delete',c.by);
 return {id,deleted:true};
}

// ───────────── history ─────────────
export async function history(db:EntityDb,c:Caller,a:{class?:string;id?:string;limit?:number}):Promise<unknown>{
 const k=await need(db,a.class);mayRead(c,k);
 if(k.history==='none')return {history:'none',note:'Class "'+k.name+'" keeps no history.'};
 const rows=(await db.query<Row>(`select version, action, changes, by, reason, task, at from object_changes where kind=$1 and object_id=$2 order by version desc limit $3`,[k.name,String(a.id||''),Math.min(200,Math.max(1,Number(a.limit)||20))])).rows;
 const cut=(v:unknown)=>{const s=JSON.stringify(v??null);return s.length>600?s.slice(0,600)+'… ('+s.length+' characters)':v;};
 // A record holds what each field was before; what it became is the next record's "before", or what it is now.
 const cur=await storeOf(k).read(db,String(a.id||'')).catch(()=>null);const after=new Map<string,unknown>();
 return {class:k.name,id:a.id,kept:'every version',
  versions:rows.map(r=>({version:r.version,action:r.action,by:r.by,reason:r.reason,...(r.task?{task:r.task}:{}),at:iso(r.at),changes:Object.fromEntries(Object.entries((r.changes as Record<string,{from?:unknown;to?:unknown}>)||{}).map(([f,x])=>{
   const to='to' in x?x.to:r.action==='delete'?null:after.has(f)?after.get(f):(cur?.[f]??null);after.set(f,'from' in x?x.from:null);
   return [f,{...('from' in x?{from:cut(x.from)}:{}),to:cut(to)}];}))}))};
}
// Put an object back to how it was at a version: undo every later change, as one new change.
export async function restore(db:EntityDb,c:Caller,a:{class?:string;id?:string;version?:number;at?:unknown;dry?:boolean;reason?:string}):Promise<unknown>{
 const k=await need(db,a.class);const reason=reasonOf(a.reason);
 if(a.at!==undefined&&a.at!==null)return restoreTo(db,c,k,a.id===undefined||a.id===null||a.id===''?null:String(a.id),a.at,reason,a.dry===true);
 const id=String(a.id||''),to=Math.floor(Number(a.version));
 if(k.history==='none')throw new Error('Class "'+k.name+'" keeps no history to restore from.');
 if(!(to>=1))throw new Error('version: the version to go back to (history lists them).');
 const st=storeOf(k);if(!k.writable)mayWrite(c,k,k.layer);const cur=await st.read(db,id);
 const later=(await db.query<Row>(`select version, changes from object_changes where kind=$1 and object_id=$2 and version > $3 and action <> 'mark' order by version desc`,[k.name,id,to])).rows;
 const at=(await db.query<{action:string}>('select action from object_changes where kind=$1 and object_id=$2 and version=$3',[k.name,id,to])).rows[0];
 if(at?.action==='delete'&&later.length)return cur?remove(db,c,{class:k.name,id,reason:reason+' (back to version '+to+', when it was deleted)'}):{id,unchanged:true};
 if(!at)throw new Error('Version '+to+' of '+k.name+' "'+id+'" is not kept (history lists the versions kept).');
 if(!later.length)return {id,unchanged:true,note:'Version '+to+' is the current one.'};
 const state:Row={};for(const f of writableFields(k))if(cur&&cur[f.key]!==undefined)state[f.key]=cur[f.key];
 for(const r of later)for(const [f,x] of Object.entries((r.changes as Record<string,{from?:unknown}>)||{}))if(!f.startsWith('('))state[f]=x.from??null;
 return put(db,c,k,id,state,reason+' (back to version '+to+')','restore');
}
// A class as it was at a moment: every later change undone, in the database, so where, sort and counts work as on the
// present. An object made since is not there; one deleted since is.
function asOf(x:Ctx&{from:string;base:string},k:Kind,c:Caller,at:unknown):string{
 if(k.table||k.name==='class')throw new Error('"at" reads a class of objects as it was at a moment; "'+k.name+'" is read as it is now (history shows the changes of one).');
 if(k.history==='none')throw new Error('Class "'+k.name+'" keeps no history.');
 if(c.user)throw new Error('The past of a class is read by the platform\'s agents.');
 const t=ago(at)??isoDate(at,'at');x.params.push(t);const n=x.params.length;
 x.from=`(with ch as (select object_id, version, action, changes from object_changes where kind=$1 and at > $${n}::timestamptz and action<>'mark'),
   first as (select distinct on (object_id) object_id, action from ch order by object_id, version),
   f as (select distinct on (ch.object_id, e.key) ch.object_id, e.key, e.value->'from' v from ch, jsonb_each(ch.changes) e where left(e.key,1)<>'(' order by ch.object_id, e.key, ch.version),
   undo as (select object_id, coalesce(jsonb_object_agg(key,v) filter (where v is not null and v<>'null'::jsonb),'{}'::jsonb) put, coalesce(array_agg(key) filter (where v is null or v='null'::jsonb),'{}'::text[]) gone from f group by object_id)
  select $1::text kind, coalesce(o.id,first.object_id) id, (coalesce(o.data,'{}'::jsonb) - coalesce(undo.gone,'{}'::text[])) || coalesce(undo.put,'{}'::jsonb) data, o.version, o.created_by, o.updated_by, o.created_at, o.updated_at, o.readers, o.writers
  from (select * from objects where kind=$1) o full join first on first.object_id=o.id left join undo on undo.object_id=coalesce(o.id,first.object_id)
  where first.action is null or first.action<>'create') objects`;
 return t;
}
// Back to a moment: one object, or (no id) every object of the class changed since. Each is one new change.
async function restoreTo(db:EntityDb,c:Caller,k:Kind,id:string|null,at:unknown,reason:string,dry:boolean):Promise<Row>{
 const x=await ctxOf(db,k);const t=asOf(x,k,c,at);mayWrite(c,k,k.layer);
 const ids=id?[id]:(await db.query<{object_id:string}>(`select distinct object_id from object_changes where kind=$1 and at > $2::timestamptz and action<>'mark' limit 5001`,[k.name,t])).rows.map(r=>r.object_id);
 if(ids.length>5000)throw new Error('More than 5,000 objects of "'+k.name+'" changed since then: go back in steps, to a later moment first.');
 x.params.push(ids);const then=new Map((await db.query<Row>(`select * from ${x.from} where id = any($${x.params.length}::text[])`,x.params)).rows.map(r=>[String(r.id),r]));
 const restored:string[]=[],removed:string[]=[],failed:Row[]=[];let unchanged=0;const st=storeOf(k),fields=writableFields(k);
 for(const oid of ids){try{
  const was=then.get(oid),cur=await st.read(db,oid);
  if(!was){if(!cur){unchanged++;continue;}if(!dry)await remove(db,c,{class:k.name,id:oid,reason:reason+' (it was not there at '+t+')'});removed.push(oid);continue;}
  const state:Row={};for(const f of fields)state[f.key]=(was.data as Row)?.[f.key]??null;
  if(cur&&fields.every(f=>same(cur[f.key],state[f.key]))){unchanged++;continue;}
  if(!dry)await put(db,c,k,oid,state,reason+' (as at '+t+')','restore');restored.push(oid);
 }catch(e){failed.push({id:oid,error:String((e as Error).message)});}}
 return {class:k.name,as_at:t,...(dry?{dry:true}:{}),restored:restored.length,removed:removed.length,unchanged,ids:[...restored,...removed].slice(0,100),failed:failed.slice(0,50)};
}
// All the stored data back to a moment: the data tables (their history is recorded by the database) and every class
// agents made. The platform's own records (tasks, messages, jobs, agents, the classes themselves) stay as they are.
export async function backTo(db:EntityDb,c:Caller,a:{at?:unknown;reason?:string;dry?:boolean}):Promise<Row>{
 noWrite(c);const reason=reasonOf(a.reason);const t=ago(a.at)??isoDate(a.at,'at');
 const {dataBackTo}=(await installed()).hooks;const tables=dataBackTo?await dataBackTo(db,{at:t,dry:a.dry===true}):{};
 const classes:Row[]=[];
 for(const k of await allKinds(db)){if(k.origin!=='agent'||k.table||k.history==='none')continue;
  try{const r=await restoreTo(db,c,k,null,t,reason,a.dry===true);if(Number(r.restored)||Number(r.removed)||(r.failed as unknown[]).length)classes.push(r);}catch(e){classes.push({class:k.name,error:String((e as Error).message)});}}
 return {as_at:t,...(a.dry?{dry:true}:{}),tables,classes};
}
// Undo everything one task changed: each object goes back to how it was before the task's first change to it. An
// object someone changed again afterwards is left alone and reported.
export async function undoTask(db:EntityDb,c:Caller,a:{id?:string;reason?:string;dry?:boolean}):Promise<Row>{
 const task=String(a.id||'');const reason=reasonOf(a.reason);
 const rows=(await db.query<{kind:string;object_id:string;v:number;mv:number;latest:number;first:string}>(`select c.kind, c.object_id, min(c.version)::int v, max(c.version)::int mv,
   (select max(l.version)::int from object_changes l where l.kind=c.kind and l.object_id=c.object_id and l.action<>'mark') latest, (array_agg(c.action order by c.version))[1] first
  from object_changes c where c.task=$1 and c.action<>'mark' group by 1,2 limit 5001`,[task])).rows;
 if(rows.length>5000)throw new Error('That task changed more than 5,000 objects: go back by class and moment instead (restore({at})).');
 const undone:Row[]=[],conflicts:Row[]=[],failed:Row[]=[];
 for(const r of rows){try{
  if(r.latest>r.mv){conflicts.push({class:r.kind,id:r.object_id,note:'changed again since (version '+r.latest+')'});continue;}
  const k=await need(db,r.kind);
  if(!a.dry){const why=reason+' (undo of task '+task+')';
   if(r.first==='create'){if(await storeOf(k).read(db,r.object_id))await remove(db,c,{class:r.kind,id:r.object_id,reason:why});}
   else await restore(db,c,{class:r.kind,id:r.object_id,version:r.v-1,reason:why});}
  undone.push({class:r.kind,id:r.object_id});
 }catch(e){failed.push({class:r.kind,id:r.object_id,error:String((e as Error).message)});}}
 return {task,...(a.dry?{dry:true}:{}),undone:undone.length,objects:undone.slice(0,100),conflicts:conflicts.slice(0,50),failed:failed.slice(0,50)};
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
 }
 await record(db,k,oid,version,'mark',changes,c.by,reason,c.task);await announce(db,k,oid,'set',c.by,Object.keys(values));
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
 const app=await installed(),OPS=app.operations,toolsFor=(l:Layer)=>operationsFor(app,l);
 const opName=k.name+'.'+action;const op=OPS[opName]?[opName,OPS[opName]] as const:null;
 if(op){
  if(op[1].id==='required'&&!a.id)throw new Error(opName+' acts on one object: name its id.');
  args=await gated(db,k,action,args,a.id);
  if(!c.writes.some(l=>toolsFor(l as Layer).includes(op[0])))throw new Error('Action "'+action+'" of class "'+k.name+'" belongs to the '+op[1].layer+' layer, above yours; ask that layer with a message (message.send).');
  return op[1].run(db,{...args,...(a.id?{id:String(a.id)}:{})} as never,c);
 }
// A method: its script runs at once, inside the caller's run. Called by its own layer (or the manager) it has the
// rights of the class's layer; called from another layer it reads only.
 const m=(await methodsOf(db,k)).find(x=>x.name===action);
 if(!m)throw new Error('Class "'+k.name+'" has no action "'+action+'". class.get({id: "'+k.name+'"}) lists its actions.');
 if(c.user)throw new Error('Methods are not open to outside users yet.');
 args=await gated(db,k,action,args,a.id);
 if(!m.static&&!a.id&&!Array.isArray(args.ids))throw new Error(k.name+'.'+action+' acts on one object: name its id.');
 const {run}=await import('./language/interpreter');
 const from=c.readonly||(c.writes.includes(k.layer)?'':c.writes.join(' and '));const json=(v:unknown)=>JSON.parse(JSON.stringify(v??null));
 const tools=[...await scriptTools(db,k.layer),...GENERAL.map(g=>k.name+'.'+g)];
 // The class that wrote a method (the class itself, or one it extends): super starts above it.
 const writerOf=async(name:string,start:Kind|null):Promise<Kind|null>=>{for(let cur=start,d=0;cur&&d<6;d++){if((await readMethods(db,cur.name)).some(y=>y.name===name))return cur;cur=cur.parent?await kindOf(db,cur.parent):null;}return null;};
 const above=async(name:string,writer:Kind|null)=>{const w=await writerOf(name,writer?.parent?await kindOf(db,writer.parent):null);return w?{writer:w,method:(await readMethods(db,w.name)).find(y=>y.name===name)!}:null;};
 const runMethod=async(m:Method,writer:Kind|null,args:Row,depth:number):Promise<unknown>=>{
  if(depth>8)throw new Error('Methods call each other more than 8 deep.');
  const inner:Caller={...callerFor(k.layer,c.by+' → '+k.name+'.'+m.name),seen:c.seen,depth,...(from?{readonly:from}:{})};
  const object=a.id?await get(db,inner,{class:k.name,id:String(a.id)}):null;
  const r=await run(selfIs(m.script,k.name),{tools,
   params:async tool=>{if(!tool.startsWith('super.'))return methodParams(db,tool);const up=await above(tool.slice(6),writer);const p=up?paramsOf(up.method):[];return p.length?p:null;},
   call:async(tool,x)=>{const xa=(x&&typeof x==='object'&&!Array.isArray(x)?x:{}) as Row;
    // super.<method>(…): the method as the class this one extends has it, on the same object.
    if(tool.startsWith('super.')){const up=await above(tool.slice(6),writer);if(!up)throw new Error('no class that "'+(writer?.name||k.name)+'" extends has a method "'+tool.slice(6)+'"');return json(await runMethod(up.method,up.writer,xa,depth+1));}
    return json(await callTool(db,inner,tool,xa));}},
   {args:json({class:k.name,id:a.id?String(a.id):null,this:object,...args}),budget:{maxMs:5*60_000}});
  if(!r.ok)throw new Error(k.name+'.'+m.name+' '+(r.stopped?'stopped: '+r.stopped.reason:'failed at line '+(r.error?.line??'?')+': '+(r.error?.message??'')));
  return r.returned??null;};
 return runMethod(m,await writerOf(m.name,k),args,(c.depth||0)+1);
}

// ───────────── one way to call everything ─────────────
// A job script (and anything else) calls "<class>.<action>": a platform operation, a general action, or a job attached
// to the class.
export async function callTool(db:EntityDb,c:Caller,tool:string,args:Row):Promise<unknown>{
 const {operations:OPS}=await installed();const op=OPS[tool];
 const cls=classOf(tool),action=actionOf(tool);
 if(c.readonly&&(op||action==='emit'))noWrite(c);
 // Rights are checked when the call is made, whoever makes it: an operation belongs to a layer.
 // (one that is a person's own business — their own accounts — is reached by whoever they are)
 if(op&&!op.personal&&!sees(c,op.layer))throw new Error('"'+tool+'": '+noReach(op.layer,c));
 if(op&&!op.open&&!c.writes.includes('work')&&!c.writes.includes(op.layer))throw new Error('"'+tool+'" is an operation of the '+op.layer+' layer; you write '+c.writes.join(' and ')+'. Ask that layer with a request (emit request({to: "'+op.layer+'", …})).');
 if(tool==='message.send')await maySend(db,c,String(args.topic||''));
 if(tool==='request.emit')return sendRequest(db,c,args);
 if(action==='emit'&&!op)throw new Error('emit sends a request to another layer: emit request({to, kind, about, body}). The other kinds of message are sent by the platform.');
 if(op){const k=await kindOf(db,cls);if(k)args=await gated(db,k,action,args,args.id===undefined||args.id===null?undefined:String(args.id));return op.run(db,args as never,c);}
 switch(action){
  case 'get':return get(db,c,{...args,class:cls});
  case 'list':return list(db,c,{...args,class:cls});
  case 'create':return create(db,c,{...args,class:cls});
  case 'update':return update(db,c,{...args,class:cls});
  case 'delete':return remove(db,c,{...args,class:cls});
  case 'history':return history(db,c,{...args,class:cls});
  case 'restore':return restore(db,c,{...args,class:cls});
  case 'import':return (await import('./import')).importRows(db,c,{...args,class:cls});
  case 'related':{const k=await need(db,cls);mayRead(c,k);return (await import('./find')).related(db,c,{...args,class:cls});}
 }
 const {id,...rest}=args;return act(db,c,{class:cls,action,id:id===undefined||id===null?undefined:String(id),args:rest});
}
// Every name a job script of a layer may call: the platform's operations open to the layer, the general actions on
// the classes it reads (the writing ones on those it writes), and the jobs attached to classes as actions.
export async function scriptTools(db:EntityDb,layer:Layer):Promise<string[]>{
 const c=callerFor(layer,'');const out=new Set([...operationsFor(await installed(),layer),'request.emit']);
 for(const k of await allKinds(db)){
  if(!k.layerField&&!sees(c,k.layer))continue;
  for(const v of ['get','list','history','related'])out.add(k.name+'.'+v);
  if((await checkedFields(db,k)).some(m=>c.writes.includes(m.by)))out.add(k.name+'.update');
  if(k.writable&&(k.layerField||c.writes.includes(k.layer)))for(const v of ['create','update','delete','restore','import'])out.add(k.name+'.'+v);
 }
 // The methods of the classes it can read.
 const kinds=new Map((await allKinds(db)).map(k=>[k.name,k]));
 for(const [name,ms] of await allMethods(db)){const k=kinds.get(name);if(k&&sees(c,k.layer))for(const m of ms)out.add(name+'.'+m.name);}
 return [...out];
}

// ───────────── definitions written in the platform's language ─────────────
// class <name> [extends <class>] { fields, methods } and job <layer>.<name> [on <message>] [every <period>] { script }
// (platform/language/define.ts): each is made or brought up to what the text says, through the same writes as everything else.
export async function define(db:EntityDb,c:Caller,a:{source?:unknown;reason?:unknown}):Promise<unknown>{
 const {parseDefs}=await import('./language/define');const defs=parseDefs(String(a.source||''));const reason=reasonOf(a.reason);
 // Each class and each job of the text stands on its own: what is right is defined, what is not is left out and
 // reported with why (problems). When nothing of the text can be defined, that is an error.
 return await db.tx(async t=>defineAll({...db,query:t.query} as EntityDb,c,defs as never,reason));
}
async function defineAll(db:EntityDb,c:Caller,defs:{classes:Row[];jobs:Row[];problems?:string[]},reason:string):Promise<unknown>{const done:Row[]=[];const problems=[...(defs.problems||[])];
 // One part of the text: its writes are kept, or undone together when it fails.
 let n=0;const part=async(what:string,fn:()=>Promise<void>):Promise<boolean>=>{const sp='def_'+(++n);await db.query('savepoint '+sp);
  try{await fn();await db.query('release savepoint '+sp);return true;}catch(e){await db.query('rollback to savepoint '+sp);problems.push(what+': '+String((e as Error).message));return false;}};
 // The order things are written in does not matter: a class comes after the class it extends, and a new class exists
 // (without its methods) before any method is checked, so methods may call classes written further down.
 const all=defs.classes as never[] as import('./language/define').Defs['classes'];const sorted:typeof all=[];
 const place=(k:typeof all[number],seen:string[]=[])=>{if(sorted.includes(k)||seen.includes(k.name))return;const up=all.find(x=>x.name===k.extends);if(up)place(up,[...seen,k.name]);sorted.push(k);};
 for(const k of all)place(k);
 const made=new Set<string>();
 for(const k of sorted)await part('class '+k.name+' is not defined',async()=>{const cur=await kindOf(db,k.name);
  // A class with no layer named belongs where it is already, else where the class it extends is (if the caller works there), else to the caller's layer.
  const up=k.extends?await kindOf(db,k.extends):null;const home=cur?cur.layer:up&&c.writes.includes(up.layer)?up.layer:c.writes.includes('data')?'data':c.writes[0];
  // In the shape the class is kept in, so that the same text again is no change.
  const fields=[...k.fields.filter(f=>!f.by).map(f=>({key:f.key,type:f.type,means:f.means||'',...(f.required?{required:true}:{}),...(f.unique?{unique:true}:{}),...(f.indexed?{indexed:true}:{}),...(f.searchable?{searchable:true}:{}),...(f.semantic?{semantic:true}:{}),...(f.type==='ref'?{ref:f.ref}:{})})),
   ...k.fields.filter(f=>f.by).map(f=>({key:f.key,type:f.type,means:f.means||'',by:f.by,...(f.needed_for?.length?{needed_for:f.needed_for}:{})}))];
  const data:Row={name:k.name,layer:k.layer||home,fields,methods:k.methods.length?k.methods:null,
   ...(k.title?{title:k.title}:{}),...(k.means?{means:k.means}:{}),...(k.history?{history:k.history}:{}),extends:k.extends||null};
  if(!cur&&k.methods.length&&sorted.length>1){await put(db,c,META,k.name,{...data,methods:null},reason,'save');made.add(k.name);}
  else done.push({class:k.name,...await put(db,c,META,k.name,data,reason,'save'),data});
  if(made.has(k.name))done.push({class:k.name,created:true,data});});
 for(const d of done)if(made.has(String(d.class)))await part('class '+String(d.class)+' is defined without its methods',()=>put(db,c,META,String(d.class),d.data as Row,reason,'save').then(()=>{}));
 const jobKind=await need(db,'job');
 for(const j of defs.jobs as never[] as import('./language/define').Defs['jobs'])await part('job '+j.id+' is not defined',async()=>{done.push({job:j.id,...await put(db,c,jobKind,j.id,{script:j.script,triggers:j.triggers,...(j.title?{title:j.title}:{})},reason,'save')});});
 if(!done.length)throw new Error(problems.join(' '));
 return {...(problems.length?{problems,note:'The rest of the text is defined. Correct what is listed in problems and define it again (what is already defined is not changed by the same text).'}:{}),defined:done.map(d=>({...(d.class?{class:d.class}:{job:d.job}),...(d.unchanged?{unchanged:true}:d.created?{created:true}:{changed:d.changed})}))};
}
