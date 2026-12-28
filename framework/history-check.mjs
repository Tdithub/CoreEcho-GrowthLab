import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'history');
const {createCore,restoreCore}=await import('./core.mjs');
const tools={inc:x=>x+1,double:x=>2*x};
const config={id:'p',skills:Object.keys(tools)},scope={context:'A',goal:'g'};
const c=createCore(config);
for(let i=0;i<70;i++){
  const id='o'+i;
  c.observe({...scope,id,source:id,input:i,output:i+1});c.ingest(id);
}
c.observe({...scope,id:'late',source:'other',input:0,output:2});c.ingest('late');
assert.equal(c.evidence({...scope,limit:1})[0].conflict,true);
const first=c.practice({...scope,id:'p1',input:9,memoryLimit:1},tools,y=>y===10);
assert.equal(first.ok,true);
const again=c.practice({...scope,id:'p2',input:8,memoryLimit:1},tools,y=>y===9);
assert.equal(again.attempts[0].source,'p1');
const saved=c.snapshot();assert.equal(restoreCore(saved).snapshot(),saved);
for(const corrupt of [s=>s.events[0].basis[0].id='missing',s=>s.events[1].attempts[0].source='p2']){
  const data=JSON.parse(saved);corrupt(data);assert.throws(()=>restoreCore(JSON.stringify(data)));
}
const prior=restoreCore(JSON.stringify({version:1,config,events:[{...scope,id:'old',input:5,examples:[],budget:1,
  attempts:[{path:['inc'],steps:[5,6],ok:true,origin:'search',source:null}],ok:true}]}));
assert.equal(prior.evidence(scope)[0].output,6);
assert.equal(restoreCore(prior.snapshot()).snapshot(),prior.snapshot());
console.log('PASS conflict outside recent 64, missing evidence, cyclic parent, legacy snapshot');
