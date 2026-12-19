// Job script: the one way an agent programs the platform. A job is a script whose only effects are tool calls — the
// same tools the agent can call directly — joined by general control flow (variables, if/else, for, while, try/catch,
// functions, calling other jobs). There is no file, network, process or host-language access: the script is parsed and
// walked by this interpreter, never evaluated by the host. Safety is by run budgets (tool calls, steps, time), trial
// runs (the caller passes dryRun to the tools) and a log of every tool call with its line.
//
//   let countries = data.read({class: "country", fields: ["iso3"]})
//   for (c of countries.rows) {
//     let rows = null
//     try { rows = source.call({id: "worldbank", operation: "indicator", params: {country: c.iso3}}) }
//     catch (e) { rows = source.call({id: "un_population", operation: "series", params: {country: c.iso3}}) }
//     if (rows.count == 0) { continue }
//     if (rows.count < 10) { stop("too few rows", rows) }
//     data.write({class: "country", dataset: rows.dataset, fields: {population: "value"}})
//   }
//
// Objects. What <class>.get, create, update and list give back are objects of that class: their fields are read with
// a dot, and their class's methods are called on them —
//   let b = building.get("b1")          // one argument that is not {…} is the id
//   b.raise(2)                           // building.raise({id: "b1", by_m: 2}): arguments in the method's order,
//   b.raise({by_m: 2})                   // or by name
//   let t = new tower({id: "t1", floors: 9}, "a new tower")   // tower.create({id, data, reason})
//   for (x of building.list({}).rows) { x.update({data: {seen: true}, reason: "visited"}) }
// In a method, this is the object (this.height, this.raise(1)) and super.raise(1) is the method of the class it extends.
//
// Dependency-free (tests transpile this file alone).

export type Value=null|boolean|number|string|Value[]|{[k:string]:Value};
type Tok={t:'num'|'str'|'id'|'op'|'eof';v:string;line:number};
type Node={k:string;line:number;[more:string]:unknown};
export type CallLog={line:number;tool:string;ms:number;ok:boolean;summary?:string;error?:string};
export type Budget={maxCalls:number;maxSteps:number;maxMs:number};
export type RunResult={ok:boolean;returned?:Value;stopped?:{reason:string;evidence?:Value};error?:{line:number;message:string};calls:number;steps:number;ms:number;log:CallLog[];prints:string[]};
export type Host={
 // Run one tool. Throwing fails the call (the script may catch it).
 call(tool:string,args:Value,line:number):Promise<Value>;
 // The tools this script may call (own layer and the layers below).
 tools:readonly string[];
 // Another job's script by id (for run("id", args)); null when unknown.
 job?(id:string):Promise<string|null>;
 // The names of a method's parameters, in order (for arguments given by position); null when it has none declared.
 params?(tool:string):Promise<string[]|null>|string[]|null;
};
export const DEFAULT_BUDGET:Budget={maxCalls:2000,maxSteps:200_000,maxMs:30*60_000};

const KEYWORDS=new Set(['new','const','var','function','throw','finally','typeof','await','undefined','let','if','else','for','of','while','break','continue','try','catch','return','fn','true','false','null']);
const OPS=['===','!==','=>','?.','+=','-=','*=','/=','++','--','==','!=','<=','>=','&&','||','??','+','-','*','/','%','<','>','!','=','(',')','{','}','[',']',',','.',':',';','?'];
export class ScriptError extends Error{line:number;constructor(message:string,line:number){super(message);this.line=line;}}

function tokenize(src:string):Tok[]{
 const out:Tok[]=[];let i=0,line=1;
 while(i<src.length){const c=src[i];
  if(c==='\n'){line++;i++;continue;}
  if(c===' '||c==='\t'||c==='\r'){i++;continue;}
  if((c==='/'&&src[i+1]==='/')||c==='#'){while(i<src.length&&src[i]!=='\n')i++;continue;}
  if(c==='/'&&src[i+1]==='*'){const e=src.indexOf('*/',i+2);const end=e<0?src.length:e+2;for(let j=i;j<end;j++)if(src[j]==='\n')line++;i=end;continue;}
  if(/[0-9]/.test(c)||(c==='.'&&/[0-9]/.test(src[i+1]||''))){const m=/^(\d+\.?\d*([eE][-+]?\d+)?|\.\d+([eE][-+]?\d+)?)/.exec(src.slice(i))!;out.push({t:'num',v:m[0],line});i+=m[0].length;continue;}
  if(c==='"'||c==="'"){let j=i+1,s='';
   while(j<src.length&&src[j]!==c){if(src[j]==='\n')throw new ScriptError('A text value must close on the same line.',line);
    if(src[j]==='\\'){const n=src[j+1];s+=n==='n'?'\n':n==='t'?'\t':n===undefined?'':n;j+=2;}else s+=src[j++];}
   if(j>=src.length)throw new ScriptError('A text value is not closed.',line);
   out.push({t:'str',v:s,line});i=j+1;continue;}
  if(c==='`'){let j=i+1,t='';const at=line;const parts:Tok[]=[{t:'op',v:'(',line:at}];let any=false;
   const add=(more:Tok[])=>{if(any)parts.push({t:'op',v:'+',line:at});any=true;parts.push(...more);};
   while(j<src.length&&src[j]!=='`'){
    if(src[j]==='\\'){const n=src[j+1];t+=n==='n'?'\n':n==='t'?'\t':n===undefined?'':n;j+=2;continue;}
    if(src[j]==='$'&&src[j+1]==='{'){let d=1,k=j+2;while(k<src.length){if(src[k]==='{')d++;else if(src[k]==='}'&&--d===0)break;k++;}
     if(k>=src.length)throw new ScriptError('"${" is not closed in a text.',at);
     add([{t:'str',v:t,line:at}]);t='';add([{t:'id',v:'str',line:at},{t:'op',v:'(',line:at},...tokenize(src.slice(j+2,k)).slice(0,-1).map(x=>({...x,line:at})),{t:'op',v:')',line:at}]);j=k+1;continue;}
    if(src[j]==='\n')line++;t+=src[j++];}
   if(j>=src.length)throw new ScriptError('A text value is not closed.',at);
   add([{t:'str',v:t,line:at}]);parts.push({t:'op',v:')',line:at});out.push(...parts);i=j+1;continue;}
  if(/[\p{L}_$]/u.test(c)){const m=/^[\p{L}_$][\p{L}\p{N}_$]*/u.exec(src.slice(i))!;out.push({t:'id',v:m[0],line});i+=m[0].length;continue;}
  const op=OPS.find(o=>src.startsWith(o,i));
  if(!op)throw new ScriptError('Unexpected character "'+c+'".',line);
  out.push({t:'op',v:op==='==='?'==':op==='!=='?'!=':op,line});i+=op.length;
 }
 out.push({t:'eof',v:'',line});return out;
}

