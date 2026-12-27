import {isolate} from './offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
assert.equal(Object.keys(process.env).length,6);
assert(keys.every(k=>process.env[k]===root));
assert.equal(fs.readdirSync(root).length,0);
isolate(root,'ROOT12');
assert(keys.every(k=>process.env[k]===root+'/ROOT12-inner'));
process.on('exit',()=>{
  process.chdir(root);
  for(const name of ['ROOT12-inner','ROOT12-outer']){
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
const base=[0];
for(let m=1;m<256;m*=2)base.push(m*256,m*257);
const width=Array.from({length:256},(_,m)=>m.toString(2).split('1').length-1);
function flip(c,x){return +(c!==0&&(x&(c>>>8))===(c&255));}
function generate(errors){
  const pool=new Set();
  for(const x of errors){
    for(const c of [...pool]){
      const m=(c>>>8)&~(c^x);
      pool.add(m*256+(x&m));
    }
    pool.add(65280+x);
  }
  return pool;
}
function need(cur,xs,ys,B,seen){
  const wrong=[],start=xs.length-32;
  for(let i=start;i<xs.length;i++)if(B(xs[i])!==ys[i])wrong.push(xs[i]);
  function score(c){
    let gain=0;
    for(let i=start;i<xs.length;i++)if(flip(c,xs[i]))gain+=B(xs[i])===ys[i]?-1:1;
    return gain;
  }
  const now=score(cur),basic=new Set([...base,cur]);
  let best=cur,top=now;
  function consider(c){
    const g=score(c),delta=width[c>>>8]-width[best>>>8];
    if(g>top||(g===top&&(delta<0||(delta===0&&c<best)))){best=c;top=g;}
  }
  for(const c of basic)consider(c);
  if(top-now<5&&wrong.length-now>=9){
    for(const c of generate(wrong))if(width[c>>>8]>1){seen.add(c);consider(c);}
  }
  return top-now>=5?best:cur;
}
function learner(){
  const xs=[],ys=[],seen=new Set(),used=new Set([0]),history=[],trace=[];
  let B,cur=0,pred,output;
  return {result:()=>({output,trace}),predict(x){
    if(xs.length<384){pred=B(x)^flip(cur,x);return;}
    for(const row of output.rows){
      row.pick.push(row.end);
      row.pred+=B(x)^flip(row.end,x);
    }
  },observe(x,y){
    if(!output){
      const t=xs.push(x);ys.push(y);
      if(t===256){
        const {id,bits}=fit(xs,ys,0,t);
        B=z=>(bits>>cells[id][z])&1;
      }
      if(t<=256)return;
      if(pred!==y)cur=need(cur,xs,ys,B,seen);
      used.add(cur);trace.push([pred,cur]);
      if(t===384){
        const pool=[...seen].filter(c=>!used.has(c)).sort((a,b)=>a-b);
        const rows=['drop','short','long'].map(policy=>({policy,pick:[],pred:'',end:cur}));
        output={anchor:cur,pool,rows};
      }
      return;
    }
    // Only post-freeze observations are available to the scorer.
    const bad=B(x)^y;
    history.push([x,bad]);
    for(const row of output.rows){
      if(row.policy==='drop'||+row.pred.at(-1)===y)continue;
      const start=row.policy==='short'?Math.max(0,history.length-32):0;
      function loss(c){
        let count=0;
        for(let i=start;i<history.length;i++)count+=flip(c,history[i][0])^history[i][1];
        return count;
      }
      let best=row.end,min=loss(best);
      const initial=min;
      function trial(c){
        const e=loss(c),delta=width[c>>>8]-width[best>>>8];
        if(e<min||(e===min&&(delta<0||(delta===0&&c<best)))){min=e;best=c;}
      }
      trial(output.anchor);
      for(const c of output.pool)if(flip(c,x)===bad)trial(c);
      if(initial-min>=5)row.end=best;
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
    const a6=(x>>((d+6)%8))&1;
    const label=hidden^(t<=256?0:world==='local'?a2:world==='pair'?a2&a4:world==='triple'?a2&a4&a6:0);
    a.observe(x,label^+(r<32));
  }
  return a.result();
}

// Reference: reverse-order subset AND/OR pairs, absolute window losses.
function closure(window){
  const pairs=new Set();
  for(let i=31;i>=0;i--){
    const {x,bad}=window[i];if(!bad)continue;
    const next=[257*x];
    for(const pair of pairs)next.push(((pair>>8)&x)*256+((pair&255)|x));
    for(const pair of next)pairs.add(pair);
  }
  return Array.from(pairs,pair=>{
    const lo=pair>>8,hi=pair%256;
    return (255-hi+lo)*256+lo;
  });
}
const singles=[0];
for(let i=7;i>=0;i--)singles.push(257*2**i,256*2**i);
function refHit(c,x){return c>0&&((x^(c%256))&Math.floor(c/256))===0;}
const features=[[]];
for(let i=0;i<8;i++)features.push([i]);
for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)features.push([i,j]);
const flags=Array.from({length:256},(_,n)=>{
  const x=Array.from({length:8},(_,i)=>Math.floor(n/2**i)%2);
  const ids=features.map(f=>f.reduce((c,i)=>2*c+x[i],0));
  return {ids,x:n};
});
let checks=0,searches=0,nonempty=0,expansions=0;
const changes=[0,0,0];
const rank=k=>(k>>8).toString(2).replaceAll('0','').length*65536+k;
function check(seed,d,world,{output:{anchor,pool,rows},trace}){
  let s=seed;
  const draw=()=>Math.floor((s=(Math.imul(1664525,s)+1013904223)>>>0)/16777216);
  const stream=Array.from({length:512},(_,n)=>{
    const u=draw(),v=draw();draw();const r=draw();
    const bit=k=>Math.floor(u/2**((d+k)%8))%2;
    const x=u+( (bit(0)^+(n>=128&&v<32))-bit(3))*2**((d+3)%8);
    const extra=n<256||world==='stable'?0:bit(2)*(world==='local'?1:bit(4)*(world==='pair'?1:bit(6)));
    return {...flags[x],y:(bit(0)+bit(1)+extra+Number(r<32))%2};
  });
  let quality=-1,best,votes;
  for(let f=36;f>=0;f--){
    const a=[0,0,0,0];
    for(let n=0;n<256;n++)a[stream[n].ids[f]]+=2*stream[n].y-1;
    const q=a.reduce((sum,z)=>sum+Math.abs(z),0);
    if(q>=quality){quality=q;best=f;votes=a;}
  }
  const issued=new Set(singles),possible=new Set();
  let cur=0;
  for(let n=225;n<512;n++){
    const z=stream[n];z.base=+(votes[z.ids[best]]>0);z.bad=z.base!==z.y;
    if(n<256)continue;
    if(n>=384)continue;
    const pred=z.base^refHit(cur,z.x);
    if(pred!==z.y){
      const window=stream.slice(n-31,n+1);
        function loss(c){
          let sum=0;
          for(const a of window)if(a.bad!==refHit(c,a.x))sum++;
          return sum;
        }
        const initial=loss(cur);
        let min=initial,winner=cur;
        function trial(c){
          const cost=loss(c);
          if(cost<min||(cost===min&&rank(c)<rank(winner))){min=cost;winner=c;}
        }
        singles.forEach(trial);
      if(initial>=9&&min>initial-5){
        expansions++;
        for(const c of closure(window)){possible.add(c);trial(c);}
      }
      if(min<=initial-5)cur=winner;
    }
    issued.add(cur);assert.deepEqual(trace[n-256],[pred,cur]);
  }
  assert.equal(anchor,cur);
  for(const k of issued)possible.delete(k);
  assert.deepEqual(pool,[...possible].sort((a,b)=>a-b));
  if(pool.length)nonempty++;
  assert.deepEqual(rows.map(r=>r.policy),['drop','short','long']);
  // Independent cumulative errors, with prefix subtraction for short.
  const codes=[anchor,...pool].sort((a,b)=>rank(a)-rank(b));
  const prefix=codes.map(c=>{
    const a=[0];
    for(const z of stream.slice(384))a.push(a.at(-1)+Number(refHit(c,z.x)!==z.bad));
    return a;
  });
  for(const [p,row] of rows.entries()){
    assert.equal(row.pick.length,128);assert.match(row.pred,/^[01]{128}$/);
    let active=codes.indexOf(anchor);
    for(let t=1;t<=128;t++){
      const z=stream[383+t],pred=z.base^refHit(codes[active],z.x);
      assert.equal(row.pick[t-1],codes[active]);assert.equal(+row.pred[t-1],pred);checks++;
      if(!p||pred===z.y)continue;
      searches++;
      const start=p===1&&t>32?t-32:0;
      const cost=j=>prefix[j][t]-prefix[j][start];
      let best=-1;
      for(let j=0;j<codes.length;j++){
        if(codes[j]!==anchor&&j!==active&&prefix[j][t]!==prefix[j][t-1])continue;
        if(best<0||cost(j)<cost(best))best=j;
      }
      if(cost(best)+5<=cost(active)){active=best;changes[p]++;}
    }
    assert.equal(row.end,codes[active]);
  }
}
const out=[];
for(let seed=1;seed<=32;seed++)for(let d=0;d<8;d++){
  for(const world of ['stable','local','pair','triple']){
    const result=simulate(seed,d,world);
    check(seed,d,world,result);
    out.push({seed,d,world,...result.output});
  }
}
assert.equal(new Set(out.map(r=>[r.seed,r.d,r.world].join(':'))).size,1024);
assert.equal(checks,393216);
console.error({envPaths:6,cwdEmpty:true,settings:out.length,checks,searches,expansions,nonempty,changes});
console.log(JSON.stringify(out));
