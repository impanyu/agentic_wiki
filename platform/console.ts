// The console: the platform's page for people. One self-contained page (no build step, nothing fetched from
// elsewhere). It has no power of its own: everything it does is one of the platform's calls — POST /run (the shell),
// POST /call (one method), GET /classes, GET /me — made as the user whose key was entered, so what a person can do
// here is exactly what that user may do. With no agent, this page (or the same calls from a program) is how the
// platform is run: classes, objects, jobs, queues, change records, users.
// The page's script is written without template texts, so it can be kept here as one text.
export const CONSOLE_HTML=String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Platform console</title>
<style>
:root{--bg:#fff;--fg:#1c1e21;--muted:#666d76;--line:#d9dde3;--soft:#f4f6f8;--accent:#1f5fbf;--bad:#b3261e;--good:#1b7f3b;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
@media (prefers-color-scheme:dark){:root{--bg:#15171a;--fg:#e6e8eb;--muted:#9aa3ad;--line:#2c3138;--soft:#1d2024;--accent:#7fb0ff;--bad:#ff8a80;--good:#6fd08c}}
*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;background:var(--bg);color:var(--fg)}
header{display:flex;gap:12px;align-items:center;padding:10px 16px;border-bottom:1px solid var(--line)}
header b{font-size:15px}header .who{margin-left:auto;color:var(--muted);font-size:13px}
nav{display:flex;gap:2px;padding:0 12px;border-bottom:1px solid var(--line);flex-wrap:wrap}
nav button{border:0;background:none;color:var(--muted);padding:9px 12px;font:inherit;cursor:pointer;border-bottom:2px solid transparent}
nav button.on{color:var(--fg);border-bottom-color:var(--accent)}
main{padding:16px;max-width:1200px;margin:0 auto}
h2{font-size:16px;margin:0 0 10px}h3{font-size:14px;margin:18px 0 6px}
p.note{color:var(--muted);margin:0 0 12px;max-width:80ch}
button.act,input,select,textarea{font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:6px 9px}
button.act{cursor:pointer;background:var(--soft)}button.act.primary{background:var(--accent);border-color:var(--accent);color:#fff}
button.act.danger{color:var(--bad)}button.act:disabled{opacity:.5;cursor:default}
textarea{width:100%;font-family:var(--mono);font-size:13px;tab-size:2}
pre{font-family:var(--mono);font-size:12.5px;background:var(--soft);border:1px solid var(--line);border-radius:6px;padding:10px;overflow:auto;white-space:pre-wrap;word-break:break-word;margin:8px 0;max-height:420px}
pre.err{color:var(--bad)}
table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--muted);font-weight:600;white-space:nowrap}td{max-width:340px;overflow:hidden;text-overflow:ellipsis}
tr.pick{cursor:pointer}tr.pick:hover{background:var(--soft)}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}.grow{flex:1;min-width:160px}
.cols{display:grid;grid-template-columns:260px 1fr;gap:20px}@media (max-width:800px){.cols{grid-template-columns:1fr}}
.list{border:1px solid var(--line);border-radius:6px;max-height:70vh;overflow:auto}
.list div.h{padding:6px 10px;font-size:12px;color:var(--muted);background:var(--soft);border-bottom:1px solid var(--line);position:sticky;top:0}
.list a{display:block;padding:6px 10px;color:inherit;text-decoration:none;border-bottom:1px solid var(--line);cursor:pointer}
.list a.on{background:var(--soft);font-weight:600}.list a small{color:var(--muted);font-weight:400}
.tag{display:inline-block;font-size:11px;padding:1px 6px;border-radius:9px;border:1px solid var(--line);color:var(--muted);margin-left:6px}
label{display:block;font-size:12px;color:var(--muted);margin:8px 0 3px}
.card{border:1px solid var(--line);border-radius:8px;padding:12px;margin:10px 0}
.ok{color:var(--good)}.bad{color:var(--bad)}.muted{color:var(--muted)}
.said{font-size:12px;color:var(--muted);font-family:var(--mono);margin:6px 0}
#signin{max-width:460px;margin:12vh auto;padding:0 16px}
</style></head><body>
<div id="signin" hidden>
 <h2>Platform console</h2>
 <p class="note">Enter your key. It stays in this tab only and is sent with each call to this server.</p>
 <div class="row"><input id="key" class="grow" type="password" placeholder="adp_…" autocomplete="off"><button class="act primary" id="enter">Enter</button></div>
 <div id="signerr" class="bad"></div>
</div>
<div id="app" hidden>
 <header><b>Platform console</b><span class="who" id="who"></span><button class="act" id="leave">Leave</button></header>
 <nav id="nav"></nav>
 <main id="main"></main>
