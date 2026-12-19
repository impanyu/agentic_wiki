import type {Db} from './db';import type {Kind} from './classes';import type {Caller,Layer} from './layers';import {seenFrom} from './layers';import type {Value} from './language/interpreter';
// What an application gives the platform. The platform is general: it knows classes, objects, methods, jobs, messages
// and layers, and nothing of any one application. An application (RankWiki is one) is installed into it: its native
// operations (methods written in the host language, for what the platform's language is not allowed to do), and the
// kinds of work its agents know. The platform reads an application only through what is installed here.
//
// An operation is a native method of a class: its name is "<class>.<action>". Most act on the whole class; id says it
// acts on one object ('required') or on one or all ('optional'). open: callable from every layer the caller reaches.
export type Operation={layer:Layer;title:string;args?:string;id?:'required'|'optional';open?:boolean;run:(db:Db,args:Record<string,Value>,by?:Caller)=>Promise<unknown>};
// A kind of work: the queue (an agent's id) that takes it.
export type WorkKind={pool:string};
// classes: the application's native classes (their objects live in the application's own tables).
export type Application={operations:Record<string,Operation>;workKinds:Record<string,WorkKind>;classes:Record<string,Kind>};
type Slot={app:Application;boot:(()=>Promise<unknown>)|null;booted:Promise<unknown>|null};
// One per process, also when the server's bundles load this file more than once.
const slot=((globalThis as {__adpApplication?:Slot}).__adpApplication??={app:{operations:{},workKinds:{},classes:{}},boot:null,booted:null});
// An application adds what it has; installing the same name again replaces it.
export function install(part:Partial<Application>):void{
 Object.assign(slot.app.operations,part.operations||{});Object.assign(slot.app.workKinds,part.workKinds||{});Object.assign(slot.app.classes,part.classes||{});
}
// How the application is loaded: set once by the process's entry; the platform waits for it before it first reads
// what is installed, so nothing depends on the order files happen to be loaded in.
export function startWith(boot:()=>Promise<unknown>):void{if(!slot.boot)slot.boot=boot;}
export async function installed():Promise<Application>{
 if(slot.boot)await (slot.booted??=slot.boot().catch(e=>{slot.booted=null;throw e;}));
 return slot.app;
}
// Who may call what: a layer runs its own operations and the ones open to all, among the layers it reaches; the
// manager (work) runs every one. To have another layer do something, send a message.
export function operationsFor(app:Application,layer:Layer):string[]{
 const sees=seenFrom([layer]),ops=app.operations;return Object.keys(ops).filter(k=>sees.includes(ops[k].layer)&&(ops[k].open||layer==='work'||ops[k].layer===layer));
}
