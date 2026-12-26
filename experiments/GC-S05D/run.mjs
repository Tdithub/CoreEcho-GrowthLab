import os from 'node:os';import path from 'node:path';import fs from 'node:fs';import assert from 'node:assert/strict';import {isolate} from './offline.mjs';
isolate(fs.mkdtempSync(path.join(os.tmpdir(),'gc05d-')),'lab');
const {policy}=await import('./policy.mjs');
const scenes=['steady','oneFalse','B','return','xor','random'];const modes=['stay','flip','review'];
const report={},sample=[];
for(const scene of scenes){
 const rows=report[scene]={};
 for(const m of modes)rows[m]={correct:0,wrong:0,learn:0,skip:0,switches:0,finishA:0};
 for(let seed=1;seed<=32;seed++){
  const agents=modes.map(policy);let z=seed*7919;
  const draw=n=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return Math.floor(z*n/4294967296);};
  for(let t=0;t<160;t++){
   const raw=draw(16),coin=draw(2),x=t===32?4:raw,A=x>>3,B=(x>>2)&1;
   let truth=A;
   if(t>=32){if(scene==='B'||(scene==='return'&&t<96))truth=B;if(scene==='xor')truth=A^B;if(scene==='random')truth=coin;}
   for(const [i,a] of agents.entries()){
    const before=a.strategy,{kind,action}=a.choose(x),ok=action===null?null:(action===truth)!==(scene==='oneFalse'&&t===32);
    if(action!==null)a.feedback(ok);
    if(t>=32){const row=rows[modes[i]];row[kind==='use'?(action===truth?'correct':'wrong'):kind]++;row.switches+=Number(before!==a.strategy);if(t===159)row.finishA+=Number(a.strategy==='A');}
    if(seed===1)sample.push({scene,method:modes[i],t,x,before,kind,action,ok,after:a.strategy,truth});
   }
  }
 }
 for(const s of Object.values(rows))assert.equal(s.correct+s.wrong+s.learn+s.skip,4096);
}
for(const m of modes){
 const prefix=scene=>sample.filter(e=>e.method===m&&e.scene===scene&&e.t<=32).map(({scene,truth,...rest})=>rest);
 assert.deepEqual(prefix('oneFalse'),prefix('B'));
}
assert.equal(report.oneFalse.review.switches,0);assert.equal(report.steady.review.correct,4096);
console.log(JSON.stringify({report,sample}));
