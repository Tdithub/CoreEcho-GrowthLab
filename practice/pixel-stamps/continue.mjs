import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'continuation');
const {restoreCore}=await import('../../framework/core.mjs');
const pack=rows=>rows.reduceRight((n,r)=>128*n+r,0);
function map(input,position){
  let out=0;
  for(let n=0;n<49;n++)if(Math.floor(input/2**n)%2)out+=2**position(n%7,Math.floor(n/7));
  return out;
}
const tools={flip:n=>map(n,(x,y)=>6-x+7*y),turn:n=>map(n,(x,y)=>6-y+7*x)};
const shapes={triangle:[15,7,3,1,0,0,0],hook:[7,1,1,1,3,0,0]};
for(const state of ['beforeMiss','afterMiss','shownL','afterL','studio']){
  const snapshot=fs.readFileSync(new URL(`./${state}.json`,import.meta.url),'utf8').trim();
  for(const [name,shape] of Object.entries(shapes))for(const live of [false,true]){
    const core=restoreCore(snapshot),input=pack(shape),target=map(input,(x,y)=>y+7*x);
    const req={goal:'stamp',context:'A',id:name,input,budget:2,memoryLimit:8,temporary:true};
    const result=core.practice(req,tools,v=>v===target,{
      onAttempt:({attempt})=>live&&!attempt.ok?'avoid-output':undefined
    });
    assert.equal(core.snapshot(),snapshot);
    console.log(state,name,live?'live':'baseline',result.ok,result.calls,
      JSON.stringify(result.attempts.map(a=>[a.path,a.steps.at(-1),a.ok])));
  }
}
