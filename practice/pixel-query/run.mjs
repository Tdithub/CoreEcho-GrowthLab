import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();assert.deepEqual(fs.readdirSync(root),[]);assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'pixel-stamps');
const {createCore,restoreCore}=await import('../../framework/core.mjs');
const pack=r=>r.reduceRight((n,v)=>128*n+v,0), unpack=n=>Array.from({length:7},(_,i)=>Math.floor(n/128**i)%128);
const bit=(v,k)=>Math.floor(v/2**k)%2, seq=[0,1,2,3,4,5,6];
const flip=v=>pack(unpack(v).map(row=>seq.reduce((n,x)=>n+bit(row,x)*2**(6-x),0)));
const turn=v=>pack(seq.map(x=>unpack(v).reduce((n,row,y)=>n+bit(row,x)*2**(6-y),0)));
const transform=(v,h)=>{if(h>=4)v=flip(v);for(let i=0;i<h%4;i++)v=turn(v);return v};
const images=[[8,8,8,127,8,8,8],[0,0,0,2,0,0,0],[1,0,0,0,0,0,0],[1,1,1,1,1,1,15]].map(pack);
const tests=JSON.parse(fs.readFileSync(new URL('../pixel-stamps/results.json',import.meta.url))).work.map(r=>pack(r.rows));
const paths=[];for(let n=1;n<=4;n++)for(let i=0;i<2**n;i++)paths.push(i.toString(2).padStart(n,'0').split('').map(Number));
const apply=(v,path)=>path.reduce((x,s)=>s?turn(x):flip(x),v);
function choose(demo,pool){
  const good=paths.filter(path=>apply(demo.input,path)===demo.output);
  assert(good.length>0);
  let best=1,chosen=-1;
  for(const j of pool){
    const n=new Set(good.map(path=>apply(images[j],path))).size;
    if(n>best){best=n;chosen=j;}
  }
  return chosen;
}
function run(){
  const out=[],scope={goal:'stamp',context:'A'};
  for(let h=0;h<8;h++)for(let p=0;p<4;p++)for(const drop of [0,1]){
    if(drop&&p===3)continue;
    const pool=images.map((_,i)=>i).filter(i=>i!==p&&(!drop||i!==3));
    for(const plan of [-2,-1,...pool]){
      const c=createCore({id:'pixel',skills:['flip','turn'],maxDepth:4});
      const demo={id:'d',source:'d',...scope,input:images[p],output:transform(images[p],h)};
      c.observe(demo);assert(c.ingest('d'));
      const selected=plan===-2?choose(demo,pool):plan;
      if(selected>=0){
        const id='s'+selected;
        c.observe({id,source:id,...scope,input:images[selected],output:transform(images[selected],h)});
        assert(c.ingest(id));
      }
      const snap=c.snapshot(),actual=[];let calls=0;
      for(const [i,input] of tests.entries()){
        const expected=transform(input,h);
        const r=restoreCore(snap).practice({id:`q${i}`,...scope,input,budget:1,memoryLimit:8},
          {flip,turn},x=>x===expected);
        actual.push(unpack(r.attempts[0].steps.at(-1)));calls+=r.calls;
      }
      out.push([h,p,drop,plan,selected,actual,calls]);
    }
  }
  return out;
}
console.log(JSON.stringify(run()));
