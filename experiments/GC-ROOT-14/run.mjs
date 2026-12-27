import {isolate} from './offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd(),keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
assert.equal(Object.keys(process.env).length,6);
assert(keys.every(k=>process.env[k]===root));
assert.equal(fs.readdirSync(root).length,0);
isolate(root,'ROOT14');
assert(keys.every(k=>process.env[k]===root+'/ROOT14-inner'));
process.on('exit',()=>{
  process.chdir(root);
  for(const name of ['ROOT14-inner','ROOT14-outer']){
    const dir=root+'/'+name;
    assert.equal(fs.realpathSync(dir),dir);
    fs.rmdirSync(dir);
  }
});
const policies=['all','recent','margin','wrong'];
function selector(start,policy){
  const row={start,policy,pick:'',pred:'',end:start};
  const score=[0,0,0,0],queue=[];
  return {row,predict(bits){
    row.pick+=row.end;
    row.pred+=bits[row.end];
  },observe(bits,y){
    const loss=bits.map(b=>b^y);
    queue.push(loss);
    const old=policy==='recent'&&queue.length>32?queue.shift():null;
    for(let i=0;i<4;i++)score[policy==='wrong'?(i+1)%4:i]+=loss[i]-(old?old[i]:0);
    if(+row.pred.at(-1)===y)return;
    const best=score.indexOf(Math.min(...score));
    if(score[row.end]-score[best]>=(policy==='margin'?3:1))row.end=best;
  }};
}
function simulate(seed,d,world,p){
  const agents=[];
  for(let i=0;i<4;i++)for(const policy of policies)agents.push(selector(i,policy));
  let s=seed;
  const draw=()=>((s=(1664525*s+1013904223)>>>0)>>>24);
  for(let t=1;t<=512;t++){
    const u=draw(),v=draw();draw();const r=draw();
    if(t<=384)continue;
    const bits=p.map(a=>+a[t-385]);
    for(const a of agents)a.predict(bits);
    const x=Array.from({length:8},(_,i)=>(u>>i)&1);
    x[(d+3)%8]=x[d]^+(v<32);
    const b=i=>x[(d+i)%8];
    const extra=world==='stable'?0:b(2)&b(4)&(world==='broaden'?1:b(6));
    const y=b(0)^b(1)^extra^+(r<32);
    for(const a of agents)a.observe(bits,y);
  }
  return agents.map(a=>a.row);
}
const changes=[0,0,0,0];let checks=0,last=0;
function verify(seed,d,world,p,rows){
  let s=seed;
  const y=[];
  for(let n=0;n<2048;n++){
    s=(Math.imul(s,1664525)+1013904223)>>>0;
    if(n>=1536)y.push(s);
  }
  const feedback=Array.from({length:128},(_,k)=>{
    const bit=j=>Math.floor(y[4*k]/2**(24+(d+j)%8))%2;
    const pair=bit(2)*bit(4),triple=pair*bit(6);
    return (bit(0)+bit(1)+({stable:0,narrow:triple,triple,broaden:pair})[world]+Number(y[4*k+3]<2**29))%2;
  });
  const prefix=p.map(str=>{
    const a=[0];
    for(let i=0;i<128;i++)a.push(a[i]+Number(+str[i]!==feedback[i]));
    return a;
  });
  assert.equal(rows.length,16);
  rows.forEach(({start,policy,pick,pred,end},idx)=>{
    assert.equal(start,idx>>2);assert.equal(policy,policies[idx%4]);
    assert.equal(pick.length,128);assert.equal(pred.length,128);
    let h=start;
    for(let i=0;i<128;i++){
      assert.equal(pick[i],String(h));assert.equal(pred[i],p[h][i]);checks++;
      if(+p[h][i]===feedback[i])continue;
      const e=prefix.map(a=>a[i+1]-a[policy==='recent'?Math.max(0,i-31):0]);
      if(policy==='wrong')e.unshift(e.pop());
      let j=3;
      for(let k=2;k>=0;k--)if(e[k]<=e[j])j=k;
      if(e[j]+(policy==='margin'?2:0)<e[h]){h=j;changes[idx%4]++;if(i===127)last++;}
    }
    assert.equal(end,h);
  });
}
const data=JSON.parse(fs.readFileSync(new URL('../GC-ROOT-13/results.json',import.meta.url),'utf8'));
const out=[],seen=new Set();
for(const {seed,d,world,rows} of data){
  assert(Number.isInteger(seed)&&seed>=1&&seed<=32&&Number.isInteger(d)&&d>=0&&d<8);
  assert(['stable','triple','narrow','broaden'].includes(world));
  const key=[seed,d,world].join(':');assert(!seen.has(key));seen.add(key);
  assert.deepEqual(rows.map(r=>r.policy),['recall','fresh','mix','edit']);
  const p=rows.map(r=>r.pred);for(const a of p)assert.match(a,/^[01]{128}$/);
  const traces=simulate(seed,d,world,p);
  verify(seed,d,world,p,traces);
  for(const row of traces)out.push({seed,d,world,...row});
}
assert.equal(seen.size,1024);assert.equal(checks,2097152);
console.error({envPaths:6,cwdEmpty:true,settings:seen.size,tracks:out.length,checks,changes,last});
console.log(JSON.stringify(out));
