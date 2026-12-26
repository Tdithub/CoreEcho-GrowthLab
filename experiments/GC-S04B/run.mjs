import {isolate} from './offline.mjs';
import os from 'node:os';import path from 'node:path';import fs from 'node:fs';import assert from 'node:assert/strict';
isolate(fs.mkdtempSync(path.join(os.tmpdir(),'gc04b-')),'experiment');
const {group,decide,verify}=await import('./evidence.mjs');
const names=['mentions','roots','weighted'];
const modes=['single','copies','unknown','hidden','shift','shift-no-check','shift-echo-check','common'];
const origins=['A','B','C'];
const empty=()=>({correct:0,wrong:0,skip:0});
const results={},trace=[];
function make(seed){let s=seed;return ()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296;};}
const a={origin:'A',value:1},b={origin:'B',value:0};
assert.deepEqual(group([a,a,b]),[['A',1],['B',0]]);
assert.deepEqual(group([a,{...a,value:0},a,b]),[['B',0]]);
assert.equal(decide([{...a,origin:null}],new Map(),'roots').answer,null);
assert.equal(decide([a,b],new Map(),'roots').answer,null);
assert.deepEqual(verify(new Map(),[a,a,a],1).get('A'),[true]);
for (const mode of modes){
 const blocks=results[mode]={};
 for(const key of ['before','early','late','all'])blocks[key]=Object.fromEntries(names.map(n=>[n,empty()]));
 for(let seed=1;seed<=64;seed++){
  const rand=make(seed*7919);let history=new Map();const queue=[];
  for(let t=0;t<128;t++){
    // Verification for round t-3 arrives before this round. No current answer goes into history.
    if(queue.length&&queue[0].due===t){const q=queue.shift();if(q.verdict!==null)history=verify(history,q.messages,q.verdict);}
    const truth=Number(rand()<0.5),draws=[rand(),rand(),rand()],shared=rand()<0.22;
    const changing=mode.startsWith('shift');
    const reliability=[changing?(t<64?0.95:0.1):0.64,0.8,0.8];
    const original=origins.map((origin,j)=>({origin,value:truth^Number(draws[j]>=reliability[j])}));
    if(mode==='common'&&shared)for(const m of original)m.value=1-truth;
    const messages=original.map(m=>({...m}));
    if(mode!=='single')for(let j=0;j<5;j++)messages.push({origin:mode==='unknown'?null:mode==='hidden'?'D'+j:'A',value:original[0].value});
    const answers=names.map(n=>decide(messages,history,n).answer);
    const verdict=t>=64 && mode==='shift-no-check'?null:t>=64 && mode==='shift-echo-check'?original[0].value:truth;
    queue.push({due:t+3,messages,verdict});
    if(t>=32){
      const phase=t<64?'before':t<80?'early':'late';
      names.forEach((n,i)=>{const k=answers[i]===null?'skip':answers[i]===truth?'correct':'wrong';blocks[phase][n][k]++;blocks.all[n][k]++;});
    }
    if(seed===1)trace.push({mode,t,truth,claims:original.map(m=>m.value),verdict,answers});
  }
 }
 for(const n of names)assert.equal(Object.values(blocks.all[n]).reduce((a,b)=>a+b),6144);
}
for(const n of ['roots','weighted'])for(const k of ['before','early','late','all']){
  assert.deepEqual(results.single[k][n],results.copies[k][n]);assert.deepEqual(results.single[k][n],results.unknown[k][n]);
}
for(const k of ['shift-no-check','shift-echo-check']){
  assert.deepEqual(results[k].before,results.shift.before);
  for(const n of ['mentions','roots'])assert.deepEqual(results[k].all[n],results.shift.all[n]);
}
assert.deepEqual(results.hidden.all.roots,results.copies.all.mentions);
console.log(JSON.stringify({results,trace},null,2));
