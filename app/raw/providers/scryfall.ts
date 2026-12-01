import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Scryfall, studied 2026-12-01: api.scryfall.com/cards/search with Scryfall's search syntax, order= and pages of 175
// (next_page). 10 calls a second. Prices are daily from TCGplayer / Cardmarket.
export const scryfall:ProviderDef=(()=>{
const {str,int,oneOf,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'scryfall',name:'Scryfall',description:'Every Magic: The Gathering card: set, rarity, release date, mana value, type, prices (USD, EUR), EDHREC popularity rank.',tools:[
 tool('cards','Cards matching a Scryfall search ("t:dragon", "set:mh3 r:mythic", "usd>100"), ordered at the source.',
  {query:str('Scryfall search syntax.',300),order:opt(oneOf(['usd','eur','edhrec','released','name','rarity','cmc','power'],'Order (default usd).')),dir:opt(oneOf(['desc','asc'],'Direction (default desc for prices).')),
   count:opt(int('How many (default 175, up to 5,000).',1,5000))},
  async(a,{http})=>{
   const p=new URLSearchParams({q:a.query,order:a.order||'usd',dir:a.dir||(a.order==='edhrec'?'asc':'desc'),unique:'cards'});
   let url:string|null='https://api.scryfall.com/cards/search?'+p;const rows:Record<string,unknown>[]=[];const want=a.count||175;
   while(url&&rows.length<want){const r=await http.json(url,{cacheMs:24*3600_000}) as {data:any[];has_more:boolean;next_page?:string};
    for(const c of r.data||[])rows.push({id:c.id,name:c.name,set:c.set,setName:c.set_name,rarity:c.rarity,released:c.released_at,manaValue:c.cmc,type:c.type_line,usd:c.prices?.usd?Number(c.prices.usd):null,eur:c.prices?.eur?Number(c.prices.eur):null,edhrecRank:c.edhrec_rank??null,image:c.image_uris?.normal||null,url:c.scryfall_uri});
    url=r.has_more?r.next_page||null:null;}
   return {title:'Scryfall: '+a.query,source:'Scryfall API',rows:rows.slice(0,want)};
  }),
]};
})();