// Recursive descent parser.
export function parse(src:string):Node[]{
 const toks=tokenize(src);let p=0;
 const peek=()=>toks[p],next=()=>toks[p++];
 const isOp=(v:string)=>peek().t==='op'&&peek().v===v,isKw=(v:string)=>peek().t==='id'&&peek().v===v;
 const eat=(v:string)=>{const t=peek();if((t.t==='op'||t.t==='id')&&t.v===v){p++;return t;}throw new ScriptError('Expected "'+v+'" but found '+(t.t==='eof'?'the end of the script':'"'+t.v+'"')+'.',t.line);};
 const name=()=>{const t=next();if(t.t!=='id'||KEYWORDS.has(t.v))throw new ScriptError('Expected a name but found "'+t.v+'".',t.line);return t.v;};
 // A block is { … }; one statement alone is a block too (if (x) return y).
 const block=():Node[]=>{if(!isOp('{'))return [statement()];eat('{');const b:Node[]=[];while(!isOp('}')){if(peek().t==='eof')throw new ScriptError('A block is not closed with "}".',peek().line);b.push(statement());}eat('}');return b;};
 const more:Node[]=[];
 const statement=():Node=>{
  if(more.length)return more.shift()!;
  while(isOp(';'))p++;
  const t=peek();const line=t.line;
  let s:Node;
  if(isKw('let')||isKw('const')||isKw('var')){p++;const one=():Node=>{const n=name();return {k:'let',line,name:n,value:isOp('=')?(p++,expr()):{k:'lit',line,value:null}};};
   // let a = 1, b = 2: one statement per name.
   s=one();while(isOp(',')){p++;more.push(one());}}
  else if(isKw('if')){p++;eat('(');const c=expr();eat(')');const then=block();let other:Node[]|null=null;
   if(isKw('else')){p++;other=isKw('if')?[statement()]:block();}
   s={k:'if',line,cond:c,then,other};}
  else if(isKw('for')){p++;eat('(');if(isKw('let')||isKw('const')||isKw('var'))p++;const n=name();
   // for (let i = 0; i < n; i++) { }  ·  for (x of list) { }  ·  for (k in object) { }
   if(isOp('=')){p++;const init:Node={k:'let',line,name:n,value:expr()};eat(';');const cond=expr();eat(';');const step=simple(line);eat(')');s={k:'cfor',line,init,cond,step,body:block()};}
   else{const names=isKw('in');if(names)p++;else eat('of');const it=expr();eat(')');s={k:'for',line,name:n,iter:names?{k:'call',line,callee:{k:'var',line,name:'keys'},args:[it]}:it,body:block()};}}
  else if(isKw('while')){p++;eat('(');const c=expr();eat(')');s={k:'while',line,cond:c,body:block()};}
  else if(isKw('break')){p++;s={k:'break',line};}
  else if(isKw('continue')){p++;s={k:'continue',line};}
  else if(isKw('return')){p++;const has=!isOp('}')&&!isOp(';')&&peek().t!=='eof'&&peek().line===line;s={k:'return',line,value:has?expr():null};}
  else if(isKw('try')){p++;const body=block();let err='',handler:Node[]|null=null,fin:Node[]|null=null;
   if(isKw('catch')){p++;if(isOp('(')){p++;err=name();eat(')');}handler=block();}
   if(isKw('finally')){p++;fin=block();}
   if(!handler&&!fin)eat('catch');
   s={k:'try',line,body,err,handler,fin};}
  else if(isKw('throw')){p++;s={k:'throw',line,value:expr()};}
  else if((isKw('fn')||isKw('function'))&&toks[p+1]?.t==='id'&&!KEYWORDS.has(toks[p+1].v)){p++;const n=name();eat('(');const params:string[]=[];while(!isOp(')')){params.push(name());if(!isOp(')'))eat(',');}eat(')');s={k:'fn',line,name:n,params,body:block()};}
  // emit opened({…}) sends a message: it is opened.emit({…}).
  else if(isKw('emit')&&toks[p+1]?.t==='id'&&!KEYWORDS.has(toks[p+1].v)){p++;const n=name();eat('(');const args:Node[]=[];while(!isOp(')')){args.push(expr());if(!isOp(')'))eat(',');}eat(')');
   s={k:'expr',line,value:{k:'call',line,callee:{k:'member',line,object:{k:'var',line,name:n},name:'emit'},args}};}
  else s=simple(line);
  while(isOp(';'))p++;
  return s;
 };
 // A value on its own, or a change: x = …, x += …, x++.
 const simple=(line:number):Node=>{const e=expr();
  const target=()=>{if(e.k!=='var'&&e.k!=='member'&&e.k!=='index')throw new ScriptError('Only a name, a field or an item can be assigned to.',line);};
  if(isOp('=')){p++;target();return {k:'assign',line,target:e,value:expr()};}
  for(const o of ['+=','-=','*=','/='])if(isOp(o)){p++;target();return {k:'assign',line,target:e,value:{k:'bin',line,op:o[0],left:e,right:expr()}};}
  if(isOp('++')||isOp('--')){const o=next().v;target();return {k:'assign',line,target:e,value:{k:'bin',line,op:o[0],left:e,right:{k:'lit',line,value:1}}};}
  return {k:'expr',line,value:e};};
 const LEVELS:string[][]=[['??'],['||'],['&&'],['==','!='],['<','<=','>','>='],['+','-'],['*','/','%']];
 const binary=(lv:number):Node=>{
  if(lv>=LEVELS.length)return unary();
  let left=binary(lv+1);
  while(peek().t==='op'&&LEVELS[lv].includes(peek().v)){const o=next();left={k:'bin',line:o.line,op:o.v,left,right:binary(lv+1)};}
  return left;
 };
 const expr=():Node=>{const c=binary(0);if(isOp('?')){const line=next().line;const a=expr();eat(':');return {k:'cond',line,cond:c,then:a,other:expr()};}return c;};
 const unary=():Node=>{if(isOp('!')||isOp('-')){const o=next();return {k:'un',line:o.line,op:o.v,value:unary()};}
  if(isKw('typeof')){const o=next();return {k:'un',line:o.line,op:'typeof',value:unary()};}
  if(isKw('await')){p++;return unary();}
  return postfix();};
 // The body of x => … : a block, or one value that is returned.
 const arrowBody=(line:number):Node[]=>isOp('{')?block():[{k:'return',line,value:expr()}];
 const paramList=():string[]=>{eat('(');const params:string[]=[];while(!isOp(')')){params.push(name());if(!isOp(')'))eat(',');}eat(')');return params;};
 const postfix=():Node=>{
  let e=primary();
  for(;;){
   if(isOp('.')||isOp('?.')){const o=next();const line=o.line;const t=next();if(t.t!=='id')throw new ScriptError('Expected a field name after ".".',line);e={k:'member',line,object:e,name:t.v,...(o.v==='?.'?{opt:true}:{})};}
   else if(isOp('[')){const line=next().line;const i=expr();eat(']');e={k:'index',line,object:e,index:i};}
   else if(isOp('(')){const line=next().line;const args:Node[]=[];while(!isOp(')')){args.push(expr());if(!isOp(')'))eat(',');}eat(')');e={k:'call',line,callee:e,args};}
   else return e;
  }
 };
 const primary=():Node=>{
  const t=next();const line=t.line;
  if(t.t==='num')return {k:'lit',line,value:Number(t.v)};
  if(t.t==='str')return {k:'lit',line,value:t.v};
  if(t.t==='id'&&t.v==='new'){const cls=name();const args:Node[]=[];if(isOp('(')){p++;while(!isOp(')')){args.push(expr());if(!isOp(')'))eat(',');}eat(')');}return {k:'new',line,cls,args};}
  if(t.t==='id'&&t.v==='undefined')return {k:'lit',line,value:null};
  // A function as a value: fn (x) { … }, function (x) { … }, x => …, (a, b) => …
  if(t.t==='id'&&(t.v==='fn'||t.v==='function')){if(peek().t==='id'&&!KEYWORDS.has(peek().v))p++;const params=paramList();return {k:'lambda',line,params,body:block()};}
  if(t.t==='id'&&!KEYWORDS.has(t.v)&&isOp('=>')){p++;return {k:'lambda',line,params:[t.v],body:arrowBody(line)};}
  if(t.t==='op'&&t.v==='('){let d=1,q=p;while(q<toks.length&&toks[q].t!=='eof'){if(toks[q].t==='op'&&toks[q].v==='(')d++;else if(toks[q].t==='op'&&toks[q].v===')'&&--d===0)break;q++;}
   if(toks[q+1]?.t==='op'&&toks[q+1].v==='=>'&&toks.slice(p,q).every((x,i)=>i%2===0?x.t==='id'&&!KEYWORDS.has(x.v):x.t==='op'&&x.v===',')){p--;const params=paramList();eat('=>');return {k:'lambda',line,params,body:arrowBody(line)};}}
  if(t.t==='id'){if(t.v==='true')return {k:'lit',line,value:true};if(t.v==='false')return {k:'lit',line,value:false};if(t.v==='null')return {k:'lit',line,value:null};
   if(KEYWORDS.has(t.v))throw new ScriptError('"'+t.v+'" cannot be used here.',line);return {k:'var',line,name:t.v};}
  if(t.t==='op'&&t.v==='('){const e=expr();eat(')');return e;}
  if(t.t==='op'&&t.v==='['){const items:Node[]=[];while(!isOp(']')){items.push(expr());if(!isOp(']'))eat(',');}eat(']');return {k:'list',line,items};}
  if(t.t==='op'&&t.v==='{'){const fields:{key:string;value:Node}[]=[];
   while(!isOp('}')){const kt=next();if(kt.t!=='id'&&kt.t!=='str'&&kt.t!=='num')throw new ScriptError('Expected a field name in { }.',kt.line);
    if(isOp(':')){p++;fields.push({key:kt.v,value:expr()});}
    else if(kt.t==='id')fields.push({key:kt.v,value:{k:'var',line:kt.line,name:kt.v}});
    else throw new ScriptError('Expected ":" after the field name "'+kt.v+'".',kt.line);
    if(!isOp('}'))eat(',');}
   eat('}');return {k:'object',line,fields};}
  throw new ScriptError(t.t==='eof'?'The script ends where a value was expected.':'Unexpected "'+t.v+'".',line);
 };
 const out:Node[]=[];while(peek().t!=='eof')out.push(statement());return out;
}

