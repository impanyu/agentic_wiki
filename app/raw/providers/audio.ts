import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// Music and radio, studied 2026-12-02 (open APIs; live calls): Deezer, Radio Browser. Helpers scoped inside each source.

export const deezer:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'deezer',name:'Deezer',description:'Deezer\'s public API: global charts (tracks, albums, artists, podcasts) and artists\' fan counts and album counts.',tools:[
 tool('chart','Deezer\'s current global chart, optionally of a genre.',{of:oneOf(['tracks','albums','artists','podcasts'],'What.'),genre:opt(int('Genre id (0 all; 132 pop, 116 rap, 152 rock, 113 dance…).',0,100000)),count:opt(int('How many (default 100, up to 100).',1,100))},
  async(a,{http})=>{const r=await http.json('https://api.deezer.com/chart/'+(a.genre||0)+'/'+a.of+'?limit='+(a.count||100),{cacheMs:12*3600_000}) as any;
   return {source:'Deezer chart',rows:(r.data||[]).map((x:any)=>({position:x.position,id:x.id,name:x.title||x.name,artist:x.artist?.name||null,album:x.album?.title||null,durationSec:x.duration??null,explicit:x.explicit_lyrics??null,rankScore:x.rank??null,fans:x.fans??null}))};}),
 tool('artists','Artists by name with their fan and album counts.',{query:str('Artist name.',100),count:opt(int('How many (default 10, up to 50).',1,50))},
  async(a,{http})=>{const r=await http.json('https://api.deezer.com/search/artist?'+new URLSearchParams({q:a.query,limit:String(a.count||10)}),{cacheMs:7*24*3600_000}) as any;
   return {source:'Deezer',rows:(r.data||[]).map((x:any)=>({id:x.id,name:x.name,fans:x.nb_fan,albums:x.nb_album,link:x.link}))};}),
]};
})();

export const radioBrowser:ProviderDef=(()=>{
const {str,int,opt,oneOf}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
return {id:'radio_browser',name:'Radio Browser',description:'The community directory of 50,000+ internet radio stations worldwide: country, language, genre tags, votes and listener clicks.',tools:[
 tool('stations','Stations ranked by votes or clicks, optionally of a country, language or tag.',{order:oneOf(['votes','clickcount','clicktrend'],'Order (largest first).'),country:opt(str('Country code (ISO2).',2,/^[A-Z]{2}$/)),language:opt(str('Language name, e.g. "spanish".',40)),tag:opt(str('Tag, e.g. "jazz".',40)),count:opt(int('How many (default 100, up to 1000).',1,1000))},
  async(a,{http})=>{const p=new URLSearchParams({order:a.order,reverse:'true',limit:String(a.count||100),hidebroken:'true'});if(a.country)p.set('countrycode',a.country);if(a.language)p.set('language',a.language);if(a.tag)p.set('tag',a.tag);
   const r=await http.json('https://de1.api.radio-browser.info/json/stations/search?'+p,{cacheMs:24*3600_000}) as any[];
   return {source:'Radio Browser',rows:(r||[]).map(s=>({id:s.stationuuid,name:String(s.name).trim(),country:s.countrycode,language:s.language,tags:s.tags,votes:s.votes,clicks:s.clickcount,clickTrend:s.clicktrend,codec:s.codec,bitrate:s.bitrate,homepage:s.homepage}))};}),
]};
})();
