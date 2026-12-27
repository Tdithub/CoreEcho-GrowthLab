import {isolate} from './offline.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
const clean=Object.keys(process.env).length===6 && keys.every(k=>process.env[k]===process.cwd()) && !fs.readdirSync('.').length;
if(!clean)throw Error('expected isolated empty cwd');
const root=fs.mkdtempSync(base+'home-');
isolate(root,'ROOT05');
const {default:assert}=await import('node:assert/strict');
process.on('exit',()=>{
  process.chdir(base);
  assert(root.startsWith(base));
  assert.match(root.slice(base.length),/^home-[A-Za-z0-9]{6}$/);
  for(const p of [root+'/ROOT05-inner',root+'/ROOT05-outer',root]){
    assert.equal(fs.realpathSync(p),p); fs.rmdirSync(p);
  }
});
assert(clean);
assert.equal(process.cwd(),root+'/ROOT05-inner');
assert.deepEqual(fs.readdirSync('.'),[]);
assert(keys.every(k=>process.env[k]===process.cwd()));

function predict(h,x){
  return h<0?0:((x>>>(2-(h>>1)))&1)^(h&1);
}
const out=[];
function simulate(d,q,b,seed,world,copies,policy){
  const j=(d+q)%3,k=3-d-j;
  const seen=new Set(),window=[],loss=Array(6).fill(0);
  let s=seed,h='';
  for(let n=1;n<=40;n++){
    s=(1664525*s+1013904223)>>>0;
    const a=s>>>31,f=n<=8?0:n<=16?1:n%2;
    const x=(a<<(2-d))|((a^f)<<(2-j))|(((s>>>30)&1)<<(2-k));
    const z=world==='error'?+(n===9):world==='other'?f:world==='clean'?0:+(n>=9&&n<=32);
    const y=a^b^z,key=2*x+y;
    let weight=policy==='raw'&&n===9?copies:1;
    if(policy==='merge'){
      if(seen.has(key))weight=0;
      seen.add(key);
    }
    const errors=loss.map((_,i)=>predict(i,x)^y);
    if(policy==='last')window.push(errors);
    const removed=window.length>6?window.shift():null;
    for(let i=0;i<6;i++)loss[i]+=weight*errors[i]-(removed?.[i]??0);
    h+=loss.indexOf(Math.min(...loss));
  }
  return h;
}

// Rebuild the ballots from strings and rescore every prefix from scratch.
function check({d,q,b,seed,world,copies,policy,h}){
  assert.match(h,/^[0-5]{40}$/);
  let s=seed;
  const events=[];
  for(let t=0;t<40;t++){
    s=(Math.imul(1664525,s)+1013904223)>>>0;
    const a=Math.floor(s/2**31),noise=Math.floor(s/2**30)%2;
    const second=t<8?a:t<16||t%2===0?1-a:a;
    const bits=[noise,noise,noise];bits[d]=a;bits[(d+q)%3]=second;
    const observed={error:t===8?1-a:a,other:second,clean:a,
      change:t>=8&&t<32?1-a:a,bias:t>=8&&t<32?1-a:a}[world];
    const pair=bits.join('')+((observed+b)%2);
    events.push(pair);
    if(policy==='raw'&&t===8)for(let i=1;i<copies;i++)events.push(pair);
    const ballots=policy==='last'?events.slice(-6):policy==='merge'?[...new Set(events)]:events;
    let best=-1,score=-1;
    for(let pos=0;pos<3;pos++){
      let same=0;
      for(const row of ballots)same+=+(row[pos]===row[3]);
      if(same>score){best=2*pos;score=same;}
      if(ballots.length-same>score){best=2*pos+1;score=ballots.length-same;}
    }
    assert.equal(Number(h[t]),best);
  }
}
const unique=new Set();let rawChanged=0;
for(let d=0;d<3;d++)for(const q of [1,2])for(const b of [0,1])for(let seed=1;seed<=16;seed++){
  const traces=new Map();
  for(const world of ['error','other','change','bias','clean'])for(const copies of [1,16])for(const policy of ['raw','event','merge','last']){
    const h=simulate(d,q,b,seed,world,copies,policy);
    const row={d,q,b,seed,world,copies,policy,h};check(row);out.push(row);
    unique.add([d,q,b,seed,world,copies,policy].join(':'));
    traces.set(`${world}:${copies}:${policy}`,h);
    if(world==='bias')assert.equal(h,traces.get(`change:${copies}:${policy}`));
    if(copies===1&&policy==='event')assert.equal(h,traces.get(`${world}:1:raw`));
    if(copies===16){
      const first=traces.get(`${world}:1:${policy}`);
      if(policy==='raw')rawChanged+=+(h!==first);else assert.equal(h,first);
    }
  }
}
assert.equal(unique.size,7680);assert.equal(out.length,unique.size);
console.error(`envPaths=6 cwdEmpty=true trajectories=${out.length} checks=${out.length*40} rawChanged=${rawChanged}/960`);
console.log(JSON.stringify(out));
