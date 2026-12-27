import {isolate} from './offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
assert.equal(Object.keys(process.env).length,6);
assert(keys.every(k=>process.env[k]===root));
assert.equal(fs.readdirSync(root).length,0);
isolate(root,'ROOT07');
assert(keys.every(k=>process.env[k]===root+'/ROOT07-inner'));
process.on('exit',()=>{
  process.chdir(root);
  for(const name of ['ROOT07-inner','ROOT07-outer']){
    const dir=root+'/'+name;
    assert.equal(fs.realpathSync(dir),dir);
    fs.rmdirSync(dir);
  }
});

function learner(policy){
  const all=[0,0], cells=Array.from({length:8},()=>[[0,0],[0,0]]);
  const loss=a=>Math.min(a[0],a[1]);
  return {
    predict(x){
      let k=8, best=loss(all)-(policy==='cautious'?15:0);
      if(policy!=='pool')for(let i=0;i<8;i++){
        const err=loss(cells[i][0])+loss(cells[i][1]);
        if(err<best){best=err;k=i;}
      }
      const votes=k===8?all:cells[k][(x>>>k)&1];
      return [k,Number(votes[1]>votes[0])];
    },
    observe(x,y){
      all[y]++;
      for(let i=0;i<8;i++)cells[i][(x>>>i)&1][y]++;
    }
  };
}
function simulate(seed,d,world,policy){
  const a=learner(policy), j=(d+3)%8;
  let s=seed,pick='',pred='';
  const draw=()=>((s=(1664525*s+1013904223)>>>0)>>>24);
  for(let t=1;t<=512;t++){
    const u=draw(),v=draw(),w=draw(),r=draw();
    const bit=(u>>>d)&1, copy=bit^Number(t>128&&v<32);
    const x=(u&~(1<<j))|(copy<<j);
    const [k,p]=a.predict(x);
    pick+=k;pred+=p;
    const truth={split:bit,flat:0,noise:w>>>7,hidden:bit^((x>>>((d+1)%8))&1)}[world];
    a.observe(x,truth^Number(r<32));
  }
  return {seed,d,world,policy,pick,pred};
}

// Twice the reduction in errors equals the increase in absolute vote margins.
function check({seed,d,world,policy,pick,pred}){
  assert.match(pick,/^[0-8]{512}$/);assert.match(pred,/^[01]{512}$/);
  let state=seed,total=0;
  const ones=new Int32Array(8);
  const byte=()=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return Math.floor(state/16777216);
  };
  for(let n=0;n<512;n++){
    const u=byte(),v=byte(),w=byte(),r=byte();
    const x=Array.from({length:8},(_,i)=>Math.floor(u/2**i)%2);
    x[(d+3)&7]=n>=128&&v<32?1-x[d]:x[d];
    let gain=0,index=8;
    for(let i=7;i>=0;i--){
      const g=Math.abs(ones[i])+Math.abs(total-ones[i])-Math.abs(total);
      if(g>=gain){index=i;gain=g;}
    }
    if(policy==='pool'||gain<({eager:2,cautious:32})[policy])index=8;
    const margin=index===8?total:x[index]?ones[index]:total-ones[index];
    assert.equal(+pick[n],index);assert.equal(+pred[n],Number(margin>0));
    let label=0;
    if(world==='split')label=x[d];
    if(world==='noise')label=Number(w>=128);
    if(world==='hidden')label=Number(x[d]!==x[(d+1)&7]);
    const vote=(r<32?1-label:label)?1:-1;
    total+=vote;
    for(let i=0;i<8;i++)ones[i]+=vote*x[i];
  }
}
const rows=[],ids=new Set();
for(let seed=1;seed<=32;seed++)for(let d=0;d<8;d++)
  for(const world of ['split','flat','noise','hidden'])for(const policy of ['pool','eager','cautious']){
    const row=simulate(seed,d,world,policy);
    check(row);rows.push(row);ids.add([seed,d,world,policy].join(':'));
  }
assert.equal(ids.size,3072);assert.equal(rows.length,ids.size);
console.error(`envPaths=6 cwdEmpty=true trajectories=${ids.size} checks=${rows.length*512}`);
console.log(JSON.stringify(rows));
