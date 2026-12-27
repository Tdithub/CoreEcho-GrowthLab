import {isolate} from './offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
assert.equal(Object.keys(process.env).length,6);
assert(keys.every(k=>process.env[k]===root));
assert.equal(fs.readdirSync(root).length,0);
isolate(root,'ROOT13');
assert(keys.every(k=>process.env[k]===root+'/ROOT13-inner'));
process.on('exit',()=>{
  process.chdir(root);
  for(const name of ['ROOT13-inner','ROOT13-outer']){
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
function variants(c){
  const m=c>>8,v=c&255,out=[];
  for(let b=1;b<256;b*=2){
    if(m&b)out.push((m^b)*256+(v&~b));
    else out.push(c+256*b,c+257*b);
  }
  return out;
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
        const rows=['recall','fresh','mix','edit'].map(policy=>({policy,pick:[],pred:'',end:cur,parent:[]}));
        output={anchor:cur,pool,rows};
      }
      return;
    }
    // Only post-freeze observations are available to the scorer.
    const bad=B(x)^y;
    history.push([x,bad]);
    const ok=c=>flip(c,x)===bad;
    const scores=new Map();
    function loss(c){
      if(!scores.has(c)){
        let count=0;
        for(const sample of history)count+=flip(c,sample[0])^sample[1];
        scores.set(c,count);
      }
      return scores.get(c);
    }
    function better(a,b){return (loss(a)-loss(b)||width[a>>8]-width[b>>8]||a-b)<0?a:b;}
    let R,F;
    for(const row of output.rows){
      row.parent.push(0);
      if(+row.pred.at(-1)===y)continue;
      const candidates=new Set([output.anchor,row.end]);
      if(row.policy!=='fresh'){
        R??=output.pool.filter(ok);
        for(const c of R)candidates.add(c);
      }
      if(row.policy!=='recall'){
        F??=[...generate(history.slice(-32).filter(a=>a[1]).map(a=>a[0]))].filter(c=>width[c>>8]>=2&&ok(c));
        for(const c of F)candidates.add(c);
      }
      let best=[...candidates].reduce(better),parent=0;
      if(row.policy==='edit'&&R.length){
        parent=R.reduce(better);
        for(const c of variants(parent))if(ok(c))best=better(best,c);
      }
      if(loss(row.end)-loss(best)>=5){
        row.end=best;
        if(!candidates.has(best))row.parent[row.parent.length-1]=parent;
      }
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
    const pair=world==='narrow'&&t<=384||world==='broaden'&&t>384;
    const label=hidden^(t<=256||world==='stable'?0:pair?a2&a4:a2&a4&a6);
    a.observe(x,label^+(r<32));
  }
  return a.result();
}

// Reference: reverse-order subset AND/OR pairs, absolute window losses.
function closure(window){
  const pairs=new Set();
  for(let i=window.length-1;i>=0;i--){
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
const changes=[0,0,0,0];let parents=0;
const rank=k=>(k>>8).toString(2).replaceAll('0','').length*65536+k;
function check(seed,d,world,{output:{anchor,pool,rows},trace}){
  let s=seed;
  const draw=()=>Math.floor((s=(Math.imul(1664525,s)+1013904223)>>>0)/16777216);
  const stream=Array.from({length:512},(_,n)=>{
    const u=draw(),v=draw();draw();const r=draw();
    const bit=k=>Math.floor(u/2**((d+k)%8))%2;
    const x=u+( (bit(0)^+(n>=128&&v<32))-bit(3))*2**((d+3)%8);
    const triple=world==='triple'||(world==='broaden'?n<384:n>=384);
    const extra=n<256||world==='stable'?0:bit(2)*bit(4)*(triple?bit(6):1);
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
  assert.deepEqual(rows.map(r=>r.policy),['recall','fresh','mix','edit']);
  const active=rows.map(()=>anchor);
  for(const row of rows){
    assert.equal(row.pick.length,128);assert.match(row.pred,/^[01]{128}$/);assert.equal(row.parent.length,128);
  }
  // Reference long losses from lazy cumulative counts; edit by arithmetic digit changes.
  const cumulative=new Map();
  for(let i=0;i<128;i++){
    const z=stream[384+i],ok=k=>refHit(k,z.x)===z.bad;
    function score(k){
      let a=cumulative.get(k);
      if(!a){a={next:384,loss:0};cumulative.set(k,a);}
      while(a.next<=384+i){const e=stream[a.next++];a.loss+=Number(refHit(k,e.x)!==e.bad);}
      return a.loss*1048576+rank(k);
    }
    let recalled,fresh;
    for(const [p,row] of rows.entries()){
      const c=active[p],pred=z.base^refHit(c,z.x);
      assert.equal(row.pick[i],c);assert.equal(+row.pred[i],pred);checks++;
      let origin=0;
      if(pred!==z.y){
        searches++;
        recalled??=pool.filter(ok);
        fresh??=closure(stream.slice(Math.max(384,353+i),385+i)).filter(k=>!singles.includes(k)&&ok(k));
        const candidates=[anchor,c,...(p===1?[]:recalled),...(p===0?[]:fresh)];
        let winner=c;
        for(const k of candidates)if(score(k)<score(winner))winner=k;
        if(p===3&&recalled.length){
          let father=recalled[0];
          for(const k of recalled)if(score(k)<score(father))father=k;
          for(let j=7;j>=0;j--){
            const b=2**j,defined=Math.floor(father/(256*b))%2,value=Math.floor(father/b)%2;
            for(const delta of defined?[-256-value]:[256,257]){
              const k=father+b*delta;
              if(ok(k)&&score(k)<score(winner)){winner=k;origin=father;}
            }
          }
        }
        if(Math.floor(score(c)/1048576)-Math.floor(score(winner)/1048576)>=5){
          changes[p]++;active[p]=winner;if(origin)parents++;
        }else origin=0;
      }
      assert.equal(row.parent[i],origin);
    }
  }
  assert.deepEqual(rows.map(r=>r.end),active);
}
const out=[];
for(let seed=1;seed<=32;seed++)for(let d=0;d<8;d++){
  for(const world of ['stable','triple','narrow','broaden']){
    const result=simulate(seed,d,world);
    check(seed,d,world,result);
    out.push({seed,d,world,...result.output});
  }
}
assert.equal(new Set(out.map(r=>[r.seed,r.d,r.world].join(':'))).size,1024);
assert.equal(checks,524288);
console.error({envPaths:6,cwdEmpty:true,settings:out.length,checks,searches,expansions,nonempty,changes,parents});
console.log(JSON.stringify(out));