// The dotted name of a callee ("data.write"), or '' when it is not a plain path.
const pathOf=(n:Node):string=>n.k==='var'?String(n.name):n.k==='member'?(()=>{const o=pathOf(n.object as Node);return o?o+'.'+String(n.name):'';})():'';
const BUILTINS=['len','range','keys','values','str','num','round','floor','ceil','abs','min','max','sum','contains','join','split','lower','upper','trim','slice','sort','unique','push','now','today','print','stop','run','type','entries','json','parse','int','isList','ms'];
// The same things under the names other languages give them.
const ALSO:Record<string,string>={'Object.keys':'keys','Object.values':'values','Object.entries':'entries','Math.round':'round','Math.floor':'floor','Math.ceil':'ceil','Math.abs':'abs','Math.min':'min','Math.max':'max',
 'JSON.stringify':'json','JSON.parse':'parse','console.log':'print','Number':'num','String':'str','parseFloat':'num','parseInt':'int','Array.isArray':'isList','Date.now':'ms'};

// What a script would do, without running it: the tools it calls, and problems found before a run (syntax, tools that
// do not exist or are not this agent's, names used before they are set).
export function check(src:string,tools:readonly string[]):{ok:boolean;problems:string[];tools:string[];jobs:string[]}{
 let ast:Node[];try{ast=parse(src);}catch(e){const x=e as ScriptError;return {ok:false,problems:['Line '+(x.line||1)+': '+x.message],tools:[],jobs:[]};}
 const used=new Set<string>(),jobs=new Set<string>(),problems:string[]=[];
 const fns=new Set<string>();const collect=(ns:Node[])=>{for(const n of ns)if(n.k==='fn')fns.add(String(n.name));};collect(ast);
 const walk=(v:unknown,scope:Set<string>)=>{
  if(Array.isArray(v)){
   // Statements of a block share one scope, in order.
   const inner=v.length&&typeof v[0]==='object'&&v[0]&&'k' in (v[0] as object)&&['let','if','for','cfor','while','try','throw','fn','assign','expr','return','break','continue'].includes(String((v[0] as Node).k))?new Set(scope):scope;
   for(const x of v)walk(x,inner);return;}
  if(!v||typeof v!=='object')return;const n=v as Node;
  if(n.k==='let'){walk(n.value,scope);scope.add(String(n.name));return;}
  if(n.k==='for'){walk(n.iter,scope);const s=new Set(scope);s.add(String(n.name));walk(n.body,s);return;}
  if(n.k==='try'){walk(n.body,scope);const s=new Set(scope);if(n.err)s.add(String(n.err));if(n.handler)walk(n.handler,s);if(n.fin)walk(n.fin,scope);return;}
  if(n.k==='cfor'){const s=new Set(scope);walk(n.init,s);walk(n.cond,s);walk([n.step],s);walk(n.body,s);return;}
  if(n.k==='lambda'){const s=new Set(scope);for(const a of n.params as string[])s.add(a);walk(n.body,s);return;}
  if(n.k==='fn'){const s=new Set(scope);for(const a of n.params as string[])s.add(a);walk(n.body,s);return;}
  if(n.k==='new'&&n.cls==='Error'){for(const a of n.args as Node[])walk(a,scope);return;}
  if(n.k==='new'){const t=String(n.cls)+'.create';if(!tools.includes(t))problems.push('Line '+n.line+': new '+String(n.cls)+'(…) creates an object of class "'+String(n.cls)+'", which is not a class you write ('+t+' is not one of your tools).');else used.add(t);for(const a of n.args as Node[])walk(a,scope);return;}
  if(n.k==='call'){const path=pathOf(n.callee as Node);const root=path.split('.')[0];
   if(path&&root==='super'&&!scope.has(root)){for(const a of n.args as Node[])walk(a,scope);return;}
   if(path&&!scope.has(root)&&ALSO[path]){for(const a of n.args as Node[])walk(a,scope);return;}
   if(path&&!scope.has(root)){
    if(path.includes('.')){if(!tools.includes(path))problems.push('Line '+n.line+': "'+path+'" is not one of your tools'+(tools.length?' ('+tools.join(', ')+')':'')+'.');else used.add(path);}
    else if(path==='run'){const a=(n.args as Node[])[0];if(a&&a.k==='lit'&&typeof a.value==='string')jobs.add(a.value);}
    else if(!BUILTINS.includes(path)&&!fns.has(path))problems.push('Line '+n.line+': "'+path+'" is not a function (built in: '+BUILTINS.join(', ')+').');
    for(const a of n.args as Node[])walk(a,scope);return;}
   walk(n.callee,scope);for(const a of n.args as Node[])walk(a,scope);return;}
  if(n.k==='var'){const nm=String(n.name);if(!scope.has(nm)&&!fns.has(nm))problems.push('Line '+n.line+': "'+nm+'" is used before it is set (let '+nm+' = …).');return;}
  if(n.k==='member'){walk(n.object,scope);return;}
  if(n.k==='object'){for(const f of n.fields as {value:Node}[])walk(f.value,scope);return;}
  for(const [k,x] of Object.entries(n))if(k!=='k'&&k!=='line'&&k!=='name'&&k!=='op')walk(x,scope);
 };
 walk(ast,new Set(['args']));
 return {ok:!problems.length,problems:[...new Set(problems)].slice(0,30),tools:[...used],jobs:[...jobs]};
}

