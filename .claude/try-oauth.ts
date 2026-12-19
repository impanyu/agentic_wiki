import {discover,registerClient} from '@/app/connectors/mcp-oauth';
const redirect='https://rankwiki.aisoup.net/api/connectors/mcp/callback';
for(const u of process.argv.slice(2)){try{const d=await discover(u);const c=d.meta.registration_endpoint?await registerClient(d.meta.registration_endpoint,redirect,d.scopes):null;
 const a=new URL(d.meta.authorization_endpoint);a.search=new URLSearchParams({response_type:'code',client_id:c?.clientId||'',redirect_uri:redirect,state:'x',code_challenge:'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',code_challenge_method:'S256',resource:d.resource}).toString();
 const r=await fetch(a,{redirect:'manual'});console.log(u,'| as',new URL(d.meta.token_endpoint).host,'| client',c?.clientId?.slice(0,12),'| authorize',r.status,(r.headers.get('location')||'').slice(0,90));}catch(e){console.log(u,'ERR',(e as Error).message);}}
