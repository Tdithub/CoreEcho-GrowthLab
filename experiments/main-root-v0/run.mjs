import {isolate} from '../GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'main0');
const {individual}=await import('./core.mjs');
function step(agent,t,x,d,b,change){
  const stage=Math.floor(t/48), material='ABABBA'[stage];
  const target=(d+(material==='A'?0:change&&stage===3?2:1))%3;
  const bit=i=>x>>i&1;
  let n=0;
  const row=agent.attempt(material,i=>{
    assert.equal(n++,0);assert([0,1,2].includes(i));return bit(i);
  },a=>{
    assert.equal(n++,1);assert([0,1].includes(a));return a===(bit(target)^b);
  });
  assert.equal(n,2);return row;
}
const rows=[];
for(let seed=1;seed<=32;seed++){
  let s=seed;
  const xs=Array.from({length:288},()=>((s=(Math.imul(1664525,s)+1013904223)>>>0)>>>29));
  for(let d=0;d<3;d++)for(let b=0;b<2;b++)for(const change of [0,1]){
    for(const mode of ['live','cycle','errors','blind','pooled','focusFail','mapFail','bothFail']){
      const agent=individual(mode);let resumed,trace='';
      for(const [t,x] of xs.entries()){
        if(t===175)resumed=individual(mode,JSON.parse(agent.snapshot()));
        const row=step(agent,t,x,d,b,change);
        if(resumed)assert.equal(step(resumed,t,x,d,b,change),row);
        trace+=row;
      }
      assert.equal(agent.snapshot(),resumed.snapshot());
      rows.push([seed,d,b,change,mode,trace,JSON.parse(agent.snapshot())]);
    }
  }
}
console.log(JSON.stringify(rows));
