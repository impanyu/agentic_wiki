import {discover,registerClient} from '@/app/connectors/mcp-oauth';
const redirect='https://rankwiki.aisoup.net/api/connectors/mcp/callback';const u=process.argv[2];
const d=await discover(u);console.log(JSON.stringify({res:d.resource,scopes:d.scopes,meta:d.meta}).slice(0,800));
const c=await registerClient(d.meta.registration_endpoint!,redirect,d.scopes);
for(const withRes of [true,false]){const a=new URL(d.meta.authorization_endpoint);a.search=new URLSearchParams({response_type:'code',client_id:c!.clientId,redirect_uri:redirect,state:'x',code_challenge:'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',code_challenge_method:'S256',...(withRes?{resource:d.resource}:{}),...(d.scopes?.length?{scope:d.scopes.join(' ')}:{})}).toString();
const r=await fetch(a,{redirect:'manual'});console.log(withRes,r.status,(r.headers.get('location')||'').slice(0,100),(await r.text()).slice(0,300));}
