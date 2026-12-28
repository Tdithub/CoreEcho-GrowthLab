import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'stamps');
const {createCore,restoreCore}=await import('../../framework/core.mjs');
const pack=rows=>rows.reduceRight((n,r)=>128*n+r,0);
const seq=Array.from({length:7},(_,i)=>i);
const unpack=n=>seq.map(i=>Math.floor(n/128**i)%128);
const bit=(v,k)=>Math.floor(v/2**k)%2;
const reverse=v=>seq.reduce((r,i)=>2*r+bit(v,i),0);
const tools={
  flip:v=>pack(unpack(v).map(reverse)),
  turn:v=>pack(seq.map(i=>unpack(v).reduce((r,row)=>2*r+bit(row,i),0)))
};
function wanted(rows,context){
  const out=seq.map(()=>0);
  for(const y of seq)for(const x of seq)if(bit(rows[y],x)){
    if(context==='A')out[x]+=2**y;
    else out[6-x]+=2**(6-y);
  }
  return out;
}
const fresh=()=>createCore({id:'studio',skills:Object.keys(tools),maxDepth:4});
const L=[1,1,1,1,1,1,15], corner=[0,2,6,14,30,0,0],flag=[1,31,63,31,1,1,1];
function show(c,context,id,rows){
  c.observe({id,source:id,goal:'stamp',context,input:pack(rows),output:pack(wanted(rows,context))});
  c.ingest(id);
}
function tryOnce(c,context,id,rows){
  const expected=wanted(rows,context);
  const e=c.practice({id,context,goal:'stamp',input:pack(rows),memoryLimit:8,budget:1},tools,n=>n===pack(expected));
  const a=e.attempts[0];assert(a);
  return {id,context,rows,expected,actual:unpack(a.steps.at(-1)),path:a.path,origin:a.origin,source:a.source,ok:e.ok,calls:e.calls,checked:e.checked};
}
const cases=[['A','fish',[0,12,94,127,94,12,0]],['A','arrow',[8,24,63,127,63,24,8]],
  ['B','flag',flag],['B','boot',[6,6,6,30,62,63,0]],['A','sail',[8,12,14,15,8,127,62]]];
const work=[],cold=[],seen=new Set();let learner=fresh();
for(const [context,id,rows] of cases){
  if(!seen.has(context)){
    show(learner,context,context+'1',L);show(learner,context,context+'2',corner);seen.add(context);
  }
  if(id==='sail')learner=restoreCore(learner.snapshot());
  work.push(tryOnce(learner,context,id,rows));cold.push(tryOnce(fresh(),context,id,rows));
}
const probe=fresh();show(probe,'A','cross',[8,8,8,127,8,8,8]);
const beforeMiss=probe.snapshot();
const first=tryOnce(probe,'A','first',flag);
const afterMiss=probe.snapshot();
const alone=tryOnce(restoreCore(probe.snapshot()),'A','alone',flag);
show(probe,'A','extra',L);
const shownL=probe.snapshot();
const extra=tryOnce(probe,'A','extra-trial',flag);
const demoOnly=cases.map(([context,id,rows])=>{
  const c=fresh();show(c,context,context+'1',L);show(c,context,context+'2',corner);
  return tryOnce(c,context,id,rows);
});
const checkpoints={studio:learner.snapshot(),beforeMiss,afterMiss,shownL,afterL:probe.snapshot()};
if(process.argv[2]==='--checkpoint'){
  const state=checkpoints[process.argv[3]];
  assert.equal(typeof state,'string');
  assert.equal(restoreCore(state).snapshot(),state);
  console.log(state);
}else console.log(JSON.stringify({work,cold,contrast:[first,alone,extra],demoOnly},null,2));
