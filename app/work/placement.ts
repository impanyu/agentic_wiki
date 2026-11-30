import type {Queryable} from '@/app/entity-db/client';
// The Auditor's placement pass over the site map. A node is placed once, when it is made (charter.placeTopic), and a
// wrong placement used to stay forever ("Portable lights" under Geography). Each pass takes the parents audited
// longest ago, shows a model each parent's children and the site's upper levels, and moves only the children that
// clearly belong to another branch. Every move records where the node was (scope.movedFrom), so it can be undone.
type Child={id:string;slug:string;name:string;description:string};
type Move={slug:string;to:string;why:string};

const SCHEMA={type:'object',additionalProperties:false,required:['moves'],properties:{moves:{type:'array',items:{type:'object',additionalProperties:false,
 required:['slug','to','why'],properties:{slug:{type:'string'},to:{type:'string'},why:{type:'string'}}}}}};

async function judge(parent:{name:string;trail:string;holds:string},children:Child[],destinations:{slug:string;name:string;trail:string}[]):Promise<Move[]>{
 const {respond}=await import('@/app/llm');
 const r=await respond({class:'instant',store:false,max_output_tokens:1500,text:{format:{type:'json_schema',name:'placement',schema:SCHEMA,strict:true}},
  instructions:`You audit the site map of a ranking website. A section lists its children. Find only the children that clearly do not belong in this section — a different subject entirely (a product category under Geography, artists under Places, wars under Geography) — and give for each the destination where a reader would look for it, from the list given (its slug). The section's own description (holds) says what it is for: a child that matches it stays — athletes and teams in Sports, cities in Geography. A child that fits, even loosely, stays: do not move for a slightly better spot, and do not move regional or subset pages of the section's own subject. Most sections need no move: return an empty list then.`,
  input:JSON.stringify({section:parent.name,path:parent.trail,holds:parent.holds,children:children.map(c=>({slug:c.slug,name:c.name,about:c.description.slice(0,160)})),destinations})} as never) as {output?:{content?:{type?:string;text?:string}[]}[]};
 const text=(r.output||[]).flatMap(o=>o.content||[]).map(c=>c.type==='output_text'?c.text||'':'').join('');
 return ((JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g,'')||'{}') as {moves?:Move[]}).moves||[]);
}

