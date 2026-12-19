// The platform's language, the part that defines things: classes (fields, methods) and jobs. The bodies of
// methods and jobs are scripts (platform/language/interpreter.ts); this file reads the definitions around them.
//
//   class building {
//     @means "A building of the city"
//     height:    number, required "Metres"
//     architect: text
//     city_id:   ref city
//     approved:  flag, by audit, needed_for demolish "Seen by a reviewer"
//
//     method raise(by_m) "Make it taller" {
//       return self.update({id: args.id, data: {height: this.height + by_m}, reason: "raised"})
//     }
//     method ask() { emit request({to: "audit", about: args.id, body: {please: "look at it"}}) }
//     static method tallest(n) { return self.list({sort: "-height", limit: n}).rows }
//   }
//   class tower extends building { floors: number }
//
//   job data.tower_watch on changed where class = tower and field = height every 1d "Watch towers" { return args.message.targets }
//
// In a method: the parameters are variables, `this` is the object's fields, `self` is the class (so an inherited
// method acts on the class it was called on). Dependency-free (tests transpile this file alone).
export type FieldDef={key:string;type:string;means?:string;required?:boolean;unique?:boolean;indexed?:boolean;searchable?:boolean;semantic?:boolean;ref?:string;by?:string;needed_for?:string[]};
export type MethodDef={name:string;means:string;script:string;static?:boolean;params?:string[]};
export type ClassDef={name:string;extends?:string;layer?:string;title?:string;means?:string;history?:string;fields:FieldDef[];methods:MethodDef[]};
export type JobDef={id:string;title:string;triggers:{every?:string;on?:string;action?:string;field?:string}[];script:string};
// problems: the classes and jobs of the text that could not be read, each with its line and why — the rest is defined.
export type Defs={classes:ClassDef[];jobs:JobDef[];problems:string[]};
const WORD=/^[a-z][a-z0-9_]*$/,TYPES=['text','number','date','flag','list','json','ref'],DIRECTIVES=['layer','title','means','history'];

