import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'knowledge-check');
const {createCore,restoreCore}=await import('./core.mjs');

const scope={goal:'twice-next',context:'A'};
const ops={inc:x=>x+1,double:x=>2*x};
const evidence=(c,overrides={})=>c.evidence({...scope,limit:8,...overrides});
const tuples=rows=>rows.map(({input,output,ok})=>[input,output,ok]);
const demo=(id,source,input,output)=>({id,source,...scope,input,output});
const first=demo('one','origin-1',2,6), second=demo('two','origin-2',3,8);
const core=createCore({id:'learner',skills:Object.keys(ops),maxDepth:3});
const empty=core.snapshot();
core.observe({...first});
core.observe({...second});
const pending=core.snapshot();
assert.deepEqual(evidence(core),[]);
core.ingest(first.id);
assert.deepEqual(tuples(evidence(core)),[[2,6,true]]);
core.ingest(second.id);
const ready=core.snapshot();
const expected=[[3,8,true],[2,6,true]];
assert.deepEqual(tuples(evidence(core)),expected);
assert.deepEqual(tuples(evidence(core,{limit:1})),expected.slice(0,1));
assert.deepEqual(evidence(core,{context:'B'}),[]);
assert.deepEqual(evidence(core,{goal:'other'}),[]);
const staged=restoreCore(pending);
assert.deepEqual(evidence(staged),[]);
staged.ingest(first.id);
staged.ingest(second.id);
assert.deepEqual(evidence(staged),evidence(core));
console.log('PASS staged selective ingestion, scope, recency, pending restore');

const sources=restoreCore(ready);
sources.observe({...first,id:'copy'});
assert.equal(sources.ingest('copy'),false);
assert.deepEqual(tuples(evidence(sources)).sort(([a],[b])=>b-a),expected);
sources.observe({...first,id:'independent',source:'origin-3'});
sources.ingest('independent');
const trace=restoreCore(sources.snapshot());
assert.deepEqual(evidence(trace),evidence(sources));
const rows=tuples(evidence(trace));
assert.ok(rows.length===2||rows.length===3);
assert.deepEqual(rows.filter(([x])=>x===3),[[3,8,true]]);
for(const row of rows.filter(([x])=>x!==3))assert.deepEqual(row,[2,6,true]);
const refs=evidence(trace).filter(e=>e.input===2).flatMap(e=>{
  assert.ok(Array.isArray(e.refs));
  return e.refs;
});
assert.equal(refs.length,2);
assert.equal(new Set(refs.map(r=>JSON.stringify(r))).size,2);
console.log('refs',JSON.stringify(refs));
console.log('PASS same-source dedup; independent sources retained in snapshot',JSON.stringify(rows));

function trial(c,opts={},accept=y=>y===12){
  const result=c.practice({id:'try',...scope,input:5,budget:1,...opts},ops,accept);
  assert.equal(result.attempts.length,1);
  const [a]=result.attempts;
  assert.equal(a.ok,result.ok);
  assert.equal(a.steps[0],5);
  assert.equal(a.ok,accept(a.steps.at(-1)));
  return result;
}
const signature=r=>[r.attempts[0].path,r.attempts[0].steps,r.ok];
const baseline=[['inc'],[5,6],false];
const memory={memoryLimit:8};
for(const [state,opts] of [[empty,{}],[pending,memory],[ready,{...memory,context:'B'}],
                           [ready,{}],[ready,{memoryLimit:0}]]){
  assert.deepEqual(signature(trial(restoreCore(state),opts)),baseline);
}
console.log('PASS no ingestion, other context, default and explicit zero memory',JSON.stringify(baseline));

const restored=restoreCore(ready);
const hit=trial(core,memory);
assert.deepEqual(signature(hit),[['inc','double'],[5,6,12],true]);
assert.deepEqual(trial(restored,memory),hit);
assert.equal(restored.snapshot(),core.snapshot());
assert.deepEqual(tuples(evidence(core)),[[5,12,true],...expected]);
const negative=restoreCore(ready);
const miss=trial(negative,memory,()=>false);
assert.deepEqual(signature(miss),[['inc','double'],[5,6,12],false]);
assert.deepEqual(tuples(evidence(restoreCore(negative.snapshot()))),[[5,12,false],...expected]);
console.log('PASS one-shot composition, restore, positive and negative evidence',JSON.stringify(signature(hit)));
