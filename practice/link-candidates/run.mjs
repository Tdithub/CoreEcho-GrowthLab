import assert from 'node:assert/strict';
import fs from 'node:fs';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const k of ['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'])assert.equal(process.env[k],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'links');

// Each rule scans all relevant cells. No path decoding or early exit.
function propose(rows){
  const grid=new Map();
  for(const [x,id,y] of rows){
    if(!grid.has(id))grid.set(id,new Map());
    assert(!grid.get(id).has(x));
    grid.get(id).set(x,y);
  }
  const ids=[...grid.keys()].sort(), inputs=[...grid.get(ids[0]).keys()];
  for(const col of grid.values())assert.deepEqual(new Set(col.keys()),new Set(inputs));
  const result={};
  for(const rule of ['any','same','all']){
    const pairs=[];
    let comparisons=0;
    for(const [i,a] of ids.entries())for(const b of ids.slice(i+1)){
      let matches=0;
      for(const x of inputs)for(const z of rule==='any'?inputs:[x]){
        comparisons++;
        if(grid.get(a).get(x)===grid.get(b).get(z))matches++;
      }
      if(rule==='all'?matches===inputs.length:matches>0)pairs.push(`${a}:${b}`);
    }
    result[rule]=Object.freeze({comparisons,pairs:Object.freeze(pairs)});
  }
  return Object.freeze(result);
}

async function trial(){
  const {createCore,restoreCore}=await import('../../framework/core.mjs');
  const ops=[x=>(x+1)%64,x=>63-x,x=>(3*x)%64,x=>8*(x%8)+Math.floor(x/8)];
  let calls=0, actualActs=0;
  const skills=Object.keys(ops), paths=[];
  let layer=[''];
  for(let depth=1;depth<=3;depth++){
    layer=layer.flatMap(p=>skills.map(s=>p+s));
    paths.push(...layer);
  }
  assert.equal(new Set(paths).size,84);
  const initial=createCore({id:'links',skills,maxDepth:3});
  function observe(core,inputs){
    const before=calls;
    for(const x of inputs)for(const p of paths){
      const id=`${x}/${p}`;
      assert.equal(core.result(id),null);
      const r=core.act({id,context:'grid',input:x,path:[...p]},ops);
      calls+=r.path.length;
      actualActs++;
      assert.equal(r.met,null);
      assert.equal(r.ok,null);
    }
    assert.equal(calls-before,228*inputs.length);
  }
  observe(initial,[0]);
  const saved=initial.snapshot(), baseCalls=calls;
  function fork(extra){
    const core=restoreCore(saved), seen=[0,...extra], start=calls;
    assert.equal(core.snapshot(),saved);
    observe(core,extra);
    const snapshot=core.snapshot(), end=calls;
    const reader=restoreCore(snapshot);
    const rows=seen.flatMap(x=>paths.map(p=>{
      const r=reader.result(`${x}/${p}`);
      assert.equal(r.input,x);
      assert.equal(r.path.join(''),p);
      return Object.freeze([r.input,r.path.join(''),r.output]);
    }));
    assert.equal([...reader.associate({ok:null})].length,rows.length);
    const rules=propose(Object.freeze(rows));
    assert.deepEqual(propose([...rows].reverse()),rules);
    assert.equal(reader.snapshot(),snapshot);
    assert.equal(core.snapshot(),snapshot);
    assert.equal(calls,end);
    return {seen,rows,rules,acts:rows.length,calls:baseCalls+end-start,extraCalls:end-start,
      snapshotBytes:Buffer.byteLength(snapshot),visibleBytes:Buffer.byteLength(JSON.stringify(rows))};
  }
  const branches=[fork([]),fork([1,2,3]),fork([17,34,51])];
  assert.equal(initial.snapshot(),saved);
  const actualCalls=calls;
  // Only now construct the external reference and score all frozen sets.
  const domain=Array.from({length:64},(_,i)=>i);
  const common=domain.filter(x=>branches.every(b=>!b.seen.includes(x)));
  assert.equal(common.length,57);
  let referenceCalls=0;
  const table=Object.fromEntries(paths.map(p=>[p,domain.map(x=>[...p].reduce((y,s)=>{
    referenceCalls++;
    return ops[s](y);
  },x))]));
  const differences=new Map(), hist={};
  let referenceComparisons=0;
  for(const [i,p] of paths.entries())for(const q of paths.slice(i+1)){
    const key=[p,q].sort().join(':');
    const diff=domain.filter(x=>{referenceComparisons++;return table[p][x]!==table[q][x]});
    differences.set(key,diff);
    hist[diff.length]=(hist[diff.length]??0)+1;
  }
  const exact=[...differences.keys()].filter(k=>!differences.get(k).length).sort();
  const pack=pairs=>pairs.join(' ');
  function score({pairs,comparisons},unseen){
    const selected=new Set(pairs);
    const falseLinks=pairs.filter(k=>differences.get(k).length);
    const missed=exact.filter(k=>!selected.has(k));
    const partial=falseLinks.filter(k=>differences.get(k).length<64);
    function on(xs){
      const bad=k=>differences.get(k).filter(x=>xs.includes(x));
      const failed=falseLinks.filter(k=>bad(k).length);
      const k=failed[0];
      const count=list=>list.reduce((sum,k)=>sum+bad(k).length,0);
      const example=k?{pair:k,input:bad(k)[0],outputs:k.split(':').map(p=>table[p][bad(k)[0]])}:null;
      return {failedPairs:failed.length,disagreements:count(falseLinks),cells:pairs.length*xs.length,
        partialDisagreements:count(partial),partialCells:partial.length*xs.length,example};
    }
    return {comparisons,candidates:pairs.length,trueLinks:pairs.length-falseLinks.length,
      falseLinks:falseLinks.length,missed:missed.length,partial:partial.length,
      unseen:on(unseen),common:on(common),missedIds:pack(missed),pairIds:pack(pairs)};
  }
  const results=branches.map(({rows,rules,...cost})=>{
    for(const [x,p,y] of rows)assert.equal(table[p][x],y);
    const unseen=domain.filter(x=>!cost.seen.includes(x));
    return {...cost,reversedEqual:true,snapshotUnchanged:true,
      rules:Object.fromEntries(Object.entries(rules).map(([k,v])=>[k,score(v,unseen)])),
      outputs:cost.seen.map(x=>rows.filter(r=>r[0]===x).map(r=>r[2]).join(' '))};
  });
  assert.equal(referenceCalls,64*228);
  assert.equal(actualActs,7*paths.length);
  return {paths:pack(paths),pairs:differences.size,common,actualCalls,actualActs,
    referenceCalls,referenceComparisons,disagreementHistogram:hist,
    exact:exact.length,exactIds:pack(exact),results};
}
process.stdout.write(JSON.stringify(await trial(),null,2)+'\n');
