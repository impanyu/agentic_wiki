import os,re
files=sorted(f[:-3] for f in os.listdir('app/raw/sources') if f.endswith('.ts'))
by={}
for f in files:
    for n in re.findall(r'export const (\w+):SourceSpec',open('app/raw/sources/'+f+'.ts').read()): by.setdefault(f,[]).append(n)
p='app/raw/registry.ts';s=open(p).read()
s=re.sub(r"(import \{[\w,]+\} from './sources/[\w-]+';\n)+","".join(f"import {{{','.join(v)}}} from './sources/{f}';\n" for f,v in by.items()),s,count=1)
s,k=re.subn(r"export const SPECS:SourceSpec\[\]=\[\.\.\.privateSpecs\(\),\.\.\.portalSpecs\(\),[^\]]*\];","export const SPECS:SourceSpec[]=[...privateSpecs(),...portalSpecs(),"+",".join(n for v in by.values() for n in v)+"];",s)
assert k==1,'SPECS line not found'
assert s.count("from './sources/")==len(by),'import block not replaced whole' 
open(p,'w').write(s);print(sum(len(v) for v in by.values()),'written specs')
