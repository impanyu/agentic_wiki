import type {Queryable} from '@/app/entity-db/client';
// Orchestrator: what to build first. Each class gets a reader-demand score (0–100): how many people search for, compare
// and choose among its members (cars, phones, universities, cities, celebrities score high; protein families, postage
// stamps low), and whether choosing among them leads to a purchase (products: affiliate value). A model estimates it
// once per class (refreshed every 90 days); the site's own traffic takes over as it grows (checks.ts impact()).
// The work queue ranks every class's work by it, so the classes readers want are completed, audited and published first.
type Row=Record<string,unknown>;
const SCHEMA={type:'object',additionalProperties:false,required:['items'],properties:{items:{type:'array',items:{type:'object',additionalProperties:false,required:['type','demand'],properties:{type:{type:'string'},demand:{type:'integer'}}}}}};
export async function assessDemand(db:Queryable,{batch=120,rounds=30}:{batch?:number;rounds?:number}={}):Promise<{scored:number}>{
 const {respond}=await import('@/app/llm');let scored=0;
 for(let r=0;r<rounds;r++){
  const rows=(await db.query<{type:string;label:string;parent:string|null;description:string}>(`select type, coalesce(label,type) label, schema->>'extends' parent, left(coalesce(description,''),160) description from entity_types
    where schema->>'kind'='class' and coalesce(schema->>'retiredInto','')='' and (schema->'demand' is null or (schema->>'demandAt')::timestamptz < now()-interval '90 days') order by type limit $1`,[batch])).rows;
  if(!rows.length)break;
  let items:{type:string;demand:number}[]=[];
  try{
   const out=await respond({class:'review',store:false,instructions:'You plan a public site of rankings and comparisons that earns from search traffic and affiliate links. For each class of things, score reader demand 0–100: how many people search the web to rank, compare or choose among its members, plus purchase intent (products people buy score higher). Guide: smartphones, cars, laptops, universities, cities to live in, countries, TV series, celebrities, footballers ≈ 85–100; national parks, lakes, airlines, banks, hotels ≈ 50–75; niche scientific or administrative kinds (protein families, postage stamps, court cases, municipalities of one country) ≈ 5–25. Score every item; keep each type key exactly.',
    input:JSON.stringify(rows.map(x=>({type:x.type,label:x.label,parent:x.parent,description:x.description}))),text:{format:{type:'json_schema',name:'class_demand',schema:SCHEMA,strict:true}},max_output_tokens:6000} as never);
   const text=((out as {output?:{content?:{type?:string;text?:string}[]}[]}).output||[]).flatMap(o=>o.content||[]).map(c=>c.type==='output_text'?c.text||'':'').join('');
   items=(JSON.parse(text) as {items:{type:string;demand:number}[]}).items||[];
  }catch(e){console.error('[demand] model call failed',String((e as Error).message).slice(0,300));break;}
  const known=new Set(rows.map(x=>x.type));
  for(const it of items){if(!known.has(it.type))continue;const d=Math.max(0,Math.min(100,Math.round(Number(it.demand)||0)));
   await db.query(`update entity_types set schema = schema || jsonb_build_object('demand',$2::int,'demandAt',now()) where type=$1`,[it.type,d]);scored++;}
  // Classes the model skipped get a neutral score, so the loop moves on.
  const missed=rows.filter(x=>!items.some(i=>i.type===x.type)).map(x=>x.type);
  if(missed.length)await db.query(`update entity_types set schema = schema || jsonb_build_object('demand',30,'demandAt',now()) where type = any($1::text[])`,[missed]);
 }
 return {scored};
}
export const demandOf=(schema:Row|null|undefined)=>{const d=Number((schema||{}).demand);return Number.isFinite(d)?d:30;};
