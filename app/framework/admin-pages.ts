// The administrators' pages (class admin_page, presentation layer). They are pages, so the presentation layer and
// its editor keep them like readers' pages; the difference is access: only an administrator opens them: the admin
// page checks who is signed in before anything here is called. A page is data, not code: a title and blocks, each
// block one read of a class. The platform draws every block the same way (a table), reading AS the administrator
// who opened the page, so what that person may not read is left out by the platform's exit like anywhere else.
import type {EntityDb} from '@/app/entity-db/client';
import {list,get,LAYERS,type AdminBlock,type ListArgs} from '@/app/objects/store';
type Row=Record<string,unknown>;
export type AdminTab={id:string;title:string};
export type DrawnBlock={title:string;cols:string[];rows:Row[];more?:boolean;error?:string};
const reader=(who:string)=>({writes:[] as string[],sees:[...LAYERS] as string[],by:'user:'+who,user:who});
// The tabs, in the manager's order.
export async function adminTabs(db:EntityDb,who:string):Promise<AdminTab[]>{
 const r=await list(db,reader(who),{class:'admin_page',limit:40}).catch(()=>({rows:[]})) as {rows:Row[]};
 return r.rows.map(p=>({id:String(p.id),title:String(p.title||p.id),order:Number(p.order)||0})).sort((a,b)=>a.order-b.order||a.title.localeCompare(b.title)).map(({id,title})=>({id,title}));
}
const cell=(v:unknown):unknown=>v!==null&&typeof v==='object'?JSON.stringify(v).slice(0,300):typeof v==='string'&&v.length>300?v.slice(0,300)+'…':v;
// One page, drawn: each block read on its own (one that fails shows why, the others still show).
export async function adminPage(db:EntityDb,id:string,who:string):Promise<{title:string;means:string;by:string;blocks:DrawnBlock[]}|null>{
 const c=reader(who);const p=await get(db,c,{class:'admin_page',id}).catch(()=>null) as Row|null;if(!p)return null;
 const blocks=await Promise.all(((p.blocks as AdminBlock[])||[]).map(async(b):Promise<DrawnBlock>=>{
  try{
   const grouped=!!(b.group?.length||b.agg);const lim=Math.min(200,Math.max(1,Number(b.limit)||50));
   const r=await list(db,c,{...(b as ListArgs),limit:lim}) as {rows:Row[];more?:string};
   const cols=grouped?Object.keys(r.rows[0]||{}):b.fields?.length?b.fields:Object.keys(r.rows[0]||{}).slice(0,8);
   return {title:b.title,cols,rows:r.rows.map(x=>Object.fromEntries(cols.map(k=>[k,cell(x[k])]))),more:!!r.more};
  }catch(e){return {title:b.title,cols:[],rows:[],error:(e as Error).message};}
 }));
 return {title:String(p.title||id),means:String(p.means||''),by:String(p.updated_by||''),blocks};
}
