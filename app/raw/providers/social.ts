import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Bluesky (studied 2026-12-03): the official public AppView, public.api.bsky.app/xrpc (no key; its robots.txt allows
// crawling the public API and asks callers to back off on 429). getProfiles takes up to 25 handles per call;
// searchActors returns up to 100 accounts per page.

const soTool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});

export const bluesky:ProviderDef=(()=>{
const {str,int,opt}=A;
const B='https://public.api.bsky.app/xrpc/';
const row=(p:any)=>({account:p.displayName||p.handle,handle:p.handle,followers:p.followersCount??null,following:p.followsCount??null,posts:p.postsCount??null,joined:p.createdAt?String(p.createdAt).slice(0,10):null,verified:p.verification?.verifiedStatus==='valid'?'yes':p.verification?.trustedVerifierStatus==='valid'?'verifier':'no',bot:(p.labels||[]).some((l:any)=>l.val==='bot')?'yes':'no',description:p.description?String(p.description).slice(0,200):null,did:p.did,url:'https://bsky.app/profile/'+p.handle});
const profiles=async(http:any,ids:string[])=>{const out:any[]=[];for(let i=0;i<ids.length;i+=25){const q=new URLSearchParams();ids.slice(i,i+25).forEach(h=>q.append('actors',h));const r=await http.json(B+'app.bsky.actor.getProfiles?'+q,{cacheMs:6*3600_000,timeoutMs:30_000});out.push(...(r.profiles||[]));}return out;};
return {id:'bluesky',name:'Bluesky',description:'Bluesky\'s official public API: any account\'s followers, following, post count, join date, verification and bot label, for named handles or accounts found by search, ranked by followers.',tools:[
 soTool('profiles','Accounts by handle (e.g. nytimes.com, bsky.app), most followed first.',{handles:str('Handles or DIDs, comma separated (up to 100).',4000)},
  async(a,{http})=>{const ids=String(a.handles).split(/[,\s]+/).map(s=>s.trim().replace(/^@/,'')).filter(Boolean).slice(0,100);if(!ids.length)throw Error('Give at least one handle.');const p=await profiles(http,ids);
   return {source:'Bluesky public API (app.bsky.actor.getProfiles)',rows:p.map(row).sort((x,z)=>(z.followers??0)-(x.followers??0)).map((x,i)=>({rank:i+1,...x}))};}),
 soTool('search','Accounts matching text, ranked by followers.',{query:str('Text in name, handle or bio (e.g. astronomy, newspaper, NBA).',100),verifiedOnly:opt(A.bool('Only verified accounts.')),noBots:opt(A.bool('Leave out accounts labelled as bots or mirrors.')),count:opt(int('How many (default 25, up to 100).',1,100))},
  async(a,{http})=>{const found:any[]=[];let cursor='';for(let p=0;p<3;p++){const q=new URLSearchParams({q:a.query,limit:'100'});if(cursor)q.set('cursor',cursor);const r=await http.json(B+'app.bsky.actor.searchActors?'+q,{cacheMs:6*3600_000,timeoutMs:30_000});found.push(...(r.actors||[]));if(!r.cursor)break;cursor=r.cursor;}
   let rows=(await profiles(http,[...new Set(found.map(x=>x.did))])).map(row);if(a.verifiedOnly)rows=rows.filter(x=>x.verified!=='no');if(a.noBots)rows=rows.filter(x=>x.bot==='no'&&!/mirror/i.test(x.description||''));
   rows.sort((x,z)=>(z.followers??0)-(x.followers??0));return {source:'Bluesky public API, accounts matching "'+a.query+'" (top '+found.length+' search hits)',rows:rows.slice(0,a.count||25).map((x,i)=>({rank:i+1,...x}))};}),
]};
})();
