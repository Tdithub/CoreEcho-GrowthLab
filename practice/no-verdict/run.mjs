import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
isolate(root,'no-verdict');

const names=['blind','all','recent','reset'];
function draw(state){
  state.x=(1664525*state.x+1013904223)>>>0;
  return state.x>>>24;
}
function predict(history,x){
  if(!history.length)return -1;
  let best=Infinity,chosen=[];
  for(let cd=0;cd<3;cd++)for(let cb=0;cb<2;cb++){
    let mismatches=0;
    for(const item of history){
      const expected=item.a^((item.x>>cd)&1)^cb;
      if(expected!==item.y)mismatches++;
    }
    if(mismatches<best){best=mismatches;chosen=[];}
    if(mismatches===best)chosen.push([cd,cb]);
  }
  let zeros=0,ones=0;
  for(const [cd,cb] of chosen){
    if(((x>>cd)&1)^cb)ones++;
    else zeros++;
  }
  if(zeros===ones)return -1;
  return zeros>ones?0:1;
}
function replay(d,b,seed,name){
  const state={x:seed},history=[],pred=[],act=[],out=[];
  for(let t=0;t<96;t++){
    const u=draw(state),v=draw(state),w=draw(state),x=u%8;
    if(name==='reset'&&t===32)history.length=0;
    const seen=name==='blind'?[]:name==='recent'?history.slice(-12):history;
    const guess=predict(seen,x);
    const assigned=t<32;
    const a=assigned?v%2:guess<0?w%2:guess^(v%2);
    const y=a^((x>>d)&1)^b^(t>=64?1:0);
    if(name!=='blind')history.push({x,a,y});
    pred.push(guess<0?'?':String(guess));
    act.push(String(a));
    out.push(String(y));
  }
  assert.equal(pred.length+act.length+out.length,288);
  return [d,b,seed,name,pred.join(''),act.join(''),out.join('')];
}
const rows=[];
for(let d=0;d<3;d++)for(let b=0;b<2;b++)for(let seed=1;seed<=32;seed++){
  for(const name of names)rows.push(replay(d,b,seed,name));
}
assert.equal(rows.length,768);
console.log(JSON.stringify(rows));
