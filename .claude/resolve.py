import re,sys
def blocks(s):
    out=[];i=0
    for m in re.finditer(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n',s,flags=re.S):
        out.append(('t',s[i:m.start()]));out.append(('c',m.group(1),m.group(2)));i=m.end()
    out.append(('t',s[i:]));return out
def merge_imports(a,b):
    mods={};order=[]
    for l in (a+b).splitlines():
        m=re.match(r"import \{([^}]*)\} from '([^']+)';",l)
        if not m: 
            if l.strip(): order.append(('raw',l))
            continue
        if m.group(2) not in mods: mods[m.group(2)]=[];order.append(('mod',m.group(2)))
        for n in m.group(1).split(','):
            n=n.strip()
            if n and n not in mods[m.group(2)]: mods[m.group(2)].append(n)
    return ''.join((f"import {{{','.join(mods[x])}}} from '{x}';\n" if k=='mod' else x+'\n') for k,x in order)
def merge_list(a,b,pat):
    # a line holding a comma list after a prefix; entries of b missing in a are inserted at the front of the list
    ma=re.search(pat,a,flags=re.S);mb=re.search(pat,b,flags=re.S)
    ea=[x for x in ma.group(2).split(',')];eb=[x for x in mb.group(2).split(',')]
    new=[x for x in eb if x.strip() and x not in ea]
    return a[:ma.start(2)]+','.join(new+ea)+a[ma.end(2):]
def union_lines(a,b):
    seen=[];
    for l in (b+a).splitlines():
        if l not in seen: seen.append(l)
    return '\n'.join(seen)+'\n'
f=sys.argv[1];s=open(f).read();out=''
for b in blocks(s):
    if b[0]=='t': out+=b[1];continue
    a,t=b[1],b[2]
    if f.endswith('index.ts') and a.lstrip().startswith('import'): out+=merge_imports(a,t)
    elif f.endswith('index.ts'): out+=merge_list(a,t,r"(ProviderDef\[\]=\[)(.*)(\];)")
    elif f.endswith('fetcher.ts'):
        ea=re.findall(r"'[^']+':\d+",a);eb=re.findall(r"'[^']+':\d+",t);ka={x.split("':")[0] for x in ea}
        new=[x for x in eb if x.split("':")[0] not in ka]
        out+=a.replace("'www.fema.gov':500,","'www.fema.gov':500,"+''.join(x+',' for x in new),1)
    elif f.endswith('aliases.ts'): out+=union_lines(a,t)
    else: out+=a
open(f,'w').write(out)
