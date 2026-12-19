import type {Db,Queryable,Row} from './db';import type {Kind} from './classes';import type {Caller,Layer} from './layers';import {LAYERS} from './layers';import {seenFrom} from './layers';import type {Value} from './language/interpreter';
// What an application gives the platform. The platform is general: it knows classes, objects, methods, jobs, messages
// and layers, and nothing of any one application. An application is installed into it: its native
// operations (methods written in the host language, for what the platform's language is not allowed to do), and the
// kinds of work its agents know. The platform reads an application only through what is installed here.
//
// An operation is a native method of a class: its name is "<class>.<action>". Most act on the whole class; id says it
// acts on one object ('required') or on one or all ('optional'). open: callable from every layer the caller reaches.
export type Operation={layer:Layer;title:string;args?:string;id?:'required'|'optional';open?:boolean;personal?:boolean;run:(db:Db,args:Record<string,Value>,by?:Caller)=>Promise<unknown>};
// A kind of work: the queue (an agent's id) that takes it.
export type WorkKind={pool:string};
// A job the application brings with it: stored at start, then run, rescheduled, changed or paused like any other.
export type Trigger={every?:string;on?:string;action?:'create'|'update'|'delete';field?:string;merge?:'object'|'topic'|'none';max?:number;settle?:string};
export type OwnJob={project?:boolean;id:string;layer:Layer;title:string;description?:string;triggers:Trigger[];script:string;budget?:Record<string,number>};
// What the platform asks the application to do for it, until the platform does these itself:
// redirectWork: send a piece of work somewhere else first (null: queue it as asked); raiseIssue: record a problem for the operators; notifyAdmins: tell the
// people who administer the platform; dataBackTo: take the application's own tables back to a moment; cleanUp: drop what the application
// itself no longer needs, when the platform cleans up (what it reports is added to the platform's report).
export type Work={kind:string;pool:string;target:string;priority?:number;payload?:Record<string,unknown>;parentId?:string|null;requestedBy?:string;message?:number};
export type Hooks={
 redirectWork?:(db:Queryable,t:Work)=>Promise<Work|null>;
 raiseIssue?:(db:Queryable,i:{source:string;topic?:string;severity?:'blocker'|'major'|'minor';title:string;detail?:string;fingerprint?:string;handled?:boolean;to?:Layer})=>Promise<unknown>;
 notifyAdmins?:(m:{from:string;about:string;title:string;detail:string;severity:string})=>Promise<void>;
 cleanUp?:(db:Db)=>Promise<Row>;
 dataBackTo?:(db:Db,a:{at:string;dry?:boolean})=>Promise<Row>;
};
// classes: the application's native classes (their objects live in the application's own tables).
// messages: the fixed messages the application's own programs send, beside the platform's.
// agents: who works in which layers. With none installed the platform has one agent per layer, named after its layer.
export type AgentDef={id:string;works_in:Layer[];does:string};
// sources: sources written in code, brought by a library (platform/sources.ts). describe is what the source object
// says (address, licence, operations with their parameters); run answers one operation and reaches the outside only
// through the exits it is handed — the platform's one door and the keys the source names. paces: the least time
// between two requests to a host, where its publisher asks for one.
// packs: classes a library brings ready-made (platform/packs.ts): the class in the platform's language, the feeds
// that fill it, the library sources those need, and the classes its refs point to.
export type ClassPack={id:string;title:string;means:string;definition:string;needs?:string[];with?:string[];feeds?:Row[]};
export type SourceHttpOptions={headers?:Record<string,string>;timeoutMs?:number;cacheMs?:number;noCache?:boolean;retries?:number};
export type SourceExits={settings?:Record<string,string>;http:{json(url:string,o?:SourceHttpOptions):Promise<any>;text(url:string,o?:SourceHttpOptions):Promise<string>;raw(url:string,o?:SourceHttpOptions):Promise<{status:number;headers:Record<string,string>;bytes:Uint8Array;url:string}>;
  post(url:string,body:unknown,o?:{headers?:Record<string,string>;timeoutMs?:number;retries?:number;maxMB?:number}):Promise<any>;download(url:string,path:string,o?:{headers?:Record<string,string>;timeoutMs?:number;maxMB?:number}):Promise<void>};env:(name:string)=>string|undefined};
