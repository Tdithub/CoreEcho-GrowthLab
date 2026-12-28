import {isolate} from '../GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
assert.equal(fs.readdirSync(root).length,0);
isolate(root,'probe16');
const source=JSON.parse(fs.readFileSync(new URL('../GC-ROOT-13/results.json',import.meta.url)));
const bank=Array.from({length:4},()=>[[0,0],[0,0]]);
function choose(pair){
  const [[a,b],[c,d]]=pair;
  return +(b*d>0 && c*b<a*d);
}
function train(seed,d,w,start,read){
  let i=start;
  const n=[0,0,0,0],e=n.slice(),last=n.slice();
  for(let t=1;t<=120;t++){
    n[i]++;last[i]=t;
    if(!read(i,t))continue;
    e[i]++;
    if(n.includes(0)){i=n.indexOf(0);continue;}
    for(let j=0;j<4;j++)if((e[j]+1)*(n[i]+2)<(e[i]+1)*(n[j]+2))i=j;
    const old=last.indexOf(Math.min(...last));
    if(i===old)continue;
    const g=2*Number(t-last[old]>=32)+Number(n[old]===1), pair=bank[g];
    const retry=seed<=16?Number(pair[0][1]>pair[1][1]):choose(pair);
    let misses=0;
    for(let k=1;k<=8;k++)misses+=read(retry?old:i,t+k);
    if(seed<=16){pair[retry][0]+=misses;pair[retry][1]++;}
    return [seed,d,w,start,t,i,old,g,retry,misses];
  }
  return [seed,d,w,start,0];
}
const log=[];
for(let seed=1;seed<=32;seed++){
  let s=seed;
  const draw=()=>((s=(Math.imul(1664525,s)+1013904223)>>>0)>>>24);
  const stream=[];
  for(let t=1;t<=512;t++){
    const x=draw();draw();draw();const noise=+(draw()<32);
    if(t>384)stream.push([x,noise]);
  }
  for(let d=0;d<8;d++)for(const w of seed<=16?['stable','triple']:['stable','triple','narrow','broaden']){
    const {rows}=source.find(r=>r.seed===seed&&r.d===d&&r.world===w);
    const feedback=stream.map(([x,z])=>{
      const b=j=>(x>>((d+j)%8))&1;
      return z^b(0)^b(1)^(w==='stable'?0:b(2)&b(4)&(w==='broaden'?1:b(6)));
    });
    for(let start=0;start<4;start++)log.push(train(seed,d,w,start,(i,t)=>rows[i].pred[t-1]^feedback[t-1]));
  }
}
console.log(JSON.stringify({bank,log}));
