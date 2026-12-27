import {isolate} from './offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
assert.equal(Object.keys(process.env).length,6);
assert(keys.every(k=>process.env[k]===root));
assert.equal(fs.readdirSync(root).length,0);
isolate(root,'ROOT08');
assert(keys.every(k=>process.env[k]===root+'/ROOT08-inner'));
process.on('exit',()=>{
  process.chdir(root);
  for(const name of ['ROOT08-inner','ROOT08-outer']){
    const dir=root+'/'+name;
    assert.equal(fs.realpathSync(dir),dir);
    fs.rmdirSync(dir);
  }
});

const masks=[0];
for(let i=0;i<8;i++)masks.push(1<<i);
for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)masks.push((1<<i)|(1<<j));
function learner(){
  const tables=masks.map(()=>new Map());
  const traces=['single','wide','verify'].map(policy=>({policy,pick:[],pred:''}));
  let single,wide,edge;
  const batch=[];
  function freeze(limit){
    let id=0,best=Infinity;
    for(let k=0;k<=limit;k++){
      let loss=0;
      for(const [a,b] of tables[k].values())loss+=Math.min(a,b);
      if(loss<best){id=k;best=loss;}
    }
    return id;
  }
  return {traces, predict(x){
    const n=batch.length;
    if(!n){single=freeze(8);wide=freeze(36);edge=0;}
    const choices=[single,wide,n>=32&&edge>=4?wide:single];
    for(let i=0;i<3;i++){
      const k=choices[i],row=traces[i];
      if(n%32===0)row.pick.push(k);
      const [a,b]=tables[k].get(x&masks[k])??[0,0];
      row.pred+=Number(b>a);
    }
  },observe(x,y){
    if(batch.length<32)edge+=(+traces[0].pred.at(-1)^y)-(+traces[1].pred.at(-1)^y);
    batch.push([x,y]);
    if(batch.length===64){
      for(const [input,label] of batch)for(let k=0;k<37;k++){
        const key=input&masks[k],tab=tables[k];
        if(!tab.has(key))tab.set(key,[0,0]);
        tab.get(key)[label]++;
      }
      batch.length=0;
    }
  }};
}
function simulate(seed,d,world){
  const a=learner(), j=(d+3)%8;
  let s=seed;
  const draw=()=>((s=(1664525*s+1013904223)>>>0)>>>24);
  for(let t=1;t<=512;t++){
    const u=draw(),v=draw(),w=draw(),r=draw();
    const bit=(u>>>d)&1, copy=bit^Number(t>128&&v<32);
    const x=(u&~(1<<j))|(copy<<j);
    a.predict(x);
    const truth={split:bit,flat:0,noise:w>>>7,hidden:bit^((x>>>((d+1)%8))&1)}[world];
    a.observe(x,truth^Number(r<32));
  }
  return a.traces.map(trace=>({seed,d,world,...trace}));
}

// Reference: rebuild every block from past signed votes, not training tables.
const groups=[[]];
for(let i=0;i<8;i++)groups.push([i]);
for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)groups.push([i,j]);
const codes=groups.map(g=>Uint8Array.from({length:256},(_,x)=>g.reduce((c,i)=>2*c+((x>>i)&1),0)));
let switches=0,exactFour=0;
function check(seed,d,world,rows){
  let state=seed;
  const byte=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)>>>24);
  const xs=[],ys=[];
  for(let n=0;n<512;n++){
    const u=byte(),v=byte(),w=byte(),r=byte();
    const bits=Array.from({length:8},(_,i)=>Math.floor(u/2**i)%2);
    bits[(d+3)&7]=n>=128&&v<32?1-bits[d]:bits[d];
    xs.push(bits.reduceRight((a,b)=>2*a+b,0));
    const y=world==='flat'?0:world==='split'?bits[d]:world==='noise'?+(w>=128):+(bits[d]!==bits[(d+1)&7]);
    ys.push(r<32?1-y:y);
  }
  for(const row of rows){assert.equal(row.pick.length,16);assert.match(row.pred,/^[01]{512}$/);}
  for(let start=0;start<512;start+=64){
    const ranked=codes.map((code,id)=>{
      const votes=[0,0,0,0];
      for(let t=0;t<start;t++)votes[code[xs[t]]]+=2*ys[t]-1;
      const score=votes.reduce((a,b)=>a+Math.abs(b),0);
      return {id,score,p:t=>+(votes[code[xs[t]]]>0)};
    }).sort((a,b)=>b.score-a.score||a.id-b.id);
    const s=ranked.find(a=>a.id<9),w=ranked[0];
    let se=0,we=0;
    for(let t=start;t<start+32;t++){se+=+(s.p(t)!==ys[t]);we+=+(w.p(t)!==ys[t]);}
    if(se-we===4)exactFour++;
    if(we+4<=se)switches++;
    for(let t=start;t<start+64;t++){
      const expected=[s,w,t-start<32||we+4>se?s:w];
      for(let i=0;i<3;i++){
        assert.equal(rows[i].pick[t>>5],expected[i].id);
        assert.equal(+rows[i].pred[t],expected[i].p(t));
      }
    }
  }
}
const rows=[],ids=new Set();
for(let seed=1;seed<=32;seed++)for(let d=0;d<8;d++)for(const world of ['split','flat','noise','hidden']){
  const part=simulate(seed,d,world);
  check(seed,d,world,part);
  for(const row of part){rows.push(row);ids.add([seed,d,world,row.policy].join(':'));}
}
assert.equal(ids.size,3072);assert.equal(rows.length,ids.size);
console.error(`envPaths=6 cwdEmpty=true trajectories=${ids.size} checks=${rows.length*512} switches=${switches} exactFour=${exactFour}`);
console.log(JSON.stringify(rows));
