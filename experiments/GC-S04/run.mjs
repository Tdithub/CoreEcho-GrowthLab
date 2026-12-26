import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {isolate} from './offline.mjs';
isolate(fs.mkdtempSync(path.join(os.tmpdir(),'gc04-')),'trial');
const {compare,decide,select,reconcile}=await import('./core.mjs');
const modes=['stable','glitch','reverse','another','return'];
const methods=['recent','prior','pause','random','target'];
function rng(seed) {
  let x=seed;
  return n=>{ x=(Math.imul(x,1664525)+1013904223)>>>0;return Math.floor(n*x/4294967296); };
}
// Only the evaluator knows which rule is true. The four bits are numbered from the right.
const label=(h,x)=>(Math.floor(x/(2**Math.floor(h/2)))+h%2)%2;
const report={stats:{},sample:[]};
for(let a=0;a<8;a++)for(let b=0;b<8;b++)if(a!==b){
  const pair={recent:a,prior:b,conflict:true};
  assert.equal(select(pair,0,true,false,1),null);assert.equal(select(pair,0,true,true,0),null);
  for(let start=0;start<16;start++){
    const x=select(pair,start,true,true,1);assert.notEqual(label(a,x),label(b,x));
    const p={x,action:0,ok:label(a,x)===0,t:5};
    assert.equal(reconcile(pair,p,5),null);assert.equal(reconcile(pair,p,6),a);assert.equal(reconcile(pair,p,11),null);
  }
}
for(const mode of modes){
 const block=report.stats[mode]={};
 for(const channel of ['clean','shared']){
  const stat=block[channel]={conflicts:0,probes:0,rows:{}};
  for(const m of methods)stat.rows[m]={correct:0,wrong:0,skip:0};
  for(let seed=101;seed<=132;seed++)for(let h=0;h<8;h++){
    const draw=rng(seed), pick=rng(9999+seed);
    const pivot=51+draw(13), duration=8+draw(9), back=pivot+23+draw(11);
    const history=[], last={random:null,target:null};let budget=6,next=0;
    for(let t=0;t<128;t++){
      const x=draw(16),start=pick(16),pair=compare(history);
      const pred={recent:decide(pair.recent,x),prior:decide(pair.prior,x),pause:decide(reconcile(pair,null,t),x)};
      for(const m of ['target','random'])pred[m]=decide(reconcile(pair,last[m],t),x);
      const query=t>=48 && pair.conflict && t>=next && budget>0;
      const probes=query?['random','target'].map(m=>[m,select(pair,start,m==='target',true,budget)]):[];
      let world=h;
      if(t>=pivot){
        if(mode==='reverse'||(mode==='return'&&t<back))world=h^1;
        if(mode==='another')world=(h+2)%8;
      }
      const bad=mode==='glitch'&&t>=pivot&&t<pivot+duration;
      const answer=label(world,x);
      if(t>=48){
        stat.conflicts+=Number(pair.conflict);
        for(const m of methods)stat.rows[m][pred[m]===null?'skip':pred[m]===answer?'correct':'wrong']++;
      }
      if(query){
        budget--;next=t+6;stat.probes++;
        for(const [m,q] of probes){
          assert.notEqual(q,null);
          last[m]={t,x:q,action:0,ok:(label(world,q)^Number(bad&&channel==='shared'))===0};
        }
      }
      // Scheduled action is common to every group. Probe feedback is separate and only usable next round.
      const action=t%2;
      history.push({x,action,ok:action===(answer^Number(bad))});
      if(seed===101&&h===0&&mode==='glitch')report.sample.push({channel,t,x,world,bad,...pair,pred,probes,answer});
    }
    assert.ok(budget>=0);
  }
  for(const row of Object.values(stat.rows))assert.equal(row.correct+row.wrong+row.skip,20480);
  assert.ok(stat.probes<=1536);
 }
 if(mode!=='glitch')assert.deepEqual(block.clean,block.shared);
 assert.equal(block.clean.probes,block.shared.probes);
 for(const k of ['recent','prior','pause'])assert.deepEqual(block.clean.rows[k],block.shared.rows[k]);
}
console.log(JSON.stringify(report,null,2));
