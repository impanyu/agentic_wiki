import {SPECS} from '@/app/raw/registry';
import {specProblems} from '@/app/raw/spec';
const bad=SPECS.filter(s=>specProblems(s).length);console.log('specs',SPECS.length,'incomplete',bad.length,bad.slice(0,3).map(s=>s.id+': '+specProblems(s).join(';')));
const ids=new Set<string>();const dup=SPECS.filter(s=>{const d=ids.has(s.id);ids.add(s.id);return d;}).map(s=>s.id);console.log('duplicates',dup);
