import os from 'node:os';import path from 'node:path';import fs from 'node:fs';import assert from 'node:assert/strict';
import {isolate} from './offline.mjs';
isolate(fs.mkdtempSync(path.join(os.tmpdir(),'s05c-')),'trial');
const {create}=await import('./selector.mjs');
const scenarios=['clean','noisy','misleading','switch','stale','equivalent','missing','random'];
const methods=['fixed','cue','rotate','blind','mix','all','fallback'];
const result={},traces=[];
function stream(seed){let x=seed;return n=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return Math.floor(x*n/4294967296);};}
// Inputs have 16 observable signals. Every skill reads one signal, directly or inverted.
function execute(id,x){return ((x>>(id>>1))&1)^(id&1);}
function count(){return {correct:0,wrong:0,skip:0,suitable:0,other:0,probes:0,scoredCandidates:0,hasMatch:0};}
for(const scenario of scenarios){
 const rows=result[scenario]=Object.fromEntries(methods.map(m=>[m,{first:count(),second:count()}]));
 for(let seed=1;seed<=64;seed++){
  const actors=methods.map(create),rng=stream(seed*104729);
  const original=(seed-1)%32;
  for(let tick=0;tick<192;tick++){
    const switched=tick>=96&&(scenario==='switch'||scenario==='stale');
    const target=switched?(original+11)%32:original;
    const family=target>>3;
    const bad=(family+1+rng(3))%4;
    const noisy=rng(100)<30;
    let cue=family;
    if(scenario==='noisy'&&noisy||scenario==='misleading')cue=bad;
    if(scenario==='stale')cue=original>>3;
    const matches=scenario==='missing'||scenario==='random'?[]:[target];
    if(scenario==='equivalent')matches.push((target+8)%32);
    function stimulus(){
      let x=rng(65536);const coin=rng(2);
      if(scenario==='equivalent'){
        const j=matches[1]>>1;x=(x&~(1<<j))|(((x>>(target>>1))&1)<<j);
      }
      const truth=scenario==='random'?coin:scenario==='missing'?((x&1)^((x>>1)&1)):execute(target,x);
      return {x,truth};
    }
    const trial=stimulus(),test=stimulus();
    for(const [i,m] of methods.entries()){
      const s=rows[m][tick<96?'first':'second'],actor=actors[i];
      let calls=0;const ids=actor.probe({cue,tick},id=>{calls++;return execute(id,trial.x);});
      assert.equal(calls,m==='all'?32:4);assert.equal(new Set(ids).size,calls);
      const probeAction=tick%2,ok=probeAction===trial.truth;
      actor.feedback(tick,probeAction,ok);
      s.probes++;s.scoredCandidates+=calls;s.hasMatch+=Number(ids.some(id=>matches.includes(id)));
      let used=0;const {skill,button}=actor.choose(id=>{used++;return execute(id,test.x);});
      assert.equal(used,Number(skill!==null));
      if(button===null)s.skip++;
      else {s[button===test.truth?'correct':'wrong']++;s[matches.includes(skill)?'suitable':'other']++;}
      if(seed===9)traces.push([scenario,tick,m,cue,trial.x,probeAction,ok,ids,test.x,skill,button,test.truth]);
    }
  }
 }
 for(const m of methods)for(const s of Object.values(rows[m])){
   assert.equal(s.correct+s.wrong+s.skip,6144);assert.equal(s.suitable+s.other,s.correct+s.wrong);
   assert.equal(s.scoredCandidates,m==='all'?196608:24576);
   if(scenario==='missing'||scenario==='random')assert.equal(s.suitable,0);
 }
}
assert.deepEqual(result.switch.all,result.stale.all);
assert.deepEqual(result.switch.blind,result.stale.blind);
assert.deepEqual(result.clean.first,result.switch.first);
assert.equal(result.misleading.cue.second.suitable,0);
console.log(JSON.stringify({result,traces}));
