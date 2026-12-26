import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';
import {isolate} from './offline.mjs';
isolate(fs.mkdtempSync(path.join(os.tmpdir(),'gc05b-')),'run');
const {newAgent,names}=await import('./policy.mjs');
const N=120;
function practice(period){
  const total=names.map(()=>0);
  for(const initial of [0,1]){
    const a=newAgent();
    for(let i=0;i<N;i++){
      const p=a.choose(false);a.receive(p.action===(initial^(Math.floor(i/period)%2)));
    }
    a.losses().forEach((x,i)=>total[i]+=x);
  }
  // One bounded piece of historical evidence: which method won the two practice episodes.
  return {loss:total,prior:total.map(x=>x===Math.min(...total)?0:1)};
}
const practice5=practice(5),practice7=practice(7);
assert.deepEqual(practice5.prior,practice7.prior);
const skills={cold:[null,null],experienced:[practice5.prior,null],stay:[null,1],rhythm:[null,2],memorized5:[null,0]};
const scenarios=['fixed5','fixed12','variable','signal','success','noise','change','random'];
const results={},samples=[];
for(const world of scenarios){
 const rows=results[world]={};
 for(const [method,[prior,fixed]] of Object.entries(skills)){
  const s=rows[method]={errors:0,first24:0,last60:0,flips:0,missedFlip:0,wrongOtherwise:0,selected:[0,0,0,0,0]};
  for(let seed=1;seed<=32;seed++)for(const initial of [0,1]){
    let randState=seed*7919;
    const rand=n=>{randState=(Math.imul(1664525,randState)+1013904223)>>>0;return Math.floor(randState*n/4294967296);};
    const agent=method==='memorized5'?null:newAgent(prior??undefined);
    let anchor=0;
    let truth=initial,previous=initial,success=0,until=3+rand(8);
    for(let t=0;t<N;t++){
      const noise=rand(10)===0,signal=t>0&&rand(6)===0,random=rand(2);
      let switchNow=false;
      if(world==='variable'&&t===until){switchNow=true;until+=3+rand(8);}
      if(world==='signal')switchNow=signal;
      if(world==='success'&&success===6){switchNow=true;success=0;}
      if(world==='change')switchNow=t>0&&(t<60?t%5===0:(t-60)%12===0);
      if(['fixed5','fixed12','noise'].includes(world))switchNow=t>0&&t%(world==='fixed12'?12:5)===0;
      if(world==='random'&&t>0)truth=initial^random;
      if(switchNow)truth^=1;
      const shown=world==='signal'&&signal;
      // A deliberately non-adaptive control carries the literal five-step schedule, aligned to its first observation.
      const p=agent?agent.choose(shown,fixed):{action:anchor^(Math.floor(t/5)%2)};
      const wrong=Number(p.action!==truth),feedback=Boolean((1-wrong)^Number(world==='noise'&&noise));
      if(t===0)anchor=p.action^Number(!feedback);
      if(agent)agent.receive(feedback);
      if(world==='success')success=wrong?0:success+1;
      const flipped=t>0&&previous!==truth;
      s.errors+=wrong;s.first24+=wrong*Number(t<24);s.last60+=wrong*Number(t>=60);
      s.flips+=Number(flipped);s.missedFlip+=wrong*Number(flipped);s.wrongOtherwise+=wrong*Number(!flipped);
      if(method!=='memorized5')s.selected[p.selected]++;
      if(seed===1&&initial===1)samples.push({world,method,t,signal:shown,action:p.action,feedback,truth,policy:method==='memorized5'?'fixed5':names[p.selected]});
      previous=truth;
    }
  }
  assert.equal(s.errors,s.missedFlip+s.wrongOtherwise);
 }
 if(world!=='success')assert.equal(new Set(Object.values(rows).map(r=>r.flips)).size,1);
}
for(const world of ['fixed5','fixed12','variable','signal','success','change']){
 const s=results[world].stay;assert.equal(s.flips,s.missedFlip);assert.equal(s.wrongOtherwise,32);
}
assert.equal(results.fixed12.rhythm.errors,160);
const {phaseControl}=await import('./phase.mjs');
const phase=phaseControl(practice5.prior);
assert.equal(phase.length,34);
console.log(JSON.stringify({practice5,practice7,results,samples,phase},null,2));
