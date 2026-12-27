import {isolate} from './offline.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
const clean=Object.keys(process.env).length===6 && keys.every(k=>process.env[k]===process.cwd()) && !fs.readdirSync('.').length;
if(!clean)throw Error('expected isolated empty cwd');
const root=fs.mkdtempSync(base+'home-');
isolate(root,'ROOT03');
const {default:assert}=await import('node:assert/strict');
process.on('exit',()=>{
  process.chdir(base);
  assert(root.startsWith(base));
  assert.match(root.slice(base.length),/^home-[A-Za-z0-9]{6}$/);
  for(const p of [root+'/ROOT03-inner',root+'/ROOT03-outer',root]){
    assert.equal(fs.realpathSync(p),p); fs.rmdirSync(p);
  }
});
assert(clean);
assert.equal(process.cwd(),root+'/ROOT03-inner');
assert.deepEqual(fs.readdirSync('.'),[]);
assert(keys.every(k=>process.env[k]===process.cwd()));

function predict(h,x){
  if(h>=6)return h-6;
  return h<0?0:((x>>>(2-Math.floor(h/2)))&1)^(h%2);
}
function choose([o,i,r,p],slot,memory,dirty,h){
  const missed=([x,y])=>predict(h,x)!==y;
  if(slot)i+=missed(slot)?5:1;
  if(dirty)r+=memory.slice(-6).some(missed)?5:1;
  if(h>=0)p+=2;
  const scores=[o,slot?i:-1,dirty?r:-1,p];
  return 'OIRP'[scores.indexOf(Math.max(...scores))];
}
function simulate(d,q,b,seed,mode){
  let s=seed,slot=null,dirty=false,h=-1;
  const draw=()=>((s=(1664525*s+1013904223)>>>0)>>>29);
  const memory=[],steps=[];
  const j=(d+q)%3,k=3-d-j;
  for(let t=0;t<160;t++){
    const z=draw(),op=choose([draw(),draw(),draw(),draw()],slot,memory,dirty,h);
    const room=t<96?Math.floor(t/32)%2:z>>2;
    const lock=room^(t>=96);
    const x=(lock<<(2-d))|(room<<(2-j))|((z&1)<<(2-k));
    const truth=()=>lock^b;
    let action=-1,ok=-1;
    switch(op){
      case 'O': slot=[x,truth()];break;
      case 'P':
        action=predict(h,x);ok=+(action===truth());
        slot=[x,ok?action:1-action];break;
      case 'I':
        memory.push(slot);
        slot=null;dirty=true;break;
      case 'R': {
        const data=mode==='recent'?memory.slice(-6):memory;
        const models=mode==='plain'?[6,7]:[0,1,2,3,4,5];
        const hits=models.map(m=>data.filter(([u,y])=>predict(m,u)===y).length);
        h=models[hits.indexOf(Math.max(...hits))];dirty=false;break;
      }
    }
    steps.push([x,op,action,ok,h]);
  }
  return {d,q,b,seed,mode,steps};
}

function check({d,q,b,seed,mode,steps}){
  let s=seed,h=-1,pending=null,lastI=-1,lastR=-1;
  const history=[];
  const value=(k,x)=>k<0?0:k>=6?k&1:Number(x.toString(2).padStart(3,'0')[k>>1])^(k&1);
  const wrong=([u,y])=>value(h,u)!==y;
  assert.equal(steps.length,160);
  for(const [t,step] of steps.entries()){
    const [z,...raw]=Array.from({length:5},()=>{
      s=(Math.imul(s,1664525)+1013904223)>>>0;return Math.floor(s/2**29);
    });
    const recent=history.slice(-6);
    const bonuses=[0,pending&&wrong(pending)?5:1,recent.some(wrong)?5:1,h<0?0:2];
    let best=-1,op;
    for(const [j,key] of [...'OIRP'].entries()){
      if((key==='I'&&!pending)||(key==='R'&&lastI<=lastR))continue;
      const score=raw[j]+bonuses[j];
      if(score>best){best=score;op=key;}
    }
    const r=t>=96?+(z>=4):+(t>=32&&t<64);
    const bits=Array(3).fill(z%2);
    bits[d]=t<96?r:1-r;bits[(d+q)%3]=r;
    const x=parseInt(bits.join(''),2),y=+(bits[d]!==b);
    const a=op==='P'?value(h,x):-1;
    if(op==='I'){history.push(pending);pending=null;lastI=t;}
    else if(op==='R'){
      let loss=Infinity;
      for(let k=0;k<8;k++){
        if((mode==='plain')!==(k>=6))continue;
        const n=(mode==='recent'?recent:history).reduce((sum,[u,v])=>sum+(value(k,u)!==v),0);
        if(n<loss){loss=n;h=k;}
      }
      lastR=t;
    }else pending=[x,y];
    assert.deepEqual(step,[x,op,a,a<0?-1:+(a===y),h]);
  }
}
const out=[];
for(const d of [0,1,2])for(const q of [1,2])for(const b of [0,1])for(let seed=1;seed<=16;seed++)
for(const mode of ['all','recent','plain']){
  const row=simulate(d,q,b,seed,mode);check(row);out.push(row);
}
assert.equal(out.length,576);
assert.equal(new Set(out.map(({d,q,b,seed,mode})=>[d,q,b,seed,mode].join(':'))).size,576);
console.error('ROOT03: envPaths=6 cwdEmpty=true rows=576 checked=92160');
console.log(JSON.stringify(out));