export async function auditPlacement(db:Queryable,{parents=12,dryRun=false,slugs}:{parents?:number;dryRun?:boolean;slugs?:string[]}={}):Promise<{audited:number;failed:string[];moved:{slug:string;from:string;to:string;why:string}[]}>{
 const {readerText}=await import('@/app/entity-db/topic-text');const {setTopicParent}=await import('@/app/entity-db/repo');
 // The upper levels (roots and their children): where a misplaced node can go.
 const upper=(await db.query<{id:string;slug:string;name:string;parent:string|null;root:string}>(`select t.id, t.slug, t.name, p.name parent, coalesce(p.slug, t.slug) root from topics t left join topics p on p.id=t.parent_id
   where t.status <> 'archived' and (t.parent_id is null or p.parent_id is null) order by t.parent_id nulls first, t.name`)).rows;
 const destinations=upper.map(u=>({slug:u.slug,name:u.name,trail:u.parent?u.parent+' › '+u.name:u.name}));
 const bySlug=new Map(upper.map(u=>[u.slug,u]));
 const due=(await db.query<{id:string;name:string;parent:string|null;description:string|null}>(`select t.id, t.name, p.name parent, t.description from topics t left join topics p on p.id=t.parent_id
   where t.status <> 'archived' and (select count(*) from topics c where c.parent_id=t.id and c.status <> 'archived') >= 2
     and ($2::text[] is null or t.slug = any($2::text[]))
   order by coalesce((t.scope->>'placementAt')::timestamptz, 'epoch') limit $1`,[parents,slugs?.length?slugs:null])).rows;
 const failed:string[]=[];
 const moved:{slug:string;from:string;to:string;why:string}[]=[];
 for(const p of due){
  const children=(await db.query<Child>(`select id, slug, name, coalesce(description,'') description from topics where parent_id=$1::uuid and status <> 'archived' order by name limit 120`,[p.id])).rows
   .map(c=>({...c,description:readerText(c.description)}));
  let moves:Move[]=[];
  // Two independent judgments: a child moves only when both move it to the same branch of the site.
  try{const sec={name:p.name,trail:p.parent?p.parent+' › '+p.name:p.name,holds:readerText(p.description)};
   const [a,b]=await Promise.all([judge(sec,children,destinations),judge(sec,children,destinations)]);
   const rootOf=(slug:string)=>bySlug.get(slug)?.root;
   moves=a.filter(m=>rootOf(m.to)&&b.some(x=>x.slug===m.slug&&rootOf(x.to)===rootOf(m.to)));}
  catch(e){failed.push(p.name+': '+(e as Error).message.slice(0,120));continue;}
  for(const m of moves.slice(0,10)){
   const c=children.find(x=>x.slug===m.slug),to=bySlug.get(m.to);
   if(!c||!to||to.id===p.id||to.id===c.id)continue;
   if(dryRun){moved.push({slug:c.slug,from:p.name,to:to.name,why:m.why});continue;}
   try{await setTopicParent(db,c.id,to.id);}catch{continue;}
   await db.query(`update topics set scope=scope || jsonb_build_object('movedFrom',jsonb_build_object('parent',$2::uuid,'at',now(),'why',$3::text)), updated_at=now() where id=$1::uuid`,[c.id,p.id,m.why.slice(0,300)]);
   moved.push({slug:c.slug,from:p.name,to:to.name,why:m.why});
  }
  if(!dryRun)await db.query(`update topics set scope=scope || jsonb_build_object('placementAt',now()) where id=$1::uuid`,[p.id]);
 }
 return {audited:due.length,failed,moved};
}
// Undo: a node goes back where it was before the placement pass moved it.
export async function undoPlacement(db:Queryable,slug:string):Promise<boolean>{
 const r=(await db.query<{id:string;from:string|null}>(`select id, scope->'movedFrom'->>'parent' "from" from topics where slug=$1::text`,[slug])).rows[0];
 if(!r?.from)return false;
 const {setTopicParent}=await import('@/app/entity-db/repo');await setTopicParent(db,r.id,r.from);
 await db.query(`update topics set scope=scope - 'movedFrom' where id=$1::uuid`,[r.id]);return true;
}

// A class's home node (entity_types.topic_id: its members' breadcrumb) was set by whichever team made the class first,
// so cities lived under "Air quality and green cities". The home is the site-map node that shows the whole class and
// is named for it ("Cities", "Countries of the world"); a class whose home is already named for it stays.
export async function rehomeClasses(db:Queryable):Promise<{type:string;from:string|null;to:string}[]>{
 return (await db.query<{type:string;from:string|null;to:string}>(`with c as (
   select et.type, t.id tid, t.name, row_number() over (partition by et.type order by (lower(t.name)=lower(et.plural)) desc, length(t.name)) rn
   from entity_types et join topics t on t.scope->'shows'->>'class'=et.type and coalesce(t.scope->'shows'->'filters','{}'::jsonb)='{}'::jsonb and t.status <> 'archived'
   where et.plural <> '' and lower(t.name) like lower(et.plural)||'%'),
  pick as (select c.type, c.tid, c.name from c join entity_types et on et.type=c.type left join topics o on o.id=et.topic_id
   where c.rn=1 and et.topic_id is distinct from c.tid and (o.id is null or lower(o.name) <> lower(et.plural))),
  old as (select p.type, o.name from pick p join entity_types et on et.type=p.type left join topics o on o.id=et.topic_id)
  update entity_types et set topic_id=p.tid from pick p join old on old.type=p.type where et.type=p.type returning et.type, old.name "from", p.name "to"`)).rows;
}

// Rankings left in the catch-all "general" node go to their class's home node (where readers look for them); where
// they were is kept (config.movedFrom), so a move can be undone.
export async function rehomeRankings(db:Queryable):Promise<number>{
 return (await db.query(`update rankings r set topic_id=et.topic_id, config=r.config||jsonb_build_object('movedFrom','general'), updated_at=now()
  from topics g, entity_types et, topics h where g.id=r.topic_id and g.slug='general' and et.type=r.scope->>'type' and h.id=et.topic_id and h.slug<>'general' and h.status<>'archived'
  returning 1`)).rows.length;
}