export type NativeSource={describe:Row;run:(operation:string,params:Row,exits:SourceExits)=>Promise<unknown>;paces?:Record<string,number>};
export type Application={operations:Record<string,Operation>;workKinds:Record<string,WorkKind>;classes:Record<string,Kind>;jobs:OwnJob[];agents:AgentDef[];messages:Record<string,{class:string;means:string}>;hooks:Hooks;sources:Record<string,NativeSource>;packs:Record<string,ClassPack>};
type Slot={own?:string[];app:Application;boot:(()=>Promise<unknown>)|null;booted:Promise<unknown>|null};
// One per process, also when the server's bundles load this file more than once.
const slot=((globalThis as {__adpApplication?:Slot}).__adpApplication??={app:{operations:{},workKinds:{},classes:{},jobs:[],agents:[],messages:{},hooks:{},sources:{},packs:{}},boot:null,booted:null});
const PLATFORM_JOB_IDS=new Set(['work.resources','data.vectors','data.feeds']);
// An application adds what it has; installing the same name again replaces it.
export function install(part:Partial<Application>):void{
 for(const [k,op] of Object.entries(part.operations||{})){if(slot.own?.includes(k))throw new Error('"'+k+'" is one of the platform\'s own operations.');slot.app.operations[k]=op;}
 Object.assign(slot.app.workKinds,part.workKinds||{});Object.assign(slot.app.classes,part.classes||{});Object.assign(slot.app.hooks,part.hooks||{});
 if(part.agents)slot.app.agents=part.agents;Object.assign(slot.app.messages,part.messages||{});Object.assign(slot.app.sources,part.sources||{});Object.assign(slot.app.packs,part.packs||{});
 if(part.jobs){const ids=new Set(part.jobs.map(j=>j.id));for(const j of part.jobs)if(PLATFORM_JOB_IDS.has(j.id))throw new Error('"'+j.id+'" is one of the platform\'s own jobs.');slot.app.jobs=[...slot.app.jobs.filter(j=>!ids.has(j.id)),...part.jobs];}
}
// How the application is loaded: set once by the process's entry; the platform waits for it before it first reads
// what is installed, so nothing depends on the order files happen to be loaded in.
export function startWith(boot:()=>Promise<unknown>):void{if(!slot.boot)slot.boot=boot;}
export async function installed():Promise<Application>{
 // The platform's own operations are there before any application's (an application may not replace them).
 if(!slot.own){const {PLATFORM_OPERATIONS,PLATFORM_JOBS}=await import('./operations');slot.own=Object.keys(PLATFORM_OPERATIONS);Object.assign(slot.app.operations,PLATFORM_OPERATIONS);
  const mine=new Set(PLATFORM_JOBS.map(j=>j.id));slot.app.jobs=[...PLATFORM_JOBS,...slot.app.jobs.filter(j=>!mine.has(j.id))];}
 if(slot.boot)await (slot.booted??=slot.boot().catch(e=>{slot.booted=null;throw e;}));
 return slot.app;
}
// The agents of this platform, and the queue each layer's work goes to: the first agent that works in the layer.
const LAYER_DOES:Record<Layer,string>={io_in:'Keeps the way in: the sources and what comes from outside.',data:'Keeps the classes and their objects.',refine:'Works out what follows from the data.',io_out:'Keeps the way out: what people and programs outside are given.',audit:'Checks the other layers and says what is wrong.',work:'Plans the work and settles disputes.'};
export function agentsOf(app:Application):AgentDef[]{return app.agents.length?app.agents:LAYERS.map(l=>({id:l,works_in:[l],does:LAYER_DOES[l]}));}
export function queuesOf(app:Application):Record<string,string>{const q:Record<string,string>={};for(const a of agentsOf(app))for(const l of a.works_in)q[l]??=a.id;for(const l of LAYERS)q[l]??=q.work||l;return q;}
// Who may call what: a layer runs its own operations and the ones open to all, among the layers it reaches; the
// manager (work) runs every one. To have another layer do something, send a message.
export function operationsFor(app:Application,layer:Layer):string[]{
 const sees=seenFrom([layer]),ops=app.operations;return Object.keys(ops).filter(k=>sees.includes(ops[k].layer)&&(ops[k].open||layer==='work'||ops[k].layer===layer));
}
