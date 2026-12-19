import {extractTables} from '@/app/data-tools/html';
const r=await fetch(process.argv[2],{headers:{'User-Agent':'rankwiki-bot/1.0 (+https://rankwiki.aisoup.net)'}});const h=await r.text();
const t=extractTables(h,{baseUrl:process.argv[2]});
console.log(r.status,'tables',t.length,t.map((x:any)=>x.rows?.length+':'+(x.columns||Object.keys(x.rows?.[0]||{})).slice(0,8).join('|')).slice(0,6));
const big=t.sort((a:any,b:any)=>(b.rows?.length||0)-(a.rows?.length||0))[0];console.log(JSON.stringify(big?.rows?.slice(0,2)).slice(0,700));
