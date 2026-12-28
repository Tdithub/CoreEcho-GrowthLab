import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'live-check');
const {createCore,restoreCore}=await import('./core.mjs');

const fresh=(maxDepth=2)=>createCore({id:'live',skills:['inc','double'],maxDepth});
const tools={inc:x=>x+1,double:x=>2*x};
const scope={goal:'three',context:'A'};
const req={...scope,id:'trial',input:1,budget:2};
const accept=y=>y===3;
const outputs=r=>r.attempts.map(a=>a.steps.at(-1));
const recall=c=>c.recall({skill:'inc',limit:8});
const evidence=c=>c.evidence({...scope,limit:8});
const avoid=({index,attempt})=>index===0&&!attempt.ok?'avoid-output':undefined;

const baseline=fresh().practice(req,tools,accept);
assert.deepEqual(outputs(baseline),[2,2]);
assert.equal(baseline.ok,false);
const seen=[];
const passive=fresh().practice(req,tools,accept,{onAttempt:e=>{seen.push([e.index,e.attempt.ok]);}});
assert.deepEqual(seen,[[0,false],[1,false]]);
assert.deepEqual(outputs(passive),[2,2]);
console.log('PASS default and undefined',JSON.stringify(seen));

const c=fresh(), trace=[], copies=[];
const record=c.practice(req,tools,y=>{
  trace.push(['feedback',y]);
  return accept(y);
},{onAttempt:event=>{
  const {index,attempt}=event;
  for(const key of ['id','goal','context','input'])assert.equal(event[key],req[key]);
  trace.push(['callback',index,attempt.steps.at(-1),attempt.ok]);
  copies.push(structuredClone(attempt));
  const decision=avoid(event);
  event.id='mutated';
  attempt.path[0]='mutated';
  attempt.steps[0]=-99;
  attempt.ok=!attempt.ok;
  return decision;
}});
assert.deepEqual(trace,[['feedback',2],['callback',0,2,false],['feedback',3],['callback',1,3,true]]);
assert.equal(record.id,req.id);
assert.equal(record.ok,true);
assert.deepEqual(outputs(record),[2,3]);
for(const [i,a] of record.attempts.entries()){
  for(const k of ['path','steps','ok'])assert.deepEqual(a[k],copies[i][k]);
}
assert.deepEqual(recall(c),[record]);
console.log('PASS live order and detached attempts',JSON.stringify(trace));

const snapshot=c.snapshot(),history=evidence(c);
assert.equal(history.length,2);
const restored=restoreCore(snapshot);
for(const agent of [c,restored]){
  let replays=0;
  const duplicate=agent.practice({...req},tools,()=>{replays++;return false;},
    {onAttempt:()=>{replays++;}});
  assert.equal(replays,0);
  assert.deepEqual(duplicate,record);
  assert.deepEqual(recall(agent),[record]);
  assert.deepEqual(evidence(agent),history);
  assert.equal(agent.snapshot(),snapshot);
}
console.log('PASS idempotent before and after restore');

const stopped=fresh().practice(req,tools,accept,{onAttempt:()=> 'stop'});
assert.equal(stopped.stop,'stopped');
assert.equal(stopped.ok,false);
assert.deepEqual(outputs(stopped),[2]);
const fallback=fresh(1).practice(req,tools,accept,{onAttempt:avoid});
assert.deepEqual(outputs(fallback),[2,2]);
console.log('PASS stop and deferred candidate fallback');

const temp=fresh(),empty=temp.snapshot(),events=[];
for(let i=0;i<2;i++){
  const transient=temp.practice({...req,temporary:true},tools,accept,{onAttempt:e=>{
    events.push(e.index);
    return avoid(e);
  }});
  assert.deepEqual(outputs(transient),[2,3]);
  assert.equal(transient.ok,true);
  assert.equal(temp.snapshot(),empty);
  assert.deepEqual(recall(temp),[]);
  assert.deepEqual(evidence(temp),[]);
}
assert.deepEqual(events,[0,1,0,1]);
assert.deepEqual(outputs(temp.practice(req,tools,accept)),[2,2]);
console.log('PASS temporary repeat and clean persistent state');

const interrupted=fresh(),before=interrupted.snapshot();
const fault=new Error('live callback test');
assert.throws(()=>interrupted.practice(req,tools,accept,{onAttempt:()=>{throw fault;}}),e=>e===fault);
assert.equal(interrupted.snapshot(),before);
assert.deepEqual(recall(interrupted),[]);
assert.deepEqual(evidence(interrupted),[]);
assert.deepEqual(outputs(interrupted.practice(req,tools,accept,{onAttempt:avoid})),[2,3]);
console.log('PASS callback error leaves no partial record and allows retry');
