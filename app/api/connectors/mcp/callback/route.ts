import {getActor} from '@/app/actor';import {finishMcpOAuth} from '@/app/connectors/mcp-oauth';
// The authorization server sends the user back here with the code.
export async function GET(r:Request){const a=await getActor(r),u=new URL(r.url);let path='/',status='failed';
 try{const cookie=r.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith('agenticwiki_mcp='))?.slice('agenticwiki_mcp='.length)||'';
  path=await finishMcpOAuth(a.userId,u.searchParams.get('state')||'',cookie,u.searchParams.get('code')||'',u.searchParams.has('error'));status=u.searchParams.has('error')?'cancelled':'connected';}
 catch(e){console.error('[mcp-oauth]',(e as Error).message);}
 const target=new URL(path,process.env.APP_URL||u.origin);target.searchParams.set('mcp',status);
 return a.finish(new Response(null,{status:303,headers:{Location:target.href,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Set-Cookie':'agenticwiki_mcp=; Path=/api/connectors/mcp; HttpOnly; SameSite=Lax; Max-Age=0'}}));}
