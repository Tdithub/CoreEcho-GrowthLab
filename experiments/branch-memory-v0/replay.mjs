import {isolate} from '../GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'branch0');

// One instance per individual. Links refer to episodes, not extra votes.
class Memory {
  events=new Map(); links=new Map();
  add(id,body){
    if(this.events.has(id)){
      if(this.events.get(id)!==body)throw Error('conflicting event');
      return;
    }
    this.events.set(id,body);
    for(const key of ['look:'+body.slice(0,2),'act:'+body[0]+body[3]]){
      if(!this.links.has(key))this.links.set(key,new Set());
      this.links.get(key).add(id);
    }
  }
  recall(material,cue){
    const ids=new Set();
    for(const key of ['look:'+material+cue,'act:'+material+'0','act:'+material+'1']){
      for(const id of this.links.get(key)??[])if(this.events.get(id)[1]===String(cue))ids.add(id);
    }
    const groups=new Map();
    for(const id of [...ids].sort((a,b)=>b-a)){
      const key=this.events.get(id).slice(2);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(id);
    }
    return [...groups];
  }
}
const test=new Memory();test.add(1,'B0000');
assert.throws(()=>test.add(1,'B0001'),/conflicting event/);
assert.equal(test.events.get(1),'B0000');
const out=[];
for(const [s,d,b,change,mode,trace] of JSON.parse(fs.readFileSync(new URL('../main-root-v0/results.json',import.meta.url)))){
  if(!change||mode!=='live')continue;
  const mem=new Memory();
  for(let t=0;t<192;t++){
    const body='ABAB'[Math.floor(t/48)]+trace.slice(5*t,5*t+4);
    for(let j=0;j<16;j++)mem.add(t,body);
  }
  assert.equal(mem.events.size,192);
  assert.equal([...mem.links.values()].reduce((a,v)=>a+v.size,0),384);
  for(let i=0;i<3;i++)out.push([s,d,b,i,mem.recall('B',i)]);
}
assert.equal(out.length,576);
console.log(JSON.stringify(out));
