import {isolate} from '../GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'branch1');

// Each integer encodes (seen bit, actual action, outcome), in that order.
function retrieve(index,events,k,x){
  const keys=[...index.keys()].reverse(), head=keys.slice(0,k-1),tail=keys.slice(k-1);
  const prefer=condition=>head.concat(tail.find(condition)??tail[0]);
  const pages=[events.slice(-k).reverse(),keys.slice(0,k),
    prefer(v=>index.get(v)===1),prefer(v=>head.includes(v^1))];
  let result=pages.map(p=>p.join('')).join('');
  for(const weighted of [false,true]){
    for(const [j,p] of pages.entries()){
      let score=0;
      for(const v of p){
        const inverse=(v>>2)^(v>>1&1)^(1-(v&1));
        score+=(inverse?1:-1)*(weighted&&j?index.get(v):1);
      }
      result+=x^Number(score>0);
    }
  }
  return result;
}
const rows=[];
for(const [s,d,b,shift,mode,trace] of JSON.parse(fs.readFileSync(new URL('../main-root-v0/results.json',import.meta.url)))){
  if(mode!=='live')continue;
  const indexes=[new Map(),new Map(),new Map()],events=[[],[],[]];
  const log=[];
  for(let t=0;t<240;t++){
    if(t<48||(t>=96&&t<144))continue;
    const i=+trace[t*5], x=+trace[t*5+1], index=indexes[i];
    if(t>=144)for(const k of [2,3])if(index.size>k)log.push([t,k,retrieve(index,events[i],k,x)]);
    const v=parseInt(trace.slice(5*t+1,5*t+4),2),n=index.get(v)??0;
    index.delete(v);index.set(v,n+1);events[i].push(v);
  }
  rows.push([s,d,b,shift,log]);
}
assert.equal(rows.length,384);
console.log(JSON.stringify(rows));
