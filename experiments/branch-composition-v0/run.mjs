import {isolate} from '../GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'combo0');
const old=JSON.parse(fs.readFileSync(new URL('../GC-S05G5/composition.json',import.meta.url)));
const xs=Array.from({length:64},(_,x)=>x);
const op=[x=>(x+1)%64,x=>63-x,x=>x*3%64,x=>8*(x%8)+Math.floor(x/8)];
const paths=xs.map(n=>n.toString(4).padStart(3,'0'));
const table=new Map(paths.map(path=>[path,xs.map(x=>{
  const steps=[x];for(const i of path)steps.push(op[i](steps.at(-1)));
  return steps;
})]));
const signature=(path,i)=>table.get(path).map(row=>row[i]).join(',');
assert.equal(signature('013',3),signature('031',3));
assert.equal(xs.filter(x=>table.get('013')[x][2]!==table.get('031')[x][2]).length,old.changedIntermediate);
// Group by achieved output; preserve the source paths for the linked view.
const groups=new Map();
for(const path of paths){
  const end=signature(path,3);
  if(!groups.has(end))groups.set(end,[]);
  groups.get(end).push(path);
}
const records=[],links={};
for(const [family,variants] of [...groups.values()].entries())for(const path of variants){
  for(const [x,steps] of table.get(path).entries()){
    const id=records.length;
    records.push({id,family,path,steps,goal:table.get(variants[0])[x][3],ok:true});
    for(const key of new Set([`family:${family}`,`path:${path}`,...[...path].map(i=>`skill:${i}`)]))
      (links[key]??=[]).push(id);
  }
}
// Use the second output in a side branch while keeping the original product.
const tasks=[];
for(const [family,variants] of [...groups.values()].entries()){
  for(const [side,f] of op.entries()){
    const targets=new Set();
    for(const source of variants){
      const goal=table.get(source).map(row=>f(row[2]));
      if(targets.has(goal.join(',')))continue;
      targets.add(goal.join(','));
      const trials=[];
      for(const candidate of variants){
        const ids=links['path:'+candidate];
        const actual=ids.map(id=>f(records[id].steps[2]));
        const ok=actual.map((v,i)=>Number(v===goal[i])).join('');
        trials.push({candidate,ok});
        if(!ok.includes('0'))break;
      }
      tasks.push({family,side,source,goal,trials});
    }
  }
}
console.log(JSON.stringify({records,links,tasks}));
