import {createServer,type IncomingMessage,type Server} from 'node:http';
import type {Db} from './db';import type {Caller} from './layers';import {callerOfKey} from './access';import {CONSOLE_HTML} from './console';import {shell} from './shell';
// The platform as a service of its own, over HTTP. Three things can be asked, each as the user the key stands for:
//   POST /run   {source, args?}   a text in the platform's language (the shell): define classes, make objects, anything
//   POST /call  {method, args?}   one method of one class: "city.list", "account.deposit"
//   GET  /classes[?name=…]        what classes there are, or one class with its fields and methods
//   POST /files?name=…            a file, sent as the body: kept by the way in (then file.inspect and <class>.import)
//   GET  /me                      who the key stands for and which layers it works in
// GET / is the console: a page for people (a shell, and forms over the same calls).
// and GET /health, which needs no key. Answers are JSON: {ok, …} or {ok: false, error}.
// With runJobs, the server also starts the jobs that are due (timers and messages), so a single process is a whole
// platform; several processes may do so against one database (a job is run by one of them at a time).
const MAX_BODY=2_000_000;
async function body(req:IncomingMessage):Promise<Record<string,unknown>>{
 const parts:Buffer[]=[];let n=0;for await(const c of req){n+=(c as Buffer).length;if(n>MAX_BODY)throw Object.assign(new Error('The request is larger than '+MAX_BODY+' bytes.'),{status:413});parts.push(c as Buffer);}
 if(!n)return {};
 try{const v=JSON.parse(Buffer.concat(parts).toString('utf8'));if(v&&typeof v==='object'&&!Array.isArray(v))return v;}catch{/* said below */}
 throw Object.assign(new Error('The request body is a JSON object.'),{status:400});
}
export function serve(db:Db,o:{port?:number;host?:string;runJobs?:boolean}={}):Promise<{server:Server;port:number;close:()=>Promise<void>}>{
 const server=createServer(async(req,res)=>{
  const send=(status:number,v:unknown)=>{const s=JSON.stringify(v);res.writeHead(status,{'content-type':'application/json; charset=utf-8','content-length':Buffer.byteLength(s),'cache-control':'no-store'});res.end(s);};
  try{
   const url=new URL(req.url||'/','http://x');
   if(req.method==='GET'&&url.pathname==='/health')return send(200,{ok:true});
   // where a source sends a person back after they signed in there (connections.ts): the state says who
   if(req.method==='GET'&&url.pathname==='/connect/back'){let text:string;let code=200;
    try{const r=await (await import('./connections')).finish(db,{state:url.searchParams.get('state'),code:url.searchParams.get('code')}) as {connected:{id:string}};text='Connected: '+r.connected.id+'. You can close this page.';}
    catch(e){code=400;text=String((e as Error).message);}
    res.writeHead(code,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer'});res.end(text);return;}
   // The console: one page for people, which does everything through the three calls below, as the user whose key it is given.
   if(req.method==='GET'&&(url.pathname==='/'||url.pathname==='/console')){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",'x-content-type-options':'nosniff','referrer-policy':'no-referrer'});return res.end(CONSOLE_HTML);}
   const m=/^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization||''));
   const caller:Caller|null=m?await callerOfKey(db,m[1]):null;
   if(!caller)return send(401,{ok:false,error:'A key is needed: Authorization: Bearer <key>.'});
   const o=await import('./objects');
   if(req.method==='GET'&&url.pathname==='/me')return send(200,{ok:true,who:caller.by,writes:caller.writes,reads:caller.sees,admin:caller.writes.includes('work')});
   if(req.method==='GET'&&url.pathname==='/classes'){const name=url.searchParams.get('name')||undefined;return send(200,{ok:true,...(await o.describe(db,caller,{name}) as object)});}
   // A file sent as it is (the body is the file; its name in ?name=): kept by the way in.
   if(req.method==='POST'&&url.pathname==='/files'){const chunks:Buffer[]=[];let size=0;const {maxFileBytes}=await import('./files');
    for await(const ch of req){size+=(ch as Buffer).length;if(size>maxFileBytes())return send(413,{ok:false,error:'The file is larger than a single file may be.'});chunks.push(ch as Buffer);}
    return send(200,{ok:true,file:await (await import('./import')).keep(db,caller,{name:url.searchParams.get('name')||'file',bytes:new Uint8Array(Buffer.concat(chunks))})});}
   if(req.method==='POST'&&url.pathname==='/call'){const b=await body(req);const method=String(b.method||'');
    if(!/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(method))return send(400,{ok:false,error:'method is "<class>.<method>", for example "city.list".'});
    const args=(b.args&&typeof b.args==='object'&&!Array.isArray(b.args)?b.args:{}) as Record<string,unknown>;
    return send(200,{ok:true,result:(await o.callTool(db,caller,method,args))??null});}
   if(req.method==='POST'&&url.pathname==='/run'){const b=await body(req);
    const r=await shell(db,caller,String(b.source||''),{args:(b.args??null) as never});
    return send(200,{ok:r.ok,...(r.ok?{result:r.returned??null}:{error:r.stopped?'Stopped: '+r.stopped.reason:'Line '+(r.error?.line??'?')+': '+(r.error?.message??'failed')}),calls:r.calls,steps:r.steps,ms:r.ms,prints:r.prints});}
   return send(404,{ok:false,error:'There is POST /run, POST /call, GET /classes, GET /me, GET /health and the console at /.'});
  }catch(e){const status=Number((e as {status?:number}).status)||400;send(status,{ok:false,error:String((e as Error).message||e)});}
 });
 // agents, when they are on: every so often each takes what waits in its queue
 let agents:ReturnType<typeof setInterval>|undefined,busy=false;
 if(o.runJobs&&process.env.PLATFORM_AGENTS==='on')agents=setInterval(()=>{if(busy)return;busy=true;void import('./agent').then(m=>m.work(db,{})).catch(e=>console.error('[platform] agents',(e as Error).message)).finally(()=>{busy=false;});},Number(process.env.PLATFORM_AGENT_TICK_MS)||20_000);
 let timer:ReturnType<typeof setInterval>|undefined;
 if(o.runJobs){const tick=async()=>{try{await (await import('./jobs')).dispatch(db);}catch(e){console.error('[platform] jobs',(e as Error).message);}};timer=setInterval(()=>void tick(),Number(process.env.PLATFORM_JOB_TICK_MS)||5000);timer.unref?.();}
 return new Promise((resolve,reject)=>{server.once('error',reject);
  server.listen(o.port??0,o.host??'127.0.0.1',()=>{const a=server.address();resolve({server,port:typeof a==='object'&&a?a.port:0,
   close:()=>new Promise<void>(r=>{if(timer)clearInterval(timer);if(agents)clearInterval(agents);server.close(()=>r());})});});});
}
