import type {Queryable} from './client';
// A directory node has two texts with two readers:
//  - the brief (topics.scope.brief): what the team collects, from where, by which rules — for agents only;
//  - the description (topics.description): one or two sentences telling a reader what the node holds.
// A brief never reaches a reader. readerText() is the gate every page uses; splitTopicText() is the write door's.

// Words of an instruction or a policy, not of a description.
const POLICY=/\b(must|may publish|may only|will compare|should|remains? unpublished|admitted universe|declared|ingest(ed|ion)?|curator|the team|deduplicat\w*|out of scope|primary sources|completes the set|readers? (comparing|who|want\w*|looking))\b/i;
// A brief opens with an order ("Cover …", "Use …", "Collect …").
const LABELS=/\b(membership|entity|scope|sources?|criteria):/i;
const IMPERATIVE=/^(cover|include|collect|use|add|build|create|track|gather|focus on|keep|exclude|list all)\b/i;

export function isReaderText(t:string):boolean{
 const s=t.trim();
 return !!s&&s.length<=400&&!s.includes('\n')&&!POLICY.test(s)&&!LABELS.test(s)&&!s.split(/(?<=[.!?])\s+/).some(x=>IMPERATIVE.test(x));
}
// What a reader is shown: the description when it is one, else nothing.
export function readerText(description:string|null|undefined):string{
 const first=String(description||'').trim().split(/\n\s*\n/)[0].trim();
 if(isReaderText(first))return first;
 // A description that goes on into instructions or policy keeps its sentences for readers ("Water resources by
 // country on availability and stress. Cover the worldwide set using …" → its first sentence).
 const kept=first.split(/(?<=[.!?])\s+(?=[A-Z])/).filter(x=>isReaderText(x));
 const t=kept.join(' ').trim();
 return kept.length&&t.length>=20&&t.length<=400?t:'';
}
// Splitting a text that arrived as a description: the reader part, and the brief (the whole text when it is not a
// plain description).
export function splitTopicText(text:string):{description:string;brief:string|null}{
 const t=String(text||'').trim();
 if(isReaderText(t))return {description:t,brief:null};
 return {description:readerText(t),brief:t};
}

// Every node whose description is a brief: the brief moves to scope.brief (unless one is there), the description
// keeps only its reader part (or nothing, written later by describeTopics).
export async function separateBriefs(db:Queryable,limit=20000):Promise<number>{
 const rows=(await db.query<{id:string;description:string;has:boolean}>(`select id, description, (scope ? 'brief') has from topics
   where coalesce(description,'') <> '' order by id limit $1`,[limit])).rows;
 let n=0;
 for(const r of rows){
  if(isReaderText(r.description))continue;
  const {description,brief}=splitTopicText(r.description);
  await db.query(`update topics set description=$2::text, scope=case when $3::boolean then scope else scope || jsonb_build_object('brief',$4::text) end, updated_at=now() where id=$1::uuid`,
   [r.id,description,r.has,brief||r.description]);
  n++;
 }
 return n;
}

// Nodes with no reader description get one sentence, written by a model from the node's name, place in the tree
// and brief, and checked by readerText's rule before it is stored.
export async function describeTopics(db:Queryable,{limit=40}:{limit?:number}={}):Promise<number>{
 const rows=(await db.query<{id:string;name:string;parent:string|null;brief:string|null}>(`select t.id, t.name, p.name parent, t.scope->>'brief' brief from topics t
   left join topics p on p.id=t.parent_id where t.status <> 'archived' and coalesce(t.description,'')='' order by t.updated_at desc limit $1`,[limit])).rows;
 if(!rows.length)return 0;
 const {respond}=await import('@/app/llm');let n=0;
 for(const r of rows){
  try{
   const out=await respond({class:'instant',store:false,max_output_tokens:200,
    instructions:'Write one sentence (at most 30 words) telling a reader of a ranking website what this section holds and what its members are compared on. Plain, factual, present tense; no instructions, rules, sources or promises; do not start with "This section". Reply with the sentence only.',
    input:JSON.stringify({section:r.name,within:r.parent,notes:String(r.brief||'').slice(0,1500)})} as never) as {output?:{content?:{type?:string;text?:string}[]}[]};
   const text=(out.output||[]).flatMap(o=>o.content||[]).map(c=>c.type==='output_text'?c.text||'':'').join('').trim().replace(/^"|"$/g,'');
   if(!isReaderText(text))continue;
   await db.query(`update topics set description=$2::text, updated_at=now() where id=$1::uuid and coalesce(description,'')=''`,[r.id,text]);n++;
  }catch{/* next pass */}
 }
 return n;
}