</div>
<script>
(function(){
'use strict';
var KEY=sessionStorage.getItem('adp_key')||'',ME=null,TAB='shell',CLASSES=[];
var $=function(id){return document.getElementById(id)};
// Building elements: text always goes in as text, never as markup.
function el(tag,attrs,kids){var e=document.createElement(tag);attrs=attrs||{};Object.keys(attrs).forEach(function(k){var v=attrs[k];if(v==null||v===false)return;if(k==='on')Object.keys(v).forEach(function(n){e.addEventListener(n,v[n])});else if(k==='text')e.textContent=v;else if(k==='value')e.value=v;else if(k==='checked'||k==='disabled'||k==='hidden')e[k]=!!v;else e.setAttribute(k,v)});
 (kids||[]).forEach(function(c){if(c==null)return;e.appendChild(typeof c==='string'?document.createTextNode(c):c)});return e}
function show(v){if(v===null||v===undefined)return '';if(typeof v==='string')return v;return JSON.stringify(v)}
function pretty(v){return typeof v==='string'?v:JSON.stringify(v,null,2)}
function ask(path,body){return fetch(path,{method:body?'POST':'GET',headers:{'authorization':'Bearer '+KEY,'content-type':'application/json'},body:body?JSON.stringify(body):undefined}).then(function(r){return r.json().then(function(j){j.status=r.status;return j})})}
// One method of one class. Fails with the platform's own words.
function call(method,args){return ask('/call',{method:method,args:args||{}}).then(function(j){if(!j.ok)throw new Error(j.error||'failed');return j.result})}
function run(source,args){return ask('/run',{source:source,args:args||null})}
function said(text){return el('div',{class:'said',text:'→ '+text})}
function fail(box,e){box.appendChild(el('pre',{class:'err',text:String(e&&e.message||e)}))}
function clear(n){while(n.firstChild)n.removeChild(n.firstChild);return n}
function table(rows,cols,pick){var t=el('table');if(!rows.length){return el('p',{class:'muted',text:'Nothing here.'})}
 cols=cols||Object.keys(rows.reduce(function(a,r){Object.keys(r).forEach(function(k){a[k]=1});return a},{})).slice(0,9);
 t.appendChild(el('tr',{},cols.map(function(c){return el('th',{text:c})})));
 rows.forEach(function(r){t.appendChild(el('tr',{class:pick?'pick':null,on:pick?{click:function(){pick(r)}}:null},cols.map(function(c){var s=show(r[c]);return el('td',{text:s.length>160?s.slice(0,160)+'…':s,title:s.length>160?s.slice(0,2000):null})})))});return t}
function reasonBox(){return el('input',{class:'grow',placeholder:'Why (every change names its reason)'})}
function needReason(inp){var v=inp.value.trim();if(v.length<3){inp.focus();throw new Error('Say why: every change names its reason.')}return v}

// ── signing in ──
function start(){if(!KEY){$('signin').hidden=false;$('app').hidden=true;return}
 ask('/me').then(function(j){if(!j.ok){KEY='';sessionStorage.removeItem('adp_key');$('signerr').textContent=j.error||'That key is not accepted.';return start()}
  ME=j;$('signin').hidden=true;$('app').hidden=false;$('who').textContent=j.who+' · '+(j.admin?'administrator':j.writes.length?'works in '+j.writes.join(', '):'member');nav();go(TAB)})
 .catch(function(e){$('signerr').textContent=String(e.message||e)})}
$('enter').addEventListener('click',function(){KEY=$('key').value.trim();sessionStorage.setItem('adp_key',KEY);$('key').value='';$('signerr').textContent='';start()});
$('key').addEventListener('keydown',function(e){if(e.key==='Enter')$('enter').click()});
$('leave').addEventListener('click',function(){KEY='';sessionStorage.removeItem('adp_key');ME=null;start()});
var TABS=[['shell','Shell'],['classes','Classes and objects'],['files','Files'],['sources','Sources'],['accounts','My accounts'],['jobs','Jobs'],['activity','Activity'],['users','Users']];
function nav(){var n=clear($('nav'));TABS.forEach(function(t){if(t[0]==='users'&&!ME.admin)return;if((t[0]==='shell'||t[0]==='files'||t[0]==='sources'||t[0]==='jobs')&&!ME.writes.length)return;n.appendChild(el('button',{text:t[1],class:TAB===t[0]?'on':null,on:{click:function(){go(t[0])}}}))})}
function go(tab){TAB=tab;if(tab==='shell'&&!ME.writes.length)TAB='classes';nav();var m=clear($('main'));({shell:shellTab,files:filesTab,sources:sourcesTab,accounts:accountsTab,classes:classesTab,jobs:jobsTab,activity:activityTab,users:usersTab})[TAB](m)}

// ── the shell ──
var HIST=[];try{HIST=JSON.parse(localStorage.getItem('adp_hist')||'[]')}catch(e){}
function shellTab(m){
 m.appendChild(el('h2',{text:'Shell'}));
 m.appendChild(el('p',{class:'note',text:'Write in the platform\'s language and run it as yourself. Everything the other tabs do can be written here: every form shows the line it runs. Ctrl/⌘ + Enter runs.'}));
 var ta=el('textarea',{rows:'12',spellcheck:'false',placeholder:'return item.list({where: {count: {lt: 5}}}).rows'});ta.value=HIST[0]||'';
 var out=el('div');var go=el('button',{class:'act primary',text:'Run'});
 var hist=el('select',{},[el('option',{value:'',text:'Earlier…'})].concat(HIST.map(function(h,i){return el('option',{value:String(i),text:h.replace(/\s+/g,' ').slice(0,90)})})));
 hist.addEventListener('change',function(){if(hist.value!=='')ta.value=HIST[Number(hist.value)]});
 function doRun(){var src=ta.value;if(!src.trim())return;go.disabled=true;clear(out);
  HIST=[src].concat(HIST.filter(function(h){return h!==src})).slice(0,30);try{localStorage.setItem('adp_hist',JSON.stringify(HIST))}catch(e){}
  run(src).then(function(j){go.disabled=false;
   out.appendChild(el('div',{class:'said',text:(j.ok?'done':'not done')+' · '+(j.calls||0)+' calls · '+(j.steps||0)+' steps · '+(j.ms||0)+' ms'}));
   (j.prints||[]).forEach(function(p){out.appendChild(el('pre',{text:p}))});
   out.appendChild(el('pre',{class:j.ok?null:'err',text:j.ok?pretty(j.result):j.error}))}).catch(function(e){go.disabled=false;fail(out,e)})}
 go.addEventListener('click',doRun);ta.addEventListener('keydown',function(e){if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();doRun()}
  if(e.key==='Tab'){e.preventDefault();var s=ta.selectionStart;ta.value=ta.value.slice(0,s)+'  '+ta.value.slice(ta.selectionEnd);ta.selectionStart=ta.selectionEnd=s+2}});
 m.appendChild(ta);m.appendChild(el('div',{class:'row'},[go,hist]));m.appendChild(out);
 var help=el('details',{},[el('summary',{text:'The language in a few lines'}),el('pre',{text:
  'class item {                      // a class: fields, then methods\n  @layer data\n  name: text, required, searchable "What it is called"   // marks: required, unique, indexed, searchable, semantic\n  supplier: ref supplier                                  // a relation every item has\n  count: number\n  method take(n) "Take some" {\n    if (n > this.count) { throw "only " + str(this.count) + " left" }\n    return self.update({id: args.id, data: {count: this.count - n}, reason: "taken"})\n  }\n  static method low(under) { return self.list({where: {count: {lt: under}}}).rows }\n}\njob data.restock every 1d { return item.low(5) }      // or: on item.changed\n\nDefine:   class.define({source: "<the text above>", reason: "why"})\nObjects:  new item({id: "bolt", name: "Bolt", count: 40}, "counted")\n          item.get({id: "bolt"}).take(3)      item.list({where: {...}, sort: "-count", limit: 20})\n          item.update({id, data: {...}, reason})   item.delete({id, reason})   item.history({id})\nFind:     item.list({q: "hex bolt"})   item.list({near: "something to hold wood"})   item.related({id: "bolt", depth: 2})\n          new link({from: "item:bolt", to: "item:nut", rel: "fits"}, "they go together")\nThe past: item.list({at: "-1d"})   item.restore({id, version: 2, reason})   task.undo({id, reason})\nMessages: message.send({topic: "item.low", target: "bolt", body: {...}})\nJobs:     job.list({})   job.run({id: "data.restock"})'})]);
 m.appendChild(help)}

// ── classes and objects ──
function loadClasses(){return ask('/classes').then(function(j){if(!j.ok)throw new Error(j.error);CLASSES=j.classes;return j})}
var TYPES=['text','number','date','flag','list','json','ref'];
function classesTab(m){
 m.appendChild(el('h2',{text:'Classes and objects'}));
 var left=el('div'),right=el('div');m.appendChild(el('div',{class:'cols'},[left,right]));
 function draw(sel){loadClasses().then(function(){clear(left);
  if(ME.writes.length)left.appendChild(el('div',{class:'row'},[el('button',{class:'act primary',text:'New class',on:{click:function(){newClass(right,draw)}}})]));
  var box=el('div',{class:'list'});var by={};CLASSES.forEach(function(c){(by[c.layer]=by[c.layer]||[]).push(c)});
  Object.keys(by).sort().forEach(function(l){box.appendChild(el('div',{class:'h',text:l}));by[l].forEach(function(c){
   box.appendChild(el('a',{class:c.class===sel?'on':null,on:{click:function(){draw(c.class);oneClass(right,c.class,draw)}}},[c.class+' ',el('small',{text:c.by==='agent'?'':'· '+c.by})]))})});
  left.appendChild(box)}).catch(function(e){fail(left,e)})}
 draw(null);right.appendChild(el('p',{class:'note',text:'Pick a class to see its fields, its methods and its objects, or make a new one.'}))}
function newClass(box,done){clear(box);box.appendChild(el('h3',{text:'New class'}));
 var name=el('input',{placeholder:'name (lowercase, underscores)'}),layer=el('select',{},ME.writes.map(function(l){return el('option',{value:l,text:l,selected:l==='data'?'':null})}));
 var title=el('input',{class:'grow',placeholder:'Its name for people'}),means=el('input',{class:'grow',placeholder:'What its objects are'}),parent=el('select',{},[el('option',{value:'',text:'(extends nothing)'})].concat(CLASSES.filter(function(c){return c.by==='agent'}).map(function(c){return el('option',{value:c.class,text:'extends '+c.class})})));
 var fields=el('div'),src=el('textarea',{rows:'9',spellcheck:'false'}),reason=reasonBox(),out=el('div');
 function addField(){var k=el('input',{placeholder:'field'}),t=el('select',{},TYPES.map(function(x){return el('option',{value:x,text:x})})),r=el('input',{type:'checkbox'}),sr=el('input',{type:'checkbox'}),mn=el('input',{class:'grow',placeholder:'what it means'});
  var row=el('div',{class:'row'},[k,t,el('label',{style:'margin:0'},[r,' required']),el('label',{style:'margin:0'},[sr,' searchable']),mn,el('button',{class:'act',text:'×',on:{click:function(){fields.removeChild(row);text()}}})]);row._v=function(){return {k:k.value.trim(),t:t.value,r:r.checked,s:sr.checked,m:mn.value.trim()}};
  [k,t,r,sr,mn].forEach(function(i){i.addEventListener('input',text)});fields.appendChild(row)}
 function q(s){return JSON.stringify(s)}
 function text(){var lines=['class '+(name.value.trim()||'name')+(parent.value?' extends '+parent.value:'')+' {','  @layer '+layer.value];
  if(title.value.trim())lines.push('  @title '+q(title.value.trim()));if(means.value.trim())lines.push('  @means '+q(means.value.trim()));
  Array.prototype.forEach.call(fields.children,function(row){var f=row._v();if(f.k)lines.push('  '+f.k+': '+f.t+(f.r?', required':'')+(f.s&&f.t==='text'?', searchable':'')+(f.m?' '+q(f.m):''))});lines.push('}');src.value=lines.join('\n')}
 [name,layer,title,means,parent].forEach(function(i){i.addEventListener('input',text)});
 box.appendChild(el('div',{class:'row'},[name,layer,parent]));box.appendChild(el('div',{class:'row'},[title,means]));
 box.appendChild(el('label',{text:'Fields'}));box.appendChild(fields);box.appendChild(el('div',{class:'row'},[el('button',{class:'act',text:'Add a field',on:{click:addField}})]));
 box.appendChild(el('label',{text:'The definition, in the platform\'s language (edit it freely: add methods here)'}));box.appendChild(src);
 box.appendChild(el('div',{class:'row'},[reason,el('button',{class:'act primary',text:'Define',on:{click:function(){clear(out);var why;try{why=needReason(reason)}catch(e){return fail(out,e)}
  out.appendChild(said('class.define({source, reason})'));
  call('class.define',{source:src.value,reason:why}).then(function(r){out.appendChild(el('pre',{text:pretty(r)}));if(r&&r.defined&&r.defined.length)done(r.defined[0].class||null)}).catch(function(e){fail(out,e)})}}})]));
 box.appendChild(out);addField();text()}
function oneClass(box,name,redraw){clear(box);ask('/classes?name='+encodeURIComponent(name)).then(function(c){if(!c.ok)throw new Error(c.error);
 box.appendChild(el('h3',{},[c.class,el('span',{class:'tag',text:c.layer}),el('span',{class:'tag',text:c.by==='agent'?'defined here':'the platform\'s'}),el('span',{class:'tag',text:(c.objects==null?'?':c.objects)+' objects'})]));
 if(c.means)box.appendChild(el('p',{class:'note',text:c.means}));
 box.appendChild(el('h3',{text:'Fields'}));box.appendChild(table(c.fields.map(function(f){return {field:f.key,type:f.type+(f.ref?' → '+f.ref:''),marks:[f.required?'required':'',f.unique?'unique':'',f.indexed?'indexed':'',f.searchable?'searchable':'',f.semantic?'semantic':''].filter(Boolean).join(', '),means:f.means||''}}),['field','type','marks','means']));
 if(c.actions&&c.actions.length){box.appendChild(el('h3',{text:'Methods'}));box.appendChild(table(c.actions.map(function(a){return {method:c.class+'.'+a.action,on:a.on,does:a.does||'',by:a.by}}),['method','on','does','by']))}
 var canWrite=ME.writes.indexOf(c.layer)>=0||ME.admin;
 if(c.by==='agent'&&canWrite){var why=reasonBox(),o2=el('div');box.appendChild(el('div',{class:'row'},[why,el('button',{class:'act danger',text:'Delete this class',on:{click:function(){clear(o2);try{var w=needReason(why);o2.appendChild(said('class.delete({id: "'+c.class+'", reason})'));call('class.delete',{id:c.class,reason:w}).then(function(){redraw(null);clear(box)}).catch(function(e){fail(o2,e)})}catch(e){fail(o2,e)}}}})]));box.appendChild(o2)}
 objects(box,c,canWrite)}).catch(function(e){fail(box,e)})}
function objects(box,c,canWrite){box.appendChild(el('h3',{text:'Objects'}));
 var semantic=c.fields.some(function(f){return f.semantic});
 var q=el('input',{placeholder:semantic?'words, or a meaning':'words',style:'width:170px'}),how=el('select',{},[el('option',{value:'q',text:'by words'})].concat(semantic?[el('option',{value:'near',text:'by meaning'})]:[]));
 var where=el('input',{class:'grow',placeholder:'where, as JSON: {"count": {"lt": 5}}'}),sort=el('input',{placeholder:'sort: -updated_at',style:'width:150px'}),at=el('input',{placeholder:'as of: -1d or a date',style:'width:150px'}),lst=el('div'),one=el('div');
 function load(){clear(lst);clear(one);var a={limit:50};try{if(where.value.trim())a.where=JSON.parse(where.value)}catch(e){return fail(lst,'where is not JSON: '+e.message)}
  if(q.value.trim())a[how.value]=q.value.trim();
  if(sort.value.trim())a.sort=sort.value.trim();if(at.value.trim())a.at=at.value.trim();
  lst.appendChild(said(c.class+'.list('+JSON.stringify(a)+')'));
  call(c.class+'.list',a).then(function(r){if(r.note)lst.appendChild(el('div',{class:'muted',text:r.note}));lst.appendChild(table(r.rows||[],null,function(row){edit(row)}));if(r.more)lst.appendChild(el('div',{class:'muted',text:'More: '+r.more}))}).catch(function(e){fail(lst,e)})}
 function form(row){var inputs={},wrap=el('div');c.fields.forEach(function(f){if(f.key==='id'&&row)return;if(f.by)return;
   var v=row?row[f.key]:undefined,i;
   if(f.type==='flag'){i=el('select',{},[['','(not set)'],['true','yes'],['false','no']].map(function(o){return el('option',{value:o[0],text:o[1]})}));i.value=v===true?'true':v===false?'false':''}
   else if(f.type==='json'||f.type==='list'){i=el('textarea',{rows:'2'});i.value=v===undefined||v===null?'':JSON.stringify(v)}
   else{i=el('input',{type:f.type==='number'?'number':'text',step:'any'});i.value=v===undefined||v===null?'':String(v)}
   i.style.width='100%';inputs[f.key]=[f,i];wrap.appendChild(el('label',{text:f.key+' · '+f.type+(f.required?' · required':'')+(f.means?' — '+f.means:'')}));wrap.appendChild(i)});
  wrap._data=function(){var d={},id;Object.keys(inputs).forEach(function(k){var f=inputs[k][0],s=inputs[k][1].value;if(k==='id'){id=s.trim()||undefined;return}
    if(s===''){if(row&&row[k]!==undefined&&row[k]!==null)d[k]=null;return}
    d[k]=f.type==='number'?Number(s):f.type==='flag'?s==='true':(f.type==='json'||f.type==='list')?JSON.parse(s):s});return {id:id,data:d}};return wrap}
 function edit(row){clear(one);var card=el('div',{class:'card'});one.appendChild(card);var f=form(row),why=reasonBox(),out=el('div');
  card.appendChild(el('h3',{text:row?c.class+' '+row.id+(row.version?' · version '+row.version:''):'New '+c.class}));card.appendChild(f);
  var acts=[why];
  if(canWrite){acts.push(el('button',{class:'act primary',text:row?'Save':'Create',on:{click:function(){clear(out);try{var w=needReason(why),v=f._data();
     var a=row?{id:row.id,data:v.data,reason:w}:{id:v.id,data:v.data,reason:w};out.appendChild(said(c.class+(row?'.update(':'.create(')+JSON.stringify(a)+')'));
     call(c.class+(row?'.update':'.create'),a).then(function(r){out.appendChild(el('pre',{text:pretty(r)}));load()}).catch(function(e){fail(out,e)})}catch(e){fail(out,e)}}}}));
   if(row)acts.push(el('button',{class:'act danger',text:'Delete',on:{click:function(){clear(out);try{var w=needReason(why);out.appendChild(said(c.class+'.delete({id: "'+row.id+'", reason})'));call(c.class+'.delete',{id:row.id,reason:w}).then(function(){load()}).catch(function(e){fail(out,e)})}catch(e){fail(out,e)}}}}))}
  if(row)acts.push(el('button',{class:'act',text:'History',on:{click:function(){clear(out);out.appendChild(said(c.class+'.history({id: "'+row.id+'"})'));call(c.class+'.history',{id:row.id}).then(function(h){
     out.appendChild(table((h.versions||[]).map(function(v){return {version:v.version,action:v.action,by:v.by,reason:v.reason,at:v.at,changes:v.changes}}),['version','action','by','reason','at','changes'],canWrite?function(v){try{var w=needReason(why);out.appendChild(said(c.class+'.restore({id, version: '+v.version+', reason})'));call(c.class+'.restore',{id:row.id,version:v.version,reason:w}).then(function(){load()}).catch(function(e){fail(out,e)})}catch(e){fail(out,e)}}:null));
     if(canWrite)out.appendChild(el('div',{class:'muted',text:'Click a version to put the object back to it (give a reason first).'}))}).catch(function(e){fail(out,e)})}}}));
  if(row)acts.push(el('button',{class:'act',text:'Related',on:{click:function(){clear(out);out.appendChild(said(c.class+'.related({id: "'+row.id+'", depth: 2})'));call(c.class+'.related',{id:row.id,depth:2}).then(function(r){
     out.appendChild(table((r.rows||[]).map(function(x){return {object:x['class']+':'+x.id,how:x.direction==='out'?'this → '+x.rel:x.rel+' → this',steps:x.depth,through:x.depth>1?x.via:''}}),['object','how','steps','through']))}).catch(function(e){fail(out,e)})}}}));
  card.appendChild(el('div',{class:'row'},acts));card.appendChild(out)}
 q.addEventListener('keydown',function(e){if(e.key==='Enter')load()});
 var bar=[q,how,where,sort,at,el('button',{class:'act',text:'List',on:{click:load}})];if(canWrite&&c.general&&c.general.write)bar.push(el('button',{class:'act primary',text:'New object',on:{click:function(){edit(null)}}}));
 box.appendChild(el('div',{class:'row'},bar));box.appendChild(lst);box.appendChild(one);load()}

// ── files ──
function filesTab(m){m.appendChild(el('h2',{text:'Files'}));
 m.appendChild(el('p',{class:'note',text:'Bring a table in from a file (CSV, JSON, JSON lines). The way in keeps the file; the platform reads its columns and writes a class from them; the data layer defines the class and takes the rows in. No model is used.'}));
 var pick=el('input',{type:'file',accept:'.csv,.tsv,.txt,.json,.jsonl,.ndjson'}),out=el('div'),lst=el('div');
 function list(){clear(lst);call('file.list',{sort:'-updated_at',limit:50}).then(function(r){lst.appendChild(el('h3',{text:'Files kept'}));lst.appendChild(table((r.rows||[]).map(function(x){return {id:x.id,name:x.name,format:x.format||'',rows:x.rows,size:x.size,updated_at:x.updated_at}}),['id','name','format','rows','size','updated_at'],function(x){inspect(x.id)}))}).catch(function(e){fail(lst,e)})}
 function inspect(id){clear(out);var cls=el('input',{placeholder:'class name (optional)'}),box=el('div');out.appendChild(el('div',{class:'row'},[el('b',{text:id}),cls,el('button',{class:'act',text:'Read it',on:{click:go}})]));out.appendChild(box);
  function go(){clear(box);var a={id:id};if(cls.value.trim())a['class']=cls.value.trim();box.appendChild(said('file.inspect('+JSON.stringify(a)+')'));
   call('file.inspect',a).then(function(r){
    box.appendChild(el('div',{class:'muted',text:r.rows+' rows · '+r.format+(r.separator?' · separated by '+r.separator:'')+' · '+r.key_note}));
    box.appendChild(table(r.columns.map(function(c){return {column:c.key,type:c.type,filled:c.filled+' of '+r.rows,different:c.distinct,sample:c.sample}}),['column','type','filled','different','sample']));
    var src=el('textarea',{rows:String(Math.min(18,r.columns.length+5)),spellcheck:'false'});src.value=r.definition;var why=reasonBox(),res=el('div');
    box.appendChild(el('label',{text:'The class written from the columns — read it and change what is not right'}));box.appendChild(src);
    function name(){var mm=/class\s+([a-z][a-z0-9_]*)/.exec(src.value);return mm?mm[1]:''}
    box.appendChild(el('div',{class:'row'},[why,
     el('button',{class:'act primary',text:'Define the class',on:{click:function(){clear(res);try{var w=needReason(why);res.appendChild(said('class.define({source, reason})'));call('class.define',{source:src.value,reason:w}).then(function(x){res.appendChild(el('pre',{text:pretty(x)}))}).catch(function(e){fail(res,e)})}catch(e){fail(res,e)}}}}),
     el('button',{class:'act',text:'Try the import',on:{click:function(){imp(true)}}}),el('button',{class:'act primary',text:'Import the rows',on:{click:function(){imp(false)}}})]));box.appendChild(res);
    function imp(dry){clear(res);try{var w=needReason(why),n=name();if(!n)throw new Error('The definition names no class.');var a2={file:id,reason:w};if(dry)a2.dry=true;res.appendChild(said(n+'.import('+JSON.stringify(a2)+')'));call(n+'.import',a2).then(function(x){res.appendChild(el('pre',{text:pretty(x)}))}).catch(function(e){fail(res,e)})}catch(e){fail(res,e)}}
   }).catch(function(e){fail(box,e)})}
  go()}
 var send=el('button',{class:'act primary',text:'Send the file',on:{click:function(){var fl=pick.files&&pick.files[0];if(!fl)return;clear(out);out.appendChild(said('POST /files?name='+fl.name));
  fetch('/files?name='+encodeURIComponent(fl.name),{method:'POST',headers:{authorization:'Bearer '+KEY},body:fl}).then(function(r){return r.json()}).then(function(j){if(!j.ok)throw new Error(j.error);list();inspect(j.file.id)}).catch(function(e){fail(out,e)})}}});
 m.appendChild(el('div',{class:'row'},[pick,send]));m.appendChild(out);m.appendChild(lst);list()}

// ── sources and feeds ──
function sourcesTab(m){m.appendChild(el('h2',{text:'Sources'}));
 m.appendChild(el('p',{class:'note',text:'A source is a place outside that data is asked from; it only knows how to be asked. A feed, written by the data layer, says which class the rows become. Both are objects: make and change them under Classes and objects (source, feed).'}));
 var left=el('div'),right=el('div');m.appendChild(el('div',{class:'cols'},[left,right]));
 function feeds(box,src){call('feed.list',src?{where:{source:src},limit:200}:{limit:200}).then(function(r){return call('feed.state',{}).then(function(st){var by={};(st.rows||[]).forEach(function(x){by[x.feed]=x});
   box.appendChild(el('h3',{text:src?'Feeds from this source':'Feeds'}));var out=el('div');
   box.appendChild(table((r.rows||[]).map(function(x){var l=by[x.id];return {id:x.id,'class':x['class'],from:x.source+'.'+x.operation,every:x.every||'by hand',status:x.status||'on',last:l?String(l.at).slice(0,16).replace('T',' ')+(l.ok?'':' · failed'):'never'}}),['id','class','from','every','status','last'],
    function(row){clear(out);var why=reasonBox();out.appendChild(el('div',{class:'row'},[el('b',{text:row.id}),why,
     el('button',{class:'act',text:'Try',on:{click:function(){run(true)}}}),el('button',{class:'act primary',text:'Run now',on:{click:function(){run(false)}}})]));var res=el('div');out.appendChild(res);
     function run(dry){clear(res);var a={id:row.id};if(dry)a.dry=true;if(why.value.trim())a.reason=why.value.trim();res.appendChild(said('feed.run('+JSON.stringify(a)+')'));call('feed.run',a).then(function(x){res.appendChild(el('pre',{text:pretty(x)}))}).catch(function(e){fail(res,e)})}
     if(by[row.id])out.appendChild(el('pre',{text:'last run: '+pretty(by[row.id].result)}))}));
   box.appendChild(out)})}).catch(function(e){fail(box,e)})}
 function show(sid){clear(right);call('source.get',{id:sid}).then(function(x){
   right.appendChild(el('h3',{text:(x.title||x.id)+' · '+(x.status||'trial')}));
   right.appendChild(el('div',{class:'muted',text:x.base+(x.licence?' · licence: '+x.licence:' · no licence said yet')+(x.per_user?' · asked with a user\'s own account':x.key_name?' · key: '+x.key_name:'')}));
   var conn=x.per_user?el('input',{placeholder:'connection, e.g. '+sid+'.<user>'}):null;
   var ops=x.operations||{},names=Object.keys(ops).sort();
   right.appendChild(table(names.map(function(n){var o=ops[n];return {operation:n,path:o.path,parameters:(o.params||[]).map(function(p){return p.name+(p.required?'*':'')}).join(', '),means:o.means||''}}),['operation','path','parameters','means']));
   if(names.length){var op=el('select',{},names.map(function(n){return el('option',{value:n,text:n})})),ps=el('input',{class:'grow',placeholder:'parameters, as JSON: {"year": 2026}'}),res=el('div');
    right.appendChild(el('div',{class:'row'},[op,ps].concat(conn?[conn]:[]).concat([el('button',{class:'act primary',text:'Ask',on:{click:function(){clear(res);try{var a={id:sid,operation:op.value,limit:20};if(ps.value.trim())a.params=JSON.parse(ps.value);if(conn&&conn.value.trim())a.connection=conn.value.trim();
      res.appendChild(said('source.ask('+JSON.stringify(a)+')'));call('source.ask',a).then(function(r){res.appendChild(el('div',{class:'muted',text:r.total+' rows · '+r.url+(r.cached?' · from a moment ago':'')}));
       res.appendChild(table(r.columns.map(function(c){return {column:c.key,type:c.type,filled:c.filled}}),['column','type','filled']));res.appendChild(table(r.rows.map(function(w){var o={};Object.keys(w).slice(0,8).forEach(function(k){o[k]=typeof w[k]==='object'&&w[k]!==null?JSON.stringify(w[k]):w[k]});return o})))}).catch(function(e){fail(res,e)})}catch(e){fail(res,e)}}}}),
     el('button',{class:'act',text:'Check all',on:{click:function(){clear(res);res.appendChild(said('source.check({id: "'+sid+'"})'));call('source.check',{id:sid}).then(function(r){res.appendChild(table(r.operations.map(function(o){return {operation:o.operation,asked:o.asked?'yes':'no',ok:o.asked?(o.ok?'yes':'no'):'',rows:o.rows==null?'':o.rows,note:o.problem||o.why||''}}),['operation','asked','ok','rows','note']))}).catch(function(e){fail(res,e)})}}})])));
    right.appendChild(res)}
   var fb=el('div');right.appendChild(fb);feeds(fb,sid)}).catch(function(e){fail(right,e)})}
 call('source.list',{limit:500,sort:'id'}).then(function(r){
   if(!(r.rows||[]).length){left.appendChild(el('p',{class:'muted',text:'No source yet.'}));feeds(right,'');return}
   left.appendChild(table(r.rows.map(function(x){return {id:x.id,status:x.status||'trial',operations:Object.keys(x.operations||{}).length}}),['id','status','operations'],function(row){show(row.id)}));feeds(right,'')}).catch(function(e){fail(left,e)})}

// ── a person's own accounts at sources asked per user ──
function accountsTab(m){m.appendChild(el('h2',{text:'My accounts'}));
 m.appendChild(el('p',{class:'note',text:'Some sources hold what is yours — your shop, your drive. Connect your account with the key or token that source gave you. The key is kept sealed and is never shown again; what is brought in through it is yours alone to read.'}));
 var list=el('div'),form=el('div');m.appendChild(list);m.appendChild(form);
 function load(){clear(list);clear(form);call('connection.mine',{}).then(function(r){
   list.appendChild(table((r.rows||[]).map(function(x){return {id:x.id,source:x.source,user:x.user,settings:JSON.stringify(x.settings||{}),status:x.status,since:String(x.connected_at||'').slice(0,10)}}),['id','source','user','settings','status','since'],function(row){
     if(row.status!=='on')return;if(!confirm('End the connection '+row.id+'? Its key is thrown away; what was brought in stays.'))return;call('connection.disconnect',{id:row.id}).then(load).catch(function(e){fail(list,e)})}));
   if((r.rows||[]).some(function(x){return x.status==='on'}))list.appendChild(el('p',{class:'muted',text:'Click a connection to end it.'}));
   var off=r.offered||[];form.appendChild(el('h3',{text:'Connect an account'}));
   if(!off.length){form.appendChild(el('p',{class:'muted',text:'No source here is asked with a user\'s own account yet.'}));return}
   var src=el('select',{},off.map(function(s){return el('option',{value:s.id,text:s.title+' ('+s.id+')'})})),sets=el('span'),key=el('input',{type:'password',class:'grow',placeholder:'The key or token the source gave you',autocomplete:'off'}),res=el('div');
   function needs(){clear(sets);var s=off.filter(function(x){return x.id===src.value})[0];key.style.display=s&&s.sign_in?'none':'';(s?s.needs:[]).forEach(function(n){sets.appendChild(el('input',{placeholder:n,'data-name':n}))})}
   src.addEventListener('change',needs);needs();
   form.appendChild(el('div',{class:'row'},[src,sets,key,el('button',{class:'act primary',text:'Connect',on:{click:function(){clear(res);var st={};Array.prototype.forEach.call(sets.querySelectorAll('input'),function(i){if(i.value.trim())st[i.getAttribute('data-name')]=i.value.trim()});
     var chosen=off.filter(function(x){return x.id===src.value})[0];if(chosen&&chosen.sign_in){res.appendChild(said('connection.begin({source: "'+src.value+'"})'));call('connection.begin',{source:src.value,settings:st}).then(function(r){res.appendChild(el('p',{},[el('a',{href:r.visit,target:'_blank',rel:'noopener',text:'Sign in at '+chosen.title}),el('span',{class:'muted',text:' — then come back and open this tab again.'})]))}).catch(function(e){fail(res,e)});return}
     var secret=key.value;key.value='';res.appendChild(said('connection.connect({source: "'+src.value+'", settings: '+JSON.stringify(st)+', secret: …})'));
     call('connection.connect',{source:src.value,settings:st,secret:secret}).then(load).catch(function(e){fail(res,e)})}}})]));form.appendChild(res)}).catch(function(e){fail(list,e)})}
 load()}

// ── jobs ──
function jobsTab(m){m.appendChild(el('h2',{text:'Jobs'}));
 m.appendChild(el('p',{class:'note',text:'A job is a stored script of a layer, started by a timer, by a message or by hand. Each run leaves a report.'}));
 var left=el('div'),right=el('div');m.appendChild(el('div',{class:'cols'},[left,right]));
 function draw(sel){clear(left);call('job.list',{limit:500,sort:'id'}).then(function(r){
  if(ME.writes.length)left.appendChild(el('div',{class:'row'},[el('button',{class:'act primary',text:'New job',on:{click:function(){oneJob(null)}}})]));
  var box=el('div',{class:'list'});(r.rows||[]).forEach(function(j){box.appendChild(el('a',{class:j.id===sel?'on':null,on:{click:function(){draw(j.id);oneJob(j)}}},[j.id+' ',el('small',{text:(j.status==='paused'?'paused':'')+(j.last_status?' · last: '+j.last_status:'')})]))});
  if(!(r.rows||[]).length)box.appendChild(el('div',{class:'h',text:'No jobs yet.'}));left.appendChild(box)}).catch(function(e){fail(left,e)})}
 function oneJob(j){clear(right);var isNew=!j;j=j||{id:'',title:'',script:'return 1',triggers:[],status:'active'};
  var id=el('input',{placeholder:'<layer>.<name>, for example data.restock',class:'grow',value:j.id,disabled:!isNew}),title=el('input',{class:'grow',placeholder:'What it does',value:j.title||''});
  var script=el('textarea',{rows:'12',spellcheck:'false'});script.value=j.script||'';var trig=el('input',{class:'grow',value:JSON.stringify(j.triggers||[])}),why=reasonBox(),out=el('div');
  right.appendChild(el('h3',{},[isNew?'New job':j.id,isNew?null:el('span',{class:'tag',text:j.status}),j.owner?el('span',{class:'tag',text:'by '+j.owner}):null]));
  right.appendChild(el('div',{class:'row'},[id,title]));right.appendChild(el('label',{text:'When it runs: [{"every": "1h"}], [{"on": "item.changed"}], or [] for by hand'}));right.appendChild(trig);
  right.appendChild(el('label',{text:'Script'}));right.appendChild(script);
  var acts=[why,el('button',{class:'act primary',text:isNew?'Create':'Save',on:{click:function(){clear(out);try{var w=needReason(why),t=JSON.parse(trig.value||'[]');var jid=id.value.trim();
     var data={title:title.value,script:script.value,triggers:t};if(isNew)data.layer=jid.split('.')[0];
     out.appendChild(said('job.'+(isNew?'create':'update')+'({id: "'+jid+'", data: {title, script, triggers}, reason})'));
     call('job.'+(isNew?'create':'update'),{id:jid,data:data,reason:w}).then(function(r){out.appendChild(el('pre',{text:pretty(r)}));draw(jid)}).catch(function(e){fail(out,e)})}catch(e){fail(out,e)}}}})];
  if(!isNew){acts.push(el('button',{class:'act',text:'Run now',on:{click:function(){clear(out);out.appendChild(said('job.run({id: "'+j.id+'"})'));call('job.run',{id:j.id}).then(function(r){out.appendChild(el('pre',{class:r&&r.ok===false?'err':null,text:pretty(r)}));runs()}).catch(function(e){fail(out,e)})}}}));
   acts.push(el('button',{class:'act',text:j.status==='paused'?'Resume':'Pause',on:{click:function(){clear(out);try{var w=needReason(why),s=j.status==='paused'?'active':'paused';out.appendChild(said('job.update({id, data: {status: "'+s+'"}, reason})'));call('job.update',{id:j.id,data:{status:s},reason:w}).then(function(){j.status=s;draw(j.id);oneJob(j)}).catch(function(e){fail(out,e)})}catch(e){fail(out,e)}}}}));
   acts.push(el('button',{class:'act danger',text:'Delete',on:{click:function(){clear(out);try{var w=needReason(why);out.appendChild(said('job.delete({id, reason})'));call('job.delete',{id:j.id,reason:w}).then(function(){draw(null);clear(right)}).catch(function(e){fail(out,e)})}catch(e){fail(out,e)}}}}))}
  right.appendChild(el('div',{class:'row'},acts));right.appendChild(out);
  var rb=el('div');right.appendChild(rb);
  function runs(){if(isNew)return;clear(rb);rb.appendChild(el('h3',{text:'Recent runs'}));call('task.list',{where:{pool:j.id},sort:'-created_at',limit:15}).then(function(r){
   rb.appendChild(table((r.rows||[]).map(function(t){var res=t.result||{};return {started:t.started_at||t.created_at,how:t.kind,status:t.status,by:t.requested_by,calls:res.calls,ms:res.ms,result:res.ok===false?(res.error&&res.error.message||res.stopped&&res.stopped.reason):res.returned}}),['started','how','status','by','calls','ms','result']))}).catch(function(e){fail(rb,e)})}
  runs()}
 draw(null);right.appendChild(el('p',{class:'note',text:'Pick a job to see its script and its runs, or make a new one.'}))}

// ── activity ──
function activityTab(m){m.appendChild(el('h2',{text:'Activity'}));
 m.appendChild(el('p',{class:'note',text:'What is waiting and what happened: the queues, the messages sent, and every change with who made it and why.'}));
 var views=[['Queues: waiting and running','task.list',{where:{status:{in:['queued','running']}},sort:'-created_at',limit:100},['created_at','status','pool','kind','target','requested_by']],
  ['Work finished lately','task.list',{where:{status:{in:['done','failed','returned','cancelled']}},sort:'-created_at',limit:100},['finished_at','status','pool','kind','target','requested_by','id']],
  ['Messages','message.list',{sort:'-id',limit:100},['at','topic','about','from','body']],
  ['Changes','change.list',{sort:'-n',limit:100},['at','kind','object_id','version','action','by','reason']]];
 function UNDO(v){return v===views[1]&&ME.writes.length>0}
 var sel=el('select',{},views.map(function(v,i){return el('option',{value:String(i),text:v[0]})})),out=el('div'),why=reasonBox();
 function load(){clear(out);var v=views[Number(sel.value)];out.appendChild(said(v[1]+'('+JSON.stringify(v[2])+')'));
  call(v[1],v[2]).then(function(r){out.appendChild(table(r.rows||[],v[3],UNDO(v)?function(row){try{var w=needReason(why);var b=el('div');out.insertBefore(b,out.firstChild);b.appendChild(said('task.undo({id: "'+row.id+'", reason})'));call('task.undo',{id:row.id,reason:w}).then(function(x){b.appendChild(el('pre',{text:pretty(x)}))}).catch(function(e){fail(b,e)})}catch(e){fail(out,e)}}:null));
   if(UNDO(v))out.appendChild(el('div',{class:'muted',text:'Click a piece of work to undo everything it changed (give a reason first).'}))}).catch(function(e){fail(out,e)})}
 sel.addEventListener('change',load);m.appendChild(el('div',{class:'row'},[sel,el('button',{class:'act',text:'Refresh',on:{click:load}}),why]));m.appendChild(out);load()}

// ── users ──
function usersTab(m){m.appendChild(el('h2',{text:'Users'}));
 m.appendChild(el('p',{class:'note',text:'Who may use the platform. admin: every layer. A layer\'s name: works in that layer. member: comes in from outside and gets what it may read. A key is shown once, when it is made.'}));
 var out=el('div'),lst=el('div');var id=el('input',{placeholder:'id'}),name=el('input',{class:'grow',placeholder:'name'}),role=el('select',{},['member','admin','io_in','data','refine','io_out','audit'].map(function(r){return el('option',{value:r,text:r})}));
 function load(){clear(lst);call('user.list',{limit:500,sort:'id'}).then(function(r){lst.appendChild(table((r.rows||[]).map(function(u){return {id:u.id,name:u.name,role:u.role,status:u.status||'active',updated_at:u.updated_at}}),['id','name','role','status','updated_at'],function(u){one(u)}))}).catch(function(e){fail(lst,e)})}
 function one(u){clear(out);var card=el('div',{class:'card'});out.appendChild(card);var o2=el('div');card.appendChild(el('h3',{text:u.id+' · '+u.role}));
  card.appendChild(el('div',{class:'row'},[
   el('button',{class:'act primary',text:'New key',on:{click:function(){clear(o2);o2.appendChild(said('user.issue_key({id: "'+u.id+'"})'));call('user.issue_key',{id:u.id}).then(function(r){o2.appendChild(el('div',{text:'The key, shown this once — copy it now:'}));o2.appendChild(el('pre',{text:r.key}))}).catch(function(e){fail(o2,e)})}}}),
   el('button',{class:'act',text:'Take back all keys',on:{click:function(){clear(o2);o2.appendChild(said('user.revoke_keys({id: "'+u.id+'"})'));call('user.revoke_keys',{id:u.id}).then(function(r){o2.appendChild(el('pre',{text:pretty(r)}))}).catch(function(e){fail(o2,e)})}}}),
   el('button',{class:'act danger',text:u.status==='suspended'?'Reinstate':'Suspend',on:{click:function(){clear(o2);var s=u.status==='suspended'?'active':'suspended';o2.appendChild(said('user.update({id, data: {status: "'+s+'"}, reason})'));call('user.update',{id:u.id,data:{status:s},reason:s==='active'?'reinstated':'suspended'}).then(function(){load();clear(out)}).catch(function(e){fail(o2,e)})}}})]));card.appendChild(o2)}
 m.appendChild(el('div',{class:'row'},[id,name,role,el('button',{class:'act primary',text:'Add user',on:{click:function(){clear(out);var a={id:id.value.trim(),data:{name:name.value.trim(),role:role.value,status:'active'},reason:'user added'};out.appendChild(said('user.create('+JSON.stringify(a)+')'));
  call('user.create',a).then(function(){id.value='';name.value='';load()}).catch(function(e){fail(out,e)})}}})]));m.appendChild(lst);m.appendChild(out);load()}
start();
})();
</script></body></html>`;
