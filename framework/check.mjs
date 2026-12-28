import assert from 'node:assert/strict';
import fs from 'node:fs';
import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'framework-check');
const {createCore,restoreCore}=await import('./core.mjs');

const fresh=id=>createCore({id,skills:['inc','double'],maxDepth:3});
const ops={inc:x=>x+1,double:x=>2*x};
const recall=c=>c.recall({skill:'inc',limit:8});
const request=(id,input,extra={})=>({id,input,goal:'twice-next',context:'room',examples:[],budget:1,...extra});
const train=request('learn',5,{examples:[[2,6],[3,8]],budget:14});
const reuse=request('reuse',7);
const extend=request('extend',9,{goal:'twice-next-plus-one',examples:[[2,7],[3,9]],budget:14});
const reject=request('miss',11);
const pair=['inc','double'];
const forbidden=()=>{throw Error('unexpected feedback on duplicate')};

function practice(c,q,expected,path){
  const record=c.practice(structuredClone(q),ops,y=>y===expected);
  for(const key of ['id','goal','context','input','examples'])assert.deepEqual(record[key],q[key],key);
  const {attempts}=record;
  assert.ok(Array.isArray(attempts)&&attempts.length>=1&&attempts.length<=q.budget);
  for(const a of attempts){
    assert.ok(Array.isArray(a.path)&&a.path.length<=3);
    const steps=[q.input];
    for(const skill of a.path){
      assert.ok(Object.hasOwn(ops,skill));
      steps.push(ops[skill](steps.at(-1)));
    }
    assert.deepEqual(a.steps,steps);
    assert.equal(a.ok,steps.at(-1)===expected);
  }
  assert.equal(record.ok,expected!==null);
  assert.equal(attempts.some(a=>a.ok),record.ok);
  if(path)assert.deepEqual(attempts.find(a=>a.ok).path,path);
  console.log(q.id,JSON.stringify(attempts.map(a=>[a.path,a.steps,a.ok])));
  return record;
}

function checkCopy(c,record){
  const before=c.snapshot(), history=structuredClone(recall(c));
  for(const change of [()=>record.goal='changed',()=>record.examples[0][1]=-1,
    ()=>record.attempts[0].path[0]='changed',()=>record.attempts[0].steps[0]=-1,
    ()=>record.attempts.length=0]){
    try{change()}catch(e){if(!(e instanceof TypeError))throw e}
  }
  assert.equal(c.snapshot(),before);
  assert.deepEqual(recall(c),history);
}

const a=fresh('a'), b=fresh('b'), blank=b.snapshot();
const learned=practice(a,train,12,pair), original=structuredClone(learned);
checkCopy(a,learned);
checkCopy(a,recall(a)[0]);
practice(a,reuse,16,pair);
practice(a,extend,21,[...pair,'inc']);
const miss=practice(a,reject,null);
const history=recall(a);
const ids=['extend','reuse','learn'];
if(miss.attempts.some(t=>t.path.includes('inc')))ids.unshift('miss');
assert.deepEqual(history.map(r=>r.id),ids);
assert.deepEqual(history.at(-1),original);
assert.deepEqual(a.recall({skill:'inc',limit:2}),history.slice(0,2));
console.log('PASS reuse extension negative-feedback history limit copies');

const snapshot=a.snapshot();
assert.equal(typeof snapshot,'string');
const restored=restoreCore(snapshot);
assert.equal(restored.snapshot(),snapshot);
assert.deepEqual(recall(restored),history);
for(const c of [a,restored]){
  assert.deepEqual(c.practice(structuredClone(train),ops,forbidden),original);
  assert.throws(()=>c.practice({...structuredClone(train),input:6},ops,()=>true));
  assert.equal(c.snapshot(),snapshot);
}
console.log('PASS duplicate conflict restore');
assert.deepEqual(recall(b),[]);
assert.equal(b.snapshot(),blank);
practice(b,request('learn',4,{goal:'next',examples:[[2,3],[3,4]],budget:14}),5,['inc']);
assert.equal(a.snapshot(),snapshot);
const next=request('continue',13,{budget:14});
const live=practice(a,next,28,pair);
assert.equal(restored.snapshot(),snapshot);
assert.deepEqual(practice(restored,next,28,pair),live);
assert.equal(restored.snapshot(),a.snapshot());
console.log('PASS independent individuals and restored continuation');
