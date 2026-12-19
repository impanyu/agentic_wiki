// How a source's code reaches the outside: it is handed an Http and never makes a request of its own. The platform
// hands it its one door (platform/sources.ts); a test hands it a stand-in.
export type JsonOptions={headers?:Record<string,string>;timeoutMs?:number;cacheMs?:number;noCache?:boolean;retries?:number};
export type RawResponse={status:number;headers:Record<string,string|string[]|undefined>;bytes:Uint8Array;url:string};
// json: parsed JSON; text: the body as text (HTML, NDJSON); raw: status, headers and bytes (Range requests, gzip records).
export type Http={json(url:string,options?:JsonOptions):Promise<any>;text?(url:string,options?:JsonOptions):Promise<string>;raw?(url:string,options?:JsonOptions):Promise<RawResponse>};
export class PublicHttpError extends Error{
 constructor(public status:number,public host:string,detail=''){super('HTTP '+status+' from '+host+(detail?': '+detail:''));this.name='PublicHttpError';}
}
// Run outside the platform (an application calling the library's code itself), the helpers name themselves as it says.
let agent='autonomous-data-platform-sources/0.1';
export const agentName=()=>agent;export const setAgentName=(name:string)=>{agent=name;};
