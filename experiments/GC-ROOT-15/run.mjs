import {isolate} from './offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd(),keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
assert.equal(Object.keys(process.env).length,6);
assert(keys.every(k=>process.env[k]===root));
assert.equal(fs.readdirSync(root).length,0);
isolate(root,'ROOT15');
assert(keys.every(k=>process.env[k]===root+'/ROOT15-inner'));
process.on('exit',()=>{
  process.chdir(root);
  for(const name of ['ROOT15-inner','ROOT15-outer']){
    const dir=root+'/'+name;
    assert.equal(fs.realpathSync(dir),dir);
    fs.rmdirSync(dir);
  }
});
function selector(start,policy){
  const row={start,policy,pick:'',pred:'',end:start};
  const n=[0,0,0,0],e=[0,0,0,0],last=[0,0,0,0];
  return {row, observe(bit,y){
    const i=row.end;
    row.pick+=i; row.pred+=bit;
    n[i]++; last[i]=row.pick.length;
    if(bit===y)return;
    e[i]++;
    if(policy==='cycle'){row.end=(i+1)%4;return;}
    if(policy!=='greedy'){
      const untried=n.indexOf(0);
      if(untried>=0){row.end=untried;return;}
      const oldest=Math.min(...last);
      if(policy==='retry' && last[i]-oldest>=32){row.end=last.indexOf(oldest);return;}
    }
    for(let j=0;j<4;j++){
      const k=row.end;
      if((e[j]+1)*(n[k]+2)<(e[k]+1)*(n[j]+2))row.end=j;
    }
  }};
}
const input=JSON.parse(fs.readFileSync(new URL('../GC-ROOT-13/results.json',import.meta.url),'utf8'));
const output=[],seen=new Set();
for(const {seed,d,world,rows} of input){
  const key=[seed,d,world].join(':');assert(!seen.has(key));seen.add(key);
  assert.deepEqual(rows.map(r=>r.policy),['recall','fresh','mix','edit']);
  for(const r of rows)assert.match(r.pred,/^[01]{128}$/);
  const agents=[];
  for(let i=0;i<4;i++)for(const policy of ['greedy','once','retry','cycle'])agents.push(selector(i,policy));
  let state=seed;
  const draw=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)>>>24);
  for(let t=1;t<=512;t++){
    const u=draw();draw();draw();const noise=draw()<32;
    if(t<=384)continue;
    const b=j=>(u>>((d+j)%8))&1;
    const extra=world==='stable'?0:b(2)&b(4)&(world==='broaden'?1:b(6));
    const y=b(0)^b(1)^extra^Number(noise);
    for(const a of agents)a.observe(+rows[a.row.end].pred[t-385],y);
  }
  for(const a of agents)output.push({seed,d,world,...a.row});
}
assert.equal(seen.size,1024);assert.equal(output.length,16384);
console.log(JSON.stringify(output));
