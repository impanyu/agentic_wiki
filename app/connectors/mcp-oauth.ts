import {createHash,randomBytes} from 'node:crypto';
import {database,lock,unlock} from '@/db/store';
import {vaultPath,vaultRead,vaultWrite,vaultDelete,signedIn} from '@/app/storage/vault';
import {remoteRequest,connectorUrl} from './http';
import {discoverMcp} from './mcp';
import {presetById} from './catalog';
// Sign-in to a remote MCP server with OAuth, as the MCP authorization spec describes: the server names its
// authorization server (protected resource metadata, RFC 9728), whose metadata (RFC 8414) gives the endpoints; this app
// registers itself as a public client there (dynamic client registration, RFC 7591), the user signs in and consents
// (authorization code with PKCE S256, the MCP server as the resource, RFC 8707), and the tokens are kept in the user's
// vault and refreshed when they expire. Every address is fetched through remoteRequest (HTTPS, public addresses only).
type Meta={issuer?:string;authorization_endpoint:string;token_endpoint:string;registration_endpoint?:string;code_challenge_methods_supported?:string[];scopes_supported?:string[]};
const get=async(u:string)=>{try{return (await remoteRequest(u,{Accept:'application/json'},undefined,undefined,'GET')).data;}catch{return null;}};
const wellKnown=(base:string,name:string)=>{const u=new URL(base);const path=u.pathname.replace(/\/+$/,'');return [u.origin+'/.well-known/'+name+path,...(path?[u.origin+'/.well-known/'+name,base.replace(/\/+$/,'')+'/.well-known/'+name]:[])];};
export async function discover(mcpUrl:string):Promise<{meta:Meta;resource:string;scopes?:string[]}>{
 let prm:{resource?:string;authorization_servers?:string[];scopes_supported?:string[]}|null=null;
 for(const u of wellKnown(mcpUrl,'oauth-protected-resource')){prm=await get(u);if(prm?.authorization_servers?.length)break;}
 const as=(prm?.authorization_servers?.[0]||new URL(mcpUrl).origin).replace(/\/+$/,'');
 let meta:Meta|null=null;
 for(const u of [...wellKnown(as,'oauth-authorization-server'),...wellKnown(as,'openid-configuration')]){meta=await get(u);if(meta?.authorization_endpoint&&meta?.token_endpoint)break;meta=null;}
 // The 2025-03-26 fallback: the MCP server's own origin with the default paths.
 if(!meta){const o=new URL(mcpUrl).origin;meta={authorization_endpoint:o+'/authorize',token_endpoint:o+'/token',registration_endpoint:o+'/register'};}
 if(meta.code_challenge_methods_supported&&!meta.code_challenge_methods_supported.includes('S256'))throw Error('This service does not support secure sign-in (PKCE S256).');
 for(const e of [meta.authorization_endpoint,meta.token_endpoint,meta.registration_endpoint].filter(Boolean) as string[])connectorUrl(new URL(e).origin+new URL(e).pathname);
 return {meta,resource:prm?.resource||mcpUrl,scopes:prm?.scopes_supported||undefined};
}
const form=(values:Record<string,string|undefined>)=>Buffer.from(new URLSearchParams(Object.entries(values).filter(([,v])=>v!==undefined) as [string,string][]).toString());
async function tokenCall(endpoint:string,values:Record<string,string|undefined>,clientSecret?:string){
 const headers:Record<string,string>={'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'};
 if(clientSecret)headers.Authorization='Basic '+Buffer.from(encodeURIComponent(values.client_id||'')+':'+encodeURIComponent(clientSecret)).toString('base64');
 const r=await remoteRequest(endpoint,headers,form(values));const d=r.data as {access_token?:string;refresh_token?:string;expires_in?:number;error?:string};
 if(!d?.access_token)throw Error('Sign-in was not completed'+(d?.error?' ('+d.error+')':'')+'. Connect again.');
 return d as {access_token:string;refresh_token?:string;expires_in?:number};
}
// This app as a public client of an authorization server (dynamic client registration).
export async function registerClient(endpoint:string,redirect:string,scopes?:string[]):Promise<{clientId:string;clientSecret?:string}|null>{
 const r=await remoteRequest(endpoint,{Accept:'application/json'},{client_name:'RankWiki',redirect_uris:[redirect],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none',...(scopes?.length?{scope:scopes.join(' ')}:{})});
 const d=r.data as {client_id?:string;client_secret?:string};return d?.client_id?{clientId:d.client_id,...(d.client_secret?{clientSecret:d.client_secret}:{})}:null;
}
const safeReturnTo=(v:unknown)=>typeof v==='string'&&/^\/(?!\/)[\w\-./?=&%#]*$/.test(v)?v:'/';

// Step 1: where to send the user. The client registration is kept per user and authorization server.
export async function beginMcpOAuth(userId:string,origin:string,presetId:string,returnTo:unknown){
 signedIn(userId);const preset=presetById(presetId);
 if(!preset||preset.kind!=='mcp'||preset.auth!=='oauth'||!preset.url)throw Error('Unknown sign-in service.');
 const {meta,resource,scopes}=await discover(preset.url);
 const redirect=(process.env.APP_URL||origin)+'/api/connectors/mcp/callback';
 const key='mcp-client-'+createHash('sha256').update(meta.token_endpoint+' '+redirect).digest('hex').slice(0,24);
 let client=await vaultRead(await vaultPath(userId,key)) as {clientId:string;clientSecret?:string}|null;
 if(!client){
  if(!meta.registration_endpoint)throw Error(preset.name+' needs an app registered with it before users can sign in; it is not available yet.');
  client=await registerClient(meta.registration_endpoint,redirect,scopes);if(!client)throw Error(preset.name+' refused the app registration.');
  await vaultWrite(await vaultPath(userId,key),client);
 }
 const state=crypto.randomUUID(),verifier=randomBytes(32).toString('base64url');
 await vaultWrite(await vaultPath(userId,'mcp-oauth-state-'+state),{ownerId:userId,presetId,verifier,redirect,resource,tokenEndpoint:meta.token_endpoint,clientId:client.clientId,clientSecret:client.clientSecret,returnTo:safeReturnTo(returnTo),expires:Date.now()+600_000});
 const url=new URL(meta.authorization_endpoint);
 url.search=new URLSearchParams({response_type:'code',client_id:client.clientId,redirect_uri:redirect,state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',resource,...(scopes?.length?{scope:scopes.join(' ')}:{})}).toString();
 return {state,url:url.href};
}

// Step 2: the code for tokens, the server's tools discovered with them, and the connection saved (enabled).
export async function finishMcpOAuth(userId:string,state:string,cookie:string,code:string,cancelled:boolean):Promise<string>{
 signedIn(userId);if(!/^[a-f0-9-]{36}$/.test(state)||state!==cookie)throw Error('Invalid sign-in state.');
 const lease=await lock('mcp-oauth:'+state,60_000);if(!lease)throw Error('Sign-in already used.');
 try{
  const path=await vaultPath(userId,'mcp-oauth-state-'+state);const p=await vaultRead(path) as Record<string,string|number|undefined>|null;await vaultDelete(path);
  if(!p||p.ownerId!==userId||Number(p.expires)<Date.now())throw Error('Sign-in expired. Connect again.');
  if(cancelled)return String(p.returnTo||'/');
  const preset=presetById(String(p.presetId));if(!preset?.url)throw Error('Unknown sign-in service.');
  const t=await tokenCall(String(p.tokenEndpoint),{grant_type:'authorization_code',code,redirect_uri:String(p.redirect),code_verifier:String(p.verifier),client_id:String(p.clientId),resource:String(p.resource)},p.clientSecret as string|undefined);
  const url=connectorUrl(preset.url).href;const tools=await discoverMcp(url,t.access_token);
  const db=database();const old=await db.prepare('SELECT id FROM user_connectors WHERE owner_id=? AND url=?').bind(userId,url).first<{id:string}>();
  const id=old?.id||crypto.randomUUID();
  await vaultWrite(await vaultPath(userId,'connector-'+id),{token:t.access_token,oauth:{refreshToken:t.refresh_token,expires:Date.now()+(t.expires_in||3600)*1000,tokenEndpoint:p.tokenEndpoint,clientId:p.clientId,clientSecret:p.clientSecret,resource:p.resource}});
  // Read tools run without asking; tools that change data wait for the user's approval of each call.
  const names=tools.map(x=>x.name);const reads=tools.filter(x=>x.annotations?.readOnlyHint).map(x=>x.name);
  if(old)await db.prepare('UPDATE user_connectors SET tools=?, allowed=?, enabled=1, revision=revision+1 WHERE owner_id=? AND id=?').bind(JSON.stringify(tools),JSON.stringify(names),userId,id).run();
  else await db.prepare('INSERT INTO user_connectors(id,owner_id,name,kind,url,enabled,tools,allowed,automatic) VALUES(?,?,?,\'mcp\',?,1,?,?,?)').bind(id,userId,preset.name,url,JSON.stringify(tools),JSON.stringify(names),JSON.stringify(reads)).run();
  return String(p.returnTo||'/');
 }finally{await unlock(lease);}
}

// The access token of an OAuth connection, refreshed when it is about to expire (a token connection's is returned as is).
export async function mcpAccessToken(userId:string,id:string,secret:{token?:string;oauth?:Record<string,string|number|undefined>}):Promise<string|undefined>{
 const o=secret.oauth;if(!o||Number(o.expires)>Date.now()+60_000)return secret.token;
 if(!o.refreshToken)throw Error('The sign-in expired: connect again in Connectors.');
 const lease=await lock('mcp-token:'+userId+':'+id,30_000);if(!lease)throw Error('Connection busy; retry shortly.');
 try{
  const path=await vaultPath(userId,'connector-'+id);const cur=await vaultRead(path) as typeof secret|null;
  if(cur?.oauth&&Number(cur.oauth.expires)>Date.now()+60_000)return cur.token;// another call refreshed it
  const t=await tokenCall(String(o.tokenEndpoint),{grant_type:'refresh_token',refresh_token:String(o.refreshToken),client_id:String(o.clientId),resource:o.resource as string|undefined},o.clientSecret as string|undefined);
  await vaultWrite(path,{token:t.access_token,oauth:{...o,refreshToken:t.refresh_token||o.refreshToken,expires:Date.now()+(t.expires_in||3600)*1000}});
  return t.access_token;
 }finally{await unlock(lease);}
}
