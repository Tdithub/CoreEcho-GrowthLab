import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';

const root=process.cwd();
assert.deepEqual(readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of ['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'])assert.equal(process.env[k],root);
isolate(root,'change');
const {createCore,restoreCore}=await import('../../framework/core.mjs');

const decode=n=>[Math.floor(n/16),n%16];
const environments={
  plain:(_,x)=>x+1,
  wrap:(_,x)=>(x+1)%12,
  switch:(t,x)=>t<6?x+1:(x+1)%12,
  glitch:(t,x)=>t===6?0:x+1
};
const later=[[6,11],[7,5],[8,11],[9,12]];
const rules={plus:x=>x+1,mod12:x=>(x+1)%12};
function forecast(old){
  const compatible=Object.keys(rules).filter(k=>old.every(([,x,y])=>rules[k](x)===y));
  assert.ok(compatible.length);
  return Object.freeze(compatible.map(rule=>Object.freeze({rule,
    basis:Object.freeze(old.map(([t])=>t)),
    expected:Object.freeze(later.map(([,x])=>rules[rule](x)))
  })));
}
function restore(core,rows){
  const saved=core.snapshot(), copy=restoreCore(saved);
  assert.equal(copy.snapshot(),saved);
  for(const row of rows)assert.deepEqual(copy.result(row.id),row);
  return copy;
}
function visible(row){return [...decode(row.input),row.output];}
function run(oldInputs,environment){
  const tools={read:n=>environment(...decode(n))};
  let core=createCore({id:'change',skills:['read']});
  const rows=[];
  function measure([t,x]){
    const row=core.act({id:`a${t}`,input:16*t+x,path:['read'],context:'dial'},tools);
    assert.equal(row.met,null);
    assert.deepEqual(decode(row.input),[t,x]);
    rows.push(row);
    return visible(row);
  }
  const old=oldInputs.map(measure);
  core=restore(core,rows);
  const prior=forecast(old);
  const recent=[],conflicts=[];
  let retelling;
  for(const [i,point] of later.entries()){
    const fact=measure(point);
    recent.push(fact);
    const [t,,y]=fact;
    for(const p of prior)if(p.expected[i]!==y)conflicts.push({rule:p.rule,t,expected:p.expected[i],actual:y});
    if(i===0){
      const branch=restore(core,rows), source=rows.at(-1);
      const before=[...branch.sameResult(y)];
      assert.equal(source.id,'a6');
      assert.ok(before.some(row=>row.id===source.id));
      const note=branch.trace({id:'quote',content:y,refs:[source.id]});
      const check=restore(branch,rows);
      assert.deepEqual(check.fragment('quote'),note);
      assert.deepEqual([...check.sameResult(y)],before);
      assert.deepEqual(rows.map(r=>visible(check.result(r.id))),[...old,...recent]);
      retelling={note,newMeasurements:0};
    }
  }
  const final=restore(core,rows);
  const first=rows[old.length],redo=rows.at(-2);
  assert.notEqual(redo.id,first.id);
  assert.deepEqual([first,redo].map(r=>visible(final.result(r.id)).slice(0,2)),[[6,11],[8,11]]);
  return {old,prior,recent,conflicts,retelling,redo:{t:8,newMeasurements:1},actions:rows.length};
}

function audit(boundary){
  const inputs=[[1,0],[2,1],[3,2],[4,3]];
  if(boundary)inputs.push([5,11]);
  const times=[...inputs,...later].map(([t])=>t);
  const histories=Object.fromEntries(Object.entries(environments).map(([name,env])=>[name,run(inputs,env)]));
  const names=Object.keys(histories);
  const first={};
  for(const [i,a] of names.entries())for(const b of names.slice(i+1))first[`${a}/${b}`]=null;
  const prefixes=[0,...times].map((t,n)=>{
    const classes=new Map();
    for(const name of names){
      const h=histories[name], key=JSON.stringify([...h.old,...h.recent].slice(0,n));
      if(!classes.has(key))classes.set(key,[]);
      classes.get(key).push(name);
    }
    const groups=[...classes.values()];
    const newlySeparated=[];
    for(const pair of Object.keys(first)){
      const [a,b]=pair.split('/');
      if(first[pair]===null&&!groups.some(g=>g.includes(a)&&g.includes(b))){
        first[pair]=t;
        newlySeparated.push(pair);
      }
    }
    return {t,groups,newlySeparated,defer:groups.filter(g=>g.length>1).flat()};
  });
  assert.deepEqual(first,{'plain/wrap':boundary?5:6,'plain/switch':6,'plain/glitch':6,
    'wrap/switch':boundary?5:null,'wrap/glitch':boundary?5:8,'switch/glitch':8});
  for(const t of [7,9]){
    const i=prefixes.findIndex(p=>p.t===t);
    assert.deepEqual(prefixes[i].groups,prefixes[i-1].groups);
  }
  assert.deepEqual(histories.switch.prior,histories.glitch.prior);
  assert.deepEqual(histories.switch.prior.map(p=>p.rule),boundary?['plus']:['plus','mod12']);
  assert.deepEqual(histories.wrap.prior.map(p=>p.rule),boundary?['mod12']:['plus','mod12']);
  return {boundary,histories,prefixes,first};
}
console.log(JSON.stringify([audit(false),audit(true)],null,2));
