import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {isolate} from './offline.mjs';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gc03-'));
isolate(dir,'trial');
const {initial,update,retract,predict}=await import('./sandbox/learner.mjs');
const {pack,unpack}=await import('./sandbox/snapshot.mjs');
const {estimate,infer}=await import('./sandbox/revise.mjs');
const patterns=Array.from({length:16},(_,i)=>i.toString(2).padStart(4,'0'));
const truth=(rule,x)=>['left','right'][(Number(x[rule>>1])+rule%2)%2];
const models=['exact','all','win8','win16'];
const profiles=['stable','oneError','burst8','reverse','newLight','return','noisyReverse'];
const stats={},trace=[];
const flip=a=>a==='left'?'right':'left';
function stream(seed){
  let x=seed; const rand=()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
  const out=[];
  for(let k=0;k<6;k++){
    const rows=patterns.slice();
    for(let i=15;i>0;--i){const j=Math.floor(rand()*(i+1));[rows[j],rows[i]]=[rows[i],rows[j]];}
    out.push(...rows);
  }
  return out;
}
function exactRule(state){
  const p=predict(state,'0000');if(p.status!=='candidate')return null;
  const c=p.candidates[0];return 2*(c.position-1)+Number(c.invert);
}
function lag(history,start,end){
  for(let i=start;i<=end-4;i++)if(history.slice(i,i+4).every(r=>r.rule===r.world))return i-start;
  return null;
}
for(const profile of profiles){
  const group=stats[profile]={};
  for(const key of models)group[key]={total:0,correct:0,wrong:0,abstain:0,wrongRuleRuns:0,first:[],back:[]};
  for(let seed=1;seed<=16;seed++)for(let original=0;original<8;original++){
    let state=initial('seed');
    const log=Object.fromEntries(models.map(k=>[k,[]]));
    const xs=stream(seed);
    for(let t=0;t<xs.length;t++){
      const lights=xs[t];
      const evidence=estimate(state,16);
      const rules={exact:exactRule(state),all:estimate(state,256).rule,win8:estimate(state,8).rule,win16:evidence.rule};
      const predictions=models.map(k=>infer(rules[k],lights));
      // A common scheduled probe keeps the observations and action budget paired.
      const action=t%2?'right':'left';
      let world=original;
      if(t>=32){
        if(['reverse','noisyReverse'].includes(profile)||(profile==='return'&&t<64))world=original^1;
        if(profile==='newLight')world=(original+2)%8;
      }
      const answer=truth(world,lights);
      const noise=(profile==='oneError'&&t===32)||(profile==='burst8'&&t>=32&&t<40)||
        (profile==='noisyReverse'&&t>=32&&[3,12].includes(t%16));
      const observed=noise?flip(answer):answer;
      for(const [i,k] of models.entries()){
        const r={t,world,rule:rules[k],prediction:predictions[i]};log[k].push(r);
        if(t<32)continue;
        const s=group[k];s.total++;s[r.prediction===null?'abstain':r.prediction===answer?'correct':'wrong']++;
      }
      if(seed===1&&original===2)trace.push({profile,t,lights,world,action,prediction:predictions[3],rule:rules.win16,margin:evidence.margin,answer,feedback:observed===action});
      const event={individual:'seed',id:'e'+t,lights,action,prediction:predictions[3],feedback:observed===action,willing:true,permitted:true,opportunity:true};
      const before=state;state=update(state,event);
      if(seed===1&&original===2&&[32,39,63,75].includes(t)){
        assert.equal(update(state,event),state);assert.deepEqual(retract(state,event.id),before);
        assert.deepEqual(estimate(unpack(pack(state),'seed')),estimate(state));
      }
    }
    for(const k of models){
      const rows=log[k],s=group[k];assert.equal(rows[32].rule,original);
      if(rows.slice(32).some(r=>r.rule!==null&&r.rule!==r.world))s.wrongRuleRuns++;
      if(['reverse','newLight','return','noisyReverse'].includes(profile))s.first.push(lag(rows,32,profile==='return'?64:96));
      if(profile==='return')s.back.push(lag(rows,64,96));
    }
  }
}
for(const field of ['willing','permitted','opportunity']){
 const e={individual:'seed',lights:'1000',id:'skip',action:null,prediction:null,feedback:null,willing:true,permitted:true,opportunity:true,[field]:false};
 assert.deepEqual(estimate(update(initial('seed'),e)),estimate(initial('seed')));
 assert.throws(()=>update(initial('seed'),{...e,action:'left'}),/blocked-action/);
}
for(const p of profiles)for(const k of models){
 const s=stats[p][k];assert.equal(s.total,8192);assert.equal(s.correct+s.wrong+s.abstain,s.total);
 for(const key of ['first','back']){
   const a=s[key].filter(x=>x!==null).sort((a,b)=>a-b);
   s[key]={n:s[key].length,reached:a.length,median:a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:null,max:a.at(-1)??null};
 }
}
assert.equal(stats.stable.win16.correct,8192);
assert.equal(stats.oneError.win16.wrongRuleRuns,0);
assert.equal(stats.reverse.win16.first.reached,128);
assert.equal(stats.return.win16.back.reached,128);
for(const profile of ['reverse','burst8'])assert.deepEqual(trace.filter(r=>r.profile===profile&&r.t>=32&&r.t<=40).map(r=>r.prediction),trace.filter(r=>r.profile==='reverse'&&r.t>=32&&r.t<=40).map(r=>r.prediction));
console.log(JSON.stringify({stats,trace},null,2));
