import type {ProviderDef,ToolDef,Arg} from '@/app/public-data/sources';
import {A} from '@/app/public-data/sources';
// IMDb non-commercial datasets, studied 2026-12-01: datasets.imdbws.com, gzipped TSV refreshed daily (title.basics 230 MB,
// title.ratings 9 MB). Ratings are read whole; basics is streamed and joined. Terms: personal and non-commercial use only.
export const imdb:ProviderDef=(()=>{
const {str,int,oneOf,list,opt}=A;
const tool=(name:string,description:string,args:Record<string,Arg>,run:ToolDef['run']):ToolDef=>({name,description,args,run});
const TYPES=['movie','tvSeries','tvMiniSeries','tvMovie','tvSpecial','short','tvShort','video','videoGame','tvEpisode'];
const files=async()=>{const d=await import('@/app/raw/dump');
 const [ratings,basics]=await Promise.all([d.dumpFile('https://datasets.imdbws.com/title.ratings.tsv.gz',{maxAgeHours:24}),d.dumpFile('https://datasets.imdbws.com/title.basics.tsv.gz',{maxAgeHours:72})]);return {d,ratings,basics};};
const rowOf=(b:Record<string,string|null>,r:{rating:number;votes:number}|undefined,num:(v:string|null)=>number|null)=>({imdb:b.tconst,title:b.primaryTitle,originalTitle:b.originalTitle,type:b.titleType,
 startYear:num(b.startYear),endYear:num(b.endYear),runtimeMinutes:num(b.runtimeMinutes),genres:b.genres?b.genres.split(','):[],adult:b.isAdult==='1',rating:r?.rating??null,votes:r?.votes??null});
return {id:'imdb',name:'IMDb datasets',description:'Every title on IMDb (films, series, episodes, games) with type, years, runtime, genres, and its user rating and number of votes; from IMDb\'s daily non-commercial datasets.',tools:[
 tool('ratings','Titles with their IMDb rating and votes, filtered by type, years, genre and minimum votes, ordered by votes or rating.',
  {types:opt(list('Title types: '+TYPES.join(', ')+' (default movie).',10,20)),minVotes:opt(int('At least this many votes (default 1,000).',0,10000000)),
   yearFrom:opt(int('Started in or after.',1870,2100)),yearTo:opt(int('Started in or before.',1870,2100)),genre:opt(str('One genre, e.g. "Comedy".',30)),
   sort:opt(oneOf(['votes','rating'],'Order, descending (default votes).')),includeAdult:opt(oneOf(['yes','no'],'Default no.')),count:opt(int('How many (default 1,000, up to 200,000).',1,200000))},
  async a=>{
   const {d,ratings,basics}=await files();const min=a.minVotes??1000,types=new Set(a.types||['movie']);const rmap=new Map<string,{rating:number;votes:number}>();
   for await(const r of d.records(ratings,{sep:'\t',gzip:true})){const v=Number(r.numVotes);if(v>=min)rmap.set(r.tconst!,{rating:Number(r.averageRating),votes:v});}
   const rows:ReturnType<typeof rowOf>[]=[];
   for await(const b of d.records(basics,{sep:'\t',gzip:true})){
    const r=rmap.get(b.tconst!);if(!r||!types.has(b.titleType!))continue;if(a.includeAdult!=='yes'&&b.isAdult==='1')continue;
    const y=d.num(b.startYear);if(a.yearFrom!=null&&(y==null||y<a.yearFrom))continue;if(a.yearTo!=null&&(y==null||y>a.yearTo))continue;
    if(a.genre&&!(b.genres||'').split(',').some(g=>g.toLowerCase()===a.genre.toLowerCase()))continue;
    rows.push(rowOf(b,r,d.num));
   }
   rows.sort(a.sort==='rating'?(x,y)=>(y.rating!-x.rating!)||(y.votes!-x.votes!):(x,y)=>y.votes!-x.votes!);
   return {title:'IMDb ratings',source:'IMDb datasets (title.basics, title.ratings)',rows:rows.slice(0,a.count||1000)};
  }),
 tool('titles','Up to 5,000 titles by IMDb id (tt…), with rating and votes.',{ids:list('IMDb title ids, e.g. ["tt0111161"].',5000,12)},
  async a=>{
   const {d,ratings,basics}=await files();const want=new Set(a.ids as string[]);const rmap=new Map<string,{rating:number;votes:number}>();
   for await(const r of d.records(ratings,{sep:'\t',gzip:true}))if(want.has(r.tconst!))rmap.set(r.tconst!,{rating:Number(r.averageRating),votes:Number(r.numVotes)});
   const rows=[];for await(const b of d.records(basics,{sep:'\t',gzip:true})){if(!want.has(b.tconst!))continue;rows.push(rowOf(b,rmap.get(b.tconst!),d.num));if(rows.length>=want.size)break;}
   return {rows};
  }),
]};
})();
