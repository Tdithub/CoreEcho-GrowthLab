import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'local-check');
const {createCore,restoreCore}=await import('./core.mjs');

const fresh=id=>createCore({id,skills:['inc','double'],maxDepth:3});
const tools={inc:x=>x+1,double:x=>2*x};
const scope={goal:'compose',context:'A'};
const req={...scope,id:'chain',input:5,examples:[[2,7],[3,9]],budget:1};
const chain=['inc','double','inc'],pair=chain.slice(0,2),single=['inc'];
const local=(c,path,q={})=>c.local({path:[...path],limit:8,offset:0,...q});
const fields=({id,index,start,end,input,output,ok,source,overall})=>
  [id,index,start,end,input,output,ok,source,overall];
const part=(start,end,ok,source)=>({start,end,ok,source});
function assess(output,{path,steps}){
  assert.deepEqual(path,chain);
  assert.deepEqual(steps,[5,6,12,13]);
  assert.equal(output,13);
  return {ok:false,parts:[part(0,2,true,'pair-meter'),part(2,3,false,'tail-meter')]};
}
const c=fresh('a');
const event=c.practice(structuredClone(req),tools,assess);
assert.equal(event.ok,false);
assert.equal(event.attempts.length,1);
assert.equal(event.attempts[0].ok,false);
const inc=local(c,single);
assert.deepEqual(inc.map(fields).sort((a,b)=>a[2]-b[2]),[
  ['chain',0,0,1,5,6,null,null,false],['chain',0,2,3,12,13,false,'tail-meter',false]
]);
assert.deepEqual(local(c,pair).map(fields),[['chain',0,0,2,5,12,true,'pair-meter',false]]);
assert.deepEqual(local(c,chain).map(fields),[['chain',0,0,3,5,13,null,null,false]]);
assert.deepEqual(local(c,['inc','inc']),[]);
assert.deepEqual(local(c,single,{limit:1}).concat(local(c,single,{offset:1})),inc);
assert.deepEqual(c.experiences({id:'chain'}).map(e=>[e.input,e.output,e.ok]),[[5,13,false]]);
assert.deepEqual(c.evidence(scope).map(e=>[e.input,e.output,e.ok]),[[5,13,false]]);
console.log('PASS repeated skills, contiguous parts and independent verdicts');

const saved=c.snapshot(),ref=(start,end)=>({id:'chain',index:0,start,end});
const dest={goal:'transfer',context:'B'};
const borrow=(partHint,id='use')=>({...dest,id,input:7,budget:1,partHint});
const never=()=>{throw Error('unexpected duplicate feedback')};
for(const agent of [c,restoreCore(saved)]){
  assert.deepEqual(agent.practice(structuredClone(req),tools,never),event);
  assert.deepEqual(local(agent,single),inc);
  assert.deepEqual(local(agent,pair),local(c,pair));
  assert.equal(agent.snapshot(),saved);
}
function reject(agent,hint){
  const before=agent.snapshot();
  let calls=0;
  assert.throws(()=>agent.practice(borrow(hint),tools,()=>{calls++;return true;}));
  assert.equal(calls,0);
  assert.equal(agent.snapshot(),before);
}
for(const hint of [ref(0,1),ref(2,3),ref(0,3),ref(0,4),{...ref(0,2),index:1}])reject(c,hint);
reject(fresh('other'),ref(0,2));
console.log('PASS idempotence, restore, unknown, failed and foreign hints');

function branch(agent,target,ok){
  const r=agent.practice(borrow(ref(0,2)),tools,y=>y===target);
  const [a]=r.attempts;
  assert.deepEqual([a.origin,a.path,a.steps,a.ok,r.ok],['part',pair,[7,8,16],ok,ok]);
  assert.deepEqual(local(agent,pair).map(p=>p.id),['use','chain']);
  assert.deepEqual(local(agent,pair,dest).map(fields),[['use',0,0,2,7,16,null,null,ok]]);
  assert.deepEqual(local(agent,pair,scope),local(c,pair));
  assert.deepEqual(local(agent,pair,{goal:scope.goal,context:dest.context}),[]);
  assert.deepEqual(agent.evidence(dest).map(e=>[e.input,e.output,e.ok]),[[7,16,ok]]);
  const restored=restoreCore(agent.snapshot());
  assert.deepEqual(local(restored,pair),local(agent,pair));
  assert.deepEqual(restored.practice(borrow(ref(0,2)),tools,never),r);
  assert.deepEqual(local(restored,pair),local(agent,pair));
  console.log('branch',target,JSON.stringify(a.steps),ok);
}
branch(restoreCore(saved),16,true);
branch(restoreCore(saved),8,false);
assert.equal(c.snapshot(),saved);

const temp=fresh('temporary'),blank=temp.snapshot();
for(let i=0;i<2;i++){
  const r=temp.practice({...structuredClone(req),temporary:true},tools,assess);
  assert.equal(r.ok,false);
  assert.deepEqual(local(temp,pair),[]);
  assert.equal(temp.snapshot(),blank);
}
reject(temp,ref(0,2));
const bad=(start,end)=>part(start,end,true,'invalid');
for(const parts of [[bad(-1,1)],[bad(1,1)],[bad(2,1)],[bad(0,4)],[bad(0.5,2)],
  [bad(0,2),part(0,2,false,'duplicate')]]){
  assert.throws(()=>temp.practice(structuredClone(req),tools,()=>({ok:true,parts})));
  assert.equal(temp.snapshot(),blank);
  assert.deepEqual(local(temp,pair),[]);
}
console.log('PASS temporary isolation and invalid or duplicate ranges');