class Closure{constructor(public params:string[],public body:Node[],public scope:unknown){}toJSON(){return '[function]';}}
class Signal{constructor(public kind:'break'|'continue'|'return'|'stop',public value?:Value,public reason?:string){}}
type Fn={params:string[];body:Node[]};
class Scope{vars=new Map<string,Value>();constructor(public parent:Scope|null){}
 find(n:string):Scope|null{return this.vars.has(n)?this:this.parent?this.parent.find(n):null;}}
const BLOCKED=new Set(['__proto__','constructor','prototype']);
const truthy=(v:Value)=>!(v===null||v===false||v===0||v===''||(typeof v==='number'&&Number.isNaN(v)));
const typeOf=(v:Value)=>(v as unknown) instanceof Closure?'function':v===null?'null':Array.isArray(v)?'list':typeof v==='object'?'object':typeof v==='number'?'number':typeof v==='string'?'text':'boolean';
const same=(a:Value,b:Value):boolean=>a===b||(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&JSON.stringify(a)===JSON.stringify(b));
const brief=(v:Value):string=>{const s=JSON.stringify(v);return s===undefined?'':s.length>300?s.slice(0,300)+'…':s;};

export async function run(src:string,host:Host,opts:{args?:Value;budget?:Partial<Budget>;signal?:AbortSignal;depth?:number}={}):Promise<RunResult>{
 const budget={...DEFAULT_BUDGET,...(opts.budget||{})};const t0=Date.now();
 const state={calls:0,steps:0};const log:CallLog[]=[];const prints:string[]=[];
 const result=(more:Partial<RunResult>):RunResult=>({ok:false,calls:state.calls,steps:state.steps,ms:Date.now()-t0,log,prints,...more});
 let ast:Node[];try{ast=parse(src);}catch(e){const x=e as ScriptError;return result({error:{line:x.line||1,message:x.message}});}
 const fns=new Map<string,Fn>();
 const tick=(line:number)=>{
  if(++state.steps>budget.maxSteps)throw new ScriptError('The run passed its budget of '+budget.maxSteps+' steps (a loop that does not end?).',line);
  if((state.steps&255)===0){if(Date.now()-t0>budget.maxMs)throw new ScriptError('The run passed its time budget of '+Math.round(budget.maxMs/1000)+' seconds.',line);
   if(opts.signal?.aborted)throw new ScriptError('The run was cancelled.',line);}
 };
 const lookup=(sc:Scope,n:string,line:number):Value=>{const s=sc.find(n);if(!s)throw new ScriptError('"'+n+'" is not set.',line);return s.vars.get(n)!;};
 const field=(o:Value,k:string,line:number):Value=>{
  if(BLOCKED.has(k))throw new ScriptError('The field "'+k+'" cannot be read.',line);
  if(o===null)throw new ScriptError('Cannot read "'+k+'" of nothing (null).',line);
  if(Array.isArray(o)){if(k==='length'||k==='count')return o.length;throw new ScriptError('A list has no field "'+k+'" (use len(list) or list[0]).',line);}
  if(typeof o==='string'){if(k==='length')return o.length;throw new ScriptError('A text has no field "'+k+'".',line);}
  if(typeof o!=='object')throw new ScriptError('A '+typeOf(o)+' has no field "'+k+'".',line);
  return Object.prototype.hasOwnProperty.call(o,k)?(o as {[k:string]:Value})[k]:null;
 };
 const builtin=async(nm:string,a:Value[],line:number,sc:Scope):Promise<Value>=>{
  const num=(v:Value,what:string)=>{if(typeof v!=='number')throw new ScriptError(nm+': '+what+' must be a number.',line);return v;};
  const list=(v:Value)=>{if(!Array.isArray(v))throw new ScriptError(nm+' takes a list.',line);return v;};
  const text=(v:Value)=>{if(typeof v!=='string')throw new ScriptError(nm+' takes a text.',line);return v;};
  switch(nm){
   case 'len':return a[0]===null?0:Array.isArray(a[0])||typeof a[0]==='string'?a[0].length:typeof a[0]==='object'?Object.keys(a[0] as object).length:0;
   case 'range':{const from=a.length>1?num(a[0],'from'):0,to=num(a.length>1?a[1]:a[0],'to'),step=a.length>2?num(a[2],'step'):1;if(!step)throw new ScriptError('range: step cannot be 0.',line);
    const n=Math.max(0,Math.ceil((to-from)/step));if(n>1_000_000)throw new ScriptError('range: at most 1,000,000 items.',line);return Array.from({length:n},(_,i)=>from+i*step);}
   case 'keys':return a[0]&&typeof a[0]==='object'&&!Array.isArray(a[0])?Object.keys(a[0]):[];
   case 'values':return a[0]&&typeof a[0]==='object'&&!Array.isArray(a[0])?Object.values(a[0]):[];
   case 'str':return typeof a[0]==='string'?a[0]:JSON.stringify(a[0]);
   case 'num':{const v=a[0];if(typeof v==='number')return v;if(typeof v==='string'&&v.trim()!==''&&Number.isFinite(Number(v.replace(/,/g,''))))return Number(v.replace(/,/g,''));return null;}
   case 'round':{const d=a.length>1?num(a[1],'digits'):0;const f=10**d;return Math.round(num(a[0],'value')*f)/f;}
   case 'floor':return Math.floor(num(a[0],'value'));case 'ceil':return Math.ceil(num(a[0],'value'));case 'abs':return Math.abs(num(a[0],'value'));
   case 'min':case 'max':case 'sum':{const xs=(a.length===1&&Array.isArray(a[0])?a[0]:a).filter((x):x is number=>typeof x==='number');
    if(nm==='sum')return xs.reduce((p,q)=>p+q,0);if(!xs.length)return null;return nm==='min'?Math.min(...xs):Math.max(...xs);}
   case 'contains':return Array.isArray(a[0])?a[0].some(x=>same(x,a[1])):typeof a[0]==='string'?a[0].includes(String(a[1])):a[0]&&typeof a[0]==='object'?Object.prototype.hasOwnProperty.call(a[0],String(a[1])):false;
   case 'join':return list(a[0]).map(x=>typeof x==='string'?x:JSON.stringify(x)).join(a.length>1?String(a[1]):', ');
   case 'split':return text(a[0]).split(a.length>1?String(a[1]):',');
   case 'lower':return text(a[0]).toLowerCase();case 'upper':return text(a[0]).toUpperCase();case 'trim':return text(a[0]).trim();
   case 'slice':{const v=a[0];if(!Array.isArray(v)&&typeof v!=='string')throw new ScriptError('slice takes a list or a text.',line);return v.slice(a.length>1?num(a[1],'from'):0,a.length>2&&a[2]!==null?num(a[2],'to'):undefined) as Value;}
   case 'sort':{const key=a.length>1?String(a[1]):'';const desc=a[2]===true||a[2]==='desc';const of=(x:Value)=>key?field(x,key,line):x;
    return [...list(a[0])].sort((x,y)=>{const p=of(x),q=of(y);const r=typeof p==='number'&&typeof q==='number'?p-q:String(p??'').localeCompare(String(q??''));return desc?-r:r;});}
   case 'unique':{const seen=new Set<string>();return list(a[0]).filter(x=>{const k=JSON.stringify(x);if(seen.has(k))return false;seen.add(k);return true;});}
   case 'entries':return a[0]&&typeof a[0]==='object'&&!Array.isArray(a[0])?Object.entries(a[0]).map(([k,v])=>[k,v] as Value):[];
   case 'json':return JSON.stringify(a[0]??null);
   case 'parse':{try{return JSON.parse(text(a[0])) as Value;}catch{throw new ScriptError('parse: the text is not JSON.',line);}}
   case 'int':{const v=typeof a[0]==='number'?a[0]:Number(String(a[0]??'').replace(/,/g,''));return Number.isFinite(v)?Math.trunc(v):null;}
   case 'isList':return Array.isArray(a[0]);case 'ms':return Date.now();
   case 'push':{const l=list(a[0]);if(l.length>=1_000_000)throw new ScriptError('push: a list holds at most 1,000,000 items.',line);l.push(a[1]??null);return l;}
   case 'now':return new Date().toISOString();case 'today':return new Date().toISOString().slice(0,10);
   case 'type':return typeOf(a[0]??null);
   case 'print':{if(prints.length<200)prints.push(a.map(x=>typeof x==='string'?x:brief(x)).join(' ').slice(0,1000));return null;}
   case 'stop':throw new Signal('stop',a[1]??null,String(a[0]??'stopped'));
   case 'run':{const id=String(a[0]||'');const depth=opts.depth||0;if(depth>=5)throw new ScriptError('Jobs call each other more than 5 deep.',line);
    const other=host.job?await host.job(id):null;if(other===null)throw new ScriptError('No job "'+id+'".',line);
    const r=await run(other,{...host,call:(t,x,l)=>call(t,x,line,'run('+id+'):'+l)},{args:a[1]??null,budget:{maxCalls:budget.maxCalls-state.calls,maxSteps:budget.maxSteps-state.steps,maxMs:Math.max(1000,budget.maxMs-(Date.now()-t0))},signal:opts.signal,depth:depth+1});
    state.steps+=r.steps;for(const x of r.prints)if(prints.length<200)prints.push(x);
    if(r.stopped)throw new Signal('stop',r.stopped.evidence??null,r.stopped.reason);
    if(!r.ok)throw new ScriptError('Job "'+id+'" failed at its line '+(r.error?.line||0)+': '+(r.error?.message||''),line);
    return r.returned??null;}
  }
  void sc;throw new ScriptError('"'+nm+'" is not a function.',line);
 };
 // One tool call: counted against the budget and logged with its line.
 const call=async(tool:string,args:Value,line:number,via=''):Promise<Value>=>{
  if(!host.tools.includes(tool)&&!tool.startsWith('super.'))throw new ScriptError('"'+tool+'" is not one of your tools.',line);
  if(++state.calls>budget.maxCalls)throw new ScriptError('The run passed its budget of '+budget.maxCalls+' tool calls.',line);
  if(Date.now()-t0>budget.maxMs)throw new ScriptError('The run passed its time budget of '+Math.round(budget.maxMs/1000)+' seconds.',line);
  if(opts.signal?.aborted)throw new ScriptError('The run was cancelled.',line);
  const s=Date.now();
  // What leaves the run is data: a function among the arguments goes as the text "[function]".
  try{const out=await host.call(tool,JSON.parse(JSON.stringify(args??null)) as Value,line);const v=(out===undefined?null:out) as Value;
   if(log.length<2000)log.push({line,tool:via?tool+' ('+via+')':tool,ms:Date.now()-s,ok:true,summary:brief(v)});return v;}
  catch(e){const message=String((e as Error)?.message||e).slice(0,1000);if(log.length<2000)log.push({line,tool,ms:Date.now()-s,ok:false,error:message});throw new ScriptError(tool+' failed: '+message,line);}
 };
 // The objects this run holds: which class each is of, and its id. (Kept beside the values, so it never reaches the data.)
 const marks=new WeakMap<object,{cls:string;id:string}>();
 const mark=(v:Value,cls:string,id:unknown)=>{if(v&&typeof v==='object'&&!Array.isArray(v)&&id!==undefined&&id!==null&&id!=='')marks.set(v,{cls,id:String(id)});};
 const markResult=(tool:string,args:Value,v:Value)=>{const cut=tool.indexOf('.'),cls=tool.slice(0,cut),action=tool.slice(cut+1);const a=(args&&typeof args==='object'&&!Array.isArray(args)?args:{}) as {[k:string]:Value};
  if(v&&typeof v==='object'&&!Array.isArray(v)){const o=v as {[k:string]:Value};
   if(action==='get'||action==='create'||action==='update')mark(v,cls,o.id??a.id);
   else if(action==='list'&&Array.isArray(o.rows))for(const r of o.rows)if(r&&typeof r==='object'&&!Array.isArray(r))mark(r,cls,(r as {[k:string]:Value}).id);}
  return v;};
 const plain=(v:Value):v is {[k:string]:Value}=>!!v&&typeof v==='object'&&!Array.isArray(v)&&!marks.has(v);
 // The arguments of a call as the one object a method takes: {…} as written; one object of a class as its id; one text
 // or number as the id; otherwise by the method's declared parameters, in order.
 const named=async(tool:string,args:Value[],line:number,skipId=false):Promise<{[k:string]:Value}>=>{
  if(!args.length)return {};
  if(args.length===1&&plain(args[0]))return {...args[0]};
  const params=host.params?await host.params(tool):null;
  if(params&&params.length){if(args.length>params.length)throw new ScriptError(tool+' takes '+params.length+' argument'+(params.length>1?'s':'')+' ('+params.join(', ')+').',line);
   return Object.fromEntries(args.map((v,i)=>[params[i],v]));}
  if(args.length===1&&!skipId){const v=args[0];const m=v&&typeof v==='object'?marks.get(v):null;if(m)return {id:m.id};if(typeof v==='string'||typeof v==='number')return {id:String(v)};}
  throw new ScriptError(tool+': give its arguments as one object, {name: value, …}.',line);};
 const callFn=async(f:Closure,args:Value[],line:number):Promise<Value>=>{
  const inner=new Scope(f.scope as Scope);f.params.forEach((pn,i)=>inner.vars.set(pn,args[i]??null));
  if(++depthNow>200){depthNow--;throw new ScriptError('Functions call each other more than 200 deep.',line);}
  try{await execBlock(f.body,inner);}catch(e){if(e instanceof Signal&&e.kind==='return')return e.value??null;throw e;}finally{depthNow--;}
  return null;};
 // What lists, texts and numbers can do, under the names other languages give them: list.map(x => …), text.trim().
 const valueMethod=async(o:Value,nm:string,a:Value[],line:number,sc:Scope):Promise<Value>=>{
  const f=(what:string):Closure=>{if(!((a[0] as unknown) instanceof Closure))throw new ScriptError(what+' takes a function, for example x => x.id.',line);return a[0] as unknown as Closure;};
  if(nm==='toString')return typeof o==='string'?o:JSON.stringify(o);
  if(Array.isArray(o)){const items=[...o];
   switch(nm){
    case 'push':{if(o.length+a.length>1_000_000)throw new ScriptError('push: a list holds at most 1,000,000 items.',line);o.push(...a);return o.length;}
    case 'pop':return o.pop()??null;case 'shift':return o.shift()??null;
    case 'map':{const g=f('map');const out:Value[]=[];let i=0;for(const x of items){tick(line);out.push(await callFn(g,[x,i++],line));}return out;}
    case 'filter':{const g=f('filter');const out:Value[]=[];let i=0;for(const x of items){tick(line);if(truthy(await callFn(g,[x,i++],line)))out.push(x);}return out;}
    case 'find':{const g=f('find');let i=0;for(const x of items){tick(line);if(truthy(await callFn(g,[x,i++],line)))return x;}return null;}
    case 'findIndex':{const g=f('findIndex');let i=0;for(const x of items){tick(line);if(truthy(await callFn(g,[x,i],line)))return i;i++;}return -1;}
    case 'some':{const g=f('some');for(const x of items){tick(line);if(truthy(await callFn(g,[x],line)))return true;}return false;}
    case 'every':{const g=f('every');for(const x of items){tick(line);if(!truthy(await callFn(g,[x],line)))return false;}return true;}
    case 'forEach':{const g=f('forEach');let i=0;for(const x of items){tick(line);await callFn(g,[x,i++],line);}return null;}
    case 'reduce':{const g=f('reduce');let acc=a.length>1?a[1]:(items[0]??null);for(let i=a.length>1?0:1;i<items.length;i++){tick(line);acc=await callFn(g,[acc,items[i],i],line);}return acc;}
    case 'includes':return o.some(x=>same(x,a[0]??null));case 'indexOf':return o.findIndex(x=>same(x,a[0]??null));
    case 'join':return builtin('join',[o,...a],line,sc);case 'slice':return builtin('slice',[o,...a],line,sc);
    case 'concat':return [...o,...a.flatMap(x=>Array.isArray(x)?x:[x])];case 'reverse':return items.reverse();case 'flat':return o.flatMap(x=>Array.isArray(x)?x:[x]);
    case 'sort':{if(!a.length)return builtin('sort',[o],line,sc);const g=f('sort');
     // Sorted by the function's answer (below 0: the first comes first), one comparison at a time.
     const out:Value[]=[];for(const x of items){let lo=0,hi=out.length;while(lo<hi){tick(line);const mid=(lo+hi)>>1;const r=await callFn(g,[x,out[mid]],line);if(typeof r==='number'&&r<0)hi=mid;else lo=mid+1;}out.splice(lo,0,x);}
     o.splice(0,o.length,...out);return o;}
   }
   throw new ScriptError('A list has no method "'+nm+'" (it has map, filter, find, some, every, forEach, reduce, includes, indexOf, join, slice, concat, reverse, sort, push, pop).',line);}
  if(typeof o==='string'){const t=(v:Value)=>typeof v==='string'?v:String(v??'');
   switch(nm){
    case 'toLowerCase':return o.toLowerCase();case 'toUpperCase':return o.toUpperCase();case 'trim':return o.trim();
    case 'split':return o.split(a.length?t(a[0]):',');case 'includes':return o.includes(t(a[0]));case 'startsWith':return o.startsWith(t(a[0]));case 'endsWith':return o.endsWith(t(a[0]));
    case 'indexOf':return o.indexOf(t(a[0]));case 'replace':return o.replace(t(a[0]),()=>t(a[1]));case 'replaceAll':return o.split(t(a[0])).join(t(a[1]));
    case 'slice':case 'substring':return builtin('slice',[o,...a],line,sc);case 'padStart':return o.padStart(Number(a[0])||0,a.length>1?t(a[1]):' ');case 'padEnd':return o.padEnd(Number(a[0])||0,a.length>1?t(a[1]):' ');
   }
   throw new ScriptError('A text has no method "'+nm+'" (it has toLowerCase, toUpperCase, trim, split, includes, startsWith, endsWith, indexOf, replace, replaceAll, slice).',line);}
  if(typeof o==='number'&&nm==='toFixed')return o.toFixed(Math.max(0,Math.min(20,Number(a[0])||0)));
  if(o&&typeof o==='object'){const g=Object.prototype.hasOwnProperty.call(o,nm)?(o as {[k:string]:Value})[nm]:null;if((g as unknown) instanceof Closure)return callFn(g as unknown as Closure,a,line);}
  throw new ScriptError('"'+nm+'" is called on a '+typeOf(o)+' that is not an object of a class: methods are called on what <class>.get, list, create or new give back (a function is called as '+nm+'(value)).',line);};
 const evalNode=async(n:Node,sc:Scope):Promise<Value>=>{
  tick(n.line);
  switch(n.k){
   case 'lit':return n.value as Value;
   case 'var':return lookup(sc,String(n.name),n.line);
   case 'list':{const out:Value[]=[];for(const x of n.items as Node[])out.push(await evalNode(x,sc));return out;}
   case 'object':{const out:{[k:string]:Value}={};for(const f of n.fields as {key:string;value:Node}[]){if(BLOCKED.has(f.key))throw new ScriptError('The field "'+f.key+'" cannot be set.',n.line);out[f.key]=await evalNode(f.value,sc);}return out;}
   case 'member':{const o=await evalNode(n.object as Node,sc);if(o===null&&n.opt)return null;return field(o,String(n.name),n.line);}
   case 'lambda':return new Closure(n.params as string[],n.body as Node[],sc) as unknown as Value;
   case 'index':{const o=await evalNode(n.object as Node,sc),i=await evalNode(n.index as Node,sc);
    if(Array.isArray(o)){if(typeof i!=='number')throw new ScriptError('A list is read by position (a number).',n.line);const v=o[i<0?o.length+i:i];return v===undefined?null:v;}
    if(typeof o==='string'){const c=o[typeof i==='number'?(i<0?o.length+i:i):-1];return c===undefined?null:c;}
    return field(o,String(i),n.line);}
   case 'un':{const v=await evalNode(n.value as Node,sc);if(n.op==='!')return !truthy(v);
    if(n.op==='typeof'){const t=typeOf(v);return t==='text'?'string':t==='list'||t==='null'?'object':t;}if(typeof v!=='number')throw new ScriptError('"-" needs a number.',n.line);return -v;}
   case 'cond':return truthy(await evalNode(n.cond as Node,sc))?evalNode(n.then as Node,sc):evalNode(n.other as Node,sc);
   case 'bin':{const op=String(n.op);const l=await evalNode(n.left as Node,sc);
    if(op==='&&')return truthy(l)?evalNode(n.right as Node,sc):l;
    if(op==='||')return truthy(l)?l:evalNode(n.right as Node,sc);
    if(op==='??')return l!==null?l:evalNode(n.right as Node,sc);
    const r=await evalNode(n.right as Node,sc);
    if(op==='==')return same(l,r);if(op==='!=')return !same(l,r);
    if(op==='+'){if(typeof l==='number'&&typeof r==='number')return l+r;if(typeof l==='string'||typeof r==='string')return (typeof l==='string'?l:brief(l))+(typeof r==='string'?r:brief(r));
     if(Array.isArray(l)&&Array.isArray(r))return [...l,...r];throw new ScriptError('"+" joins two numbers, two lists, or a text with anything.',n.line);}
    if(op==='<'||op==='<='||op==='>'||op==='>='){
     if(!((typeof l==='number'&&typeof r==='number')||(typeof l==='string'&&typeof r==='string')))throw new ScriptError('"'+op+'" compares two numbers or two texts (got '+typeOf(l)+' and '+typeOf(r)+').',n.line);
     return op==='<'?l<r:op==='<='?l<=r:op==='>'?l>r:l>=r;}
    if(typeof l!=='number'||typeof r!=='number')throw new ScriptError('"'+op+'" needs two numbers (got '+typeOf(l)+' and '+typeOf(r)+').',n.line);
    if((op==='/'||op==='%')&&r===0)throw new ScriptError('Division by zero.',n.line);
    return op==='-'?l-r:op==='*'?l*r:op==='/'?l/r:l%r;}
   case 'new':{const tool=String(n.cls)+'.create';const args:Value[]=[];for(const a of n.args as Node[])args.push(await evalNode(a,sc));
    if(n.cls==='Error')return {message:typeof args[0]==='string'?args[0]:brief(args[0]??null)};
    const f=(plain(args[0]??null)?{...(args[0] as {[k:string]:Value})}:{}) as {[k:string]:Value};const id=f.id;delete f.id;
    if(args.length&&!plain(args[0]))throw new ScriptError('new '+String(n.cls)+'({field: value, …}, "why") takes the fields as an object.',n.line);
    const a:{[k:string]:Value}={data:f,reason:typeof args[1]==='string'&&args[1]?args[1]:'created'};if(id!==undefined&&id!==null)a.id=id;
    return markResult(tool,a,await call(tool,a,n.line));}
   case 'call':{const path=pathOf(n.callee as Node);const root=path.split('.')[0];const callee=n.callee as Node;
    const args:Value[]=[];
    // A method called on an object the run holds: b.raise(2) is <its class>.raise({id, …}).
    if(callee.k==='member'&&!(path&&!sc.find(root))){
     const o=await evalNode(callee.object as Node,sc);const m=o&&typeof o==='object'?marks.get(o):null;const nm=String(callee.name);
     for(const a of n.args as Node[])args.push(await evalNode(a,sc));
     if(!m)return valueMethod(o,nm,args,n.line,sc);
     const tool=m.cls+'.'+nm;
     const a={...await named(tool,args,n.line,true),id:m.id};return markResult(tool,a,await call(tool,a,n.line));}
    // A value that is a function: f(x), (x => x * 2)(4).
    if(!path||sc.find(root)){const g=await evalNode(callee,sc);for(const a of n.args as Node[])args.push(await evalNode(a,sc));
     if((g as unknown) instanceof Closure)return callFn(g as unknown as Closure,args,n.line);throw new ScriptError((path?'"'+path+'"':'This')+' is a '+typeOf(g)+', not a function.',n.line);}
    for(const a of n.args as Node[])args.push(await evalNode(a,sc));
    if(ALSO[path])return builtin(ALSO[path],args,n.line,sc);
    if(path.includes('.')){const a=await named(path,args,n.line);return markResult(path,a,await call(path,a,n.line));}
    const f=fns.get(path);
    if(f){const inner=new Scope(globalScope);f.params.forEach((pn,i)=>inner.vars.set(pn,args[i]??null));
     if(++depthNow>200){depthNow--;throw new ScriptError('Functions call each other more than 200 deep.',n.line);}
     try{await execBlock(f.body,inner);}catch(e){if(e instanceof Signal&&e.kind==='return')return e.value??null;throw e;}finally{depthNow--;}
     return null;}
    return builtin(path,args,n.line,sc);}
  }
  throw new ScriptError('Cannot evaluate this.',n.line);
 };
 let depthNow=0;
 const assign=async(target:Node,value:Value,sc:Scope)=>{
  if(target.k==='var'){const s=sc.find(String(target.name));(s||sc).vars.set(String(target.name),value);return;}
  const o=await evalNode(target.object as Node,sc);
  if(target.k==='member'){const k=String(target.name);if(BLOCKED.has(k)||o===null||typeof o!=='object'||Array.isArray(o))throw new ScriptError('Only a field of an object can be set.',target.line);(o as {[k:string]:Value})[k]=value;return;}
  const i=await evalNode(target.index as Node,sc);
  if(Array.isArray(o)){if(typeof i!=='number'||i<0||i>o.length||!Number.isInteger(i))throw new ScriptError('A list item is set by its position (0 to the list\'s length).',target.line);o[i]=value;return;}
  if(o===null||typeof o!=='object'||BLOCKED.has(String(i)))throw new ScriptError('Only an item of a list or a field of an object can be set.',target.line);
  (o as {[k:string]:Value})[String(i)]=value;
 };
 const execBlock=async(body:Node[],sc:Scope)=>{for(const s of body)await exec(s,sc);};
 const exec=async(n:Node,sc:Scope):Promise<void>=>{
  tick(n.line);
  switch(n.k){
   case 'let':sc.vars.set(String(n.name),await evalNode(n.value as Node,sc));return;
   case 'assign':await assign(n.target as Node,await evalNode(n.value as Node,sc),sc);return;
   case 'expr':await evalNode(n.value as Node,sc);return;
   case 'if':if(truthy(await evalNode(n.cond as Node,sc)))await execBlock(n.then as Node[],new Scope(sc));else if(n.other)await execBlock(n.other as Node[],new Scope(sc));return;
   case 'for':{const it=await evalNode(n.iter as Node,sc);const items=Array.isArray(it)?it:it&&typeof it==='object'?Object.keys(it):null;
    if(!items)throw new ScriptError('for … of needs a list (or an object, for its field names); got '+typeOf(it)+'.',n.line);
    for(const x of [...items]){const inner=new Scope(sc);inner.vars.set(String(n.name),x);
     try{await execBlock(n.body as Node[],inner);}catch(e){if(e instanceof Signal&&e.kind==='break')break;if(e instanceof Signal&&e.kind==='continue')continue;throw e;}}
    return;}
   case 'cfor':{const inner=new Scope(sc);await exec(n.init as Node,inner);
    while(truthy(await evalNode(n.cond as Node,inner))){
     try{await execBlock(n.body as Node[],new Scope(inner));}catch(e){if(e instanceof Signal&&e.kind==='break')break;if(!(e instanceof Signal&&e.kind==='continue'))throw e;}
     await exec(n.step as Node,inner);}
    return;}
   case 'throw':{const v=await evalNode(n.value as Node,sc);const m=v&&typeof v==='object'&&!Array.isArray(v)&&typeof (v as {[k:string]:Value}).message==='string'?String((v as {[k:string]:Value}).message):typeof v==='string'?v:brief(v);throw new ScriptError(m||'thrown',n.line);}
   case 'while':while(truthy(await evalNode(n.cond as Node,sc))){
     try{await execBlock(n.body as Node[],new Scope(sc));}catch(e){if(e instanceof Signal&&e.kind==='break')break;if(e instanceof Signal&&e.kind==='continue')continue;throw e;}}
    return;
   case 'break':throw new Signal('break');
   case 'continue':throw new Signal('continue');
   case 'return':throw new Signal('return',n.value?await evalNode(n.value as Node,sc):null);
   case 'try':try{await execBlock(n.body as Node[],new Scope(sc));}
    catch(e){
     if(!n.handler)throw e;
     // Control flow, stop() and a spent budget pass through: only failures are caught.
     if(e instanceof Signal)throw e;
     const x=e as ScriptError;if(/passed its (budget|time budget)|was cancelled/.test(String(x?.message)))throw e;
     const inner=new Scope(sc);if(n.err)inner.vars.set(String(n.err),{message:String(x?.message||e),line:Number(x?.line||n.line)});
     await execBlock(n.handler as Node[],inner);}
    finally{if(n.fin)await execBlock(n.fin as Node[],new Scope(sc));}
    return;
   case 'fn':return;
  }
  throw new ScriptError('Cannot run this.',n.line);
 };
 const globalScope=new Scope(null);globalScope.vars.set('args',opts.args??null);
 {const a=opts.args as {[k:string]:Value}|null;if(a&&typeof a==='object'&&!Array.isArray(a)&&typeof a.class==='string')mark(a.this??null,a.class,a.id);}
 for(const n of ast)if(n.k==='fn')fns.set(String(n.name),{params:n.params as string[],body:n.body as Node[]});
 try{await execBlock(ast,globalScope);return result({ok:true,returned:null});}
 catch(e){
  if(e instanceof Signal){
   if(e.kind==='return')return result({ok:true,returned:e.value??null});
   if(e.kind==='stop')return result({ok:false,stopped:{reason:e.reason||'stopped',evidence:e.value??null}});
   return result({error:{line:0,message:'"'+e.kind+'" outside a loop.'}});}
  const x=e as ScriptError;return result({error:{line:Number(x?.line||0),message:String(x?.message||e)}});
 }
}
