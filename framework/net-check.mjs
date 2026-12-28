import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'net-check');
const {createCore,restoreCore}=await import('./core.mjs');

const skills=['inc','double'],tools={inc:x=>x+1,double:x=>2*x};
const fresh=id=>createCore({id,skills:[...skills],maxDepth:2});
const c=fresh('a'),other=fresh('b');
const points=(agent,q={})=>agent.experiences({limit:8,offset:0,...q});
const query=q=>points(c,q);
const tags=rows=>rows.map(r=>r.kind==='practice'?`${r.id}:${r.index}`:r.id);
const scope={goal:'scale',context:'A'};
const obs={...scope,id:'example',source:'original',input:2,output:4};
c.observe({...obs});
assert.deepEqual(query(),[]);
assert.equal(c.ingest(obs.id),true);
c.observe({...obs,id:'copy'});
assert.equal(c.ingest('copy'),false);
const observed=query({source:obs.source});
assert.equal(observed.length,1);
for(const [key,value] of Object.entries({kind:'observation',id:obs.id,...scope,input:2,output:4,ok:true})){
  assert.equal(observed[0][key],value);
}
assert.deepEqual(query({source:obs.source,context:'B'}),[]);
console.log('PASS pending, ingestion and source deduplication');

const two=c.practice({...scope,id:'two',input:5,budget:2},tools,y=>y===10);
assert.deepEqual(two.attempts.map(a=>[a.path,a.ok]),[[['inc'],false],[['double'],true]]);
const pair=c.practice({id:'pair',goal:'compose',context:'A',input:7,budget:1,
  examples:[[2,6],[3,8]]},tools,y=>y===16);
assert.equal(pair.ok,true);
assert.deepEqual(pair.attempts[0].path,skills);
const all=query();
assert.deepEqual(tags(all),['pair:0','two:1','two:0','example']);
for(const [i,[id,index,input,output,ok,path,goal]] of [
  ['pair',0,7,16,true,skills,'compose'],['two',1,5,10,true,['double'],'scale'],
  ['two',0,5,6,false,['inc'],'scale']].entries()){
  const expected={kind:'practice',id,index,input,output,ok,path,goal,context:'A'};
  for(const [k,v] of Object.entries(expected))assert.deepEqual(all[i][k],v);
}
assert.deepEqual(query({skills}),all.slice(0,3));
assert.deepEqual(tags(query({skills:['inc']})),['pair:0','two:0']);
assert.deepEqual(tags(query({skills:['double']})),['pair:0','two:1']);
assert.deepEqual(tags(query({...scope,id:'two',skills:['inc']})),['two:0']);
assert.deepEqual(query({skills,id:'pair',...scope}),[]);
assert.deepEqual(query({skills,source:obs.source}),[]);
assert.deepEqual(query({source:obs.source}),observed);
assert.deepEqual(query({limit:2}).concat(query({offset:2,limit:2})),all);
assert.deepEqual(query({offset:4}),[]);
assert.deepEqual(tags(query({skills:['inc'],offset:1,limit:1})),['two:0']);
console.log('PASS intersected filters, skill union and pagination',JSON.stringify(tags(all)));

const saved=c.snapshot(),before=structuredClone(all);
const view=query();
view[0].path[0]='changed';
view[1].ok=false;
view.at(-1).output=-1;
view.pop();
assert.deepEqual(query(),before);
const callbacks=[];
const transient=c.practice({id:'temp',goal:'probe',context:'T',input:9,budget:1,temporary:true},
  tools,()=>true,{onAttempt:e=>{callbacks.push(e.index);}});
assert.equal(transient.ok,true);
assert.deepEqual(callbacks,[0]);
assert.deepEqual(query(),before);
assert.equal(c.snapshot(),saved);
const restored=restoreCore(saved);
assert.deepEqual(points(restored),before);
assert.deepEqual(points(restored,{source:obs.source}),observed);
console.log('PASS detached views, temporary callback exclusion and restore');

const dest={goal:'transfer',context:'B'};
const request=(id,hint)=>({id,...dest,input:9,budget:1,hint});
function invalid(agent,hint){
  const snap=agent.snapshot();
  let calls=0;
  assert.throws(()=>agent.practice(request('invalid',hint),tools,()=>{calls++;return true;}));
  assert.equal(calls,0);
  assert.equal(agent.snapshot(),snap);
}
for(const hint of [{id:'two',index:0},{id:'two',index:2},{id:'absent',index:0},{id:'temp',index:0}])invalid(c,hint);
invalid(other,{id:'pair',index:0});
assert.deepEqual(points(other),[]);
console.log('PASS failed, missing, temporary and foreign references rejected');

function transfer(agent,id,hint,expected,ok,path,output){
  assert.deepEqual(points(agent,dest),[]);
  const result=agent.practice(request(id,hint),tools,y=>y===expected);
  assert.equal(result.attempts.length,1);
  const [a]=result.attempts;
  assert.deepEqual([a.origin,a.source,a.path,a.steps.at(-1),a.ok,result.ok],['hint',hint.id,path,output,ok,ok]);
  assert.deepEqual(tags(points(agent,dest)),[id+':0']);
  assert.deepEqual(points(agent,{context:'A'}),before);
  assert.deepEqual(agent.evidence({...dest,limit:8}).map(e=>[e.input,e.output,e.ok]),[[9,output,ok]]);
  assert.deepEqual(points(restoreCore(agent.snapshot())),points(agent));
  console.log(id,JSON.stringify([hint,a.path,output,ok]));
}
transfer(c,'positive',{id:'pair',index:0},20,true,skills,20);
transfer(restored,'counterexample',{id:'pair',index:0},10,false,skills,20);
transfer(restoreCore(saved),'nonzero-index',{id:'two',index:1},18,true,['double'],18);
console.log('PASS cross-context hints and evidence separation');
