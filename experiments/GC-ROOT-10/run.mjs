import {isolate} from './offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
assert.equal(Object.keys(process.env).length,6);
assert(keys.every(k=>process.env[k]===root));
assert.equal(fs.readdirSync(root).length,0);
isolate(root,'ROOT10');
assert(keys.every(k=>process.env[k]===root+'/ROOT10-inner'));
process.on('exit',()=>{
  process.chdir(root);
  for(const name of ['ROOT10-inner','ROOT10-outer']){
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
const patches=[[0,0]];
for(let i=0;i<8;i++)for(let v=0;v<2;v++)patches.push([1<<i,v<<i]);
for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)
  for(let v=0;v<2;v++)for(let w=0;w<2;w++)patches.push([(1<<i)|(1<<j),(v<<i)|(w<<j)]);
const hit=patches.map(([mask,value])=>Uint8Array.from({length:256},(_,x)=>+(mask!==0&&(x&mask)===value)));
const matches=Array.from({length:256},(_,x)=>hit.flatMap((h,k)=>h[x]?[k]:[]));
assert.equal(hit.length,129);
function learner(){
  const xs=[],ys=[],rows=['fast','care','single'].map(policy=>({policy,pick:[],pred:'',lead:[],end:0}));
  let B;
  return {rows,predict(x){
    for(const row of rows){
      row.pick.push(row.end);
      row.pred+=B(x)^hit[row.end][x];
    }
  },observe(x,y){
    const t=xs.push(x);ys.push(y);
    if(t===256){
      const {id,bits}=fit(xs,ys,0,t);
      B=z=>(bits>>cells[id][z])&1;
    }
    if(t<=256)return;
    let scores;
    for(const row of rows){
      if(+row.pred.at(-1)===y){row.lead.push(-1);continue;}
      if(!scores){
        scores=new Int8Array(129);
        for(let n=t-32;n<t;n++){
          const gain=B(xs[n])===ys[n]?-1:1;
          for(const k of matches[xs[n]])scores[k]+=gain;
        }
      }
      let lead=0;
      const limit=row.policy==='single'?16:128;
      for(let k=1;k<=limit;k++)if(scores[k]>scores[lead])lead=k;
      row.lead.push(lead);
      if(scores[lead]-scores[row.end]>=(row.policy==='fast'?1:5))row.end=lead;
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
    const a2=(x>>((d+2)%8))&1,a4=(x>>((d+4)%8))&1;
    const truth=hidden^(t<=256?0:world==='local'?a2:world==='pair'?a2&a4:0);
    const label=world==='false'&&t>256?hidden^a2:truth;
    a.observe(x,label^+(r<32));
  }
  return a.rows;
}

// Independent reference: signed training votes and rolling absolute losses.
const features=[[]];
for(let i=0;i<8;i++)features.push([i]);
for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)features.push([i,j]);
const flags=Array.from({length:256},(_,n)=>{
  const x=Array.from({length:8},(_,i)=>Math.floor(n/2**i)%2);
  const ids=features.map(f=>f.reduce((c,i)=>2*c+x[i],0));
  const flips=new Uint8Array(129);
  for(let f=1;f<37;f++)flips[(f<=8?1+2*(f-1):17+4*(f-9))+ids[f]]=1;
  for(let k=0;k<129;k++)assert.equal(flips[k],hit[k][n]);
  return {ids,flips};
});
let checks=0,searches=0,lastChanges=0;
function check(seed,d,world,rows){
  let s=seed;
  const draw=()=>Math.floor((s=(Math.imul(1664525,s)+1013904223)>>>0)/16777216);
  const stream=Array.from({length:512},(_,n)=>{
    const u=draw(),v=draw();draw();const r=draw();
    const bit=k=>Math.floor(u/2**((d+k)%8))%2;
    const x=u+( (bit(0)^+(n>=128&&v<32))-bit(3))*2**((d+3)%8);
    const extra=n<256||world==='stable'?0:world==='pair'?bit(2)*bit(4):bit(2);
    return {...flags[x],y:(bit(0)+bit(1)+extra+Number(r<32))%2};
  });
  let quality=-1,best,votes;
  for(let f=36;f>=0;f--){
    const a=[0,0,0,0];
    for(let n=0;n<256;n++)a[stream[n].ids[f]]+=2*stream[n].y-1;
    const q=a.reduce((sum,z)=>sum+Math.abs(z),0);
    if(q>=quality){quality=q;best=f;votes=a;}
  }
  const active=[0,0,0],loss=new Int16Array(129);
  assert.deepEqual(rows.map(a=>a.policy),['fast','care','single']);
  for(const row of rows)for(const k of ['pick','pred','lead'])assert.equal(row[k].length,256);
  for(let n=225;n<512;n++){
    const z=stream[n];z.base=+(votes[z.ids[best]]>0);
    const old=n>=257?stream[n-32]:null;
    for(let k=0;k<129;k++){
      loss[k]+=z.base^z.flips[k]^z.y;
      if(old)loss[k]-=old.base^old.flips[k]^old.y;
    }
    if(n<256)continue;
    for(let p=0;p<3;p++){
      const row=rows[p],cur=active[p],pred=z.base^z.flips[cur],i=n-256;
      assert.equal(row.pick[i],cur);assert.equal(row.pred[i],String(pred));
      let leader=-1;
      if(pred!==z.y){
        searches++;leader=0;
        for(let k=p===2?16:128;k>=0;k--)if(loss[k]<=loss[leader])leader=k;
        if(loss[cur]-loss[leader]>(p?4:0))active[p]=leader;
      }
      assert.equal(row.lead[i],leader);checks++;
      if(n===511){assert.equal(row.end,active[p]);lastChanges+=+(cur!==active[p]);}
    }
  }
}
const out=[];
for(let seed=1;seed<=32;seed++)for(let d=0;d<8;d++){
  let local;
  for(const world of ['stable','local','false','pair']){
    const rows=simulate(seed,d,world);
    check(seed,d,world,rows);
    if(world==='local')local=rows;
    if(world==='false')assert.deepEqual(rows,local);
    for(const row of rows)out.push({seed,d,world,...row});
  }
}
assert.equal(new Set(out.map(r=>[r.seed,r.d,r.world,r.policy].join(':'))).size,3072);
assert.equal(checks,786432);
console.error({envPaths:6,cwdEmpty:true,trajectories:out.length,checks,searches,lastChanges});
console.log(JSON.stringify(out));