export function parseDefs(src:string):Defs{
 const out:Defs={classes:[],jobs:[],problems:[]};let i=0;
 const lineAt=(p:number)=>src.slice(0,p).split('\n').length;
 const fail=(msg:string,p=i):never=>{throw new Error('Line '+lineAt(p)+': '+msg);};
 const skip=(inLine=false)=>{for(;;){const c=src[i];if(c===' '||c==='\t'||c==='\r'||(!inLine&&c==='\n')){i++;continue;}if((c==='/'&&src[i+1]==='/')||c==='#'){while(i<src.length&&src[i]!=='\n')i++;continue;}return;}};
 const word=(what:string,pattern=/[A-Za-z0-9_.]/)=>{skip();const s=i;while(i<src.length&&pattern.test(src[i]))i++;if(s===i)fail('expected '+what);return src.slice(s,i);};
 const peekWord=()=>{const s=i;skip();const m=/^[A-Za-z_@][A-Za-z0-9_]*/.exec(src.slice(i));i=s;return m?m[0]:'';};
 const str=():string|null=>{skip(true);if(src[i]!=='"')return null;let s='';i++;while(i<src.length&&src[i]!=='"'){if(src[i]==='\\'&&i+1<src.length){i++;s+=src[i]==='n'?'\n':src[i];}else{if(src[i]==='\n')fail('a text in quotes ends on the same line');s+=src[i];}i++;}if(src[i]!=='"')fail('a text in quotes is not closed');i++;return s;};
 // The text between a { and its }, skipping braces inside texts and comments.
 const block=():string=>{skip();if(src[i]!=='{')fail('expected {');const start=++i;let depth=1;
  while(i<src.length){const c=src[i];
   if(c==='"'||c==="'"){const q=c;i++;while(i<src.length&&src[i]!==q&&src[i]!=='\n'){if(src[i]==='\\')i++;i++;}i++;continue;}
   if((c==='/'&&src[i+1]==='/')||c==='#'){while(i<src.length&&src[i]!=='\n')i++;continue;}
   if(c==='{')depth++;else if(c==='}'&&--depth===0){const body=src.slice(start,i);i++;return body;}
   i++;}
  return fail('a { is not closed',start-1);};
 const restOfLine=()=>{const s=i;while(i<src.length&&src[i]!=='\n')i++;return src.slice(s,i);};

 const field=(key:string,spec:string,at:number):FieldDef=>{
  let means:string|undefined;const m=/"((?:[^"\\]|\\.)*)"\s*$/.exec(spec);if(m){means=m[1].replace(/\\(.)/g,'$1');spec=spec.slice(0,m.index);}
  const parts=spec.split(',').map(s=>s.trim()).filter(Boolean);if(!parts.length)fail('field "'+key+'" needs a type: '+TYPES.join(', '),at);
  const [type,to]=parts[0].split(/\s+/);if(!TYPES.includes(type))fail('field "'+key+'": type is one of '+TYPES.join(', ')+' (got "'+type+'")',at);
  const f:FieldDef={key,type,...(means?{means}:{})};
  if(type==='ref'){if(!to)fail('field "'+key+'": name the class it points to, for example "ref city"',at);f.ref=to;}
  for(const p of parts.slice(1)){const [w,...more]=p.split(/\s+/);
   if(w==='required')f.required=true;else if(w==='unique')f.unique=true;else if(w==='indexed')f.indexed=true;else if(w==='searchable')f.searchable=true;else if(w==='semantic')f.semantic=true;
   else if(w==='by'&&more.length===1)f.by=more[0];
   else if(w==='needed_for'&&more.length)f.needed_for=more;
   else fail('field "'+key+'": "'+p+'" is not understood (required, unique, indexed, searchable, semantic, by <layer>, needed_for <action> …)',at);}
  return f;};

 const klass=()=>{
  const name=word('a class name');if(!WORD.test(name))fail('a class name is lowercase letters, digits and underscores');
  const c:ClassDef={name,fields:[],methods:[]};
  if(peekWord()==='extends'){word('extends');c.extends=word('the class it extends');}
  skip();if(src[i]!=='{')fail('expected { after the class name');i++;
  for(;;){skip();if(i>=src.length)fail('class "'+name+'" is not closed');if(src[i]==='}'){i++;break;}
   const at=i;
   if(src[i]==='@'){i++;const d=word('a directive');if(!DIRECTIVES.includes(d))fail('@'+d+' is not understood (@'+DIRECTIVES.join(', @')+')',at);
    const v=str()??restOfLine().trim();if(!v)fail('@'+d+' needs a value',at);(c as Record<string,unknown>)[d]=v;continue;}
   const w=peekWord();
   if(w==='static'||w==='method'){let isStatic=false;if(w==='static'){word('static');isStatic=true;if(peekWord()!=='method')fail('expected "method" after "static"');}
    word('method');const mname=word('a method name',/[a-z0-9_]/);skip();if(src[i]!=='(')fail('expected ( after the method name');i++;
    const ps=i;while(i<src.length&&src[i]!==')')i++;if(src[i]!==')')fail('the parameter list is not closed',ps);
    const params=src.slice(ps,i).split(',').map(s=>s.trim()).filter(Boolean);i++;
    for(const p of params)if(!WORD.test(p)||p==='args'||p==='this'||p==='self')fail('parameter "'+p+'" of method "'+mname+'": a lowercase name other than args, this and self',ps);
    const means=str()||'';const body=block();
    // The parameters and `this` are set on the first line, so the lines of the body keep their numbers.
    c.methods.push({name:mname,means,script:params.map(p=>'let '+p+' = args.'+p+'; ').join('')+'let this = args.this; '+body,...(isStatic?{static:true}:{}),...(params.length?{params}:{})});continue;}
   if(w==='emits')fail('The kinds of message are fixed and a class does not name its own. To announce something, change a field or create an object: others listen with "on changed where class = <class>"',at);
   const key=word('a field name, "method" or }',/[A-Za-z0-9_]/);skip(true);
   if(src[i]==='(')fail('a method starts with the word method: "method '+key+'(<parameters>) { … }" (or "static method" for one about the whole class)',at);
   if(src[i]!==':')fail('a field is written "<name>: <type>", for example "'+key+': text" (types: '+TYPES.join(', ')+'); a method is written "method <name>(<parameters>) { … }"',at);i++;
   c.fields.push(field(key,restOfLine(),at));}
  out.classes.push(c);};

 const job=()=>{
  const id=word('a job id "<layer>.<name>"');const j:JobDef={id,title:'',triggers:[],script:''};
  for(;;){const w=peekWord();
   if(w==='every'){word('every');j.triggers.push({every:word('a period, for example 1h',/[0-9a-z]/)});}
   else if(w==='on'){word('on');const on=word('a message',/[a-z0-9_.*]/);
    // "on changed where class = city [and action = create] [and field = population]": the writes of that class.
    const t:{on:string;action?:string;field?:string}={on};
    if(on==='changed'){if(peekWord()!=='where')fail('"changed" is sent for every class: name one with "on changed where class = <class>"');word('where');let cls='';
     for(;;){const key=word('class, action or field',/[a-z]/);skip();if(src[i]!=='=')fail('expected "=" after "'+key+'"');i++;const v=word('a value',/[a-z0-9_]/);
      if(key==='class')cls=v;else if(key==='action')t.action=v;else if(key==='field')t.field=v;else fail('"'+key+'" is not understood: a changed message is narrowed by class, action (create, update, delete) and field');
      if(peekWord()==='and')word('and');else break;}
     if(!cls)fail('name the class: on changed where class = <class>');t.on=cls+'.changed';}
    j.triggers.push(t);}
   else break;}
  j.title=str()||'';j.script=block();out.jobs.push(j);};

 // Each class and each job is read on its own: one that cannot be read is left out and reported, and reading goes on
 // after it (past its { … }, or at the next line that starts a class or a job).
 for(;;){skip();if(i>=src.length)break;const at=i;
  try{const w=word('"class" or "job"',/[a-z]/);
   if(w==='class')klass();else if(w==='job')job();else fail('expected "class" or "job" (got "'+w+'")',at);}
  catch(e){const what=/^\s*(class|job)\s+([A-Za-z0-9_.]+)/.exec(src.slice(at));out.problems.push((what?what[1]+' '+what[2]+' is not defined — ':'')+String((e as Error).message));
   i=at;const open=src.indexOf('{',at),next=src.slice(at+1).search(/\n\s*(class|job)\s/);
   if(open>=0&&(next<0||open<at+1+next)){i=open;try{block();}catch{i=src.length;}}else i=next<0?src.length:at+1+next;}}
 if(!out.classes.length&&!out.jobs.length)throw new Error(out.problems.length?out.problems.join(' '):'Nothing is defined: write "class <name> { … }" or "job <layer>.<name> … { … }".');
 return out;
}
