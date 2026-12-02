import {getActor} from '@/app/actor';import {reply,sameOrigin} from '@/db/store';import {beginMcpOAuth} from '@/app/connectors/mcp-oauth';
// Start signing in to a remote MCP server (OAuth with dynamic client registration and PKCE).
export async function POST(r:Request){const a=await getActor(r);if(!sameOrigin(r))return a.finish(reply({error:'Invalid origin.'},403));
 try{const d=await r.json() as {preset?:unknown;returnTo?:unknown};const result=await beginMcpOAuth(a.userId,new URL(r.url).origin,String(d.preset||''),d.returnTo);
  const response=reply({url:result.url});response.headers.append('Set-Cookie','agenticwiki_mcp='+result.state+'; Path=/api/connectors/mcp; HttpOnly; SameSite=Lax; Max-Age=600'+(new URL(process.env.APP_URL||r.url).protocol==='https:'?'; Secure':''));return a.finish(response);}
 catch(e){return a.finish(reply({error:e instanceof Error?e.message:'Sign-in could not start.'},400));}}
