import {isolate} from './offline.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
const clean=Object.keys(process.env).length===6 && keys.every(k=>process.env[k]===process.cwd()) && !fs.readdirSync('.').length;
if(!clean)throw Error('expected isolated empty cwd');
const root=fs.mkdtempSync(base+'home-');
isolate(root,'ROOT04');
const {default:assert}=await import('node:assert/strict');
process.on('exit',()=>{
  process.chdir(base);
  assert(root.startsWith(base));
  assert.match(root.slice(base.length),/^home-[A-Za-z0-9]{6}$/);
  for(const p of [root+'/ROOT04-inner',root+'/ROOT04-outer',root]){
    assert.equal(fs.realpathSync(p),p); fs.rmdirSync(p);
  }
});
assert(clean);
assert.equal(process.cwd(),root+'/ROOT04-inner');
assert.deepEqual(fs.readdirSync('.'),[]);
assert(keys.every(k=>process.env[k]===process.cwd()));

function predict(h,x){
  return h<0?0:((x>>>(2-(h>>1)))&1)^(h&1);
}
const out=[];
function simulate(d,q,b,seed,mode){
  const roomPos=(d+q)%3,noisePos=3-d-roomPos;
  let s=seed,h=-1,swaps=0,ok=0,next=10;
  const loss=Array(6).fill(0);
  for(let n=1;n<=10000;n++){
    s=(1664525*s+1013904223)>>>0;
    const room=s>>>31,noise=(s>>>30)&1;
    const swap=mode==='same'?0:mode==='rare'?+(((s>>>20)&1023)===0):(s>>>29)&1;
    swaps+=swap;
    const lock=room^swap;
    const x=(lock<<(2-d))|(room<<(2-roomPos))|(noise<<(2-noisePos));
    const action=predict(h,x),success=action===(lock^b);
    ok+=+success;
    const label=success?action:1-action;
    for(let k=0;k<6;k++)loss[k]+=predict(k,x)^label;
    h=loss.indexOf(Math.min(...loss));
    if(n===next){
      out.push({d,q,b,seed,mode,n,swaps,ok,loss:loss.slice(),h});
      next*=10;
    }
  }
}

// The lock always has zero errors; track only surviving hypotheses.
function check(d,q,b,seed,mode){
  const bits=[0,0,0],errors=[0,0,0];
  let state=seed,best=-1,hits=0,count=0,index=out.length-4;
  for(let i=1;i<=10000;i++){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    const top=Math.floor(state/2**20);
    const flip=mode==='mix'?Math.floor(top/512)%2:mode==='rare'?+(top%1024===0):0;
    count+=flip;
    bits[(d+q)%3]=Math.floor(top/2048);
    bits[(d+3-q)%3]=Math.floor(top/1024)%2;
    bits[d]=(bits[(d+q)%3]+flip)%2;
    const y=(bits[d]+b)%2;
    hits+=+((best<0?0:(bits[Math.floor(best/2)]+best%2)%2)===y);
    best=6;
    for(let j=0;j<3;j++){
      errors[j]+=+(bits[j]!==y);
      if(best===6&&(errors[j]===0||errors[j]===i))best=2*j+Number(errors[j]===i);
    }
    if(i===10||i===100||i===1000||i===10000){
      assert.deepEqual(out[index++],{d,q,b,seed,mode,n:i,swaps:count,ok:hits,loss:errors.flatMap(e=>[e,i-e]),h:best});
    }
  }
}
const modes=['same','rare','mix'];
for(const d of [0,1,2])for(const q of [1,2])for(const b of [0,1])
for(let seed=1;seed<=16;seed++)for(const mode of modes){
  simulate(d,q,b,seed,mode);check(d,q,b,seed,mode);
}
assert.equal(out.length,2304);
assert.equal(new Set(out.map(({d,q,b,seed,mode,n})=>[d,q,b,seed,mode,n].join(':'))).size,2304);
for(const mode of modes){
  const final=out.filter(r=>r.mode===mode&&r.n===10000);
  console.error(mode,'swaps',final.reduce((a,r)=>a+r.swaps,0),'ok',final.reduce((a,r)=>a+r.ok,0),'lock',final.filter(r=>r.h===2*r.d+r.b).length);
}
console.error('ROOT04: envPaths=6 cwdEmpty=true rows=2304');
console.log(JSON.stringify(out));
