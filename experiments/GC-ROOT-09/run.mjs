import {isolate} from './offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
assert.equal(Object.keys(process.env).length,6);
assert(keys.every(k=>process.env[k]===root));
assert.equal(fs.readdirSync(root).length,0);
isolate(root,'ROOT09');
assert(keys.every(k=>process.env[k]===root+'/ROOT09-inner'));
process.on('exit',()=>{
  process.chdir(root);
  for(const name of ['ROOT09-inner','ROOT09-outer']){
    const dir=root+'/'+name;
    assert.equal(fs.realpathSync(dir),dir);
    fs.rmdirSync(dir);
  }
});

const masks=[0];
for(let i=0;i<8;i++)masks.push(1<<i);
for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)masks.push((1<<i)|(1<<j));
const cells=masks.map(mask=>{
  const low=mask&-mask;
  return Uint8Array.from({length:256},(_,x)=>+(!!(x&low))+2*+(!!(x&(mask^low))));
});
function fit(xs,ys,start,end){
  let best=Infinity,model;
  const n=new Uint16Array(8);
  for(let id=0;id<37;id++){
    n.fill(0);
    const cell=cells[id];
    for(let i=start;i<end;i++)n[2*cell[xs[i]]+ys[i]]++;
    let loss=0,bits=0;
    for(let c=0;c<4;c++){
      const a=n[2*c],b=n[2*c+1];
      loss+=Math.min(a,b);
      if(b>a)bits|=1<<c;
    }
    if(loss<best){best=loss;model={id,bits};}
  }
  return model;
}
function learner(){
  const xs=[],ys=[];
  const states=['keep','always','error','cluster'].map(policy=>({row:{policy,pick:[],pred:'',refit:''},recent:[]}));
  return {rows:states.map(s=>s.row),predict(x){
    for(const s of states){
      const {id,bits}=s.model;
      s.row.pick.push(id);
      s.p=(bits>>cells[id][x])&1;
      s.row.pred+=s.p;
    }
  },observe(x,y){
    const t=xs.push(x);ys.push(y);
    if(t<256)return;
    if(t===256){const m=fit(xs,ys,0,t);for(const s of states)s.model=m;return;}
    let next;
    for(const s of states){
      const {row,recent}=s,miss=s.p^y;
      recent.push(miss);if(recent.length>8)recent.shift();
      const trigger=row.policy==='always'||(miss&&(row.policy==='error'||(row.policy==='cluster'&&recent.reduce((a,b)=>a+b,0)>=3)));
      row.refit+=+trigger;
      if(trigger){s.model=next??=fit(xs,ys,t-32,t);recent.length=0;}
    }
  }};
}
function simulate(seed,d,world){
  const a=learner(),j=(d+3)%8;
  let s=seed;
  const draw=()=>((s=(1664525*s+1013904223)>>>0)>>>24);
  for(let t=1;t<=512;t++){
    const u=draw(),v=draw(),w=draw(),r=draw();
    const bit=(u>>>d)&1,copy=bit^+(t>128&&v<32);
    const x=(u&~(1<<j))|(copy<<j);
    if(t>256)a.predict(x);
    const hidden=bit^((x>>>((d+1)%8))&1);
    const truth=t>256&&(world==='change'||world==='blind')?bit:hidden;
    const y=world==='once'&&t===257?1-truth:(world==='blind'?hidden:truth)^+(r<32);
    a.observe(x,y);
  }
  return a.rows;
}

// Independent signed-vote fits and trigger checks by timestamps of misses.
const groups=[[]];
for(let i=0;i<8;i++)groups.push([i]);
for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)groups.push([i,j]);
const codes=groups.map(g=>Uint8Array.from({length:256},(_,x)=>g.reduce((c,i)=>2*c+((x>>i)&1),0)));
const last={keep:0,always:0,error:0,cluster:0};
function check(seed,d,world,part){
  let state=seed;
  const byte=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)>>>24);
  const xs=[],ys=[];
  for(let i=0;i<512;i++){
    const u=byte(),v=byte(),w=byte(),r=byte();
    const b=Array.from({length:8},(_,k)=>Math.floor(u/2**k)%2);
    b[(d+3)&7]=i>=128&&v<32?1-b[d]:b[d];
    xs.push(b.reduceRight((a,z)=>2*a+z,0));
    const base=i>=256&&world==='change'?b[d]:+(b[d]!==b[(d+1)&7]);
    ys.push((r<32||(i===256&&world==='once'))?1-base:base);
  }
  const cache=[];
  function reference(end){
    if(cache[end])return cache[end];
    let best=-1;
    for(let id=36;id>=0;id--){
      const votes=[0,0,0,0],code=codes[id];
      for(let i=end===256?0:end-32;i<end;i++)votes[code[xs[i]]]+=2*ys[i]-1;
      const score=votes.reduce((a,b)=>a+Math.abs(b),0);
      if(score>=best){best=score;cache[end]={id,votes,code};}
    }
    return cache[end];
  }
  for(const {policy,pick,pred,refit} of part){
    assert.equal(pick.length,256);assert.match(pred,/^[01]{256}$/);assert.match(refit,/^[01]{256}$/);
    let m=reference(256),misses=[];
    for(let i=256;i<512;i++){
      const p=+(m.votes[m.code[xs[i]]]>0),bad=p!==ys[i];
      assert.equal(pick[i-256],m.id);assert.equal(+pred[i-256],p);
      if(bad)misses.push(i);
      const reset={keep:false,always:true,error:bad,cluster:bad&&misses.at(-3)>i-8}[policy];
      assert.equal(+refit[i-256],+reset);
      if(reset){m=reference(i+1);misses=[];if(i===511)last[policy]++;}
    }
  }
}
const rows=[],ids=new Set();
for(let seed=1;seed<=32;seed++)for(let d=0;d<8;d++){
  let stable;
  for(const world of ['stable','once','change','blind']){
    const part=simulate(seed,d,world);
    check(seed,d,world,part);
    if(world==='stable')stable=part;
    if(world==='blind')assert.deepEqual(part,stable);
    for(const row of part){rows.push({seed,d,world,...row});ids.add([seed,d,world,row.policy].join(':'));}
  }
}
assert.equal(ids.size,4096);assert.equal(rows.length,ids.size);
console.error(`envPaths=6 cwdEmpty=true trajectories=${ids.size} checks=${rows.length*256} last=${JSON.stringify(last)}`);
console.log(JSON.stringify(rows));
